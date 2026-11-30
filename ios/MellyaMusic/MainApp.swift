import SvelteSwiftUI
import SwiftUI

@main
struct MainApp: App {
    private let runtime: SvelteRuntime

    init() {
        let playback = Playback()
        let runtime = SvelteRuntime(
            source: Self.source, reloadsOnChange: Self.reloadsOnChange, modules: [playback.module]
        )
        playback.onChange = { [weak runtime] state in
            runtime?.emit("changed", from: "playback", state)
        }
        playback.onNeedSource = { [weak runtime] track in
            runtime?.emit("needSource", from: "playback", track)
        }
        playback.onListen = { [weak runtime] track in
            runtime?.emit("listened", from: "playback", track)
        }
        playback.onProgress = { [weak runtime] progress in
            runtime?.emit("progress", from: "playback", progress)
        }
        self.runtime = runtime
        runtime.start()
    }

    private static var source: URL {
        #if DEBUG
            if let address = ProcessInfo.processInfo.environment["SVELTE_SOURCE"], let url = URL(string: address) {
                return url
            }
        #endif
        #if DEBUG && targetEnvironment(simulator)
            return URL(filePath: #filePath).deletingLastPathComponent().appending(path: "JavaScript/app.js")
        #else
            return Bundle.main.bundleURL.appending(path: "JavaScript/app.js")
        #endif
    }

    private static var reloadsOnChange: Bool {
        #if DEBUG
            true
        #else
            false
        #endif
    }

    var body: some Scene {
        WindowGroup {
            SvelteView(runtime: runtime)
                .preferredColorScheme(.dark)
        }
    }
}
