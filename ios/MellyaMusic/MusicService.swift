import Foundation

enum MusicService {
    private static let clientName = "WEB_REMIX"
    private static let clientVersion = "1.20260707.12.00"
    private static let clientId = "67"
    private static let userAgent = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"

    static func catalog(_ endpoint: String, _ value: String, _ params: String, _ continuation: String) async throws -> String {
        guard endpoint == "search" || endpoint == "browse",
              let url = URL(string: "https://music.youtube.com/youtubei/v1/\(endpoint)?prettyPrint=false") else {
            throw URLError(.unsupportedURL)
        }

        let visitor = await YouTubeStreamResolver.shared.visitorData()
        try Task.checkCancellation()

        var client: [String: Any] = [
            "clientName": clientName,
            "clientVersion": clientVersion,
            "hl": "en",
            "gl": "US",
        ]
        if let visitor {
            client["visitorData"] = visitor
        }

        var body: [String: Any] = [
            "context": ["client": client],
        ]
        if endpoint == "search" {
            body["query"] = value
        } else {
            if !value.isEmpty { body["browseId"] = value }
            if !continuation.isEmpty { body["continuation"] = continuation }
        }
        if !params.isEmpty { body["params"] = params }

        var request = URLRequest(url: url)
        request.httpMethod = "POST"
        request.timeoutInterval = 12
        request.httpBody = try JSONSerialization.data(withJSONObject: body)
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        request.setValue("https://music.youtube.com", forHTTPHeaderField: "Origin")
        request.setValue("https://music.youtube.com/", forHTTPHeaderField: "Referer")
        request.setValue(userAgent, forHTTPHeaderField: "User-Agent")
        request.setValue(clientId, forHTTPHeaderField: "X-YouTube-Client-Name")
        request.setValue(clientVersion, forHTTPHeaderField: "X-YouTube-Client-Version")
        if let visitor {
            request.setValue(visitor, forHTTPHeaderField: "X-Goog-Visitor-Id")
        }

        let (data, response) = try await URLSession.shared.data(for: request)
        try Task.checkCancellation()
        guard let http = response as? HTTPURLResponse, (200..<300).contains(http.statusCode) else {
            throw URLError(.badServerResponse)
        }
        return String(decoding: data, as: UTF8.self)
    }

    static func audioURL(for id: String) async throws -> URL {
        try await YouTubeStreamResolver.shared.resolveAudioURL(for: id)
    }
}
