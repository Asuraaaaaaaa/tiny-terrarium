import AppKit
import Carbon
import Foundation
import IOKit.ps
import ServiceManagement
import UniformTypeIdentifiers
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
    private var saves: WorldSaveQueue!
    private var pendingQuit: UUID?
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
    private var showingModalPanel = false
    private var selectedScreenIndex = 0
    private var selectedScreenNumber: NSNumber?
    private func screenNumber(_ screen: NSScreen) -> NSNumber? {
        screen.deviceDescription[NSDeviceDescriptionKey("NSScreenNumber")] as? NSNumber
    }
    private lazy var controls = TerrariumMenu(system: { [unowned self] in
        TerrariumMenu.System(interactive: self.isInteractive, dualDisplay: self.dualDisplayEnabled,
            launchAtLogin: SMAppService.mainApp.status == .enabled,
            screens: NSScreen.screens.map { $0.localizedName.isEmpty ? "显示器" : $0.localizedName },
            selectedScreen: self.selectedScreenIndex)
    }, perform: { [weak self] command in self?.perform(command) })

    func applicationDidFinishLaunching(_ notification: Notification) {
        sharedAppDelegate = self
        NSApp.setActivationPolicy(.accessory)
        let store: WorldDiskStore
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
        saves = WorldSaveQueue(store: store)
        saves.didWrite = { [weak self] checkpoint, error in
            guard let self else { return }
            if let error {
                guard self.lastSaveError != error.localizedDescription else { return }
                self.lastSaveError = error.localizedDescription
                if !self.quitting {
                    let alert = NSAlert(error: error)
                    alert.messageText = "存档写入失败，请在年鉴中导出全部部落"
                    alert.runModal()
                }
            } else {
                self.lastSaveError = nil
                if checkpoint && self.secondaryWebView != nil && !self.quitting {
                    self.setupSecondaryDisplayIfNeeded()
                }
            }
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
        let token = UUID()
        pendingQuit = token
        // Only the page response has a timeout. Once queued, the final write
        // and all earlier checkpoints must complete before answering AppKit.
        webView.evaluateJavaScript("window.__TERRARIUM__?.snapshotForQuit()") { [weak self] result, error in
            guard let self, self.pendingQuit == token else { return }
            self.pendingQuit = nil
            if let json = result as? String, error == nil { self.saves.submit(json) }
            self.saves.whenDrained {
                self.finishQuit(error?.localizedDescription ?? self.lastSaveError)
            }
        }
        DispatchQueue.main.asyncAfter(deadline: .now() + 5) { [weak self] in
            guard let self, self.pendingQuit == token else { return }
            self.pendingQuit = nil
            self.saves.whenDrained { self.finishQuit("页面未能及时返回存档。") }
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
        if isInteractive && !NSApp.isActive {
            NSApp.activate(ignoringOtherApps: true)
            window.makeKeyAndOrderFront(nil)
            return
        }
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
        wsCenter.addObserver(
            self,
            selector: #selector(handleAnotherAppActivated(_:)),
            name: NSWorkspace.didActivateApplicationNotification,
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
        selectedScreenNumber = screenNumber(screen)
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
        if let savedJson = saves.snapshot,
           let encodedData = try? JSONSerialization.data(withJSONObject: [savedJson], options: []),
           let encodedArr = String(data: encodedData, encoding: .utf8) {
            let scriptSource = "window.__INITIAL_WORLD_JSON__ = (\(encodedArr))[0];"
            let userScript = WKUserScript(source: scriptSource, injectionTime: .atDocumentStart, forMainFrameOnly: true)
            config.userContentController.addUserScript(userScript)
        }

        let wv = WKWebView(frame: window.contentView!.bounds, configuration: config)
        wv.navigationDelegate = self
        wv.uiDelegate = self
        wv.addGestureRecognizer(NSMagnificationGestureRecognizer(target: self, action: #selector(pinchSea(_:))))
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

    @objc private func pinchSea(_ gesture: NSMagnificationGestureRecognizer) {
        guard isInteractive, gesture.state == .began || gesture.state == .changed else { return }
        let point = gesture.location(in: webView)
        let y = webView.isFlipped ? point.y : webView.bounds.height - point.y
        let factor = max(0.1, 1 + gesture.magnification)
        gesture.magnification = 0
        send(.magnify, [factor, point.x, y])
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

        controls.menuNeedsUpdate(controls.root)
        statusItem.menu = controls.root
    }

    private func perform(_ command: TerrariumMenu.Command) {
        switch command {
        case let .web(action, args):
            if action == .openPanel && !isInteractive { applyInteractiveMode(true) }
            send(action, args)
        case .mode: applyInteractiveMode(!isInteractive)
        case .selectScreen(let index): selectScreen(index)
        case .dualDisplay: toggleDualDisplaySync()
        case .launchAtLogin: toggleLaunchAtLogin()
        case .revealSaves: NSWorkspace.shared.open(WorldDiskStore.directory)
        case .confirmReset: confirmReset()
        case .quit: NSApp.terminate(nil)
        }
    }

    // Imported tribe IDs are data. Only a known bridge method can be executable.
    private func send(_ action: TerrariumMenu.Web, _ args: [Any] = []) {
        guard let script = action.script(args) else { return }
        evalJS(script)
        if controls.visiting && action != .switchTribe { return }
        switch action {
        case .switchTribe, .setBiome, .setArchStyle, .setTimeMode, .setSeason, .setAutoSeason,
             .setWallpaperQuality, .setWallpaperFraming, .setLifePace, .setSeaStay:
            secondaryWebView?.evaluateJavaScript(script, completionHandler: nil)
        default: break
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
        if let savedJson = saves.snapshot,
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
            webView.evaluateJavaScript("window.__TERRARIUM__?.flushSave()") { [weak self] _, _ in
                self?.saves.whenDrained { [weak self] in self?.setupSecondaryDisplayIfNeeded() }
            }
        } else {
            teardownSecondaryWindow()
        }
    }

    func applicationDidResignActive(_ notification: Notification) {
        yieldInteractiveWindowIfNeeded()
    }

    @objc private func handleAnotherAppActivated(_ notification: Notification) {
        guard let app = notification.userInfo?[NSWorkspace.applicationUserInfoKey] as? NSRunningApplication,
              app.processIdentifier != ProcessInfo.processInfo.processIdentifier else { return }
        yieldInteractiveWindowIfNeeded()
    }

    private func yieldInteractiveWindowIfNeeded() {
        guard isInteractive, !showingModalPanel, let win = window else { return }
        win.orderBack(nil)
    }

    private func applyInteractiveMode(_ interactive: Bool) {
        isInteractive = interactive
        window.allowsInteraction = interactive
        window.ignoresMouseEvents = !interactive

        if interactive {
            window.hidesOnDeactivate = false
            window.level = .normal
            window.collectionBehavior = [.moveToActiveSpace]
            NSApp.activate(ignoringOtherApps: true)
            window.makeKeyAndOrderFront(nil)
            evalJS("window.__TERRARIUM__?.setMode('interactive')")
        } else {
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
    }

    private func toggleLaunchAtLogin() {
        let service = SMAppService.mainApp
        do {
            if service.status == .enabled { try service.unregister() }
            else { try service.register() }
        } catch {
            NSApp.activate(ignoringOtherApps: true)
            NSAlert(error: error).runModal()
        }
    }

    private func confirmReset() {
        let alert = NSAlert()
        alert.messageText = "重置全部部落？"
        alert.informativeText = "所有部落的居民、建筑、编年史和延时相册都将被替换。建议先导出全部部落，导出的备份不含相册。"
        alert.alertStyle = .warning
        alert.addButton(withTitle: "取消")
        alert.addButton(withTitle: "重置全部部落")
        NSApp.activate(ignoringOtherApps: true)
        if alert.runModal() == .alertSecondButtonReturn { send(.resetWorld) }
    }

    private func pushSafeAreaInsets(for screen: NSScreen) {
        let safeTop = max(36, Int(screen.frame.maxY - screen.visibleFrame.maxY))
        let safeBottom = max(0, Int(screen.visibleFrame.minY - screen.frame.minY))
        evalJS("window.dispatchEvent(new Event('resize')); document.documentElement.style.setProperty('--safe-top', '\(safeTop)px'); document.documentElement.style.setProperty('--safe-bottom', '\(safeBottom)px');")
    }

    private func selectScreen(_ index: Int) {
        guard NSScreen.screens.indices.contains(index) else { return }
        dualDisplayEnabled = false
        teardownSecondaryWindow()
        selectedScreenIndex = index
        let screen = targetScreen()
        selectedScreenNumber = screenNumber(screen)
        window.setFrame(screen.frame, display: true)
        pushSafeAreaInsets(for: screen)
    }

    @objc private func handleScreenParametersChanged() {
        // Screen order can change when the menu bar moves or a monitor reconnects.
        let screens = NSScreen.screens
        guard !screens.isEmpty else { return }
        if let number = selectedScreenNumber {
            selectedScreenIndex = screens.firstIndex { screenNumber($0) == number } ?? 0
        } else if !screens.indices.contains(selectedScreenIndex) {
            selectedScreenIndex = 0
        }
        selectedScreenNumber = screenNumber(screens[selectedScreenIndex])
        if screens.count < 2 {
            dualDisplayEnabled = false
            teardownSecondaryWindow()
        } else if dualDisplayEnabled {
            // Moving the existing window keeps its tour and decoded illustration cache.
            if let host = secondaryWindow, let page = secondaryWebView {
                host.setFrame(screens[selectedScreenIndex == 0 ? 1 : 0].frame, display: true)
                page.evaluateJavaScript("window.dispatchEvent(new Event('resize'))", completionHandler: nil)
            } else {
                setupSecondaryDisplayIfNeeded()
            }
        }
        let screen = targetScreen()
        window.setFrame(screen.frame, display: true)
        pushSafeAreaInsets(for: screen)
    }

    func webView(_ webView: WKWebView, runOpenPanelWith parameters: WKOpenPanelParameters,
                 initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping ([URL]?) -> Void) {
        guard webView === self.webView, frame.isMainFrame else { completionHandler(nil); return }
        NSApp.activate(ignoringOtherApps: true)
        let panel = NSOpenPanel()
        panel.title = "选择微境备份或漂流瓶文件"
        panel.allowsMultipleSelection = parameters.allowsMultipleSelection
        panel.canChooseDirectories = false
        panel.canChooseFiles = true
        panel.directoryURL = FileManager.default.urls(for: .desktopDirectory, in: .userDomainMask).first
        let finish: (NSApplication.ModalResponse) -> Void = { [weak self] result in
            self?.showingModalPanel = false
            completionHandler(result == .OK ? panel.urls : nil)
        }
        showingModalPanel = true
        if isInteractive, let hostWindow = window {
            panel.beginSheetModal(for: hostWindow, completionHandler: finish)
        } else {
            panel.level = .modalPanel
            panel.begin(completionHandler: finish)
        }
    }

    private func exportFile(_ payload: String, name: String, encoding: String? = nil) {
        let fileData: Data
        if encoding == "base64" {
            guard let decoded = Data(base64Encoded: payload, options: .ignoreUnknownCharacters), !decoded.isEmpty else {
                let alert = NSAlert()
                alert.messageText = "无法生成导出文件"
                alert.informativeText = "图片或视频数据编码异常，请重试。"
                alert.runModal()
                return
            }
            fileData = decoded
        } else {
            fileData = Data(payload.utf8)
        }

        let panel = NSSavePanel()
        panel.nameFieldStringValue = name
        panel.canCreateDirectories = true
        let ext = (name as NSString).pathExtension.lowercased()
        switch ext {
        case "png":
            panel.title = "保存高清壁纸照片"
            panel.allowedContentTypes = [.png]
            panel.directoryURL = FileManager.default.urls(for: .desktopDirectory, in: .userDomainMask).first
        case "jpg", "jpeg":
            panel.title = "保存微境海报"
            panel.allowedContentTypes = [.jpeg]
            panel.directoryURL = FileManager.default.urls(for: .desktopDirectory, in: .userDomainMask).first
        case "webm", "mp4":
            panel.title = "导出微境视频"
            if let videoType = UTType(filenameExtension: ext) {
                panel.allowedContentTypes = [videoType]
            }
            panel.directoryURL = FileManager.default.urls(for: .desktopDirectory, in: .userDomainMask).first
        default:
            break
        }

        let handleSave: (NSApplication.ModalResponse) -> Void = { [weak self] result in
            self?.showingModalPanel = false
            guard result == .OK, let url = panel.url else { return }
            do {
                guard url.deletingLastPathComponent().resolvingSymlinksInPath().path != WorldDiskStore.directory.resolvingSymlinksInPath().path else {
                    throw WorldDiskStore.Failure.changed
                }
                try fileData.write(to: url, options: .atomic)
            } catch { NSAlert(error: error).runModal() }
        }
        showingModalPanel = true
        if isInteractive, let hostWindow = window {
            panel.beginSheetModal(for: hostWindow, completionHandler: handleSave)
        } else {
            panel.level = .modalPanel
            panel.begin(completionHandler: handleSave)
        }
    }

    func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage) {
        guard message.frameInfo.isMainFrame, message.webView === webView, let dict = message.body as? [String: Any],
              let action = dict["action"] as? String else { return }

        if action == "saveWorld", let payload = dict["payload"] as? String {
            guard !quitting else { return }
            saves.submit(payload, checkpoint: dict["checkpoint"] as? Bool ?? false)
        } else if action == "exportFile", let payload = dict["payload"] as? String, let name = dict["name"] as? String {
            NSApp.activate(ignoringOtherApps: true)
            exportFile(payload, name: name, encoding: dict["encoding"] as? String)
        } else if action == "exitInteractive" {
            applyInteractiveMode(false)
        } else if action == "stateSync" {
            if let data = try? JSONSerialization.data(withJSONObject: dict),
               let status = try? JSONDecoder().decode(MenuSnapshot.self, from: data) {
                if let secondaryWebView, !status.guest, !status.protectedSave,
                   controls.populationCap != status.populationCap,
                   let script = TerrariumMenu.Web.setPopulationCap.script([status.activeTribeId, status.populationCap]) {
                    secondaryWebView.evaluateJavaScript(script, completionHandler: nil)
                }
                controls.update(status)
            }
        }
    }
}

#if !TERRARIUM_MENU_TEST
@main
struct TinyTerrarium {
    @MainActor static func main() {
        let app = NSApplication.shared
        let delegate = AppDelegate()
        app.delegate = delegate
        withExtendedLifetime(delegate) { app.run() }
    }
}
#endif
