import AVKit
import Nuke
import NukeUI
import LRCLib
import SvelteNative
import SwiftUI

private struct RoutePickerAttributes: Decodable {}
private struct CoverAttributes: Decodable {
    let src: String
}

struct LyricLine: Codable {
    let time: Double
    let text: String
}

struct TrackLyrics: Codable {
    let plain: String?
    let lines: [LyricLine]
    let instrumental: Bool
}

private struct RoutePicker: UIViewRepresentable {
    func makeUIView(context: Context) -> AVRoutePickerView {
        let view = AVRoutePickerView()
        view.tintColor = .white
        return view
    }
    func updateUIView(_ view: AVRoutePickerView, context: Context) {}
}

@main
struct MainApp: App {
    private let runtime: SvelteRuntime

    init() {
        ImagePipeline.shared = ImagePipeline(configuration: .withDataCache)
        let lyrics = NativeModule("lyrics") {
            Function("lookup") { (artist: String, title: String, duration: Double) async throws -> TrackLyrics in
                let song = try await LRCLib().lyrics(artist: artist, track: title, duration: duration > 0 ? duration : nil)
                return TrackLyrics(plain: song?.plain, lines: song?.timedLines.map {
                    LyricLine(time: $0.time, text: $0.text)
                } ?? [], instrumental: song?.isInstrumental ?? false)
            }
        }
        let music = NativeModule("music") {
            Function("catalog") { (endpoint: String, value: String, params: String, continuation: String) async throws -> String in
                try await MusicService.catalog(endpoint, value, params, continuation)
            }
        }
        let playback = Playback()
        let runtime = SvelteRuntime(
            source: Self.source, modules: [playback.module, lyrics, music],
            components: [
                NativeComponent("airplaypicker", of: RoutePickerAttributes.self) { _, _ in RoutePicker() },
                NativeComponent("cachedcover", of: CoverAttributes.self) { _, attributes in
                    LazyImage(url: URL(string: attributes.src)) { state in
                        if let image = state.image { image.resizable().scaledToFill() }
                    }
                },
            ]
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

    private static var source: SvelteSource {
        #if DEBUG
            if let address = ProcessInfo.processInfo.environment["SVELTE_SOURCE"], let url = URL(string: address) {
                return .devServer(url)
            }
            #if targetEnvironment(simulator)
                return .devServer(URL(filePath: #filePath).deletingLastPathComponent().appending(path: "JavaScript/app.js"))
            #else
                return .devServer(Bundle.main.bundleURL.appending(path: "JavaScript/app.js"))
            #endif
        #else
            return .bundle(Bundle.main.bundleURL.appending(path: "JavaScript/app.js"))
        #endif
    }

    var body: some Scene {
        WindowGroup {
            SvelteView(runtime: runtime)
                .colorSchemeScope(.window)
                .font(.custom("MedeoSans-Regular", size: 17, relativeTo: .body))
                .background {
                    VStack(spacing: 0) {
                        Color(uiColor: .systemBackground)
                        Color(white: 25.0 / 255)
                    }.ignoresSafeArea()
                }
        }
    }
}
