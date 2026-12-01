import AVFoundation
import SvelteNative
@preconcurrency import YouTubeKit

struct PlaybackTrack: Codable {
    let id: String
    let title: String
    let artist: String?
    let duration: Double
    var thumbnail: String? = nil
    var originalFile: String? = nil
}

struct PlaybackState: Codable {
    let repeatQueue: Bool
    let tracks: [PlaybackTrack]
    let index: Int?
    let position: Double
    let duration: Double
    let playing: Bool
    let prepared: Bool
    let error: String?
}

struct PlaybackProgress: Codable {
    let position: Double
    let duration: Double
    let prepared: Bool
}

@MainActor
final class Playback {
    private struct RemoteSource {
        let asset: AVAsset
        let gain: Float
    }

    private static let demo = [
        PlaybackTrack(id: "demo-first", title: "First tone", artist: nil, duration: 24),
        PlaybackTrack(id: "demo-second", title: "Second tone", artist: nil, duration: 24),
    ]
    private static let preloadSeconds: Double = 15

    private let player = AVQueuePlayer()
    private var repeatQueue = false
    private var tracks: [PlaybackTrack] = []
    private var isRemoteQueue = false
    private var remoteSources: [String: RemoteSource] = [:]
    private var isYouTubeQueue = false
    private var selectionRevision = 0
    private var wantsPlayback = false
    private var heardSeconds: Double = 0
    private var listenReported = false
    private var nativeSourceTasks: [String: Task<Void, Never>] = [:]
    private var failedPreloads: Set<String> = []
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
    private var resumptionObserver: NSObjectProtocol?
    private var resumeRevision: Int?
    private var routeObserver: NSObjectProtocol?
    private lazy var systemControls = SystemPlaybackControls { [weak self] command in
        guard let self else { return }
        switch command {
        case .play: if !self.wantsPlayback { self.toggle() }
        case .pause: self.interrupt()
        case .toggle: self.toggle()
        case .next: self.next()
        case .previous: self.previous()
        case .seek(let seconds): self.seek(to: seconds)
        }
    }
    var onChange: ((PlaybackState) -> Void)?
    var onProgress: ((PlaybackProgress) -> Void)?
    var onNeedSource: ((PlaybackTrack) -> Void)?
    var onListen: ((PlaybackTrack) -> Void)?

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
        observeInterruptions()
        routeObserver = NotificationCenter.default.addObserver(
            forName: AVAudioSession.routeChangeNotification, object: nil, queue: .main
        ) { [weak self] notification in
            guard let reason = notification.userInfo?[AVAudioSessionRouteChangeReasonKey] as? UInt,
                  reason == AVAudioSession.RouteChangeReason.oldDeviceUnavailable.rawValue else { return }
            MainActor.assumeIsolated { self?.interrupt() }
        }
        updateNowPlaying()
    }

    isolated deinit {
        if let timeObserver { player.removeTimeObserver(timeObserver) }
        if let endObserver { NotificationCenter.default.removeObserver(endObserver) }
        if let interruptionObserver { NotificationCenter.default.removeObserver(interruptionObserver) }
        if let resumptionObserver { NotificationCenter.default.removeObserver(resumptionObserver) }
        if let routeObserver { NotificationCenter.default.removeObserver(routeObserver) }
    }

    var module: NativeModule {
        NativeModule("playback") {
            Event("changed", of: PlaybackState.self)
            Event("progress", of: PlaybackProgress.self)
            Event("needSource", of: PlaybackTrack.self)
            Event("listened", of: PlaybackTrack.self)
            Function("snapshot") { () -> PlaybackState in self.snapshot() }
            Function("enqueue") { (track: PlaybackTrack, playNext: Bool, youTube: Bool) -> Void in
                self.enqueue(track, playNext: playNext, youTube: youTube)
            }
            Function("play") { (index: Int) -> Void in
                self.selectionRevision += 1
                self.start(index)
            }
            Function("setQueue") { (tracks: [PlaybackTrack], startIndex: Int, source: String, gain: Double, userAgent: String) -> Void in
                self.setRemoteQueue(tracks, startIndex: startIndex, source: source, gain: gain, userAgent: userAgent)
            }
            Function("playYouTube") { (tracks: [PlaybackTrack], startIndex: Int) async throws -> Void in
                try await self.playYouTube(tracks, startIndex: startIndex)
            }
            Function("resolveSource") { (trackId: String, source: String, gain: Double, userAgent: String) -> Void in
                self.resolveSource(trackId, source: source, gain: gain, userAgent: userAgent)
            }
            Function("failSource") { (trackId: String, message: String) -> Void in
                self.failSource(trackId, message: message)
            }
            Function("toggle") { () -> Void in self.toggle() }
            Function("toggleRepeat") { () -> Void in
                self.repeatQueue.toggle()
                self.publish()
            }
            Function("next") { () -> Void in self.next() }
            Function("previous") { () -> Void in self.previous() }
            Function("seek") { (seconds: Double) -> Void in self.seek(to: seconds) }
            Function("clear") { () -> Void in self.replaceQueue([]) }
            Function("reset") { () -> Void in self.replaceQueue(Self.demo) }
        }
    }

    private func updateNowPlaying() {
        systemControls.update(snapshot(), playing: playing, canSeek: duration > 0 && player.currentItem != nil)
    }

    private func snapshot() -> PlaybackState {
        PlaybackState(
            repeatQueue: repeatQueue, tracks: tracks, index: index, position: position, duration: duration, playing: wantsPlayback,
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

    private func replaceQueue(
        _ tracks: [PlaybackTrack], startIndex: Int? = nil, source: RemoteSource? = nil,
        youTube: Bool = false
    ) {
        player.pause()
        player.removeAllItems()
        statusObserver = nil
        deactivateAudioSession()
        self.tracks = tracks
        isRemoteQueue = startIndex != nil
        remoteSources = [:]
        for task in nativeSourceTasks.values { task.cancel() }
        nativeSourceTasks.removeAll()
        failedPreloads.removeAll()
        selectionRevision += 1
        wantsPlayback = false
        isYouTubeQueue = youTube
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
        if let startIndex, let source {
            remoteSources[tracks[startIndex].id] = source
            start(startIndex)
        } else {
            publish()
        }
    }

    private func enqueue(_ track: PlaybackTrack, playNext: Bool, youTube: Bool) {
        currentItemChanged()
        if !isRemoteQueue {
            for entry in tracks {
                if let url = Bundle.main.url(forResource: entry.id, withExtension: "m4a", subdirectory: "Media") {
                    remoteSources[entry.id] = RemoteSource(asset: AVURLAsset(url: url), gain: 1)
                }
            }
            isRemoteQueue = true
            isYouTubeQueue = youTube
        }
        let insertion = playNext ? (index ?? -1) + 1 : tracks.count
        if playNext, let upcomingItem {
            self.upcomingItem = nil
            player.remove(upcomingItem)
        }
        tracks.insert(track, at: insertion)
        if index == nil { index = 0; duration = tracks[0].duration }
        publish()
    }

    private func playYouTube(_ tracks: [PlaybackTrack], startIndex: Int) async throws {
        guard tracks.indices.contains(startIndex),
              tracks.allSatisfy({ track in
                  track.id.range(of: "^[A-Za-z0-9_-]{11}$", options: .regularExpression) != nil ||
                      (track.id.hasPrefix("original:") && Self.originalURL(for: track) != nil)
              }) else {
            throw NSError(domain: "Mellya.YouTube", code: 1, userInfo: [
                NSLocalizedDescriptionKey: "Invalid YouTube queue."
            ])
        }
        selectionRevision += 1
        let revision = selectionRevision
        let asset = try await Self.directAsset(for: tracks[startIndex])
        try Task.checkCancellation()
        guard selectionRevision == revision else { throw CancellationError() }
        replaceQueue(tracks, startIndex: startIndex, source: RemoteSource(asset: asset, gain: 1), youTube: true)
    }

    private static func originalURL(for track: PlaybackTrack) -> URL? {
        guard let file = track.originalFile, file.range(of: "^[0-9]+$", options: .regularExpression) != nil else { return nil }
        return URL(string: "https://raw.githubusercontent.com/Hazzz895/FckCensorData/refs/heads/main/tracks/\(file)")
    }

    private static func directAsset(for track: PlaybackTrack) async throws -> AVAsset {
        if let url = originalURL(for: track) {
            // GitHub serves extensionless audio as application/octet-stream. Detect MP3
            // from its bytes; other containers still use AVFoundation's normal detection.
            var request = URLRequest(url: url)
            request.setValue("bytes=0-9", forHTTPHeaderField: "Range")
            let (bytes, response) = try await URLSession.shared.bytes(for: request)
            guard let http = response as? HTTPURLResponse, (200...299).contains(http.statusCode) else {
                throw NSError(domain: "Mellya.Original", code: 2, userInfo: [
                    NSLocalizedDescriptionKey: "Could not load the original recording of “\(track.title)”."
                ])
            }
            var prefix: [UInt8] = []
            for try await byte in bytes.prefix(3) { prefix.append(byte) }
            let mp3 = prefix == Array("ID3".utf8) || (prefix.count >= 2 && prefix[0] == 0xff && prefix[1] & 0xe6 == 0xe2)
            let original = AVURLAsset(url: url, options: mp3 ? [AVURLAssetOverrideMIMETypeKey: "audio/mpeg"] : nil)
            if try await original.load(.isPlayable) { return original }
        }
        try Task.checkCancellation()
        guard track.originalFile == nil, !track.id.hasPrefix("original:") else {
            throw NSError(domain: "Mellya.Original", code: 1, userInfo: [
                NSLocalizedDescriptionKey: "The original recording is unavailable."
            ])
        }
        if let url = try await YouTubeAudio.url(for: track.id) {
            return AVURLAsset(url: url, options: [AVURLAssetHTTPUserAgentKey: YouTubeAudio.userAgent,
                                                  AVURLAssetPreferPreciseDurationAndTimingKey: true])
        }
        try Task.checkCancellation()
        let streams: [YouTubeKit.Stream]
        do {
            streams = try await YouTube(videoID: track.id, methods: [.local]).streams
        } catch let error as YouTubeKitError {
            try Task.checkCancellation()
            throw NSError(domain: "Mellya.YouTube", code: 2, userInfo: [
                NSLocalizedDescriptionKey: error.errorDescription ?? "Could not load audio for “\(track.title)” from YouTube Music. Try again or choose another track."
            ])
        }
        guard let stream = streams
            .filter({ $0.includesAudioTrack && !$0.includesVideoTrack && $0.fileExtension == .m4a && $0.isNativelyPlayable })
            .max(by: { ($0.bitrate ?? 0) < ($1.bitrate ?? 0) }),
              stream.url.scheme == "https" else {
            throw NSError(domain: "Mellya.YouTube", code: 2, userInfo: [
                NSLocalizedDescriptionKey: "YouTube did not return a playable AAC audio stream."
            ])
        }
        // Requesting the URL before its preroll deadline can permanently invalidate it.
        try await stream.waitUntilAvailable()
        try Task.checkCancellation()
        return AVURLAsset(url: stream.url, options: [AVURLAssetPreferPreciseDurationAndTimingKey: true])
    }

    private func setRemoteQueue(_ tracks: [PlaybackTrack], startIndex: Int, source: String, gain: Double, userAgent: String) {
        guard let url = validatedURL(source) else {
            error = "The track does not have a valid audio link."
            publish()
            return
        }
        guard tracks.indices.contains(startIndex) else { return }
        replaceQueue(tracks, startIndex: startIndex, source: remoteSource(url, gain: gain, userAgent: userAgent))
    }

    private func requestSourceIfNeeded(for track: PlaybackTrack) {
        guard !failedPreloads.contains(track.id) else { return }
        guard requestedSourceIds.insert(track.id).inserted else { return }
        guard isYouTubeQueue else {
            onNeedSource?(track)
            return
        }
        nativeSourceTasks[track.id] = Task { [weak self] in
            do {
                let asset = try await Playback.directAsset(for: track)
                guard !Task.isCancelled, let self else { return }
                self.nativeSourceTasks.removeValue(forKey: track.id)
                self.resolveSource(track.id, source: RemoteSource(asset: asset, gain: 1))
            } catch {
                guard !Task.isCancelled, let self else { return }
                self.nativeSourceTasks.removeValue(forKey: track.id)
                self.failSource(track.id, message: error.localizedDescription)
            }
        }
    }

    private func resolveSource(_ trackId: String, source: String, gain: Double, userAgent: String) {
        guard let url = validatedURL(source) else {
            failSource(trackId, message: "The track does not have a valid audio link.")
            return
        }
        resolveSource(trackId, source: remoteSource(url, gain: gain, userAgent: userAgent))
    }

    private func resolveSource(_ trackId: String, source: RemoteSource) {
        guard requestedSourceIds.remove(trackId) != nil else { return }
        remoteSources[trackId] = source

        if let index, tracks.indices.contains(index), tracks[index].id == trackId, activeItem == nil {
            if wantsPlayback { start(index) }
            return
        }
        if let index, tracks.indices.contains(index + 1), tracks[index + 1].id == trackId,
           upcomingItem == nil, let current = player.currentItem {
            if let next = item(at: index + 1), player.canInsert(next, after: current) {
                upcomingItem = next
                player.insert(next, after: current)
                publish()
            }
        }
    }

    private func remoteSource(_ url: URL, gain: Double, userAgent: String) -> RemoteSource {
        let options = userAgent.isEmpty ? nil : [AVURLAssetHTTPUserAgentKey: userAgent]
        return RemoteSource(asset: AVURLAsset(url: url, options: options), gain: clampedGain(gain))
    }

    private func failSource(_ trackId: String, message: String) {
        guard requestedSourceIds.remove(trackId) != nil else { return }
        if let index, tracks.indices.contains(index), tracks[index].id == trackId, activeItem == nil {
            fail(message)
        } else {
            failedPreloads.insert(trackId)
        }
    }

    private func item(at index: Int) -> AVPlayerItem? {
        if isRemoteQueue {
            guard let remote = remoteSources[tracks[index].id] else { return nil }
            let item = AVPlayerItem(asset: remote.asset)
            if isYouTubeQueue && (remote.asset as? AVURLAsset)?.url != Self.originalURL(for: tracks[index]) {
                let url = (remote.asset as? AVURLAsset)?.url
                let query = url.flatMap { URLComponents(url: $0, resolvingAgainstBaseURL: false)?.queryItems }
                let streamSeconds = query?.first(where: { $0.name == "dur" })?.value.flatMap { Double($0) }
                // AVPlayer can overestimate the timeline of remote AAC assets.
                let bounds = [streamSeconds, tracks[index].duration].compactMap { $0 }.filter { $0.isFinite && $0 > 0 }
                if let limit = bounds.min() {
                    item.forwardPlaybackEndTime = CMTime(seconds: limit, preferredTimescale: 600)
                }
            }
            return item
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

    private func interrupt() {
        selectionRevision += 1
        pause()
    }

    private func observeInterruptions() {
        let center = NotificationCenter.default
        let session = AVAudioSession.sharedInstance()
        if #available(iOS 27, *) {
            interruptionObserver = center.addObserver(forName: AVAudioSession.didBecomeInactiveNotification,
                                                      object: session, queue: .main) { [weak self] note in
                guard let context = note.userInfo?[AVAudioSession.deactivationContextKey] as? AVAudioSession.DeactivationContext,
                      context.source == .system else { return }
                MainActor.assumeIsolated { self?.beginInterruption() }
            }
            resumptionObserver = center.addObserver(forName: AVAudioSession.resumptionRecommendationNotification,
                                                    object: session, queue: .main) { [weak self] note in
                guard let context = note.userInfo?[AVAudioSession.resumptionContextKey] as? AVAudioSession.ResumptionContext else { return }
                let resume = context.recommendation == .shouldResume
                MainActor.assumeIsolated { self?.endInterruption(shouldResume: resume) }
            }
        } else {
            interruptionObserver = center.addObserver(forName: AVAudioSession.interruptionNotification,
                                                      object: session, queue: .main) { [weak self] note in
                guard let raw = note.userInfo?[AVAudioSessionInterruptionTypeKey] as? UInt else { return }
                let options = note.userInfo?[AVAudioSessionInterruptionOptionKey] as? UInt ?? 0
                MainActor.assumeIsolated {
                    switch AVAudioSession.InterruptionType(rawValue: raw) {
                    case .began: self?.beginInterruption()
                    case .ended: self?.endInterruption(shouldResume: AVAudioSession.InterruptionOptions(rawValue: options).contains(.shouldResume))
                    default: break
                    }
                }
            }
        }
    }

    private func beginInterruption() {
        if resumeRevision == selectionRevision { return }
        selectionRevision += 1
        resumeRevision = wantsPlayback ? selectionRevision : nil
        pause(deactivate: false)
    }

    private func endInterruption(shouldResume: Bool) {
        let shouldRestart = shouldResume && resumeRevision == selectionRevision && !wantsPlayback
        resumeRevision = nil
        if shouldRestart { toggle() }
    }

    private func pause(deactivate: Bool = true) {
        wantsPlayback = false
        playing = false
        player.pause()
        if deactivate { deactivateAudioSession() }
        publish()
    }

    private func start(_ index: Int) {
        guard tracks.indices.contains(index) else { return }
        wantsPlayback = true
        heardSeconds = 0
        listenReported = false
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
                failedPreloads.remove(tracks[index].id)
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
        selectionRevision += 1
        currentItemChanged()
        if wantsPlayback {
            pause()
        } else if player.currentItem == nil || error != nil {
            start(index ?? 0)
        } else {
            do {
                try activateAudioSession()
                wantsPlayback = true
                playing = true
                player.play()
                publish()
            } catch {
                fail("Could not resume the audio session.")
            }
        }
    }

    private func next() {
        selectionRevision += 1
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
        selectionRevision += 1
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

    private func playbackDuration(of item: AVPlayerItem) -> Double {
        let measured = item.duration.seconds
        let limit = item.forwardPlaybackEndTime.seconds
        if limit.isFinite, limit > 0 {
            return measured.isFinite && measured > 0 ? min(limit, measured) : limit
        }
        return measured.isFinite && measured > 0 ? measured : duration
    }

    private func seek(to seconds: Double) {
        guard seconds.isFinite, let current = player.currentItem else { return }
        let upper = playbackDuration(of: current)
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
            heardSeconds = 0
            listenReported = false
            duration = tracks[nextIndex].duration
            if isRemoteQueue, let remote = remoteSources[tracks[nextIndex].id] {
                player.volume = remote.gain
            }
            watch(current)
        } else if current == nil {
            if playing, repeatQueue, index == tracks.indices.last, !tracks.isEmpty {
                start(0)
                return
            }
            if playing, upcomingItem == nil, let index, tracks.indices.contains(index + 1) {
                start(index + 1)
                return
            }
            activeItem = nil
            upcomingItem = nil
            if playing { deactivateAudioSession() }
            playing = false
            wantsPlayback = false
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
                    if self.wantsPlayback, !self.retriedExpiredIds.contains(track.id) {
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
        let elapsed = seconds - position
        if elapsed > 0, elapsed <= 2 { heardSeconds += elapsed }
        position = seconds

        let measuredDuration = playbackDuration(of: current)
        let durationUpdated = measuredDuration.isFinite && measuredDuration > 0 && abs(measuredDuration - duration) > 0.5
        if measuredDuration.isFinite, measuredDuration > 0 { duration = measuredDuration }
        if isRemoteQueue, !tracks[index].id.hasPrefix("demo-"), !listenReported, heardSeconds >= 30 {
            listenReported = true
            onListen?(tracks[index])
        }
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
        onProgress?(PlaybackProgress(position: position, duration: duration, prepared: upcomingItem != nil))
    }

    private func ended() {
        guard playing, upcomingItem == nil, let index else { return }
        if tracks.indices.contains(index + 1) {
            start(index + 1)
        } else if repeatQueue {
            start(0)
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
