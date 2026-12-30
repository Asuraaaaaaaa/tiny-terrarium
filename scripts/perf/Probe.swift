import AppKit
import WebKit

let root = URL(fileURLWithPath: CommandLine.arguments[1]).resolvingSymlinksInPath()
let output = URL(fileURLWithPath: CommandLine.arguments[2])
let seconds = Int(CommandLine.arguments[3])!

enum Profile: String { case desktop, battery, saver, covered, paused }
guard let profile = Profile(rawValue: CommandLine.arguments[4]) else { fatalError("Unknown power profile") }

func fail(_ reason: String) -> Never {
    try? (reason + "\n").write(to: output.appendingPathComponent("error.txt"), atomically: true, encoding: .utf8)
    exit(1)
}

// Match the app's scheme and bridge. Discard all native actions, including saveWorld.
final class Dist: NSObject, WKURLSchemeHandler, WKScriptMessageHandler {
    func webView(_ view: WKWebView, start task: WKURLSchemeTask) {
        guard let url = task.request.url else { fail("Missing resource URL") }
        let file = root.appendingPathComponent(url.path).resolvingSymlinksInPath()
        guard file.path.hasPrefix(root.path + "/"), let data = try? Data(contentsOf: file) else {
            fail("Missing resource: \(url.path)")
        }
        let mime = ["html": "text/html", "js": "application/javascript", "css": "text/css",
                    "png": "image/png", "jpg": "image/jpeg", "webp": "image/webp", "svg": "image/svg+xml",
                    "json": "application/json", "woff2": "font/woff2"]
        task.didReceive(URLResponse(url: url, mimeType: mime[file.pathExtension],
                                    expectedContentLength: data.count, textEncodingName: nil))
        task.didReceive(data)
        task.didFinish()
    }

    func webView(_ view: WKWebView, stop task: WKURLSchemeTask) {}
    private(set) var saves = 0
    func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage) {
        if let body = message.body as? [String: Any], body["action"] as? String == "saveWorld" { saves += 1 }
    }
}

final class Panel: NSPanel {
    override var canBecomeKey: Bool { false }
    override var canBecomeMain: Bool { false }
    // Keep page scheduling active behind the desktop without moving the panel above it.
    override var occlusionState: NSWindow.OcclusionState { .visible }
}

// A fresh world at local noon. Leave performance.now, rAF, timers and simulation deltas intact.
let hook = """
(() => {
  const profile = '\(profile.rawValue)';
  window.__DISK_STORE__ = 'primary';
  window.__TERRARIUM_RUNTIME__ = [false, profile === 'saver', profile === 'battery'];
  let seed = 42;
  Math.random = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
  const RealDate = Date;
  const offset = new RealDate(2026, 5, 1, 12).getTime() - RealDate.now();
  window.Date = class extends RealDate {
    static now() { return RealDate.now() + offset; }
    constructor(...args) { super(...(args.length ? args : [RealDate.now() + offset])); }
  };

  if (window.__INITIAL_WORLD_JSON__) {
    const fixture = JSON.parse(window.__INITIAL_WORLD_JSON__);
    if (fixture.version !== 4) throw Error('Expected v4 fixture');
    for (const slot of fixture.tribes) {
      const w = JSON.parse(slot.worldJson);
      w.syncRealWeather = false;
      w.lastSavedAt = Date.now();
      slot.worldJson = JSON.stringify(w);
    }
    window.__INITIAL_WORLD_JSON__ = JSON.stringify(fixture);
  }

  // A five-tribe save may exceed ephemeral WebKit storage. Observe the actual
  // startup save without changing quota handling or retaining it during sampling.
  const write = Storage.prototype.setItem;
  let startupSave, quotaExceeded = false;
  Storage.prototype.setItem = function (key, value) {
    if (key === 'tiny_terrarium_realm_v4') startupSave = value;
    try { return write.call(this, key, value); }
    catch (e) { if (e.name === 'QuotaExceededError') quotaExceeded = true; throw e; }
  };
  // SceneRenderer.render obtains this context once per frame. Exclude caches and the minimap.
  const get = HTMLCanvasElement.prototype.getContext;
  const times = [];
  let start, scene, error;
  addEventListener('error', e => { error = e.message || 'Resource error'; }, true);
  HTMLCanvasElement.prototype.getContext = function (...args) {
    const ctx = get.apply(this, args);
    if (ctx && args[0] === '2d' && this.classList.contains('terrarium-canvas')) times.push(performance.now());
    return ctx;
  };
  let wakeStart;
  window.finishAfterWake = () => times.slice(0,2).map(t => t - wakeStart);
  window.startProbe = () => {
    const canvas = document.querySelector('canvas.terrarium-canvas');
    Storage.prototype.setItem = write;
    if (error) throw Error(error);
    // Native builds deliberately bypass quota-limited localStorage. Read their
    // in-memory snapshot before timing. Retain the storage hook for older builds.
    startupSave ??= window.__TERRARIUM__?.snapshotForQuit?.();
    if (!startupSave) throw Error('Missing startup save');
    const realm = JSON.parse(startupSave);
    startupSave = undefined;
    const world = JSON.parse(realm.tribes.find(slot => slot.id === realm.activeTribeId).worldJson);
    if (!times.length || document.hidden || innerWidth !== 1800 || innerHeight !== 1169 || devicePixelRatio !== 2)
      throw Error('Expected an active 1800x1169 Retina canvas');
    if (profile !== 'desktop' && !window.__TERRARIUM__?.setRuntimeState) throw Error('Power profiles unsupported');
    if (profile === 'covered') window.__TERRARIUM__.setRuntimeState(true, false, false);
    scene = { profile, pixels:[canvas.width,canvas.height], viewport:[innerWidth,innerHeight], dpr:devicePixelRatio,
      seed:world.seed, biome:world.biome, time:world.timeOfDay, buildings:world.buildings.length,
      quality:world.wallpaperQuality ?? 'legacy', season:world.season, cruise:world.wallpaperCruise, weather:world.weather, quotaExceeded,
      villagers:world.villagers.length, era:world.era, pets:world.pets.length, visibility:document.visibilityState };
    times.length = 0;
    start = performance.now();
    return true;
  };
  window.finishProbe = () => {
    const elapsed = (performance.now() - start) / 1000;
    wakeStart = performance.now();
    if (profile === 'paused') {
      if (error || times.length) throw Error(error || 'Still painting an unchanged paused scene');
      window.__TERRARIUM__.setPaused(false);
      return { scene, frames:0, fps:0 };
    }
    if (profile === 'covered') {
      if (error || times.length) throw Error(error || 'Still rendering while covered');
      window.__TERRARIUM__.setRuntimeState(false, false, false);
      return { scene, frames:0, fps:0 };
    }
    if (error || document.hidden || times.length < 2) throw Error(error || 'Rendering stopped');
    const intervals = times.slice(1).map((time, i) => time - times[i]).sort((a,b) => a-b);
    return { scene, frames:times.length, fps:times.length / elapsed,
      p95FrameIntervalMs:intervals[Math.ceil(intervals.length * 0.95) - 1] };
  };
})();
"""

// WebKit XPC services have launchd as their parent. Match by responsible PID, never by name alone.
func group() -> [pid_t: String] {
    guard let symbol = dlsym(dlopen(nil, RTLD_LAZY), "responsibility_get_pid_responsible_for_pid") else {
        fail("Cannot identify WebKit process owners on this macOS version")
    }
    let owner = unsafeBitCast(symbol, to: (@convention(c) (pid_t) -> pid_t).self)
    var ids = [pid_t](repeating: 0, count: Int(proc_listallpids(nil, 0)) + 128)
    let n = proc_listallpids(&ids, Int32(ids.count * MemoryLayout<pid_t>.size))
    guard n > 0 else { fail("Cannot enumerate processes") }
    var names = [getpid(): "Probe"]
    for pid in ids.prefix(Int(n)) {
        var buf = [CChar](repeating: 0, count: 256)
        guard proc_name(pid, &buf, 256) > 0 else { continue }
        let name = String(cString: buf)
        if name.hasPrefix("com.apple.WebKit."), owner(pid) == getpid() {
            names[pid] = name.replacingOccurrences(of: "com.apple.WebKit.", with: "")
        }
    }
    guard Set(names.values).isSuperset(of: ["WebContent", "GPU", "Networking"]) else {
        fail("Incomplete WebKit process group: \(names)")
    }
    return names
}

func readUsage(_ pid: pid_t) -> rusage_info_v0 {
    var usage = rusage_info_v0()
    let code = withUnsafeMutablePointer(to: &usage) {
        $0.withMemoryRebound(to: rusage_info_t?.self, capacity: 1) { proc_pid_rusage(pid, RUSAGE_INFO_V0, $0) }
    }
    guard code == 0 else { fail("Lost process \(pid)") }
    return usage
}

// The counter may be unavailable on Intel or older kernels. In that case
// keep the original CPU and footprint report and omit power entirely.
func energy(_ pid: pid_t) -> UInt64? {
    var usage = rusage_info_v6()
    let code = withUnsafeMutablePointer(to: &usage) {
        $0.withMemoryRebound(to: rusage_info_t?.self, capacity: 1) { proc_pid_rusage(pid, RUSAGE_INFO_V6, $0) }
    }
    return code == 0 ? usage.ri_energy_nj : nil
}

func rounded(_ x: Double) -> NSDecimalNumber { NSDecimalNumber(string: String(format: "%.2f", x)) }

@MainActor func measure() async throws {
    guard let screen = NSScreen.screens.first(where: { $0.backingScaleFactor == 2 }) else { fail("Retina screen required") }
    let rect = NSRect(origin: screen.frame.origin, size: NSSize(width: 1800, height: 1169))
    let panel = Panel(contentRect: rect, styleMask: [.borderless, .nonactivatingPanel], backing: .buffered, defer: false)
    panel.ignoresMouseEvents = true
    panel.hasShadow = false
    panel.hidesOnDeactivate = false
    panel.collectionBehavior = [.stationary, .ignoresCycle, .transient]
    panel.level = NSWindow.Level(rawValue: Int(CGWindowLevelForKey(.desktopWindow)) - 1)
    let config = WKWebViewConfiguration()
    let dist = Dist()
    config.websiteDataStore = .nonPersistent()
    config.setURLSchemeHandler(dist, forURLScheme: "terrarium")
    config.userContentController.add(dist, name: "terrarium")
    let fixture = root.deletingLastPathComponent().appendingPathComponent("fixture.json")
    if FileManager.default.fileExists(atPath: fixture.path) {
        let raw = try String(contentsOf: fixture, encoding: .utf8)
        let data = try JSONSerialization.data(withJSONObject: [raw])
        let script = "window.__INITIAL_WORLD_JSON__ = " + String(decoding: data, as: UTF8.self) + "[0];"
        config.userContentController.addUserScript(WKUserScript(source: script, injectionTime: .atDocumentStart, forMainFrameOnly: true))
    }
    config.userContentController.addUserScript(WKUserScript(source: hook, injectionTime: .atDocumentStart, forMainFrameOnly: true))
    let web = WKWebView(frame: NSRect(origin: .zero, size: rect.size), configuration: config)
    panel.contentView = web
    panel.setFrame(rect, display: true)
    panel.order(.below, relativeTo: 0)
    web.load(URLRequest(url: URL(string: "terrarium://app/index.html?mode=wallpaper")!))
    try await Task.sleep(nanoseconds: 5_000_000_000)

    if profile == .paused {
        _ = try await web.evaluateJavaScript("window.__TERRARIUM__.setPaused(true)")
        try await Task.sleep(nanoseconds: 1_500_000_000)
    }
    let names = group()
    let pids = names.keys.sorted()
    let info = ProcessInfo.processInfo
    let thermal = info.thermalState.rawValue
    _ = try await web.evaluateJavaScript("window.startProbe()")
    let start = mach_absolute_time()
    let previousSaves = dist.saves
    let initialEnergy = pids.map(energy)
    var samples = [pids.map(readUsage)]
    let firstTick = DispatchTime.now()
    for second in 1...seconds {
        let target = (firstTick + .seconds(second)).uptimeNanoseconds
        let now = DispatchTime.now().uptimeNanoseconds
        if now < target { try await Task.sleep(nanoseconds: target - now) }
        samples.append(pids.map(readUsage))
    }
    let duration = Double(mach_absolute_time() - start)
    let finalEnergy = pids.map(energy)
    guard var report = try await web.evaluateJavaScript("window.finishProbe()") as? [String: Any],
          let frames = report["frames"] as? Int, names == group() else { fail("Invalid sample or process set changed") }
    for key in ["fps", "p95FrameIntervalMs"] {
        if let value = report[key] as? Double { report[key] = rounded(value) }
    }

    // Both rusage CPU counters and the wall interval are Mach ticks.
    var timebase = mach_timebase_info_data_t()
    mach_timebase_info(&timebase)
    let elapsed = duration * Double(timebase.numer) / Double(timebase.denom) / 1e9
    var cpu = 0.0
    var processes = [[String: Any]]()
    for (i, pid) in pids.enumerated() {
        let a = samples[0][i], b = samples[seconds][i]
        guard a.ri_proc_start_abstime == b.ri_proc_start_abstime else { fail("Process restarted") }
        let percent = 100 * Double(b.ri_user_time + b.ri_system_time - a.ri_user_time - a.ri_system_time) / duration
        cpu += percent
        let memory = samples.map { rounded(Double($0[i].ri_phys_footprint) / 1048576) }
        processes.append(["pid": pid, "role": names[pid]!, "cpuPercent": rounded(percent),
                          "endFootprintMiB": memory[seconds], "footprintMiBOverTime": memory])
    }
    let footprints = samples.map { Double($0.reduce(0) { $0 + $1.ri_phys_footprint }) / 1048576 }
    let deltas = zip(initialEnergy, finalEnergy).compactMap { a, b -> Double? in
        guard let a, let b, b >= a else { return nil }
        return Double(b - a)
    }
    let nanojoules = deltas.reduce(0, +)
    if deltas.count == pids.count && nanojoules > 0 {
        report["processEnergyMilliwatts"] = rounded(nanojoules / elapsed / 1e6)
    }
    report["footprintMiBOverTime"] = footprints.map(rounded)
    report["processes"] = processes
    report["cpuPercent"] = rounded(cpu)
    if frames > 0 { report["cpuMsPerFrame"] = rounded(cpu * 10 * elapsed / Double(frames)) }
    report["saveRequests"] = dist.saves - previousSaves
    if profile == .paused && dist.saves != previousSaves { fail("Paused scene sent another save") }
    if profile == .covered || profile == .paused {
        try await Task.sleep(nanoseconds: 500_000_000)
        let firstFrames = try await web.evaluateJavaScript("window.finishAfterWake()") as? [Double] ?? []
        guard firstFrames.count == 2 && firstFrames[1] <= 500 else { fail("Expected two frames within 500 ms, saw " + String(describing: firstFrames)) }
        report["wakeFramesMs"] = firstFrames.map(rounded)
        report["resumed"] = true
    }
    report["meanFootprintMiB"] = rounded(footprints.reduce(0, +) / Double(footprints.count))
    report["peakFootprintMiB"] = rounded(footprints.max()!)
    report["seconds"] = rounded(elapsed)
    report["lowPowerMode"] = info.isLowPowerModeEnabled
    report["thermalStartEnd"] = [thermal, info.thermalState.rawValue]
    report["os"] = info.operatingSystemVersionString

    // Snapshot this web view alone, after the measured interval.
    let snapshot = try await web.takeSnapshot(configuration: nil)
    guard let tiff = snapshot.tiffRepresentation, let image = NSBitmapImageRep(data: tiff),
          let png = image.representation(using: .png, properties: [:]) else { fail("Cannot encode snapshot") }
    try png.write(to: output.appendingPathComponent("scene.png"))
    let json = try JSONSerialization.data(withJSONObject: report, options: [.prettyPrinted, .sortedKeys])
    try json.write(to: output.appendingPathComponent("report.json"), options: .atomic)
    panel.orderOut(nil)
}

let app = NSApplication.shared
app.setActivationPolicy(.prohibited)
DispatchQueue.main.asyncAfter(deadline: .now() + .seconds(seconds + 30)) { fail("Timed out") }
Task { @MainActor in
    do { try await measure(); exit(0) } catch { fail(String(describing: error)) }
}
app.run()
