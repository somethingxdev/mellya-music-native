// swift-tools-version: 6.0
import PackageDescription

let package = Package(
    name: "PlayerSnapshots",
    platforms: [.macOS(.v14)],
    dependencies: [.package(url: "https://github.com/pointfreeco/swift-snapshot-testing.git", exact: "1.19.7")],
    targets: [.testTarget(name: "PlayerSnapshotTests", dependencies: [
        .product(name: "SnapshotTesting", package: "swift-snapshot-testing")
    ], exclude: ["__Snapshots__"])]
)
