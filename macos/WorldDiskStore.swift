import Foundation
import Darwin

/// Only the primary window owns a writer. Backups are snapshots of the *previous*
/// save, made on first write, before replacements, and at most every 10 min otherwise.
final class WorldDiskStore {
    enum Failure: LocalizedError {
        case locked, damaged, incompatible, changed
        var errorDescription: String? {
            switch self {
            case .locked: return "另一个微境正在使用这份存档，请先退出旧版本。"
            case .damaged: return "无法读取完整存档。已保留原文件，请在存档目录中检查备份。"
            case .incompatible: return "当前版本无法打开这份存档，请使用相应版本。"
            case .changed: return "存档已被其他程序修改，为防止冲突已停止写入。请导出备份后重新打开。"
            }
        }
    }
    private let lock: Int32
    private let file: URL
    private let backups: [URL]
    private var lastCheckpoint: Date?
    fileprivate private(set) var known: Data?
    // Previous validated payloads only. Unchanged neighbours need no second
    // decoding pass over thousands of cells on each foreground autosave.
    private struct CheckedSlot {
        let json: String
        let people: Set<String>
    }
    private var checked: [String: CheckedSlot] = [:]
    private let fm = FileManager.default
    private(set) var recovered = false
    static var directory: URL {
        FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask).first!
            .appendingPathComponent("TinyTerrarium", isDirectory: true)
    }

    init(directory: URL = WorldDiskStore.directory) throws {
        try fm.createDirectory(at: directory, withIntermediateDirectories: true)
        let fd = open(directory.appendingPathComponent("world.lock").path, O_CREAT | O_RDWR | O_CLOEXEC, 0o600)
        guard fd >= 0 else { throw NSError(domain: NSPOSIXErrorDomain, code: Int(errno)) }
        guard flock(fd, LOCK_EX | LOCK_NB) == 0 else {
            close(fd)
            throw Failure.locked
        }
        lock = fd
        file = directory.appendingPathComponent("world_save.json")
        backups = (1...3).map { directory.appendingPathComponent("world_backup_\($0).json") }
        try load()
    }
    deinit { close(lock) }

    var snapshot: String? { known.map { String(decoding: $0, as: UTF8.self) } }

    private struct Header: Decodable { let version: Int }
    private struct Realm: Decodable {
        struct Slot: Decodable { let id, name, worldJson: String; let era: Int }
        struct Voyage: Decodable {
            let id, from, to, kind: String
            let duration, elapsed: Double
            let cargo: [String: Int]
            let passenger: World.Resident?
        }
        let voyages: [Voyage]?
        let version: Int
        let tribes: [Slot]
        let activeTribeId: String
    }
    private struct World: Decodable {
        struct Cell: Decodable { let gx, gy: Int }
        struct Resident: Decodable {
            let id, name: String
            let gx, gy: Double
            let parents, children, friends, diary: [String]
        }
        struct Building: Decodable { let id: String; let gx, gy: Double; let builtBy: [String] }
        let version, gridW, gridH: Int
        let seed: Double
        let tribeId: String?
        let tiles: [Cell]
        let villagers: [Resident]
        let buildings: [Building]
        let resources: [String: Double]
        var valid: Bool {
            version == 3 && gridW > 0 && gridH > 0 && tiles.count / gridW == gridH &&
            tiles.count % gridW == 0 && tiles.enumerated().allSatisfy { i, tile in
                tile.gx == i % gridW && tile.gy == i / gridW
            }
        }
    }

    private func validate(_ data: Data, legacy: Bool) throws {
        let decoder = JSONDecoder()
        if legacy {
            let version = try decoder.decode(Header.self, from: data).version
            if version == 2 { return }
            if version == 3 {
                guard try decoder.decode(World.self, from: data).valid else { throw Failure.damaged }
                return
            }
            guard version == 4 else { throw Failure.incompatible }
        }
        let realm = try decoder.decode(Realm.self, from: data)
        guard realm.version == 4 else { throw Failure.incompatible }
        let ids = Set(realm.tribes.map { $0.id })
        guard ids.contains(realm.activeTribeId), ids.count == realm.tribes.count, ids.count <= 10 else { throw Failure.damaged }
        var next: [String: CheckedSlot] = [:]
        for slot in realm.tribes where slot.id != "tribe_tongzhou" {
            guard !slot.name.isEmpty, (1...7).contains(slot.era) else { throw Failure.damaged }
            if let previous = checked[slot.id], previous.json.utf8.elementsEqual(slot.worldJson.utf8) {
                next[slot.id] = previous
                continue
            }
            let world = try decoder.decode(World.self, from: Data(slot.worldJson.utf8))
            guard world.valid, (world.tribeId ?? "tribe_qinglan") == slot.id else { throw Failure.damaged }
            next[slot.id] = CheckedSlot(json: slot.worldJson, people: Set(world.villagers.map { $0.id }))
        }
        var ships = Set<String>(), travellers = Set<String>()
        for ship in realm.voyages ?? [] {
            guard !ship.id.isEmpty, ships.insert(ship.id).inserted, ship.from != ship.to,
                  next[ship.from] != nil, next[ship.to] != nil,
                  ship.duration > 0, ship.duration <= 120, (0...ship.duration).contains(ship.elapsed)
            else { throw Failure.damaged }
            if ship.kind == "move" {
                guard let p = ship.passenger, !p.id.isEmpty, !p.name.isEmpty, ship.cargo.isEmpty,
                      travellers.insert(p.id).inserted, !next.values.contains(where: { $0.people.contains(p.id) })
                else { throw Failure.damaged }
            } else {
                let limits = ["wood":260, "stone":260, "food":260, "herbs":160, "crystal":160]
                guard ["trade", "barter", "relief"].contains(ship.kind), ship.passenger == nil,
                      !ship.cargo.isEmpty, ship.cargo.allSatisfy({ $0.value > 0 && $0.value <= (limits[$0.key] ?? 0) })
                else { throw Failure.damaged }
            }
        }
        checked = next
    }

    private func current() throws -> Data? {
        if !fm.fileExists(atPath: file.path) { return nil }
        return try Data(contentsOf: file)
    }

    private func load() throws {
        let original = try current()
        if let data = original {
            do {
                try validate(data, legacy: true)
                known = data
                return
            } catch Failure.incompatible { throw Failure.incompatible }
            catch { /* try the most recent intact copy */ }
        }
        var foundBackup = false
        for url in backups where fm.fileExists(atPath: url.path) {
            foundBackup = true
            guard let data = try? Data(contentsOf: url), (try? validate(data, legacy: true)) != nil else { continue }
            if original != nil {
                try fm.copyItem(at: file, to: file.deletingLastPathComponent()
                    .appendingPathComponent("world_damaged_\(UUID().uuidString).json"))
            }
            try data.write(to: file, options: .atomic)
            known = data
            recovered = true
            lastCheckpoint = Date()
            return
        }
        if original != nil || foundBackup { throw Failure.damaged }
    }

    func save(_ json: String, checkpoint: Bool = false, now: Date = Date()) throws {
        let next = Data(json.utf8)
        guard try current() == known else { throw Failure.changed }
        guard next != known else { return }
        try validate(next, legacy: false)
        if let previous = known, checkpoint || lastCheckpoint.map({ now.timeIntervalSince($0) >= 600 }) ?? true {
            for i in (1..<backups.count).reversed() where fm.fileExists(atPath: backups[i-1].path) {
                try Data(contentsOf: backups[i-1]).write(to: backups[i], options: .atomic)
            }
            try previous.write(to: backups[0], options: .atomic)
            lastCheckpoint = now
        }
        try next.write(to: file, options: .atomic)
        known = next
    }
}

/// AppKit owns the pending list and the last *committed* snapshot. The serial
/// worker alone accesses the disk store after this handoff, including validation.
@MainActor
final class WorldSaveQueue {
    private struct Request {
        let json: String
        let checkpoint: Bool
    }
    private actor Writer {
        private let store: WorldDiskStore
        init(_ store: sending WorldDiskStore) { self.store = store }

        func write(_ request: Request) throws -> Data? {
            try store.save(request.json, checkpoint: request.checkpoint)
            return store.known
        }
    }
    private let worker: Writer
    private var published: Data?
    private var pending: [Request] = []
    private var writing = false
    private var waiters: [() -> Void] = []
    var didWrite: ((Bool, Error?) -> Void)?
    var snapshot: String? { published.map { String(decoding: $0, as: UTF8.self) } }

    init(store: sending WorldDiskStore) {
        published = store.known
        worker = Writer(store)
    }

    func submit(_ json: String, checkpoint: Bool = false) {
        let request = Request(json: json, checkpoint: checkpoint)
        // Keep both sides of a replacement. Its backup must reflect the last
        // ordinary save *before* the checkpoint, never a later world.
        if !checkpoint && pending.last?.checkpoint == false {
            pending[pending.count - 1] = request
        } else {
            pending.append(request)
        }
        pump()
    }

    func whenDrained(_ action: @escaping () -> Void) {
        if writing || !pending.isEmpty { waiters.append(action) }
        else { action() }
    }

    private func pump() {
        guard !writing else { return }
        guard !pending.isEmpty else {
            let callbacks = waiters
            waiters.removeAll()
            callbacks.forEach { $0() }
            return
        }
        writing = true
        let request = pending.removeFirst()
        Task(priority: .utility) {
            do {
                published = try await worker.write(request)
                didWrite?(request.checkpoint, nil)
            } catch {
                didWrite?(request.checkpoint, error)
            }
            writing = false
            pump()
        }
    }
}
