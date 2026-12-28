// Run against a local dist/ with ephemeral WebKit storage. No real AppDelegate,
// global shortcuts, login items, save directory, file panels or live weather.
import AppKit
import WebKit

private func check(_ condition: Bool, _ message: String) {
    if !condition { print("FAIL · " + message); exit(1) }
}

@MainActor
private final class MenuProbe: NSObject, WKScriptMessageHandler {
    var state: MenuSnapshot?
    var lastScript: String?
    var exported: String?
    var saves = 0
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
        try await js("window.__TERRARIUM__.setMode('wallpaper')")
        print("OK · symbols, sound toggle and two-way toolbar sync")
        try await js("window.__TERRARIUM__.setRuntimeState(false,false,true)")
        try await wait("Battery") { self.state?.qualities.map(\.idle) == [15, 10, 3, 1] }
        check(row(["性能与节能", "均衡"]).title.contains("10 / 15 FPS"), "Battery targets")
        try await js("window.__TERRARIUM__.setRuntimeState(false,true,true)")
        try await wait("Power") { self.state?.qualities.map(\.idle) == [3, 3, 3, 1] }
        check(state?.qualities.map(\.moving) == [6, 6, 6, 6], "Low power motion targets")
        try await click("世界管理", "切换部落", second.name)
        try await wait("Second tribe") { self.state?.activeTribeId == second.id && self.state?.lifePace == "steady" }
        check(state!.miracles[0].title != festival, "Tribe festival")
        try await click("世界管理", "切换部落", first.name)
        try await wait("Return to first") { self.state?.activeTribeId == first.id && self.state?.lifePace == "long" }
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
        try await click("存档与备份", "导出全部")
        try await wait("Backup") { self.exported != nil }
        let realm = try JSONSerialization.jsonObject(with: Data(exported!.utf8)) as! [String: Any]
        let tribes = realm["tribes"] as! [[String: Any]]
        check(tribes.count == 5 && saves > 0, "Exported realm")
        print("OK · panel switching and full backup")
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
