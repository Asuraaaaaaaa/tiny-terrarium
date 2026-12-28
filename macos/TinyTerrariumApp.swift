import AppKit
import Carbon
import Foundation
import IOKit.ps
import ServiceManagement
import WebKit

// MARK: - Custom URL Scheme Handler (serves bundled dist/ cleanly without file:// CORS limits)

final class TerrariumSchemeHandler: NSObject, WKURLSchemeHandler {
    private let webRootURL: URL

    init(webRootURL: URL) {
        self.webRootURL = webRootURL
        super.init()
    }

    func webView(_ webView: WKWebView, start urlSchemeTask: any WKURLSchemeTask) {
        guard let url = urlSchemeTask.request.url else {
            urlSchemeTask.didFailWithError(NSError(domain: "TinyTerrarium", code: 400))
            return
        }

        var relativePath = url.path
        if relativePath.isEmpty || relativePath == "/" {
            relativePath = "/index.html"
        }
        let cleanRelative = relativePath.trimmingCharacters(in: CharacterSet(charactersIn: "/"))
        let fileURL = webRootURL.appendingPathComponent(cleanRelative).standardizedFileURL

        guard fileURL.path.hasPrefix(webRootURL.standardizedFileURL.path),
              let data = try? Data(contentsOf: fileURL) else {
            urlSchemeTask.didFailWithError(NSError(domain: "TinyTerrarium", code: 404))
            return
        }

        let mimeType = Self.mimeType(for: fileURL.pathExtension.lowercased())
        let response = URLResponse(
            url: url,
            mimeType: mimeType,
            expectedContentLength: data.count,
            textEncodingName: mimeType.hasPrefix("text/") || mimeType.contains("javascript") ? "utf-8" : nil
        )
        urlSchemeTask.didReceive(response)
        urlSchemeTask.didReceive(data)
        urlSchemeTask.didFinish()
    }

    func webView(_ webView: WKWebView, stop urlSchemeTask: any WKURLSchemeTask) {}

    private static func mimeType(for ext: String) -> String {
        switch ext {
        case "html": return "text/html"
        case "js", "mjs": return "application/javascript"
        case "css": return "text/css"
        case "svg": return "image/svg+xml"
        case "png": return "image/png"
        case "webp": return "image/webp"
        case "jpg", "jpeg": return "image/jpeg"
        case "json": return "application/json"
        case "woff2": return "font/woff2"
        default: return "application/octet-stream"
        }
    }
}

// MARK: - Borderless Window Supporting Key Events Only in Interactive Mode

final class TerrariumWindow: NSWindow {
    var allowsInteraction = false

    override var canBecomeKey: Bool { allowsInteraction }
    override var canBecomeMain: Bool { allowsInteraction }
}

// Global Hotkey C Callback Bridge (Option + Shift + T)
@MainActor
private weak var sharedAppDelegate: AppDelegate?

private func globalHotKeyHandler(
    _ nextHandler: EventHandlerCallRef?,
    _ event: EventRef?,
    _ userData: UnsafeMutableRawPointer?
) -> OSStatus {
    Task { @MainActor in
        sharedAppDelegate?.toggleInteractiveFromHotKey()
    }
    return noErr
}

// MARK: - AppDelegate (Desktop Wallpaper Layer + MenuBar + Global Hotkey + Launch at Login + Power Save)

@MainActor
final class AppDelegate: NSObject, NSApplicationDelegate, WKScriptMessageHandler, WKNavigationDelegate, WKUIDelegate {
    private var store: WorldDiskStore!
    private var lastSaveError: String?
    private var quitting = false
    private var statusItem: NSStatusItem!
    private var window: TerrariumWindow!
    private var webView: WKWebView!
    private var secondaryWindow: TerrariumWindow?
    private var secondaryWebView: WKWebView?
    private var dualDisplayEnabled = false
    private var screensAsleep = false
    private var powerSource: CFRunLoopSource?
    private var lastRuntime: [ObjectIdentifier: String] = [:]
    private var hotKeyRef: EventHotKeyRef?

    private var isInteractive = false
    private var currentBiome = "meadow"
    private var currentStyle = "mixed"
    private var currentTimeMode = "realtime"
    private var isMuted = true
    private var wallpaperCruise = false
    private var syncRealWeather = false
    private var selectedScreenIndex = 0

    private var summaryMenuItem: NSMenuItem!
    private var modeMenuItem: NSMenuItem!
    private var pomodoroMenuItem: NSMenuItem!
    private var weatherMenuItem: NSMenuItem!
    private var biomeItems: [String: NSMenuItem] = [:]
    private var styleItems: [String: NSMenuItem] = [:]
    private var realtimeItem: NSMenuItem!
    private var fixedTimeItem: NSMenuItem!
    private var cycleItem: NSMenuItem!
    private var cruiseItem: NSMenuItem!
    private var launchAtLoginItem: NSMenuItem!
    private var soundItem: NSMenuItem!
    private var screenSubmenu: NSMenu!
    private var tribeSubmenu: NSMenu!
    private var activeTribeId = "tribe_qinglan"

    func applicationDidFinishLaunching(_ notification: Notification) {
        sharedAppDelegate = self
        NSApp.setActivationPolicy(.accessory)
        do {
            if let id = Bundle.main.bundleIdentifier, NSRunningApplication.runningApplications(withBundleIdentifier: id)
                .contains(where: { $0.processIdentifier != ProcessInfo.processInfo.processIdentifier }) {
                throw WorldDiskStore.Failure.locked
            }
            store = try WorldDiskStore()
        } catch {
            let alert = NSAlert(error: error)
            alert.runModal()
            NSApp.terminate(nil)
            return
        }
        if store.recovered {
            let alert = NSAlert()
            alert.messageText = "已从最近的有效备份恢复微境"
            alert.informativeText = "原有损坏文件已另存到存档目录。可从菜单栏查看。"
            alert.runModal()
        }
        setupWindowAndWebView()
        setupStatusBarMenu()
        registerGlobalHotKey()
        observePowerAndScreens()
    }

    func applicationWillTerminate(_ notification: Notification) {
        if let powerSource { CFRunLoopSourceInvalidate(powerSource) }
        if let hk = hotKeyRef {
            UnregisterEventHotKey(hk)
        }
    }

    func applicationShouldTerminate(_ sender: NSApplication) -> NSApplication.TerminateReply {
        guard let webView else { return .terminateNow }
        if quitting { return .terminateLater }
        quitting = true
        // Snapshot the owner directly, so termination is ordered after the atomic write.
        webView.evaluateJavaScript("window.__TERRARIUM__?.snapshotForQuit()") { [weak self] result, error in
            guard let self, self.quitting else { return }
            do {
                if let error { throw error }
                if let json = result as? String {
                    try self.store.save(json)
                    self.lastSaveError = nil
                }
                self.finishQuit(self.lastSaveError)
            } catch { self.finishQuit(error.localizedDescription) }
        }
        DispatchQueue.main.asyncAfter(deadline: .now() + 5) { [weak self] in
            if self?.quitting == true { self?.finishQuit("页面未能及时返回存档。") }
        }
        return .terminateLater
    }

    private func finishQuit(_ error: String?) {
        quitting = false
        if let error {
            let alert = NSAlert()
            alert.messageText = "无法保存最新进度"
            alert.informativeText = error
            alert.addButton(withTitle: "留下并导出备份")
            alert.addButton(withTitle: "放弃最新更改并退出")
            NSApp.reply(toApplicationShouldTerminate: alert.runModal() == .alertSecondButtonReturn)
        } else {
            NSApp.reply(toApplicationShouldTerminate: true)
        }
    }

    func toggleInteractiveFromHotKey() {
        applyInteractiveMode(!isInteractive)
    }

    private func registerGlobalHotKey() {
        var eventType = EventTypeSpec(
            eventClass: OSType(kEventClassKeyboard),
            eventKind: UInt32(kEventHotKeyPressed)
        )
        InstallEventHandler(
            GetApplicationEventTarget(),
            globalHotKeyHandler,
            1,
            &eventType,
            nil,
            nil
        )

        // Option + Shift + T (keyCode 17)
        let hotKeyID = EventHotKeyID(signature: OSType(0x5454524D), id: 1)
        RegisterEventHotKey(
            UInt32(kVK_ANSI_T),
            UInt32(optionKey | shiftKey),
            hotKeyID,
            GetApplicationEventTarget(),
            0,
            &hotKeyRef
        )
    }

    private func observePowerAndScreens() {
        NotificationCenter.default.addObserver(
            self,
            selector: #selector(handleScreenParametersChanged),
            name: NSApplication.didChangeScreenParametersNotification,
            object: nil
        )
        let wsCenter = NSWorkspace.shared.notificationCenter
        wsCenter.addObserver(
            self,
            selector: #selector(handleScreensDidSleep),
            name: NSWorkspace.screensDidSleepNotification,
            object: nil
        )
        wsCenter.addObserver(
            self,
            selector: #selector(handleScreensDidWake),
            name: NSWorkspace.screensDidWakeNotification,
            object: nil
        )
        NotificationCenter.default.addObserver(
            self,
            selector: #selector(handlePowerStateChanged),
            name: NSNotification.Name.NSProcessInfoPowerStateDidChange,
            object: nil
        )
        NotificationCenter.default.addObserver(
            self, selector: #selector(handlePowerStateChanged),
            name: NSWindow.didChangeOcclusionStateNotification, object: nil
        )
        if let source = IOPSNotificationCreateRunLoopSource({ _ in
            DispatchQueue.main.async { sharedAppDelegate?.handlePowerStateChanged() }
        }, nil)?.takeRetainedValue() {
            powerSource = source
            CFRunLoopAddSource(CFRunLoopGetMain(), source, .commonModes)
        }
    }

    @objc private func handleScreensDidSleep() {
        screensAsleep = true
        handlePowerStateChanged()
    }

    @objc private func handleScreensDidWake() {
        screensAsleep = false
        handlePowerStateChanged()
    }

    func webView(_ view: WKWebView, didFinish navigation: WKNavigation!) {
        lastRuntime.removeValue(forKey: ObjectIdentifier(view))
        handlePowerStateChanged()
    }

    @objc private func handlePowerStateChanged() {
        let lowPower = ProcessInfo.processInfo.isLowPowerModeEnabled
        var battery = false
        if let info = IOPSCopyPowerSourcesInfo()?.takeRetainedValue(),
           let type = IOPSGetProvidingPowerSourceType(info)?.takeUnretainedValue() {
            battery = (type as String) == kIOPSBatteryPowerValue
        }
        // The two desktops can be covered independently. App activation does
        // not tell us whether a strip of wallpaper is still visible.
        for view in [webView, secondaryWebView].compactMap({ $0 }) {
            guard let host = view.window else { continue }
            let hidden = screensAsleep || !host.occlusionState.contains(.visible)
            let state = "[\(hidden),\(lowPower),\(battery)]"
            let key = ObjectIdentifier(view)
            if lastRuntime[key] == state { continue }
            lastRuntime[key] = state
            view.evaluateJavaScript("""
                window.__TERRARIUM_RUNTIME__ = \(state);
                window.__TERRARIUM__?.setRuntimeState(...window.__TERRARIUM_RUNTIME__);
                """, completionHandler: nil)
        }
    }

    private func targetScreen() -> NSScreen {
        let screens = NSScreen.screens
        if selectedScreenIndex >= 0 && selectedScreenIndex < screens.count {
            return screens[selectedScreenIndex]
        }
        return NSScreen.main ?? screens[0]
    }

    private func setupWindowAndWebView() {
        let screen = targetScreen()
        let window = TerrariumWindow(
            contentRect: screen.frame,
            styleMask: [.borderless],
            backing: .buffered,
            defer: false
        )
        window.isOpaque = true
        window.backgroundColor = NSColor(calibratedRed: 0.06, green: 0.09, blue: 0.17, alpha: 1.0)
        window.hasShadow = false
        window.hidesOnDeactivate = false
        window.collectionBehavior = [.canJoinAllSpaces, .stationary, .ignoresCycle]
        window.level = NSWindow.Level(rawValue: Int(CGWindowLevelForKey(.desktopWindow)) + 1)
        window.ignoresMouseEvents = true
        window.allowsInteraction = false

        let webRoot = Bundle.main.resourceURL!.appendingPathComponent("web")
        let config = WKWebViewConfiguration()
        config.setURLSchemeHandler(TerrariumSchemeHandler(webRootURL: webRoot), forURLScheme: "terrarium")
        config.userContentController.add(self, name: "terrarium")
        config.websiteDataStore = .default()

        let safeTop = max(36, Int(screen.frame.maxY - screen.visibleFrame.maxY))
        let safeBottom = max(0, Int(screen.visibleFrame.minY - screen.frame.minY))
        let insetScript = WKUserScript(
            source: "document.documentElement.style.setProperty('--safe-top', '\(safeTop)px'); document.documentElement.style.setProperty('--safe-bottom', '\(safeBottom)px');",
            injectionTime: .atDocumentEnd,
            forMainFrameOnly: true
        )
        config.userContentController.addUserScript(insetScript)

        config.userContentController.addUserScript(WKUserScript(
            source: "window.__DISK_STORE__ = 'primary';", injectionTime: .atDocumentStart, forMainFrameOnly: true))
        if let savedJson = store.snapshot,
           let encodedData = try? JSONSerialization.data(withJSONObject: [savedJson], options: []),
           let encodedArr = String(data: encodedData, encoding: .utf8) {
            let scriptSource = "window.__INITIAL_WORLD_JSON__ = (\(encodedArr))[0];"
            let userScript = WKUserScript(source: scriptSource, injectionTime: .atDocumentStart, forMainFrameOnly: true)
            config.userContentController.addUserScript(userScript)
        }

        let wv = WKWebView(frame: window.contentView!.bounds, configuration: config)
        wv.navigationDelegate = self
        wv.uiDelegate = self
        wv.autoresizingMask = [.width, .height]
        wv.setValue(false, forKey: "drawsBackground")

        window.contentView?.addSubview(wv)
        window.setFrame(screen.frame, display: true)
        window.orderFrontRegardless()

        if let initialURL = URL(string: "terrarium://app/index.html?mode=wallpaper") {
            wv.load(URLRequest(url: initialURL))
        }

        self.window = window
        self.webView = wv
    }

    private func setupStatusBarMenu() {
        statusItem = NSStatusBar.system.statusItem(withLength: NSStatusItem.variableLength)
        if let button = statusItem.button {
            if let img = NSImage(systemSymbolName: "leaf.fill", accessibilityDescription: "微境生态缸") {
                img.isTemplate = true
                button.image = img
            } else {
                button.title = "🌿"
            }
            button.toolTip = "微境生态缸 · 快捷键 ⌥⇧T 切换互动模式"
        }

        let menu = NSMenu()

        summaryMenuItem = NSMenuItem(title: "🏘️ 微境正在苏醒…", action: nil, keyEquivalent: "")
        summaryMenuItem.isEnabled = false
        menu.addItem(summaryMenuItem)

        modeMenuItem = NSMenuItem(title: "✨ 进入互动模式 (⌥⇧T)", action: #selector(toggleInteractiveMode), keyEquivalent: "")
        modeMenuItem.target = self
        menu.addItem(modeMenuItem)

        pomodoroMenuItem = NSMenuItem(title: "🍅 开启 25 分钟陪跑专注", action: #selector(handleTogglePomodoro), keyEquivalent: "")
        pomodoroMenuItem.target = self
        menu.addItem(pomodoroMenuItem)

        let tribeParent = NSMenuItem(title: "🗺️ 切换壁纸展示的部落", action: nil, keyEquivalent: "")
        tribeSubmenu = NSMenu()
        let placeholder = NSMenuItem(title: "正在载入大世界部落…", action: nil, keyEquivalent: "")
        placeholder.isEnabled = false
        tribeSubmenu.addItem(placeholder)
        tribeParent.submenu = tribeSubmenu
        menu.addItem(tribeParent)

        menu.addItem(.separator())

        let miracleParent = NSMenuItem(title: "✨ 降下快捷神迹", action: nil, keyEquivalent: "")
        let miracleMenu = NSMenu()
        let miracles: [(String, String)] = [
            ("🎆 放一场烟花", "fireworks"),
            ("💚 治愈病患与驱散野兽", "heal"),
            ("🌧️ 切换细雨 / 晴天", "rain"),
            ("🌾 丰收赐福（加速发展）", "bless"),
            ("☄️ 降下星辉流星", "meteor"),
        ]
        for (title, eventId) in miracles {
            let item = NSMenuItem(title: title, action: #selector(handleMiracle(_:)), keyEquivalent: "")
            item.target = self
            item.representedObject = eventId
            miracleMenu.addItem(item)
        }
        miracleParent.submenu = miracleMenu
        menu.addItem(miracleParent)

        let styleParent = NSMenuItem(title: "🏛️ 建筑美学流派", action: nil, keyEquivalent: "")
        let styleMenu = NSMenu()
        let styles: [(String, String)] = [
            ("🏝️ 群岛百花混搭（推荐）", "mixed"),
            ("🏮 东方水乡飞檐派", "oriental"),
            ("⚙️ 吉卜力田园蒸汽派", "euro"),
            ("🌲 北欧极光木构派", "nordic"),
        ]
        for (title, id) in styles {
            let item = NSMenuItem(title: title, action: #selector(handleSelectStyle(_:)), keyEquivalent: "")
            item.target = self
            item.representedObject = id
            item.state = (id == currentStyle) ? .on : .off
            styleItems[id] = item
            styleMenu.addItem(item)
        }
        styleParent.submenu = styleMenu
        menu.addItem(styleParent)

        let biomeParent = NSMenuItem(title: "🌍 切换生态群系", action: nil, keyEquivalent: "")
        let biomeMenu = NSMenu()
        let biomes: [(String, String)] = [
            ("🌿 温带绿洲", "meadow"),
            ("🌸 樱花山谷", "sakura"),
            ("❄️ 雪域松林", "alpine"),
        ]
        for (title, id) in biomes {
            let item = NSMenuItem(title: title, action: #selector(handleSelectBiome(_:)), keyEquivalent: "")
            item.target = self
            item.representedObject = id
            item.state = (id == currentBiome) ? .on : .off
            biomeItems[id] = item
            biomeMenu.addItem(item)
        }
        biomeParent.submenu = biomeMenu
        menu.addItem(biomeParent)

        let timeParent = NSMenuItem(title: "🕒 晨昏光影时刻", action: nil, keyEquivalent: "")
        let timeMenu = NSMenu()
        realtimeItem = NSMenuItem(title: "🌍 跟随真实时间", action: #selector(handleSelectRealtime), keyEquivalent: "")
        realtimeItem.target = self
        realtimeItem.state = .on
        fixedTimeItem = NSMenuItem(title: "📌 固定当前光影时刻", action: #selector(handleSelectFixedTime), keyEquivalent: "")
        fixedTimeItem.target = self
        fixedTimeItem.state = .off
        cycleItem = NSMenuItem(title: "⏳ 加速昼夜流转", action: #selector(handleSelectCycle), keyEquivalent: "")
        cycleItem.target = self
        cycleItem.state = .off
        timeMenu.addItem(realtimeItem)
        timeMenu.addItem(fixedTimeItem)
        timeMenu.addItem(cycleItem)
        timeMenu.addItem(.separator())
        let presets: [(String, Double)] = [
            ("🌅 锁定晨雾 (06:54)", 6.9),
            ("☀️ 锁定晴午 (12:24)", 12.4),
            ("🌇 锁定晚霞 (18:06)", 18.1),
            ("🌌 锁定灯夜 (21:24)", 21.4),
        ]
        for (title, hour) in presets {
            let item = NSMenuItem(title: title, action: #selector(handleSelectPresetHour(_:)), keyEquivalent: "")
            item.target = self
            item.representedObject = hour
            timeMenu.addItem(item)
        }
        timeParent.submenu = timeMenu
        menu.addItem(timeParent)

        let screenParent = NSMenuItem(title: "🖥️ 显示器选择", action: nil, keyEquivalent: "")
        screenSubmenu = NSMenu()
        rebuildScreenMenu()
        screenParent.submenu = screenSubmenu
        menu.addItem(screenParent)

        menu.addItem(.separator())

        weatherMenuItem = NSMenuItem(title: "🌤️ 同步当地真实天气", action: #selector(handleToggleRealWeather), keyEquivalent: "")
        weatherMenuItem.target = self
        weatherMenuItem.state = .off
        menu.addItem(weatherMenuItem)

        cruiseItem = NSMenuItem(title: "🎥 壁纸慢镜头航拍巡游", action: #selector(toggleCruise), keyEquivalent: "")
        cruiseItem.target = self
        cruiseItem.state = .off
        menu.addItem(cruiseItem)

        soundItem = NSMenuItem(title: "🔊 开启氛围音效", action: #selector(toggleSound), keyEquivalent: "")
        soundItem.target = self
        soundItem.state = .off
        menu.addItem(soundItem)

        launchAtLoginItem = NSMenuItem(title: "🚀 开机自动启动", action: #selector(toggleLaunchAtLogin), keyEquivalent: "")
        launchAtLoginItem.target = self
        launchAtLoginItem.state = (SMAppService.mainApp.status == .enabled) ? .on : .off
        menu.addItem(launchAtLoginItem)

        let openSaveDir = NSMenuItem(title: "📂 查看永久存档位置", action: #selector(handleRevealSaveFile), keyEquivalent: "")
        openSaveDir.target = self
        menu.addItem(openSaveDir)

        let resetItem = NSMenuItem(title: "🔄 重塑全新世界", action: #selector(handleResetWorld), keyEquivalent: "")
        resetItem.target = self
        menu.addItem(resetItem)

        menu.addItem(.separator())

        let quitItem = NSMenuItem(title: "保存并退出微境生态缸", action: #selector(handleQuit), keyEquivalent: "q")
        quitItem.target = self
        menu.addItem(quitItem)

        statusItem.menu = menu
    }

    private func rebuildScreenMenu() {
        screenSubmenu.removeAllItems()
        let screens = NSScreen.screens
        if screens.count >= 2 {
            let dualItem = NSMenuItem(
                title: "✨ 双屏联动（主屏全景 + 副屏航拍巡游）",
                action: #selector(toggleDualDisplaySync),
                keyEquivalent: ""
            )
            dualItem.target = self
            dualItem.state = dualDisplayEnabled ? .on : .off
            screenSubmenu.addItem(dualItem)
            screenSubmenu.addItem(.separator())
        }
        for (idx, screen) in screens.enumerated() {
            let name = screen.localizedName.isEmpty ? "显示器 \(idx + 1)" : screen.localizedName
            let item = NSMenuItem(title: name, action: #selector(handleSelectScreen(_:)), keyEquivalent: "")
            item.target = self
            item.tag = idx
            item.state = (!dualDisplayEnabled && idx == selectedScreenIndex) ? .on : .off
            screenSubmenu.addItem(item)
        }
    }

    private func teardownSecondaryWindow() {
        if let view = secondaryWebView { lastRuntime.removeValue(forKey: ObjectIdentifier(view)) }
        secondaryWindow?.orderOut(nil)
        secondaryWindow = nil
        secondaryWebView = nil
    }

    private func setupSecondaryDisplayIfNeeded() {
        teardownSecondaryWindow()
        guard dualDisplayEnabled, NSScreen.screens.count >= 2 else { return }
        let secIndex = selectedScreenIndex == 0 ? 1 : 0
        guard secIndex < NSScreen.screens.count else { return }
        let screen = NSScreen.screens[secIndex]

        let win = TerrariumWindow(
            contentRect: screen.frame,
            styleMask: [.borderless],
            backing: .buffered,
            defer: false
        )
        win.isOpaque = true
        win.backgroundColor = NSColor(calibratedRed: 0.06, green: 0.09, blue: 0.17, alpha: 1.0)
        win.hasShadow = false
        win.hidesOnDeactivate = false
        win.collectionBehavior = [.canJoinAllSpaces, .stationary, .ignoresCycle]
        win.level = NSWindow.Level(rawValue: Int(CGWindowLevelForKey(.desktopWindow)) + 1)
        win.ignoresMouseEvents = true
        win.allowsInteraction = false

        let webRoot = Bundle.main.resourceURL!.appendingPathComponent("web")
        let config = WKWebViewConfiguration()
        config.setURLSchemeHandler(TerrariumSchemeHandler(webRootURL: webRoot), forURLScheme: "terrarium")
        config.websiteDataStore = .nonPersistent()

        config.userContentController.addUserScript(WKUserScript(
            source: "window.__DISK_STORE__ = 'secondary';", injectionTime: .atDocumentStart, forMainFrameOnly: true))
        if let savedJson = store.snapshot,
           let encodedData = try? JSONSerialization.data(withJSONObject: [savedJson], options: []),
           let encodedArr = String(data: encodedData, encoding: .utf8) {
            let scriptSource = "window.__INITIAL_WORLD_JSON__ = (\(encodedArr))[0];"
            let userScript = WKUserScript(source: scriptSource, injectionTime: .atDocumentStart, forMainFrameOnly: true)
            config.userContentController.addUserScript(userScript)
        }

        let wv = WKWebView(frame: win.contentView!.bounds, configuration: config)
        wv.navigationDelegate = self
        wv.autoresizingMask = [.width, .height]
        wv.setValue(false, forKey: "drawsBackground")
        win.contentView?.addSubview(wv)
        win.setFrame(screen.frame, display: true)
        win.orderFrontRegardless()

        if let url = URL(string: "terrarium://app/index.html?mode=wallpaper&cruise=1") {
            wv.load(URLRequest(url: url))
        }

        secondaryWindow = win
        secondaryWebView = wv
    }

    @objc private func toggleDualDisplaySync() {
        dualDisplayEnabled.toggle()
        if dualDisplayEnabled {
            evalJS("window.__TERRARIUM__?.flushSave()")
            DispatchQueue.main.asyncAfter(deadline: .now() + 0.15) { [weak self] in
                self?.setupSecondaryDisplayIfNeeded()
            }
        } else {
            teardownSecondaryWindow()
        }
        rebuildScreenMenu()
    }

    private func applyInteractiveMode(_ interactive: Bool) {
        isInteractive = interactive
        window.allowsInteraction = interactive
        window.ignoresMouseEvents = !interactive

        if interactive {
            modeMenuItem.title = "🖼️ 切回桌面壁纸 (Esc / ⌥⇧T)"
            window.level = .floating
            window.collectionBehavior = [.canJoinAllSpaces, .fullScreenAuxiliary]
            NSApp.activate(ignoringOtherApps: true)
            window.makeKeyAndOrderFront(nil)
            evalJS("window.__TERRARIUM__?.setMode('interactive')")
        } else {
            modeMenuItem.title = "✨ 进入互动模式 (⌥⇧T)"
            evalJS("window.__TERRARIUM__?.setMode('wallpaper')")
            window.hidesOnDeactivate = false
            window.level = NSWindow.Level(rawValue: Int(CGWindowLevelForKey(.desktopWindow)) + 1)
            window.collectionBehavior = [.canJoinAllSpaces, .stationary, .ignoresCycle]
            window.orderFrontRegardless()
            NSApp.deactivate()
        }
    }

    private func evalJS(_ script: String) {
        webView.evaluateJavaScript(script, completionHandler: nil)
        if script.contains("setBiome") || script.contains("setArchStyle") || script.contains("switchTribe") || script.contains("setTimeMode") {
            secondaryWebView?.evaluateJavaScript(script, completionHandler: nil)
        }
    }

    @objc private func toggleInteractiveMode() {
        applyInteractiveMode(!isInteractive)
    }

    @objc private func handleTogglePomodoro() {
        evalJS("window.__TERRARIUM__?.togglePomodoro()")
    }

    @objc private func handleToggleRealWeather() {
        syncRealWeather.toggle()
        weatherMenuItem.state = syncRealWeather ? .on : .off
        evalJS("window.__TERRARIUM__?.toggleRealWeather()")
    }

    @objc private func handleMiracle(_ sender: NSMenuItem) {
        guard let eventId = sender.representedObject as? String else { return }
        evalJS("window.__TERRARIUM__?.triggerEvent('\(eventId)')")
    }

    @objc private func handleSwitchTribe(_ sender: NSMenuItem) {
        guard let tribeId = sender.representedObject as? String else { return }
        activeTribeId = tribeId
        evalJS("window.__TERRARIUM__?.switchTribe('\(tribeId)')")
    }

    private func rebuildTribeMenu(_ tribes: [[String: Any]]) {
        tribeSubmenu.removeAllItems()
        for tr in tribes {
            guard let id = tr["id"] as? String,
                  let name = tr["name"] as? String else { continue }
            let emblem = (tr["emblem"] as? String) ?? "🌿"
            let era = (tr["era"] as? Int) ?? 1
            let item = NSMenuItem(
                title: "\(emblem) \(name)（时代 \(era)）",
                action: #selector(handleSwitchTribe(_:)),
                keyEquivalent: ""
            )
            item.target = self
            item.representedObject = id
            item.state = (id == activeTribeId) ? .on : .off
            tribeSubmenu.addItem(item)
        }
    }

    @objc private func handleSelectStyle(_ sender: NSMenuItem) {
        guard let id = sender.representedObject as? String else { return }
        currentStyle = id
        updateStyleChecks()
        evalJS("window.__TERRARIUM__?.setArchStyle('\(id)')")
    }

    @objc private func handleSelectBiome(_ sender: NSMenuItem) {
        guard let id = sender.representedObject as? String else { return }
        currentBiome = id
        updateBiomeChecks()
        evalJS("window.__TERRARIUM__?.setBiome('\(id)')")
    }

    private func updateTimeModeChecks() {
        realtimeItem.state = (currentTimeMode == "realtime") ? .on : .off
        fixedTimeItem.state = (currentTimeMode == "fixed") ? .on : .off
        cycleItem.state = (currentTimeMode == "cycle") ? .on : .off
    }

    @objc private func handleSelectRealtime() {
        currentTimeMode = "realtime"
        updateTimeModeChecks()
        evalJS("window.__TERRARIUM__?.setTimeMode('realtime')")
    }

    @objc private func handleSelectFixedTime() {
        currentTimeMode = "fixed"
        updateTimeModeChecks()
        evalJS("window.__TERRARIUM__?.setTimeMode('fixed')")
    }

    @objc private func handleSelectPresetHour(_ sender: NSMenuItem) {
        guard let hour = sender.representedObject as? Double else { return }
        currentTimeMode = "fixed"
        updateTimeModeChecks()
        evalJS("window.__TERRARIUM__?.setTimeMode('fixed', \(hour))")
    }

    @objc private func handleSelectCycle() {
        currentTimeMode = "cycle"
        updateTimeModeChecks()
        evalJS("window.__TERRARIUM__?.setTimeMode('cycle')")
    }

    @objc private func toggleCruise() {
        wallpaperCruise.toggle()
        cruiseItem.state = wallpaperCruise ? .on : .off
        evalJS("window.__TERRARIUM__?.setWallpaperCruise(\(wallpaperCruise ? "true" : "false"))")
    }

    @objc private func toggleSound() {
        isMuted.toggle()
        soundItem.state = isMuted ? .off : .on
        evalJS("window.__TERRARIUM__?.setMuted(\(isMuted ? "true" : "false"))")
    }

    @objc private func toggleLaunchAtLogin() {
        let service = SMAppService.mainApp
        do {
            if service.status == .enabled {
                try service.unregister()
                launchAtLoginItem.state = .off
            } else {
                try service.register()
                launchAtLoginItem.state = .on
            }
        } catch {
            launchAtLoginItem.state = (service.status == .enabled) ? .on : .off
        }
    }

    @objc private func handleRevealSaveFile() {
        let dir = WorldDiskStore.directory
        NSWorkspace.shared.open(dir)
    }

    @objc private func handleResetWorld() {
        let alert = NSAlert()
        alert.messageText = "重塑全新微境世界？"
        alert.informativeText = "这会替换全部部落的进度与编年史。建议先在年鉴中导出全部部落。游客模式下无法重置。"
        alert.alertStyle = .warning
        alert.addButton(withTitle: "重塑世界")
        alert.addButton(withTitle: "取消")
        NSApp.activate(ignoringOtherApps: true)
        if alert.runModal() == .alertFirstButtonReturn {
            evalJS("window.__TERRARIUM__?.resetWorld()")
        }
    }

    private func pushSafeAreaInsets(for screen: NSScreen) {
        let safeTop = max(36, Int(screen.frame.maxY - screen.visibleFrame.maxY))
        let safeBottom = max(0, Int(screen.visibleFrame.minY - screen.frame.minY))
        evalJS("document.documentElement.style.setProperty('--safe-top', '\(safeTop)px'); document.documentElement.style.setProperty('--safe-bottom', '\(safeBottom)px');")
    }

    @objc private func handleSelectScreen(_ sender: NSMenuItem) {
        dualDisplayEnabled = false
        teardownSecondaryWindow()
        selectedScreenIndex = sender.tag
        rebuildScreenMenu()
        let screen = targetScreen()
        window.setFrame(screen.frame, display: true)
        pushSafeAreaInsets(for: screen)
    }

    @objc private func handleScreenParametersChanged() {
        if selectedScreenIndex >= NSScreen.screens.count {
            selectedScreenIndex = 0
        }
        if NSScreen.screens.count < 2 {
            dualDisplayEnabled = false
            teardownSecondaryWindow()
        } else if dualDisplayEnabled {
            setupSecondaryDisplayIfNeeded()
        }
        rebuildScreenMenu()
        let screen = targetScreen()
        window.setFrame(screen.frame, display: true)
        pushSafeAreaInsets(for: screen)
    }

    @objc private func handleQuit() {
        NSApp.terminate(nil)
    }

    func webView(_ webView: WKWebView, runOpenPanelWith parameters: WKOpenPanelParameters,
                 initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping ([URL]?) -> Void) {
        guard webView === self.webView, frame.isMainFrame else { completionHandler(nil); return }
        let panel = NSOpenPanel()
        panel.allowsMultipleSelection = false
        panel.canChooseDirectories = false
        panel.begin { result in completionHandler(result == .OK ? panel.urls : nil) }
    }

    private func exportFile(_ payload: String, name: String) {
        let panel = NSSavePanel()
        panel.nameFieldStringValue = name
        panel.begin { result in
            guard result == .OK, let url = panel.url else { return }
            do {
                guard url.deletingLastPathComponent().resolvingSymlinksInPath().path != WorldDiskStore.directory.resolvingSymlinksInPath().path else {
                    throw WorldDiskStore.Failure.changed
                }
                try Data(payload.utf8).write(to: url, options: .atomic)
            } catch { NSAlert(error: error).runModal() }
        }
    }

    private func updateBiomeChecks() {
        for (id, item) in biomeItems {
            item.state = (id == currentBiome) ? .on : .off
        }
    }

    private func updateStyleChecks() {
        for (id, item) in styleItems {
            item.state = (id == currentStyle) ? .on : .off
        }
    }

    func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage) {
        guard message.frameInfo.isMainFrame, message.webView === webView, let dict = message.body as? [String: Any],
              let action = dict["action"] as? String else { return }

        if action == "saveWorld", let payload = dict["payload"] as? String {
            guard !quitting else { return }
            do {
                try store.save(payload, checkpoint: dict["checkpoint"] as? Bool ?? false)
                lastSaveError = nil
            } catch {
                if lastSaveError != error.localizedDescription {
                    lastSaveError = error.localizedDescription
                    let alert = NSAlert(error: error)
                    alert.messageText = "存档写入失败，请在年鉴中导出全部部落"
                    alert.runModal()
                }
            }
        } else if action == "exportFile", let payload = dict["payload"] as? String, let name = dict["name"] as? String {
            exportFile(payload, name: name)
        } else if action == "exitInteractive" {
            applyInteractiveMode(false)
        } else if action == "stateSync" {
            if let summary = dict["summary"] as? String {
                summaryMenuItem.title = "🏘️ \(summary)"
            }
            if let biome = dict["biome"] as? String {
                currentBiome = biome
                updateBiomeChecks()
            }
            if let archStyle = dict["archStyle"] as? String {
                currentStyle = archStyle
                updateStyleChecks()
            }
            if let timeMode = dict["timeMode"] as? String {
                currentTimeMode = timeMode
                updateTimeModeChecks()
            }
            if let muted = dict["muted"] as? Bool {
                isMuted = muted
                soundItem.state = muted ? .off : .on
            }
            if let cruise = dict["wallpaperCruise"] as? Bool {
                wallpaperCruise = cruise
                cruiseItem.state = cruise ? .on : .off
            }
            if let weatherSync = dict["syncRealWeather"] as? Bool {
                syncRealWeather = weatherSync
                weatherMenuItem.state = weatherSync ? .on : .off
            }
            if let pom = dict["pomodoroLabel"] as? String {
                pomodoroMenuItem.title = pom
            }
            if let curTribe = dict["activeTribeId"] as? String {
                activeTribeId = curTribe
            }
            if let tribesArr = dict["tribes"] as? [[String: Any]], !tribesArr.isEmpty {
                rebuildTribeMenu(tribesArr)
            }
        }
    }
}

@main
struct TinyTerrarium {
    @MainActor static func main() {
        let app = NSApplication.shared
        let delegate = AppDelegate()
        app.delegate = delegate
        withExtendedLifetime(delegate) { app.run() }
    }
}
