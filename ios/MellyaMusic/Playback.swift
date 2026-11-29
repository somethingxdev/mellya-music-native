import AVFoundation
import SvelteSwiftUI

struct DemoTrack: Codable {
    let id: String
    let title: String
    let duration: Double
}

struct PlaybackState: Codable {
    let tracks: [DemoTrack]
    let index: Int?
    let position: Double
    let playing: Bool
    let prepared: Bool
    let error: String?
}

@MainActor
final class Playback {
    private static let demo = [
        DemoTrack(id: "demo-first", title: "First tone", duration: 24),
        DemoTrack(id: "demo-second", title: "Second tone", duration: 24),
    ]
    private static let preloadSeconds: Double = 15

    private let player = AVQueuePlayer()
    private var tracks = Playback.demo
    private var index: Int?
    private var activeItem: AVPlayerItem?
    private var upcomingItem: AVPlayerItem?
    private var position: Double = 0
    private var playing = false
    private var error: String?
    private var timeObserver: Any?
    private var itemObserver: NSKeyValueObservation?
    private var statusObserver: NSKeyValueObservation?
    private var endObserver: NSObjectProtocol?
    private var interruptionObserver: NSObjectProtocol?
    var onChange: ((PlaybackState) -> Void)?

    init() {
        player.actionAtItemEnd = .advance
        itemObserver = player.observe(\.currentItem, options: [.new]) { [weak self] _, _ in
            Task { @MainActor [weak self] in self?.currentItemChanged() }
        }
        timeObserver = player.addPeriodicTimeObserver(
            forInterval: CMTime(seconds: 0.25, preferredTimescale: 600),
            queue: .main
        ) { [weak self] _ in
            MainActor.assumeIsolated { self?.tick() }
        }
        endObserver = NotificationCenter.default.addObserver(
            forName: AVPlayerItem.didPlayToEndTimeNotification, object: nil, queue: .main
        ) { [weak self] notification in
            guard let item = notification.object as? AVPlayerItem else { return }
            let itemID = ObjectIdentifier(item)
            Task { @MainActor [weak self] in
                guard let self, let activeItem = self.activeItem, ObjectIdentifier(activeItem) == itemID else { return }
                self.ended()
            }
        }
        interruptionObserver = NotificationCenter.default.addObserver(
            forName: AVAudioSession.interruptionNotification, object: nil, queue: .main
        ) { [weak self] notification in
            guard let type = notification.userInfo?[AVAudioSessionInterruptionTypeKey] as? UInt,
                  type == AVAudioSession.InterruptionType.began.rawValue else { return }
            Task { @MainActor [weak self] in self?.pause() }
        }
    }

    isolated deinit {
        if let timeObserver { player.removeTimeObserver(timeObserver) }
        if let endObserver { NotificationCenter.default.removeObserver(endObserver) }
        if let interruptionObserver { NotificationCenter.default.removeObserver(interruptionObserver) }
    }

    var module: NativeModule {
        NativeModule("playback") {
            Event("changed", of: PlaybackState.self)
            Function("snapshot") { () -> PlaybackState in self.snapshot() }
            Function("play") { (index: Int) -> Void in self.start(index) }
            Function("toggle") { () -> Void in self.toggle() }
            Function("next") { () -> Void in self.next() }
            Function("clear") { () -> Void in self.replaceQueue([]) }
            Function("reset") { () -> Void in self.replaceQueue(Self.demo) }
        }
    }

    private func snapshot() -> PlaybackState {
        PlaybackState(
            tracks: tracks, index: index, position: position, playing: playing,
            prepared: upcomingItem != nil, error: error
        )
    }

    private func publish() {
        onChange?(snapshot())
    }

    private func replaceQueue(_ tracks: [DemoTrack]) {
        player.pause()
        player.removeAllItems()
        deactivateAudioSession()
        self.tracks = tracks
        index = nil
        activeItem = nil
        upcomingItem = nil
        position = 0
        playing = false
        error = nil
        publish()
    }

    private func item(at index: Int) -> AVPlayerItem? {
        guard let url = Bundle.main.url(
            forResource: tracks[index].id, withExtension: "m4a", subdirectory: "Media"
        ) else { return nil }
        return AVPlayerItem(url: url)
    }

    private func activateAudioSession() throws {
        let session = AVAudioSession.sharedInstance()
        try session.setCategory(.playback, mode: .default)
        try session.setActive(true)
    }

    private func deactivateAudioSession() {
        try? AVAudioSession.sharedInstance().setActive(false, options: .notifyOthersOnDeactivation)
    }

    private func pause() {
        playing = false
        player.pause()
        deactivateAudioSession()
        publish()
    }

    private func start(_ index: Int) {
        guard tracks.indices.contains(index) else { return }
        player.pause()
        player.removeAllItems()
        self.index = index
        activeItem = nil
        upcomingItem = nil
        position = 0
        playing = false
        error = nil
        guard let item = item(at: index) else {
            return fail("The bundled audio file is missing.")
        }
        do {
            try activateAudioSession()
            activeItem = item
            player.insert(item, after: nil)
            watch(item)
            playing = true
            player.play()
            publish()
        } catch {
            fail("Could not start the audio session.")
        }
    }

    private func toggle() {
        currentItemChanged()
        if playing {
            pause()
        } else if player.currentItem == nil || error != nil {
            start(index ?? 0)
        } else {
            do {
                try activateAudioSession()
                playing = true
                player.play()
                publish()
            } catch {
                fail("Could not resume the audio session.")
            }
        }
    }

    private func next() {
        currentItemChanged()
        let nextIndex = (index ?? -1) + 1
        guard tracks.indices.contains(nextIndex) else { return }
        if playing, upcomingItem != nil {
            player.advanceToNextItem()
            currentItemChanged()
        } else {
            start(nextIndex)
        }
    }

    private func currentItemChanged() {
        let current = player.currentItem
        guard current !== activeItem else { return }
        statusObserver = nil
        if let current, current === upcomingItem, let index {
            self.index = index + 1
            activeItem = current
            upcomingItem = nil
            position = 0
            watch(current)
        } else if current == nil {
            if playing, upcomingItem == nil, let index, tracks.indices.contains(index + 1) {
                start(index + 1)
                return
            }
            activeItem = nil
            upcomingItem = nil
            if playing { deactivateAudioSession() }
            playing = false
            if let index, error == nil { position = tracks[index].duration }
        }
        publish()
    }

    private func watch(_ item: AVPlayerItem) {
        statusObserver = item.observe(\.status, options: [.initial, .new]) { [weak self] _, _ in
            Task { @MainActor [weak self] in
                guard let self, let current = self.player.currentItem, current.status == .failed else { return }
                self.fail(current.error?.localizedDescription ?? "This track could not be played.")
            }
        }
    }

    private func tick() {
        currentItemChanged()
        guard playing, let index, let current = player.currentItem else { return }
        let seconds = player.currentTime().seconds
        guard seconds.isFinite else { return }
        position = seconds

        let duration = current.duration.seconds
        let nextIndex = index + 1
        if duration.isFinite, duration > 0, duration - seconds <= Self.preloadSeconds,
           upcomingItem == nil, tracks.indices.contains(nextIndex),
           let next = item(at: nextIndex), player.canInsert(next, after: current) {
            upcomingItem = next
            player.insert(next, after: current)
        }
        publish()
    }

    private func ended() {
        guard playing, upcomingItem == nil, let index else { return }
        if tracks.indices.contains(index + 1) {
            start(index + 1)
        } else {
            position = tracks[index].duration
            player.removeAllItems()
            pause()
        }
    }

    private func fail(_ message: String) {
        error = message
        pause()
    }
}
