import Foundation

@main
struct YouTubeAudioCheck {
    static func main() throws {
        let id = "XqoanTj5pNY"
        let source = "https://audio.googlevideo.com/videoplayback"
        let aac: [String: Any] = ["mimeType": "audio/mp4; codecs=\"mp4a.40.2\"", "url": source, "bitrate": 128000]
        var player: [String: Any] = [
            "playabilityStatus": ["status": "OK"], "videoDetails": ["videoId": id],
            "streamingData": ["adaptiveFormats": [
                aac.merging(["bitrate": 48000, "url": source + "?low"]) { $1 },
                aac.merging(["bitrate": 256000, "url": "http://audio.googlevideo.com"]) { $1 },
                aac.merging(["bitrate": 320000, "mimeType": "video/mp4"]) { $1 },
                aac,
            ]],
        ]
        let selected = try YouTubeAudio.audioURL(in: player, for: id)
        precondition(selected?.absoluteString == source)
        player["adSlots"] = [["id": "preroll"]]
        let preroll = try YouTubeAudio.audioURL(in: player, for: id)
        precondition(preroll == nil)
        do {
            _ = try YouTubeAudio.audioURL(in: player, for: "kJQP7kiw5Fk")
            preconditionFailure("Accepted audio for another recording")
        } catch { precondition(error.localizedDescription.contains("selected track")) }
        player["playabilityStatus"] = ["status": "UNPLAYABLE", "reason": "Track unavailable in this region"]
        do {
            _ = try YouTubeAudio.audioURL(in: player, for: id)
            preconditionFailure("Accepted an unplayable track")
        } catch { precondition(error.localizedDescription == "Track unavailable in this region") }
    }
}
