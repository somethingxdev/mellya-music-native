import MediaPlayer
import UIKit

@MainActor
final class SystemPlaybackControls {
    enum Command: Sendable { case play, pause, toggle, next, previous, seek(Double) }
    private let center = MPRemoteCommandCenter.shared()
    private var targets: [(MPRemoteCommand, Any)] = []
    private var artworkURL: URL?
    private var artwork: MPMediaItemArtwork?
    private var artworkTask: Task<Void, Never>?

    init(perform: @escaping @MainActor @Sendable (Command) -> Void) {
        let commands: [(MPRemoteCommand, Command)] = [
            (center.playCommand, .play), (center.pauseCommand, .pause),
            (center.togglePlayPauseCommand, .toggle), (center.nextTrackCommand, .next),
            (center.previousTrackCommand, .previous),
        ]
        for (command, action) in commands {
            targets.append((command, command.addTarget { _ in
                Task { @MainActor in perform(action) }
                return .success
            }))
        }
        let seek = center.changePlaybackPositionCommand
        targets.append((seek, seek.addTarget { event in
            guard let seconds = (event as? MPChangePlaybackPositionCommandEvent)?.positionTime else { return .commandFailed }
            Task { @MainActor in perform(.seek(seconds)) }
            return .success
        }))
    }

    isolated deinit {
        artworkTask?.cancel()
        for (command, token) in targets { command.removeTarget(token) }
    }

    func update(_ state: PlaybackState, playing: Bool, canSeek: Bool) {
        let index = state.index ?? -1
        center.playCommand.isEnabled = !state.tracks.isEmpty
        center.pauseCommand.isEnabled = !state.tracks.isEmpty
        center.togglePlayPauseCommand.isEnabled = !state.tracks.isEmpty
        center.nextTrackCommand.isEnabled = index >= 0 && state.tracks.indices.contains(index + 1)
        center.previousTrackCommand.isEnabled = state.tracks.indices.contains(index)
        center.changePlaybackPositionCommand.isEnabled = canSeek
        guard state.tracks.indices.contains(index) else {
            updateArtwork(nil)
            MPNowPlayingInfoCenter.default().nowPlayingInfo = nil
            return
        }
        let track = state.tracks[index]
        let url = track.thumbnail.flatMap { URL(string: $0) }
        updateArtwork(url?.scheme == "https" && url?.host != nil ? url : nil)
        var info: [String: Any] = [
            MPMediaItemPropertyTitle: track.title,
            MPMediaItemPropertyPlaybackDuration: state.duration,
            MPNowPlayingInfoPropertyElapsedPlaybackTime: state.position,
            MPNowPlayingInfoPropertyPlaybackRate: playing ? 1.0 : 0.0,
        ]
        if let artist = track.artist, !artist.isEmpty { info[MPMediaItemPropertyArtist] = artist }
        info[MPMediaItemPropertyArtwork] = artwork
        MPNowPlayingInfoCenter.default().nowPlayingInfo = info
    }

    private func updateArtwork(_ url: URL?) {
        guard url != artworkURL else { return }
        artworkTask?.cancel()
        artworkURL = url
        artwork = nil
        guard let url else { return }
        artworkTask = Task { [weak self] in
            guard let (data, response) = try? await URLSession.shared.data(from: url),
                  let http = response as? HTTPURLResponse, (200..<300).contains(http.statusCode),
                  !Task.isCancelled, let self, self.artworkURL == url,
                  let image = UIImage(data: data) else { return }
            self.artwork = MPMediaItemArtwork(boundsSize: image.size) { @Sendable _ in image }
            MPNowPlayingInfoCenter.default().nowPlayingInfo?[MPMediaItemPropertyArtwork] = self.artwork
        }
    }
}
