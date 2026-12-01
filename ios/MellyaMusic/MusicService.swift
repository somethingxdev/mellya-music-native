import Foundation
import SwiftyTube

// Serialize inside the library actor: untyped InnerTube JSON must not cross actors.
private extension InnerTubeClient {
    func catalogJSON(endpoint: String, value: String, params: String, continuation: String) async throws -> String {
        let parameters = params.isEmpty ? nil : params
        let json: [String: Any]
        switch endpoint {
        case "search":
            json = try await search(query: value, params: parameters)
        case "browse":
            json = try await browse(browseId: value.isEmpty ? nil : value, params: parameters,
                                    continuation: continuation.isEmpty ? nil : continuation)
        default:
            throw URLError(.unsupportedURL)
        }
        try Task.checkCancellation()
        return String(decoding: try JSONSerialization.data(withJSONObject: json), as: UTF8.self)
    }
}

enum MusicService {
    private static let client = InnerTubeClient(config: .music)

    static func catalog(_ endpoint: String, _ value: String, _ params: String, _ continuation: String) async throws -> String {
        try await client.catalogJSON(endpoint: endpoint, value: value, params: params, continuation: continuation)
    }

    static func audioURL(for id: String) async throws -> URL {
        var request = StreamResolveRequest.playback(videoId: id)
        request.policy.preferAAC = true
        request.policy.expiredCacheFallback = false
        let result = try await StreamFallback.resolveFirstValid(request, using: client, providers: .live)
        try Task.checkCancellation()
        guard result.videoId == id, let url = URL(string: result.streamUrl), url.scheme == "https", url.host != nil else {
            throw URLError(.badServerResponse)
        }
        return url
    }
}
