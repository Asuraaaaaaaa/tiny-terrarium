import AppKit

/// A snapshot from the current world. All checked states come back from the
/// simulation, including changes made in the interactive toolbar.
struct MenuSnapshot: Decodable {
    struct Tribe: Decodable {
        let id, name: String
        let era: Int
    }
    struct TribeSize: Decodable {
        let name: String
        let limit, grid: Int
    }
    let populationCap: Int
    let tribeSizes: [TribeSize]
    struct SeaFocus: Decodable { let id, kind: String }
    struct SeaBookmark: Decodable { let id, name: String; let checked: Bool }
    let seaStay: Int
    let seaPaused: Bool
    let seaFocus: SeaFocus?
    let seaBookmarks: [SeaBookmark]
    struct Miracle: Decodable {
        let id, title, symbol, hint: String
    }
    let miracles: [Miracle]
    struct Quality: Decodable {
        let id, label: String
        let idle, moving: Int
    }
    let summary, civilization, activeTribeId: String
    let tribes: [Tribe]
    let biome, archStyle, season, timeMode, lifePace, wallpaperQuality, wallpaperFraming, power: String
    let qualities: [Quality]
    let autoSeason, syncRealWeather, wallpaperCruise, hasCustomCamera, muted, guest, protectedSave, paused: Bool
    let focusSeconds: Double
}

@MainActor
final class TerrariumMenu: NSObject, NSMenuDelegate {
    enum Web: String {
        case switchTribe, setLifePace, setWallpaperQuality, setWallpaperFraming, setArchStyle, setBiome
        case setTimeMode, setSeason, setAutoSeason, toggleRealWeather, setWallpaperCruise
        case applySeaCamera, setSeaStay, magnify, setPopulationCap
        case setPaused, togglePomodoro, triggerEvent, setMuted, exportRealm, resetWorld, openPanel

        func script(_ args: [Any]) -> String? {
            guard let data = try? JSONSerialization.data(withJSONObject: args),
                  let parameters = String(data: data, encoding: .utf8) else { return nil }
            return "window.__TERRARIUM__?.\(rawValue)(...\(parameters))"
        }
    }

    enum Command {
        case web(Web, [Any] = [])
        case mode, selectScreen(Int), dualDisplay, launchAtLogin, revealSaves, confirmReset, quit
    }

    struct System {
        let interactive, dualDisplay, launchAtLogin: Bool
        let screens: [String]
        let selectedScreen: Int
    }

    let root = NSMenu()
    private let system: () -> System
    private let perform: (Command) -> Void
    private var receivedAt = Date()
    private var snapshot: MenuSnapshot?
    var visiting: Bool { snapshot?.guest == true }
    var populationCap: Int? { snapshot?.populationCap }

    init(system: @escaping () -> System, perform: @escaping (Command) -> Void) {
        self.system = system
        self.perform = perform
        super.init()
        root.delegate = self
        root.autoenablesItems = false
    }

    func update(_ status: MenuSnapshot) {
        snapshot = status
        receivedAt = Date()
    }

    @objc private func selected(_ sender: NSMenuItem) {
        guard sender.isEnabled, let command = sender.representedObject as? Command else { return }
        perform(command)
    }

    @discardableResult
    private func item(_ menu: NSMenu, _ title: String, _ command: Command? = nil,
                      icon: String? = nil, checked: Bool = false, enabled: Bool = true,
                      key: String = "") -> NSMenuItem {
        let row = NSMenuItem(title: title, action: command == nil ? nil : #selector(selected(_:)), keyEquivalent: key)
        row.target = self
        row.representedObject = command
        row.isEnabled = enabled && command != nil
        if checked { row.state = .on }
        if let icon { row.image = NSImage(systemSymbolName: icon, accessibilityDescription: nil) }
        menu.addItem(row)
        return row
    }

    private func group(_ parent: NSMenu, _ title: String, _ symbol: String? = nil) -> NSMenu {
        let row = item(parent, title, icon: symbol)
        let submenu = NSMenu()
        submenu.autoenablesItems = false
        row.submenu = submenu
        row.isEnabled = true
        return submenu
    }

    private func choices(_ menu: NSMenu, _ selected: String, _ action: Web, _ values: [(String, String)]) {
        for (id, title) in values {
            item(menu, title, .web(action, [id]), checked: selected == id)
        }
    }

    // Build only when opened. Avoid rebuilding submenus on autosave, or polling
    // the WebView while the desktop is covered.
    func menuNeedsUpdate(_ menu: NSMenu) {
        guard menu === root else { return }
        root.removeAllItems()
        let host = system()
        if let w = snapshot {
            let status = w.guest ? "参观中 · " : w.protectedSave ? "存档保护 · " : w.paused ? "已暂停 · " : ""
            item(root, status + w.summary, icon: "leaf.fill")
            root.addItem(.separator())
            let mode = item(root, host.interactive ? "回到桌面壁纸" : "进入互动模式", .mode,
                            icon: host.interactive ? "desktopcomputer" : "cursorarrow.click", key: "t")
            mode.keyEquivalentModifierMask = [.option, .shift]
            let focus = item(root, focusTitle(w), .web(.togglePomodoro), icon: "timer")
            focus.toolTip = remainingFocus(w) > 0 ? "结束后计时清零，下次从 25 分钟开始" : "专注期间加快施工，完成后全镇放烟花"
            root.addItem(.separator())
            world(w)
            environment(w)
            camera(w, host)
            performance(w)
            miracles(w)
            let sound = group(root, "声音设置", w.muted ? "speaker.slash" : "speaker.wave.2")
            item(sound, "环境音与提示音", .web(.setMuted, [!w.muted]), checked: !w.muted)
            item(sound, "打开混音台…", .web(.openPanel, ["sound"]))
            root.addItem(.separator())
            storage(w)
        } else {
            item(root, "正在载入微境…", icon: "leaf")
            item(root, "打开存档文件夹", .revealSaves, icon: "folder")
        }
        let settings = group(root, "系统设置", "gearshape")
        item(settings, "登录时自动启动", .launchAtLogin, checked: host.launchAtLogin)
        settings.addItem(.separator())
        item(settings, "切换互动与壁纸　⌥⇧T")
        item(settings, "退出互动或关闭面板　Esc")
        root.addItem(.separator())
        item(root, "保存并退出微境", .quit, icon: "power", key: "q")
    }

    private func remainingFocus(_ w: MenuSnapshot) -> Int {
        let elapsed = w.paused ? 0 : max(0, Date().timeIntervalSince(receivedAt))
        return Int(ceil(max(0, w.focusSeconds - elapsed)))
    }

    private func focusTitle(_ w: MenuSnapshot) -> String {
        let left = remainingFocus(w)
        if left == 0 { return "开始 25 分钟专注" }
        return String(format: "结束本轮专注　%02d:%02d", left / 60, left % 60)
    }

    private func world(_ w: MenuSnapshot) {
        let menu = group(root, "世界管理", "globe.asia.australia")
        let tribes = group(menu, w.guest ? "返回我的部落" : "切换部落")
        for tribe in w.tribes {
            item(tribes, "\(tribe.name)　时代 \(tribe.era)", .web(.switchTribe, [tribe.id]),
                 checked: !w.guest && tribe.id == w.activeTribeId)
        }
        item(menu, "大世界与互市…", .web(.openPanel, ["map"]), enabled: !w.guest && !w.protectedSave)
        menu.addItem(.separator())
        item(menu, w.paused ? "继续世界推演" : "暂停世界推演", .web(.setPaused, [!w.paused]))
        let pace = group(menu, "居民成长速度")
        choices(pace, w.lifePace, .setLifePace, [
            ("steady", "日常　每 6 小时一岁"), ("long", "长伴　每 36 小时一岁"), ("rapid", "快速　每个村庄日一岁")
        ])
        let sizes = group(menu, "部落规模 · 上限 \(w.populationCap) 人")
        let editable = !w.guest && !w.protectedSave
        item(sizes, "保留当前部落的居民、土地和镜头")
        for s in w.tribeSizes {
            item(sizes, "\(s.name)　\(s.limit) 人 · \(s.grid) × \(s.grid)",
                 .web(.setPopulationCap, [w.activeTribeId, s.limit]),
                 checked: s.limit == w.populationCap, enabled: editable)
        }
        sizes.addItem(.separator())
        item(sizes, "自定义人数…", .web(.openPanel, ["charts"]),
             checked: !w.tribeSizes.contains { $0.limit == w.populationCap }, enabled: editable)
        item(menu, "部落风云 · 灾害与演化模式…", .web(.openPanel, ["crisis"]))
        item(menu, "住户与家谱…", .web(.openPanel, ["families"]))
        item(menu, "文明发展 · " + w.civilization + "…", .web(.openPanel, ["charts"]))
    }

    private func environment(_ w: MenuSnapshot) {
        let menu = group(root, "视觉与环境", "sun.max")
        choices(group(menu, "建筑风格"), w.archStyle, .setArchStyle, [
            ("mixed", "群岛混搭"), ("oriental", "东方水乡"), ("euro", "田园蒸汽"), ("nordic", "北欧木构")
        ])
        choices(group(menu, "生态群系"), w.biome, .setBiome, [
            ("meadow", "温带绿洲"), ("sakura", "樱花山谷"), ("alpine", "雪域松林")
        ])
        let seasons = group(menu, "季节")
        item(seasons, "自动轮换四季", .web(.setAutoSeason, [!w.autoSeason]), checked: w.autoSeason)
        seasons.addItem(.separator())
        choices(seasons, w.season, .setSeason, [
            ("spring", "春樱"), ("summer", "盛夏"), ("autumn", "金秋"), ("winter", "寒冬")
        ])
        let time = group(menu, "昼夜光影")
        choices(time, w.timeMode, .setTimeMode, [
            ("realtime", "跟随系统时间"), ("fixed", "固定当前时刻"), ("cycle", "加速昼夜流转")
        ])
        time.addItem(.separator())
        for (name, hour) in [("晨雾　06:54", 6.9), ("晴午　12:24", 12.4), ("晚霞　18:06", 18.1), ("灯夜　21:24", 21.4)] {
            item(time, name, .web(.setTimeMode, ["fixed", hour]))
        }
        menu.addItem(.separator())
        item(menu, "同步当地真实天气", .web(.toggleRealWeather), checked: w.syncRealWeather)
            .toolTip = "联网获取当地天气，约每 30 分钟更新一次"
    }

    private func camera(_ w: MenuSnapshot, _ host: System) {
        let menu = group(root, "镜头与展示", "viewfinder")
        let available = !w.guest && !w.protectedSave
        let sea = w.wallpaperFraming == "sea"
        let running = sea && w.wallpaperCruise
        item(menu, "群岛全景 · \(w.tribes.count) 个部落", .web(.setWallpaperFraming, ["sea"]),
             checked: sea && !running && !w.seaPaused && w.seaFocus == nil && !w.seaBookmarks.contains(where: { $0.checked }),
             enabled: available)
        if available {
            for (title, kind) in [("单岛特写", "island"), ("城镇近景", "town")] {
                let list = group(menu, title)
                for t in w.tribes {
                    item(list, t.name, .web(.applySeaCamera, [kind, t.id]),
                         checked: w.seaFocus?.id == t.id && w.seaFocus?.kind == kind)
                }
            }
            let shelf = group(menu, "收藏机位", "camera")
            if w.seaBookmarks.isEmpty { item(shelf, "在群岛互动模式的「机位」中收藏") }
            for b in w.seaBookmarks {
                item(shelf, b.name, .web(.applySeaCamera, ["bookmark", b.id]), checked: b.checked)
            }
        }
        item(menu, running ? "群岛巡游 · 暂停巡游" : w.seaPaused ? "群岛巡游 · 继续巡游" : "群岛巡游",
             .web(.setWallpaperFraming, ["seaTour"]), checked: running, enabled: available)
        if available {
            let stay = group(menu, "每岛停留 · \(w.seaStay) 秒")
            for seconds in [8, 25, 60] {
                item(stay, "\(seconds) 秒", .web(.setSeaStay, [seconds]), checked: w.seaStay == seconds)
            }
        }
        menu.addItem(.separator())
        item(menu, "固定比例（扩建时保持大小）", .web(.setWallpaperFraming, ["overview"]),
             checked: !w.wallpaperCruise && w.wallpaperFraming == "overview")
        item(menu, "单岛全景（自动适应屏幕）", .web(.setWallpaperFraming, ["fit"]),
             checked: !w.wallpaperCruise && w.wallpaperFraming == "fit")
        item(menu, "满屏沉浸构图", .web(.setWallpaperFraming, ["immersive"]),
             checked: !w.wallpaperCruise && w.wallpaperFraming == "immersive")
        item(menu, w.hasCustomCamera ? "自定义桌面机位" : "自定义机位（请在互动模式设定）",
             .web(.setWallpaperFraming, ["custom"]),
             checked: !w.wallpaperCruise && w.wallpaperFraming == "custom",
             enabled: w.hasCustomCamera)
        menu.addItem(.separator())
        item(menu, "自动航拍巡游 · 单岛", .web(.setWallpaperCruise, [true]), checked: w.wallpaperCruise && w.wallpaperFraming != "sea")
        menu.addItem(.separator())
        let displays = group(menu, "选择显示器")
        if host.screens.count > 1 {
            item(displays, "双屏联动 · 副屏巡游", .dualDisplay, checked: host.dualDisplay)
            displays.addItem(.separator())
        }
        for (i, name) in host.screens.enumerated() {
            item(displays, "\(i + 1)　\(name)", .selectScreen(i), checked: !host.dualDisplay && i == host.selectedScreen)
        }
    }

    private func performance(_ w: MenuSnapshot) {
        let current = w.qualities.first { $0.id == w.wallpaperQuality }?.label ?? "均衡"
        let menu = group(root, "性能与节能 · " + current, "gauge")
        item(menu, w.power + " · 目标帧率（固定 / 移动）")
        menu.addItem(.separator())
        for quality in w.qualities {
            item(menu, "\(quality.label)　\(quality.idle) / \(quality.moving) FPS", .web(.setWallpaperQuality, [quality.id]),
                 checked: w.wallpaperQuality == quality.id)
        }
    }

    private func miracles(_ w: MenuSnapshot) {
        let menu = group(root, "快捷神迹", "sparkles")
        for option in w.miracles {
            item(menu, option.title, .web(.triggerEvent, [option.id]), icon: option.symbol).toolTip = option.hint
        }
    }

    private func storage(_ w: MenuSnapshot) {
        let menu = group(root, "存档与备份", "externaldrive")
        let canWrite = !w.guest && !w.protectedSave
        if !canWrite { item(menu, w.guest ? "参观时无法替换自己的存档" : "写入已暂停，请从完整备份恢复") }
        item(menu, "导出全部部落…", .web(.exportRealm), enabled: canWrite)
        item(menu, "恢复备份与漂流瓶…", .web(.openPanel, ["bottle"]), enabled: !w.guest)
        item(menu, "打开存档文件夹", .revealSaves)
        menu.addItem(.separator())
        item(menu, "重置全部部落…", .confirmReset, icon: "exclamationmark.triangle", enabled: canWrite)
    }
}
