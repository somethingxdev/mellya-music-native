import Foundation
import SnapshotTesting
import XCTest

final class PlayerSnapshotTests: XCTestCase {
    func testPlayer() throws {
        let directory = try XCTUnwrap(ProcessInfo.processInfo.environment["PLAYER_SCENES"])
        for scene in ["compact", "expanded"] {
            let url = URL(fileURLWithPath: directory).appendingPathComponent("testPlayer.\(scene).txt")
            let tree = try String(contentsOf: url, encoding: .utf8)
            assertSnapshot(of: tree, as: .lines, named: scene)
        }
    }
}
