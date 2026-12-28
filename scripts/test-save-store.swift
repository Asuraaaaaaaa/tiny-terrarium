// swiftc macos/WorldDiskStore.swift scripts/test-save-store.swift -o /tmp/test-store && /tmp/test-store
import Foundation

@main struct SaveStoreChecks {
    static func main() throws {
        let root = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
        defer { try? FileManager.default.removeItem(at: root) }
        let file = root.appendingPathComponent("world_save.json")
        func fixture(_ seed: Int) throws -> String {
            let world = """
            {"version":3,"gridW":1,"gridH":1,"tiles":[{"gx":0,"gy":0}],"villagers":[],"buildings":[],"seed":\(seed),"resources":{}}
            """
            let data = try JSONSerialization.data(withJSONObject: [
                "version": 4, "activeTribeId":"tribe_qinglan",
                "tribes":[["id":"tribe_qinglan","name":"山谷","era":1,"worldJson":world]]
            ], options: .sortedKeys)
            return String(decoding: data, as: UTF8.self)
        }
        let a = try fixture(1), b = try fixture(2), c = try fixture(3)
        var primary: WorldDiskStore? = try WorldDiskStore(directory: root)
        precondition(primary!.snapshot == nil)
        do { _ = try WorldDiskStore(directory: root); fatalError("second writer") }
        catch WorldDiskStore.Failure.locked {}
        try primary!.save(a)
        try primary!.save(b)
        try primary!.save(c, checkpoint: true)
        do { try primary!.save("invalid"); fatalError("accepted invalid save") } catch {}
        let onDisk = try String(contentsOf: file, encoding: .utf8)
        precondition(onDisk == c)
        try Data("corrupt".utf8).write(to: file)
        do { try primary!.save(a); fatalError("stale writer") } catch WorldDiskStore.Failure.changed {}
        primary = nil
        primary = try WorldDiskStore(directory: root)
        precondition(primary!.recovered && primary!.snapshot == b)
        primary = nil
        try Data("truncated".utf8).write(to: file)
        try Data("truncated".utf8).write(to: root.appendingPathComponent("world_backup_1.json"))
        primary = try WorldDiskStore(directory: root)
        precondition(primary!.recovered && primary!.snapshot == a)
        primary = nil
        try Data("{\"version\":5}".utf8).write(to: file)
        do { _ = try WorldDiskStore(directory: root); fatalError("downgraded future save") }
        catch WorldDiskStore.Failure.incompatible {}
        try Data("broken".utf8).write(to: file)
        try FileManager.default.removeItem(at: root.appendingPathComponent("world_backup_2.json"))
        do { _ = try WorldDiskStore(directory: root); fatalError("overwrote damaged data") }
        catch WorldDiskStore.Failure.damaged {}
        let preserved = try String(contentsOf: file, encoding: .utf8)
        precondition(preserved == "broken")
        print("OK · writer exclusion, checkpoints, two-stage recovery, conflicts, version and damage protection")
    }
}
