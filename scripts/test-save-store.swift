// swiftc macos/WorldDiskStore.swift scripts/test-save-store.swift -o /tmp/test-store && /tmp/test-store
import Foundation

@main struct SaveStoreChecks {
    @MainActor static func main() async throws {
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
        // A slot cache hit still validates the outer envelope and manifests.
        let missingPort = #"{"id":"ferry","from":"tribe_qinglan","to":"lost","kind":"trade","elapsed":6,"duration":32,"cargo":{"food":4}}"#
        let invalid = [
            c.replacingOccurrences(of: #""era":1"#, with: #""era":9"#),
            c.replacingOccurrences(of: #"\"gx\":0"#, with: #"\"gx\":1"#),
            #"{"voyages":["# + missingPort + "]," + c.dropFirst()
        ]
        for value in invalid {
            precondition(value != c)
            do { try primary!.save(value); fatalError("cache skipped validation") } catch {}
            precondition(primary!.snapshot == c)
        }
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
        let isolated = root.appendingPathComponent("queued")
        let queue = WorldSaveQueue(store: try WorldDiskStore(directory: isolated))
        var writes: [Bool] = []
        var failures = 0
        queue.didWrite = { checkpoint, error in
            if error != nil { failures += 1 } else { writes.append(checkpoint) }
        }
        queue.submit(a)
        queue.submit(c)
        queue.submit(b)
        queue.submit(c, checkpoint: true)
        queue.submit(b)
        queue.submit(a)
        precondition(queue.snapshot == nil)
        await withCheckedContinuation { continuation in
            queue.whenDrained { continuation.resume() }
        }
        precondition(writes == [false, false, true, false] && queue.snapshot == a)
        let checkpoint = try String(contentsOf: isolated.appendingPathComponent("world_backup_1.json"), encoding: .utf8)
        precondition(checkpoint == b)
        queue.submit("invalid", checkpoint: true)
        await withCheckedContinuation { continuation in
            queue.whenDrained { continuation.resume() }
        }
        precondition(failures == 1 && queue.snapshot == a)
        queue.submit(b)
        await withCheckedContinuation { continuation in
            queue.whenDrained { continuation.resume() }
        }
        let final = try String(contentsOf: isolated.appendingPathComponent("world_save.json"), encoding: .utf8)
        precondition(final == b && queue.snapshot == final)
        print("OK · coalescing, ordered checkpoint, failure isolation and quit drain")
        print("OK · writer exclusion, checkpoints, two-stage recovery, conflicts, version and damage protection")
    }
}
