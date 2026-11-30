import AVFoundation
import MediaPlayer
import SvelteSwiftUI

struct PlaybackTrack: Codable {
    let id: String
    let title: String
    let artist: String?
    let duration: Double
    var thumbnail: String? = nil
}

struct PlaybackState: Codable {
    let tracks: [PlaybackTrack]
    let index: Int?
    let position: Double
    let duration: Double
    let playing: Bool
    let prepared: Bool
    let error: String?
}

@MainActor
final class Playback {
    private struct RemoteSource {
        let url: URL
        let gain: Float
        let userAgent: String
    }

    private static let demo = [
        PlaybackTrack(id: "demo-first", title: "First tone", artist: nil, duration: 24),
        PlaybackTrack(id: "demo-second", title: "Second tone", artist: nil, duration: 24),
    ]
    private static let preloadSeconds: Double = 15

    private let player = AVQueuePlayer()
    private var tracks = Playback.demo
    private var isRemoteQueue = false
    private var remoteSources: [String: RemoteSource] = [:]
    private var requestedSourceIds: Set<String> = []
    private var retriedExpiredIds: Set<String> = []
    private var index: Int?
    private var activeItem: AVPlayerItem?
    private var upcomingItem: AVPlayerItem?
    private var position: Double = 0
    private var duration: Double = 0
    private var playing = false
    private var error: String?
    private var timeObserver: Any?
    private var itemObserver: NSKeyValueObservation?
    private var statusObserver: NSKeyValueObservation?
    private var endObserver: NSObjectProtocol?
    private var interruptionObserver: NSObjectProtocol?
    private var routeObserver: NSObjectProtocol?
    private var commandTargets: [(MPRemoteCommand, Any)] = []
    var onChange: ((PlaybackState) -> Void)?
    var onNeedSource: ((PlaybackTrack) -> Void)?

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
        routeObserver = NotificationCenter.default.addObserver(
            forName: AVAudioSession.routeChangeNotification, object: nil, queue: .main
        ) { [weak self] notification in
            guard let reason = notification.userInfo?[AVAudioSessionRouteChangeReasonKey] as? UInt,
                  reason == AVAudioSession.RouteChangeReason.oldDeviceUnavailable.rawValue else { return }
            Task { @MainActor [weak self] in self?.pause() }
        }
        configureRemoteCommands()
        updateNowPlaying()
    }

    isolated deinit {
        if let timeObserver { player.removeTimeObserver(timeObserver) }
        if let endObserver { NotificationCenter.default.removeObserver(endObserver) }
        if let interruptionObserver { NotificationCenter.default.removeObserver(interruptionObserver) }
        if let routeObserver { NotificationCenter.default.removeObserver(routeObserver) }
        for (command, token) in commandTargets {
            command.removeTarget(token)
        }
    }

    var module: NativeModule {
        NativeModule("playback") {
            Event("changed", of: PlaybackState.self)
            Event("needSource", of: PlaybackTrack.self)
            Function("snapshot") { () -> PlaybackState in self.snapshot() }
            Function("play") { (index: Int) -> Void in self.start(index) }
            Function("playRemote") { (track: PlaybackTrack, source: String, gain: Double) -> Void in
                self.setRemoteQueue([track], startIndex: 0, source: source, gain: gain, userAgent: "")
            }
            Function("setQueue") { (tracks: [PlaybackTrack], startIndex: Int, source: String, gain: Double, userAgent: String) -> Void in
                self.setRemoteQueue(tracks, startIndex: startIndex, source: source, gain: gain, userAgent: userAgent)
            }
            Function("resolveSource") { (trackId: String, source: String, gain: Double, userAgent: String) -> Void in
                self.resolveSource(trackId, source: source, gain: gain, userAgent: userAgent)
            }
            Function("failSource") { (trackId: String, message: String) -> Void in
                self.failSource(trackId, message: message)
            }
            Function("toggle") { () -> Void in self.toggle() }
            Function("next") { () -> Void in self.next() }
            Function("previous") { () -> Void in self.previous() }
            Function("seek") { (seconds: Double) -> Void in self.seek(to: seconds) }
            Function("clear") { () -> Void in self.replaceQueue([]) }
            Function("reset") { () -> Void in self.replaceQueue(Self.demo) }
        }
    }

    private func configureRemoteCommands() {
        let center = MPRemoteCommandCenter.shared()
        commandTargets.append((center.playCommand, center.playCommand.addTarget { [weak self] _ in
            Task { @MainActor [weak self] in
                guard let self, !self.playing else { return }
                self.toggle()
            }
            return .success
        }))
        commandTargets.append((center.pauseCommand, center.pauseCommand.addTarget { [weak self] _ in
            Task { @MainActor [weak self] in
                guard let self, self.playing else { return }
                self.pause()
            }
            return .success
        }))
        commandTargets.append((center.togglePlayPauseCommand, center.togglePlayPauseCommand.addTarget { [weak self] _ in
            Task { @MainActor [weak self] in self?.toggle() }
            return .success
        }))
        commandTargets.append((center.nextTrackCommand, center.nextTrackCommand.addTarget { [weak self] _ in
            Task { @MainActor [weak self] in self?.next() }
            return .success
        }))
        commandTargets.append((center.previousTrackCommand, center.previousTrackCommand.addTarget { [weak self] _ in
            Task { @MainActor [weak self] in self?.previous() }
            return .success
        }))
        commandTargets.append((center.changePlaybackPositionCommand, center.changePlaybackPositionCommand.addTarget { [weak self] event in
            guard let positionEvent = event as? MPChangePlaybackPositionCommandEvent else { return .commandFailed }
            let seconds = positionEvent.positionTime
            Task { @MainActor [weak self] in self?.seek(to: seconds) }
            return .success
        }))
    }

    private func updateNowPlaying() {
        let center = MPRemoteCommandCenter.shared()
        let currentIndex = index ?? -1
        center.playCommand.isEnabled = !tracks.isEmpty
        center.pauseCommand.isEnabled = !tracks.isEmpty
        center.togglePlayPauseCommand.isEnabled = !tracks.isEmpty
        center.nextTrackCommand.isEnabled = currentIndex >= 0 && currentIndex + 1 < tracks.count
        center.previousTrackCommand.isEnabled = currentIndex >= 0 && !tracks.isEmpty
        center.changePlaybackPositionCommand.isEnabled = duration > 0 && player.currentItem != nil

        guard let index, tracks.indices.contains(index) else {
            MPNowPlayingInfoCenter.default().nowPlayingInfo = nil
            return
        }
        let track = tracks[index]
        var info: [String: Any] = [
            MPMediaItemPropertyTitle: track.title,
            MPMediaItemPropertyPlaybackDuration: duration,
            MPNowPlayingInfoPropertyElapsedPlaybackTime: position,
            MPNowPlayingInfoPropertyPlaybackRate: playing ? 1.0 : 0.0,
        ]
        if let artist = track.artist, !artist.isEmpty {
            info[MPMediaItemPropertyArtist] = artist
        }
        MPNowPlayingInfoCenter.default().nowPlayingInfo = info
    }

    private func snapshot() -> PlaybackState {
        PlaybackState(
            tracks: tracks, index: index, position: position, duration: duration, playing: playing,
            prepared: upcomingItem != nil, error: error
        )
    }

    private func publish() {
        updateNowPlaying()
        onChange?(snapshot())
    }

    private func validatedURL(_ source: String) -> URL? {
        guard let url = URL(string: source), url.scheme == "https", url.host != nil else { return nil }
        return url
    }

    private func clampedGain(_ gain: Double) -> Float {
        Float(min(1, max(0, gain)))
    }

    private func replaceQueue(_ tracks: [PlaybackTrack]) {
        player.pause()
        player.removeAllItems()
        statusObserver = nil
        deactivateAudioSession()
        self.tracks = tracks
        isRemoteQueue = false
        remoteSources = [:]
        requestedSourceIds = []
        retriedExpiredIds = []
        player.volume = 1
        index = nil
        activeItem = nil
        upcomingItem = nil
        position = 0
        duration = 0
        playing = false
        error = nil
        publish()
    }

    private func setRemoteQueue(_ tracks: [PlaybackTrack], startIndex: Int, source: String, gain: Double, userAgent: String) {
        guard let url = validatedURL(source) else {
            error = "The track does not have a valid audio link."
            publish()
            return
        }
        guard tracks.indices.contains(startIndex) else { return }
        player.pause()
        player.removeAllItems()
        statusObserver = nil
        deactivateAudioSession()
        self.tracks = tracks
        isRemoteQueue = true
        remoteSources = [
            tracks[startIndex].id: RemoteSource(url: url, gain: clampedGain(gain), userAgent: userAgent)
        ]
        requestedSourceIds = []
        retriedExpiredIds = []
        index = nil
        activeItem = nil
        upcomingItem = nil
        position = 0
        duration = 0
        playing = false
        error = nil
        start(startIndex)
    }

    private func requestSourceIfNeeded(for track: PlaybackTrack) {
        guard !requestedSourceIds.contains(track.id) else { return }
        requestedSourceIds.insert(track.id)
        onNeedSource?(track)
    }

    private func resolveSource(_ trackId: String, source: String, gain: Double, userAgent: String) {
        requestedSourceIds.remove(trackId)
        guard let url = validatedURL(source) else {
            failSource(trackId, message: "The track does not have a valid audio link.")
            return
        }
        let resolved = RemoteSource(url: url, gain: clampedGain(gain), userAgent: userAgent)
        remoteSources[trackId] = resolved

        if let index, tracks.indices.contains(index), tracks[index].id == trackId, activeItem == nil {
            start(index)
            return
        }
        if let index, tracks.indices.contains(index + 1), tracks[index + 1].id == trackId,
           upcomingItem == nil, let current = player.currentItem {
            let next = makeRemoteItem(resolved)
            if player.canInsert(next, after: current) {
                upcomingItem = next
                player.insert(next, after: current)
                publish()
            }
        }
    }

    private func makeRemoteItem(_ remote: RemoteSource) -> AVPlayerItem {
        if remote.userAgent.isEmpty {
            return AVPlayerItem(url: remote.url)
        }
        let asset = AVURLAsset(
            url: remote.url,
            options: ["AVURLAssetHTTPHeaderFieldsKey": ["User-Agent": remote.userAgent]]
        )
        return AVPlayerItem(asset: asset)
    }

    private func failSource(_ trackId: String, message: String) {
        requestedSourceIds.remove(trackId)
        if let index, tracks.indices.contains(index), tracks[index].id == trackId, activeItem == nil {
            fail(message)
        }
    }

    private func item(at index: Int) -> AVPlayerItem? {
        if isRemoteQueue {
            guard let remote = remoteSources[tracks[index].id] else { return nil }
            return makeRemoteItem(remote)
        }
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
        statusObserver = nil
        self.index = index
        activeItem = nil
        upcomingItem = nil
        position = 0
        duration = tracks[index].duration
        playing = false
        error = nil

        if isRemoteQueue {
            guard let remote = remoteSources[tracks[index].id] else {
                requestSourceIfNeeded(for: tracks[index])
                publish()
                return
            }
            player.volume = remote.gain
        } else {
            player.volume = 1
        }

        guard let item = item(at: index) else {
            return fail(isRemoteQueue ? "The track could not be loaded." : "The bundled audio file is missing.")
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

    private func previous() {
        currentItemChanged()
        guard let index, tracks.indices.contains(index) else { return }
        if position > 3 || index == 0 {
            if player.currentItem != nil {
                seek(to: 0)
            } else {
                start(index)
            }
        } else {
            start(index - 1)
        }
    }

    private func seek(to seconds: Double) {
        guard seconds.isFinite, let current = player.currentItem else { return }
        let measured = current.duration.seconds
        let upper = max(duration, measured.isFinite ? measured : 0)
        let target = upper > 0 ? min(max(0, seconds), upper) : max(0, seconds)
        position = target
        current.seek(
            to: CMTime(seconds: target, preferredTimescale: 600),
            toleranceBefore: .zero,
            toleranceAfter: .zero,
            completionHandler: nil
        )
        publish()
    }

    private func currentItemChanged() {
        let current = player.currentItem
        guard current !== activeItem else { return }
        statusObserver = nil
        if let current, current === upcomingItem, let index {
            let nextIndex = index + 1
            self.index = nextIndex
            activeItem = current
            upcomingItem = nil
            position = 0
            duration = tracks[nextIndex].duration
            if isRemoteQueue, let remote = remoteSources[tracks[nextIndex].id] {
                player.volume = remote.gain
            }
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
            if error == nil { position = max(position, duration) }
        }
        publish()
    }

    private func watch(_ item: AVPlayerItem) {
        statusObserver = item.observe(\.status, options: [.initial, .new]) { [weak self] _, _ in
            Task { @MainActor [weak self] in
                guard let self, let current = self.player.currentItem, current.status == .failed else { return }
                if self.isRemoteQueue, let index = self.index, self.tracks.indices.contains(index) {
                    let track = self.tracks[index]
                    if !self.retriedExpiredIds.contains(track.id) {
                        self.retriedExpiredIds.insert(track.id)
                        self.remoteSources.removeValue(forKey: track.id)
                        self.start(index)
                        return
                    }
                }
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

        let measuredDuration = current.duration.seconds
        let durationUpdated = measuredDuration.isFinite && measuredDuration > 0 && abs(measuredDuration - duration) > 0.5
        if measuredDuration.isFinite, measuredDuration > 0 { duration = measuredDuration }
        let nextIndex = index + 1
        if measuredDuration.isFinite, measuredDuration > 0, measuredDuration - seconds <= Self.preloadSeconds,
           upcomingItem == nil, tracks.indices.contains(nextIndex) {
            if let next = item(at: nextIndex), player.canInsert(next, after: current) {
                upcomingItem = next
                player.insert(next, after: current)
            } else if isRemoteQueue {
                requestSourceIfNeeded(for: tracks[nextIndex])
            }
        }
        if durationUpdated {
            updateNowPlaying()
        }
        onChange?(snapshot())
    }

    private func ended() {
        guard playing, upcomingItem == nil, let index else { return }
        if tracks.indices.contains(index + 1) {
            start(index + 1)
        } else {
            position = max(position, duration)
            player.removeAllItems()
            pause()
        }
    }

    private func fail(_ message: String) {
        error = message
        pause()
    }
}
