// Run against a local dist/ with ephemeral WebKit storage. No real AppDelegate,
// global shortcuts, login items, save directory, file panels or live weather.
import AppKit
import WebKit

final class MenuTestPanel: NSPanel {
    override var canBecomeKey: Bool { false }
    override var canBecomeMain: Bool { false }
    // Keep page scheduling active behind the desktop without moving the panel above it.
    override var occlusionState: NSWindow.OcclusionState { .visible }
}

private func check(_ condition: Bool, _ message: String) {
    if !condition { print("FAIL · " + message); exit(1) }
}

@MainActor
private final class MenuProbe: NSObject, WKScriptMessageHandler {
    var state: MenuSnapshot?
    var lastScript: String?
    var exported: String?
    var saves = 0
    var beforeCheckpoint: String?
    var lastSave: String?
    lazy var controls = TerrariumMenu(system: {
        .init(interactive: false, dualDisplay: false, launchAtLogin: false,
              screens: ["内建显示器", "外接显示器"], selectedScreen: 0)
    }, perform: { [weak self] command in
        if case let .web(method, args) = command { self?.lastScript = method.script(args) }
    })

    func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage) {
        guard let dict = message.body as? [String: Any] else { return }
        switch dict["action"] as? String {
        case "stateSync":
            do {
                let data = try JSONSerialization.data(withJSONObject: dict)
                let status = try JSONDecoder().decode(MenuSnapshot.self, from: data)
                controls.update(status)
                state = status
            } catch { check(false, "MenuSnapshot: \(error)") }
        case "saveWorld":
            if dict["checkpoint"] as? Bool == true { beforeCheckpoint = lastSave }
            lastSave = dict["payload"] as? String
            saves += 1
        case "exportFile": exported = dict["payload"] as? String
        default: break
        }
    }

    func row(_ parts: [String], click: Bool = false) -> NSMenuItem {
        var menu = controls.root
        controls.menuNeedsUpdate(menu)
        for (i, prefix) in parts.enumerated() {
            guard let index = menu.items.firstIndex(where: { $0.title.hasPrefix(prefix) }) else {
                print("Missing \(prefix) in \(menu.items.map(\.title))"); exit(1)
            }
            let item = menu.items[index]
            if i + 1 == parts.count {
                if click {
                    check(item.isEnabled, "Disabled command: \(parts)")
                    lastScript = nil
                    menu.performActionForItem(at: index)
                }
                return item
            }
            menu = item.submenu!
        }
        fatalError("Empty menu path")
    }

    func run(_ root: URL) async throws {
        let config = WKWebViewConfiguration()
        config.websiteDataStore = .nonPersistent()
        config.setURLSchemeHandler(TerrariumSchemeHandler(webRootURL: root), forURLScheme: "terrarium")
        config.userContentController.add(self, name: "terrarium")
        config.userContentController.addUserScript(WKUserScript(source: """
            window.__DISK_STORE__ = 'primary';
            window.AudioContext = window.webkitAudioContext = undefined;
            """,
            injectionTime: .atDocumentStart, forMainFrameOnly: true))
        let web = WKWebView(frame: NSRect(x: 0, y: 0, width: 1280, height: 800), configuration: config)
        let rect = web.frame
        let panel = MenuTestPanel(contentRect: rect, styleMask: [.borderless, .nonactivatingPanel], backing: .buffered, defer: false)
        panel.ignoresMouseEvents = true
        panel.hasShadow = false
        panel.hidesOnDeactivate = false
        panel.collectionBehavior = [.stationary, .ignoresCycle, .transient]
        panel.level = NSWindow.Level(rawValue: Int(CGWindowLevelForKey(.desktopWindow)) - 1)
        panel.contentView = web
        panel.setFrame(rect, display: true)
        panel.orderBack(nil)
        defer { panel.orderOut(nil) }
        web.load(URLRequest(url: URL(string: "terrarium://app/index.html?mode=wallpaper")!))

        func wait(_ what: String, until done: () async throws -> Bool) async throws {
            for _ in 0..<120 {
                if try await done() { return }
                try await Task.sleep(nanoseconds: 50_000_000)
            }
            check(false, "Timeout: " + what)
        }
        func js(_ code: String) async throws {
            _ = try await web.evaluateJavaScript(code)
        }
        func click(_ parts: String...) async throws {
            _ = row(parts, click: true)
            check(lastScript != nil, "No script for \(parts)")
            try await js(lastScript!)
        }
        try await wait("Startup") { self.state != nil }
        try await js("""
            if (document.querySelector('.work-dock') ||
                [...document.styleSheets].some(s => s.href?.includes('/Workshop-'))) {
                throw Error('Workshop loaded on wallpaper startup')
            }
            """)
        let first = state!.tribes[0], second = state!.tribes[1]
        check(row(["性能与节能", "均衡"]).title.contains("15 / 30 FPS"), "AC fixed / moving target")
        check(row(["性能与节能", "细腻"]).title.contains("30 / 30 FPS"), "High detail target")
        check(row(["进入互动模式"]).keyEquivalent == "t", "Mode shortcut")
        check(row(["镜头与展示", "选择显示器", "双屏联动"]).isEnabled, "Dual display")
        check(row(["存档与备份", "重置全部"]).isEnabled, "Owner reset")
        check(!controls.root.items.contains { $0.title.contains("重置") }, "Reset on root menu")
        print("Root ·", controls.root.items.map(\.title).filter { !$0.isEmpty }.joined(separator: " / "))
        for item in controls.root.items where !item.isSeparatorItem {
            check(item.image != nil, "Missing symbol for \(item.title)")
        }
        let options = row(["快捷神迹"]).submenu!.items
        check(options.count == 5 && options.allSatisfy { $0.isEnabled && $0.image != nil }, "Miracle actions")
        check(options.allSatisfy { $0.toolTip?.isEmpty == false }, "Miracle tips")
        let festival = state!.miracles[0].title
        for option in state!.miracles {
            let before = saves
            try await click("快捷神迹", option.title)
            try await wait(option.title) { self.saves > before }
            if option.id == "rain" {
                try await wait("Weather changed") { self.state!.miracles[2].title != option.title }
                try await click("快捷神迹", "云开初霁")
                try await wait("Clear skies") { self.state!.miracles[2].title == option.title }
            }
        }
        print("OK ·", options.map(\.title).joined(separator: " / "))
        try await click("声音设置", "环境音与提示音")
        try await wait("Sound on") { self.state?.muted == false }
        check(row(["声音设置", "环境音与提示音"]).state == .on, "Sound checkmark")
        try await click("声音设置", "环境音与提示音")
        try await wait("Sound off") { self.state?.muted == true }
        try await click("性能与节能", "极省")
        try await click("世界管理", "居民成长速度", "长伴")
        try await click("视觉与环境", "季节", "自动轮换")
        try await click("视觉与环境", "季节", "寒冬")
        try await click("视觉与环境", "建筑风格", "北欧")
        try await click("视觉与环境", "生态群系", "雪域")
        try await click("视觉与环境", "昼夜光影", "晚霞")
        try await click("镜头与展示", "自动航拍")
        try await wait("Settings") {
            guard let s = self.state else { return false }
            return s.wallpaperQuality == "quiet" && s.lifePace == "long" && !s.autoSeason && s.season == "winter"
                && s.biome == "alpine" && s.archStyle == "nordic" && s.timeMode == "fixed" && s.wallpaperCruise
        }
        check(row(["性能与节能 · 极省", "极省"]).state == .on, "Quality checkmark")
        check(row(["快捷神迹", "瑞雪临村"]).image != nil, "Winter action")
        try await js("window.__TERRARIUM__.setMode('interactive')")
        try await wait("Toolbar") {
            try await web.evaluateJavaScript("!!document.querySelector('.top-controls-pill')") as? Bool == true
        }
        func expectJS(_ what: String, _ code: String) async throws {
            try await wait(what) { try await web.evaluateJavaScript(code) as? Bool == true }
        }
        try await expectJS("Workshop mounted", "document.querySelectorAll('.work-dock button').length === 6")
        try await js("""
            window.workClick = name => {
                const b = [...document.querySelectorAll('.workshop button')].find(b => b.textContent.trim().startsWith(name));
                if (!b || b.disabled) throw Error(name);
                b.click();
            };
            window.workWorld = () => {
                const root = JSON.parse(window.__TERRARIUM__.snapshotForQuit());
                return JSON.parse(root.tribes.find(t => t.id === root.activeTribeId).worldJson);
            };
            void 0
            """)
        for name in ["万物观察", "自然造景", "文明建设", "生命陪伴", "神迹降临", "时光留影"] {
            try await js("workClick('\(name)')")
            try await expectJS(name, "document.querySelector('.work-sheet header strong')?.textContent === '\(name)'")
            if name == "万物观察" {
                try await js("""
                    window.pickerKey = key => document.querySelector('.picker-search input')
                        .dispatchEvent(new KeyboardEvent('keydown', {key, bubbles:true, cancelable:true}));
                    document.querySelector('.picker-trigger').click()
                    """)
                try await expectJS("Resident portraits", """
                    document.querySelectorAll('.picker-list .resident-portrait').length === workWorld().villagers.length
                    """)
                try await js("pickerKey('ArrowDown')")
                try await expectJS("Highlight next resident", """
                    document.querySelector('.picker-list [data-active=true]')?.getAttribute('aria-selected') === 'false'
                    """)
                try await js("pickerKey('Enter')")
                try await expectJS("Choose resident and dismiss", """
                    !document.querySelector('.picker-popover') &&
                    document.querySelector('.picker-trigger .picker-name').textContent === workWorld().villagers[1].name
                    """)
                try await js("document.querySelector('.picker-trigger').click()")
                try await expectJS("Reopen picker", "!!document.querySelector('.picker-search input')")
                try await js("""
                    (() => {
                        const input = document.querySelector('.picker-search input');
                        const name = workWorld().villagers[0].name;
                        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input,name);
                        input.dispatchEvent(new Event('input',{bubbles:true}));
                    })()
                    """)
                try await expectJS("Filter resident list", """
                    document.querySelectorAll('.picker-list [role=option]').length === 1 &&
                    document.querySelector('.picker-list .picker-name').textContent === workWorld().villagers[0].name
                    """)
                try await js("pickerKey('Escape')")
                try await expectJS("Escape leaves the workshop and selection intact", """
                    !document.querySelector('.picker-popover') &&
                    document.querySelector('.picker-trigger .picker-name')?.textContent === workWorld().villagers[1].name
                    """)
                print("OK · resident portraits, keyboard navigation, search and cancel")
            }
        }
        try await js("workClick('延时影集')")
        try await expectJS("Current tribe album", """
            document.querySelector('.timelapse-modal .panel-title')?.textContent.includes(workWorld().tribeName)
            && !!document.querySelector('.timelapse-modal .icon-btn.active:not(:disabled)')
            """)
        try await js("document.querySelector('.timelapse-modal .icon-btn.active').click()")
        try await expectJS("Local photo", """
            document.querySelector('.timelapse-img')?.naturalWidth === 512 &&
            document.querySelector('.timelapse-caption')?.textContent.includes('手动留影')
            """)
        try await js("document.querySelector('[aria-label=清空本部落相册]').click()")
        try await expectJS("Confirm before clearing", "!!document.querySelector('.timelapse-img')")
        try await js("document.querySelector('[aria-label=关闭延时影集]').click()")
        try await expectJS("Back to workshop", "!!document.querySelector('.work-dock')")
        try await js("if (!document.querySelector('.work-sheet[aria-label=时光留影]')) workClick('时光留影')")
        try await expectJS("Viewpoints available", "!!document.querySelector('.work-sheet[aria-label=时光留影]')")
        print("OK · active album, manual capture and clear confirmation")
        try await js("workClick('存机位 1')")
        try await expectJS("Save viewpoint", "!!workWorld().viewpoints?.[0]?.zoom")
        try await js("workClick('自然造景')")
        try await expectJS("Brush selection", "!!document.querySelector('.seed-grid')")
        try await js("workClick('五格')")
        try await js("workClick('樱花')")
        try await expectJS("Brush active", "!!document.querySelector('.work-active')")
        try await js("""
            (() => {
                const canvas = document.querySelector('canvas.terrarium-canvas');
                // Synthetic WebKit events have no native pointer to capture.
                canvas.setPointerCapture = () => {};
                try {
                    for (const [type,x] of [['down',410],['move',620],['up',850]]) {
                        canvas.dispatchEvent(new PointerEvent('pointer'+type, {
                            pointerId:1, isPrimary:true, bubbles:true, button:0, clientX:x, clientY:420
                        }));
                    }
                } finally { delete canvas.setPointerCapture; }
            })()
            """)
        try await expectJS("Drag garden", "workWorld().tiles.filter(t=>t.garden==='cherry').length > 1")
        try await js("workClick('撤销')")
        try await expectJS("Undo drag", "!workWorld().tiles.some(t=>t.garden)")
        try await js("workClick('完成')")
        try await js("Array.from(document.querySelectorAll('.top-controls-pill button')).find(b => b.textContent.includes('景致')).click()")
        try await wait("Studio") {
            try await web.evaluateJavaScript("!!document.querySelector('.studio-popover')") as? Bool == true
        }
        try await js("Array.from(document.querySelectorAll('.studio-popover button')).find(b => b.textContent.trim() === '节能').click()")
        try await wait("Toolbar to menu") { self.state?.wallpaperQuality == "economy" }
        check(row(["性能与节能 · 节能", "节能"]).state == .on, "Toolbar checkmark")
        try await click("性能与节能", "极省")
        try await wait("Menu to toolbar") {
            try await web.evaluateJavaScript("""
                Array.from(document.querySelectorAll('.studio-popover button[aria-pressed=true]'))
                    .some(b => b.textContent.trim() === '极省')
                """) as? Bool == true
        }
        try await click("镜头与展示", "单岛全景")
        try await expectJS("Whole island framing", """
            workWorld().wallpaperFraming === 'fit' &&
              [...document.querySelectorAll('.studio-popover button[aria-pressed=true]')]
                .some(b => b.textContent.trim() === '单岛全景')
            """)
        try await js("[...document.querySelectorAll('.studio-popover button')].find(b => b.textContent.trim() === '固定比例').click()")
        try await wait("Fixed framing") { self.state?.wallpaperFraming == "overview" }
        check(row(["镜头与展示", "固定比例"]).state == .on, "Fixed framing checkmark")
        try await js("window.__TERRARIUM__.setMode('wallpaper')")
        try await expectJS("Workshop released", "!document.querySelector('.workshop, .picker-popover, .finish-clip, .top-controls-pill')")
        print("OK · six workshop sections, viewpoint, garden stroke, undo and wallpaper teardown")
        print("OK · symbols, sound toggle and two-way toolbar sync")
        try await click("镜头与展示", "群岛全景")
        try await wait("Sea wallpaper") { self.state?.wallpaperFraming == "sea" }
        try await expectJS("No overlays on desktop", """
            !document.querySelector('.sea-hud,.work-dock') &&
                JSON.parse(window.__TERRARIUM__.snapshotForQuit()).seaView.zoom === 1
            """)
        try await js("window.__TERRARIUM__.setMode('interactive')")
        try await expectJS("Five island labels", """
            document.querySelectorAll('.sea-label').length === 5 && !document.querySelector('.work-dock')
            """)
        try await js("""
            document.querySelectorAll('.sea-label')[1].click();
            window.seaCanvas = document.querySelector('.terrarium-canvas');
            seaCanvas.dispatchEvent(new WheelEvent('wheel', {bubbles:true, clientX:465, clientY:315, deltaY:-100}));
            void 0
            """)
        try await expectJS("Selecting does not switch tribe", """
            document.querySelectorAll('.sea-label')[1].getAttribute('aria-pressed') === 'true' &&
            workWorld().tribeId === 'tribe_qinglan'
            """)
        try await js("[...document.querySelectorAll('.sea-actions button')].find(b=>b.textContent==='设为壁纸').click()")
        try await expectJS("Sea zoom persists separately", """
            !document.querySelector('.sea-hud') &&
              JSON.parse(window.__TERRARIUM__.snapshotForQuit()).seaView.zoom > 1
            """)
        try await click("镜头与展示", "城镇近景", second.name)
        try await wait("Town without landing") {
            self.state?.activeTribeId == first.id && self.state?.seaFocus?.id == second.id && self.state?.seaFocus?.kind == "town"
        }
        try await js("window.__TERRARIUM__.setMode('interactive')")
        try await expectJS("Town HUD", """
            document.querySelector('.sea-presets button[aria-pressed=true]')?.textContent === '城镇近景'
            """)
        try await js("""
            window.seaButton = text => [...document.querySelectorAll('.sea-hud button')].find(b=>b.textContent===text).click();
            window.seaSave = () => JSON.parse(window.__TERRARIUM__.snapshotForQuit());
            seaButton('机位')
            """)
        try await expectJS("Shelf opened", "!!document.querySelector('.sea-shelf form')")
        try await js("seaButton('收藏当前')")
        try await wait("Bookmark reaches menu") { self.state?.seaBookmarks.count == 1 }
        let savedShot = state!.seaBookmarks[0]
        try await js("window.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape'}))")
        try await expectJS("Escape dismisses shelf first", """
            !!document.querySelector('.sea-hud') && !document.querySelector('.sea-shelf')
            """)
        try await js("document.querySelector('[aria-label=下一座岛]').click()")
        try await expectJS("Hop without pinning", """
            document.querySelectorAll('.sea-label')[2].getAttribute('aria-pressed') === 'true' &&
            seaSave().seaView.focus.id === seaSave().tribes[1].id && workWorld().tribeId === seaSave().tribes[0].id
            """)
        try await js("window.__TERRARIUM__.setMode('wallpaper')")
        try await click("镜头与展示", "单岛特写", first.name)
        try await wait("Single island") { self.state?.seaFocus?.kind == "island" }
        try await click("镜头与展示", "收藏机位", savedShot.name)
        try await wait("Pinned bookmark") { self.state?.seaBookmarks.first?.checked == true }
        try await expectJS("Bookmark contents", """
            seaSave().seaView.zoom === seaSave().seaBookmarks[0].shot.zoom && !document.querySelector('.sea-hud')
            """)
        try await click("镜头与展示", "每岛停留", "60 秒")
        try await wait("Stay duration") { self.state?.seaStay == 60 }
        try await click("镜头与展示", "群岛巡游")
        try await wait("Cruise from bookmark") { self.state?.wallpaperCruise == true }
        try await expectJS("Crossing from selected island", "seaSave().seaView.leg?.id === seaSave().tribes[1].id")
        try await click("镜头与展示", "群岛巡游")
        try await wait("Paused camera, live simulation") { self.state?.seaPaused == true && self.state?.paused == false }
        try await js("window.savedPhase=seaSave().seaView.leg.phase; void 0")
        try await Task.sleep(nanoseconds: 200_000_000)
        try await expectJS("Frozen camera", "seaSave().seaView.leg.phase === savedPhase")
        try await click("镜头与展示", "群岛巡游")
        try await expectJS("Journey resumes", "seaSave().seaView.leg.phase > savedPhase")
        try await js("window.__TERRARIUM__.setMode('interactive')")
        try await expectJS("Tour in interactive mode", "!!document.querySelector('.sea-actions')")
        try await js("window.__TERRARIUM__.magnify(1.3,640,400)")
        try await expectJS("Pinch interrupts preview, not pinned tour", """
            document.querySelector('.sea-touring button').getAttribute('aria-pressed') === 'false' && seaSave().seaView.cruise
            """)
        try await js("seaButton('机位')")
        try await expectJS("Saved entry", "!!document.querySelector('.sea-shot')")
        try await js("document.querySelector('.sea-shot button[aria-label]').click()")
        try await expectJS("Confirm removal", "!!document.querySelector('.sea-remove')")
        try await js("document.querySelector('.sea-remove').click()")
        try await wait("Bookmark removed") { self.state?.seaBookmarks.isEmpty == true }
        try await js("window.__TERRARIUM__.setMode('wallpaper')")
        try await expectJS("Removing a bookmark keeps the pinned journey", """
            !document.querySelector('.sea-hud') && seaSave().seaView.cruise && seaSave().seaBookmarks.length === 0
            """)
        print("OK · previews, shelf, shortcuts, menu, pinch bridge and independent tour pause/resume")
        try await click("镜头与展示", "群岛全景")
        try await click("镜头与展示", "群岛巡游")
        try await wait("Cruise") { self.state?.wallpaperFraming == "sea" && self.state?.wallpaperCruise == true }
        try await js("window.__TERRARIUM__.setMode('interactive')")
        try await expectJS("Re-enter chart", "!!document.querySelector('.sea-hud')")
        try await js("""
            document.querySelectorAll('.sea-label')[1].dispatchEvent(new MouseEvent('dblclick', {bubbles:true}));
            void 0
            """)
        try await wait("Land on second island") { self.state?.activeTribeId == second.id }
        try await expectJS("Local tools on landing", """
            document.querySelectorAll('.work-dock button').length === 6 && !document.querySelector('.sea-hud')
            """)
        try await js("window.__TERRARIUM__.setMode('wallpaper')")
        try await click("镜头与展示", "单岛全景")
        try await click("世界管理", "切换部落", first.name)
        try await wait("Original island") { self.state?.activeTribeId == first.id && self.state?.wallpaperFraming != "sea" }
        try await expectJS("Local camera restored", "!JSON.parse(window.__TERRARIUM__.snapshotForQuit()).seaView")
        print("OK · archipelago, inspection, pinned framing, cruise, landing and local workshop")
        try await js("window.__TERRARIUM__.setRuntimeState(false,false,true)")
        try await wait("Battery") { self.state?.qualities.map(\.idle) == [15, 10, 3, 1] }
        check(row(["性能与节能", "均衡"]).title.contains("10 / 15 FPS"), "Battery targets")
        try await js("window.__TERRARIUM__.setRuntimeState(false,true,true)")
        try await wait("Power") { self.state?.qualities.map(\.idle) == [3, 3, 3, 1] }
        check(state?.qualities.map(\.moving) == [6, 6, 6, 6], "Low power motion targets")
        check(row(["世界管理", "部落规模", "大城"]).state == .on, "Default settlement size")
        try await click("镜头与展示", "固定比例")
        try await js("window.__TERRARIUM__.setMode('interactive')")
        try await expectJS("Local workshop", "document.querySelectorAll('.work-dock button').length === 6")
        try await js("workClick('时光留影')")
        try await expectJS("Camera controls", "!!document.querySelector('.viewpoint')")
        try await js("""
            document.querySelector('.terrarium-canvas').dispatchEvent(new WheelEvent('wheel',
                {bubbles:true, clientX:465, clientY:315, deltaY:-100}));
            workClick('存机位 2')
            """)
        try await click("世界管理", "部落规模", "小村")
        try await wait("Compact village") { self.state?.populationCap == 30 }
        try await expectJS("Saved cap", "workWorld().populationCap === 30 && !document.querySelector('.modal-backdrop')")
        try await js("workClick('存机位 3')")
        try await expectJS("Population cap preserves manual zoom and pan", """
            !!workWorld().viewpoints?.[1]?.zoom &&
              JSON.stringify(workWorld().viewpoints[1]) === JSON.stringify(workWorld().viewpoints[2])
            """)
        try await js("window.__TERRARIUM__.setMode('wallpaper')")
        print("OK · fixed scale, whole-island fit and manual framing across cap changes")
        try await click("世界管理", "切换部落", second.name)
        try await wait("Second tribe") { self.state?.activeTribeId == second.id && self.state?.lifePace == "steady" }
        check(state?.populationCap == 72, "Independent cap")
        check(state!.miracles[0].title != festival, "Tribe festival")
        try await click("世界管理", "切换部落", first.name)
        try await wait("Return to first") { self.state?.activeTribeId == first.id && self.state?.lifePace == "long" }
        check(row(["世界管理", "部落规模", "小村"]).state == .on, "Restored village size")
        check(row(["性能与节能", "极省"]).state == .on && state?.season == "winter", "Tribe preferences")
        try await click("开始 25")
        try await wait("Start timer") { (self.state?.focusSeconds ?? 0) > 0 }
        try await js("""
            window.__TERRARIUM__.setRuntimeState(true,true,true);
            window.realNow = Date.now;
            Date.now = () => window.realNow() + 60000; void 0;
            """)
        try await click("世界管理", "暂停世界")
        try await wait("Paused") { self.state?.paused == true }
        let frozen = state!.focusSeconds
        check((1430...1441).contains(frozen), "Hidden focus elapsed: \(frozen)")
        try await js("Date.now = () => window.realNow() + 360000; void 0")
        try await click("世界管理", "继续世界")
        try await wait("Resumed") { self.state?.paused == false }
        check(abs(state!.focusSeconds - frozen) < 2, "Pause counted towards focus")
        try await js("window.__TERRARIUM__.setRuntimeState(false,true,true); Date.now = window.realNow; void 0")
        try await click("结束本轮")
        try await wait("End timer") { self.state?.focusSeconds == 0 }
        print("OK · settings, power limits, tribe switch, checkmarks, focus")
        try await click("世界管理", "部落风云")
        try await expectJS("Crisis panel", "document.querySelector('.crisis-panel')?.innerText.includes('自然演化')")
        for (index, mode) in ["peaceful", "harsh", "natural"].enumerated() {
            let button = [0, 2, 1][index]
            try await js("document.querySelectorAll('.crisis-modes button')[\(button)].click()")
            try await expectJS("Crisis mode " + mode, """
                workWorld().crisis.mode === '\(mode)' &&
                document.querySelectorAll('.crisis-modes button')[\(button)].getAttribute('aria-pressed') === 'true'
                """)
        }
        print("OK · crisis modes, active tribe snapshot")
        for (path, text) in [(["世界管理", "住户"], "住户与家谱"), (["世界管理", "文明发展"], "演进趋势"),
                             (["世界管理", "大世界"], "部落互市"), (["声音设置", "打开混音台"], "自然环境声景"),
                             (["存档与备份", "恢复备份"], "恢复完整备份")] {
            try await click(path[0], path[1])
            try await wait(text) {
                let result = try await web.evaluateJavaScript("""
                    document.querySelectorAll('.almanac-modal, .worldmap-modal, .sound-mixer-card').length === 1
                      && document.body.innerText.includes('\(text)')
                    """)
                return result as? Bool == true
            }
        }
        try await click("世界管理", "部落规模", "自定义人数")
        try await expectJS("Town prosperity", "document.querySelector('.civic-score')?.innerText.includes('繁荣度')")
        try await js("""
            window.enterCap = value => {
              const el = document.querySelector('.tribe-size input');
              Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, value);
              el.dispatchEvent(new Event('input', { bubbles:true }));
            };
            enterCap('73')
            """)
        try await expectJS("Reject oversized cap", "document.querySelector('.tribe-size form button').disabled && workWorld().populationCap === 30")
        try await js("enterCap('36')")
        try await expectJS("Custom cap preview", "document.querySelector('.tribe-size').innerText.includes('应用后最多开拓至 52')")
        try await js("document.querySelector('.tribe-size form button').click()")
        try await wait("Saved custom cap") { self.state?.populationCap == 36 }
        check(row(["世界管理", "部落规模", "自定义人数"]).state == .on, "Custom checkmark")
        try await js("document.querySelectorAll('.size-presets button')[3].click()")
        try await wait("Return to full size") { self.state?.populationCap == 72 }
        print("OK · per-tribe cap, native presets, custom value, bounds and reset")
        try await js("document.querySelectorAll('.civic-tabs button')[1].click()")
        try await expectJS("Projects", "document.querySelectorAll('.civic-work').length === 3")
        try await js("document.querySelectorAll('.civic-tabs button')[2].click()")
        try await expectJS("Memories", "document.querySelector('.civic-body')?.innerText.includes('岁月留痕')")
        try await click("世界管理", "大世界")
        try await expectJS("Diplomacy", "!!document.querySelector('.route-trust')")
        try await js("document.querySelector('.route-move input').click()")
        try await expectJS("Stay local saved", "workWorld().society.stayLocal && !document.querySelector('.route-move input').checked")
        try await js("document.querySelector('.route-move input').click()")
        try await expectJS("Resume departures", "workWorld().society.stayLocal === false")
        print("OK · prosperity, works, memories and saved migration preference")
        try await click("存档与备份", "导出全部")
        try await wait("Backup") { self.exported != nil }
        let realm = try JSONSerialization.jsonObject(with: Data(exported!.utf8)) as! [String: Any]
        let tribes = realm["tribes"] as! [[String: Any]]
        check(tribes.count == 5 && saves > 0, "Exported realm")
        print("OK · panel switching and full backup")
        try await expectJS("Five protected founding tribes", """
            document.querySelectorAll('.atlas-tribe-card').length === 5 && !document.querySelector('.atlas-remove')
            """)
        try await js("[...document.querySelectorAll('.worldmap-modal button')].find(b => b.textContent.includes('探索新部落')).click()")
        try await wait("Discovery") { self.state?.tribes.count == 6 && self.state?.activeTribeId != first.id }
        let discovery = state!.activeTribeId
        try await click("世界管理", "大世界")
        try await expectJS("Only the discovery can be deleted", """
            document.querySelectorAll('.atlas-remove').length === 1 && !!document.querySelector('.atlas-tribe-card.active .atlas-remove')
            """)
        try await js("document.querySelector('.atlas-remove').click()")
        try await expectJS("Active removal names the village and destination; cancel gets focus", """
            document.activeElement.innerText === '取消' &&
            document.querySelector('.remove-tribe-dialog[open]')?.innerText.includes(workWorld().tribeName) &&
            document.querySelector('.remove-tribe-dialog').innerText.includes('自动切换到青岚河谷')
            """)
        try await js("document.activeElement.click()")
        try await expectJS("Cancel preserves the atlas", """
            !document.querySelector('.remove-tribe-dialog') && document.querySelectorAll('.atlas-tribe-card').length === 6
            """)
        check(state?.activeTribeId == discovery && beforeCheckpoint == nil, "Cancellation changed the settlement")
        try await js("document.querySelector('.atlas-remove').click()")
        try await expectJS("Reopened confirmation", "!!document.querySelector('.remove-tribe-dialog[open]')")
        try await js("document.querySelector('.confirm-remove').click()")
        try await wait("Return to original owner") {
            self.state?.activeTribeId == first.id && self.state?.tribes.count == 5 && self.state?.lifePace == "long"
                && self.beforeCheckpoint != nil
        }
        let previous = try JSONSerialization.jsonObject(with: Data(beforeCheckpoint!.utf8)) as! [String: Any]
        check(previous["activeTribeId"] as? String == discovery && (previous["tribes"] as? [Any])?.count == 6,
              "Checkpoint needs the full pre-deletion world")
        try await expectJS("Deleted village absent from quit snapshot", """
            JSON.parse(window.__TERRARIUM__.snapshotForQuit()).tribes.length === 5 && !document.querySelector('.atlas-remove')
            """)
        print("OK · protected founders, discovery, cancel, deletion, checkpoint and fallback")
        try await click("存档与备份", "恢复备份")
        try await expectJS("Bottle input", "!!document.querySelector('input[accept*=terrarium]')")
        let beforeVisit = saves
        try await js("""
            (() => {
              const raw = JSON.parse(window.__TERRARIUM__.snapshotForQuit()).tribes[1].worldJson;
              const drop = new DataTransfer();
              drop.items.add(new File([raw], 'test.terrarium'));
              const el = document.querySelector('input[accept*="terrarium"]');
              el.files = drop.files;
              el.dispatchEvent(new Event('change', {bubbles: true}));
            })()
            """)
        try await wait("Guest mode") { self.controls.visiting }
        // The owner checkpoints before entering a guest world. Verify its identity
        // separately from the no-write guarantee during the visit.
        let owner = try JSONSerialization.jsonObject(with: Data(lastSave!.utf8)) as! [String: Any]
        let slot = (owner["tribes"] as! [[String: Any]])[0]
        let world = try JSONSerialization.jsonObject(with: Data((slot["worldJson"] as! String).utf8)) as! [String: Any]
        check(saves > beforeVisit && owner["activeTribeId"] as? String == first.id &&
              world["tribeId"] as? String == first.id && world["wallpaperQuality"] as? String == "quiet",
              "Missing owner checkpoint")
        let duringVisit = saves
        check(!row(["世界管理", "部落规模", "小村"]).isEnabled, "Guest size setting")
        for name in ["导出全部", "恢复备份", "重置全部"] {
            check(!row(["存档与备份", name]).isEnabled, "Guest access to \(name)")
        }
        try await js("window.__TERRARIUM__.resetWorld();window.__TERRARIUM__.flushSave()")
        try await click("性能与节能", "节能")
        try await wait("Guest state") { self.state?.wallpaperQuality == "economy" }
        check(saves == duringVisit, "Unexpected save while visiting")
        try await click("世界管理", "返回我的部落", first.name)
        try await wait("Leave guest") { self.state?.guest == false && self.state?.wallpaperQuality == "quiet" }
        print("OK · guest restrictions and return to owner")
    }
}

@main
struct CheckMenu {
    @MainActor static func main() {
        let app = NSApplication.shared
        app.setActivationPolicy(.prohibited)
        let root = URL(fileURLWithPath: CommandLine.arguments[1]).resolvingSymlinksInPath()
        Task { @MainActor in
            do { try await MenuProbe().run(root); exit(0) }
            catch { print("FAIL · \(error)"); exit(1) }
        }
        app.run()
    }
}
