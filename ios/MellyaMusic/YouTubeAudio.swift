import Foundation

enum YouTubeAudio {
    static let userAgent = "Mozilla/5.0 (Macintosh; Intel Mac OS X 14_6) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Safari/605.1.15"

    static func url(for videoID: String) async throws -> URL? {
        let session = try await request("visitor_id")
        guard let context = session["responseContext"] as? [String: Any],
              let visitor = context["visitorData"] as? String, !visitor.isEmpty else {
            throw failure("Could not start a YouTube Music session. Try again.")
        }
        let player = try await request("player", videoID: videoID, visitor: visitor)
        return try audioURL(in: player, for: videoID)
    }

    private static func request(_ method: String, videoID: String? = nil, visitor: String? = nil) async throws -> [String: Any] {
        try Task.checkCancellation()
        var client = [
            "clientName": "VISIONOS", "clientVersion": "0.1", "deviceMake": "Apple",
            "deviceModel": "RealityDevice14,1", "osName": "VISION_OS", "osVersion": "1.3",
            "hl": "en", "userAgent": userAgent,
        ]
        client["visitorData"] = visitor
        var body: [String: Any] = ["context": ["client": client]]
        body["videoId"] = videoID
        var request = URLRequest(url: URL(string: "https://music.youtube.com/youtubei/v1/\(method)?prettyPrint=false")!)
        request.httpMethod = "POST"
        request.timeoutInterval = 15
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        request.setValue(userAgent, forHTTPHeaderField: "User-Agent")
        request.setValue("101", forHTTPHeaderField: "X-YouTube-Client-Name")
        request.setValue(client["clientVersion"], forHTTPHeaderField: "X-YouTube-Client-Version")
        request.setValue(visitor, forHTTPHeaderField: "X-Goog-Visitor-Id")
        request.httpBody = try JSONSerialization.data(withJSONObject: body)
        let (data, response) = try await URLSession.shared.data(for: request)
        guard let http = response as? HTTPURLResponse, (200..<300).contains(http.statusCode) else {
            throw failure("YouTube Music did not accept the playback request. Try again later.")
        }
        guard let payload = (try? JSONSerialization.jsonObject(with: data)) as? [String: Any] else {
            throw failure("YouTube Music returned an unreadable playback response. Try again.")
        }
        return payload
    }

    static func audioURL(in player: [String: Any], for videoID: String) throws -> URL? {
        let status = player["playabilityStatus"] as? [String: Any]
        guard status?["status"] as? String == "OK" else {
            throw failure(status?["reason"] as? String ?? "This track is unavailable on YouTube Music. Try another track.")
        }
        guard let details = player["videoDetails"] as? [String: Any], details["videoId"] as? String == videoID else {
            throw failure("YouTube Music did not return the selected track. Try again.")
        }
        // Let YouTubeKit handle player signatures and preroll availability deadlines.
        guard (player["adPlacements"] as? [Any] ?? []).isEmpty,
              (player["adSlots"] as? [Any] ?? []).isEmpty,
              let streams = player["streamingData"] as? [String: Any],
              let formats = streams["adaptiveFormats"] as? [[String: Any]] else { return nil }
        var best: URL?
        var bitrate = -1
        for format in formats {
            guard let mime = format["mimeType"] as? String, mime.hasPrefix("audio/mp4;"), mime.contains("mp4a"),
                  let source = format["url"] as? String, let url = URL(string: source),
                  url.scheme == "https", url.host?.hasSuffix(".googlevideo.com") == true,
                  let rate = format["bitrate"] as? Int, rate > bitrate else { continue }
            best = url
            bitrate = rate
        }
        return best
    }

    private static func failure(_ message: String) -> NSError {
        NSError(domain: "Mellya.YouTube", code: 2, userInfo: [NSLocalizedDescriptionKey: message])
    }
}
