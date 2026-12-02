import Foundation

enum StreamResolveError: LocalizedError {
    case message(String)

    var errorDescription: String? {
        switch self {
        case .message(let text): return text
        }
    }
}

actor YouTubeStreamResolver {
    static let shared = YouTubeStreamResolver()

    private static let androidKey = "AIzaSyA8eiZmM1FaDVjRy-df2KTyQ_vfUWA0yam"
    private static let chromeUA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"
    private static let safariUA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/15.5 Safari/605.1.15,gzip(gfe)"
    private static let tizenUA = "Mozilla/5.0 (SMART-TV; Linux; Tizen 2.4.0) AppleWebKit/538.1 (KHTML, like Gecko) Version/2.4.0 TV Safari/538.1"
    private static let ipadUA = "Mozilla/5.0 (iPad; CPU OS 16_7_10 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/16.6 Mobile/15E148 Safari/604.1,gzip(gfe)"
    private static let visionOS01UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 14_6) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Safari/605.1.15"
    private static let visionOSUA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 15_7_3) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Safari/605.1.15"
    private static let embedURL = "https://www.youtube.com/"

    private static let visitorTTL: TimeInterval = 6 * 3600
    private static let clientCooldown: TimeInterval = 10 * 60
    private static let maxCacheAge: TimeInterval = 3 * 3600

    private enum ClientKind: String, Sendable {
        case visionos01
        case visionos
        case webEmbedded
        case tvSamsung
        case mweb
        case webMusic

        var clientName: String {
            switch self {
            case .visionos01, .visionos: return "VISIONOS"
            case .webEmbedded: return "WEB_EMBEDDED_PLAYER"
            case .tvSamsung: return "TVHTML5"
            case .mweb: return "MWEB"
            case .webMusic: return "WEB_REMIX"
            }
        }

        var clientVersion: String {
            switch self {
            case .visionos01: return "0.1"
            case .visionos: return "1.02"
            case .webEmbedded: return "2.20260708.00.00"
            case .tvSamsung: return "5.20260707"
            case .mweb: return "2.20260708.05.00"
            case .webMusic: return "1.20260707.12.00"
            }
        }

        var clientId: String {
            switch self {
            case .visionos01, .visionos: return "101"
            case .webEmbedded: return "56"
            case .tvSamsung: return "7"
            case .mweb: return "2"
            case .webMusic: return "67"
            }
        }

        var host: String {
            self == .webMusic ? "music.youtube.com" : "www.youtube.com"
        }

        var userAgent: String {
            switch self {
            case .visionos01: return YouTubeStreamResolver.visionOS01UA
            case .visionos: return YouTubeStreamResolver.visionOSUA
            case .webEmbedded: return YouTubeStreamResolver.safariUA
            case .tvSamsung: return YouTubeStreamResolver.tizenUA
            case .mweb: return YouTubeStreamResolver.ipadUA
            case .webMusic: return YouTubeStreamResolver.chromeUA
            }
        }

        var needsJS: Bool {
            switch self {
            case .visionos01, .visionos: return false
            case .webEmbedded, .tvSamsung, .mweb, .webMusic: return true
            }
        }

        var needsPot: Bool {
            switch self {
            case .mweb, .webMusic: return true
            case .visionos01, .visionos, .webEmbedded, .tvSamsung: return false
            }
        }

        var extraClientFields: [String: Any] {
            switch self {
            case .visionos01:
                return [
                    "deviceMake": "Apple",
                    "deviceModel": "RealityDevice14,1",
                    "osName": "VISION_OS",
                    "osVersion": "1.3",
                ]
            case .visionos:
                return [
                    "deviceMake": "Apple",
                    "deviceModel": "RealityDevice17,1",
                    "osName": "visionOS",
                    "osVersion": "26.5.23O471",
                ]
            case .tvSamsung:
                return [
                    "deviceMake": "Samsung",
                    "deviceModel": "UKS9800",
                    "osName": "Tizen",
                    "osVersion": "2.4.0",
                ]
            case .webEmbedded, .mweb, .webMusic:
                return [:]
            }
        }
    }

    private struct Candidate {
        let score: Int
        let url: String
        let sig: (s: String, sp: String)?
    }

    private struct EmbedTokens {
        let ctx: String
        let flags: String
        let version: String?
        let visitor: String?
    }

    private struct CachedURL {
        let url: URL
        let fetchedAt: Date
    }

    private var visitorCache: (value: String, fetchedAt: Date)?
    private var urlCache: [String: CachedURL] = [:]
    private var cooldowns: [ClientKind: Date] = [:]
    private var rateLimitedAt: Date?

    func visitorData() async -> String? {
        if let visitorCache, Date().timeIntervalSince(visitorCache.fetchedAt) < Self.visitorTTL {
            return visitorCache.value
        }
        guard let url = URL(string: "https://www.youtube.com/sw.js_data") else { return nil }
        var req = URLRequest(url: url)
        req.timeoutInterval = 6
        req.setValue(Self.chromeUA, forHTTPHeaderField: "User-Agent")
        guard let (data, response) = try? await URLSession.shared.data(for: req),
              let http = response as? HTTPURLResponse, (200..<300).contains(http.statusCode),
              let body = String(data: data, encoding: .utf8),
              let vd = Self.parseVisitorData(from: body) else {
            return nil
        }
        visitorCache = (vd, Date())
        return vd
    }

    func resolveAudioURL(for videoId: String) async throws -> URL {
        guard Self.isValidVideoId(videoId) else {
            throw StreamResolveError.message("Invalid video ID")
        }
        if let hit = cachedURL(for: videoId) {
            return hit
        }
        if let rateLimitedAt, Date().timeIntervalSince(rateLimitedAt) < Self.clientCooldown {
            throw StreamResolveError.message("YouTube rate limit active. Try again shortly.")
        }

        let order: [ClientKind] = [.visionos01, .visionos, .webEmbedded, .tvSamsung, .mweb, .webMusic]
        var firstRefusal: String?

        for client in order {
            try Task.checkCancellation()
            if let until = cooldowns[client], until > Date() {
                continue
            }

            let potToken: String?
            if client.needsPot {
                potToken = await PoTokenMinter.shared.mint(videoId: videoId)
                guard potToken != nil else { continue }
            } else {
                potToken = nil
            }

            let outcome = await tryClient(client, videoId: videoId, potToken: potToken)
            switch outcome {
            case .success(let url):
                cacheURL(url, for: videoId)
                return url
            case .failure(let reason, let botOrRateLimit, let fatalForVideo):
                if firstRefusal == nil { firstRefusal = reason }
                if botOrRateLimit {
                    cooldowns[client] = Date().addingTimeInterval(Self.clientCooldown)
                    visitorCache = nil
                }
                if fatalForVideo {
                    throw StreamResolveError.message(reason)
                }
            case .networkError:
                continue
            }
        }

        throw StreamResolveError.message(firstRefusal ?? "YouTube returned no playable audio streams.")
    }

    private enum AttemptOutcome {
        case success(URL)
        case failure(reason: String, botOrRateLimit: Bool, fatalForVideo: Bool)
        case networkError
    }

    private func tryClient(_ client: ClientKind, videoId: String, potToken: String?) async -> AttemptOutcome {
        let vd = await visitorData()
        let playerInfo: PlayerInfo? = client.needsJS ? await PlayerJSSolver.shared.currentPlayer() : nil
        guard let json = await fetchPlayer(videoId: videoId, client: client, visitor: vd, sts: playerInfo?.sts) else {
            return .networkError
        }

        if let refusal = inspectPlayability(json, videoId: videoId) {
            return refusal
        }

        let candidates = Self.audioCandidates(from: json)
        guard !candidates.isEmpty else {
            return .failure(reason: "No compatible AAC audio stream found.", botOrRateLimit: false, fatalForVideo: false)
        }

        var solved: SolvedChallenges?
        if client.needsJS {
            var nValues: [String] = []
            var sigValues: [String] = []
            for c in candidates {
                if let n = Self.queryParam(c.url, key: "n"), !nValues.contains(n) { nValues.append(n) }
                if let s = c.sig?.s, !sigValues.contains(s) { sigValues.append(s) }
            }
            if !nValues.isEmpty || !sigValues.isEmpty {
                guard let pid = playerInfo?.id,
                      let res = await PlayerJSSolver.shared.solve(playerId: pid, n: nValues, sig: sigValues) else {
                    return .networkError
                }
                solved = res
            }
        }

        for candidate in candidates {
            try? Task.checkCancellation()
            guard var finalURLString = Self.applySolved(candidate, solved: solved) else { continue }
            if let pot = potToken, let updated = Self.appendQueryParam(finalURLString, name: "pot", value: pot) {
                finalURLString = updated
            }
            guard let url = URL(string: finalURLString), url.scheme == "https", url.host != nil else { continue }
            if await verifyStreamURL(url, userAgent: client.userAgent) {
                return .success(url)
            }
        }

        return .failure(reason: "Audio stream rejected by YouTube (HTTP 403).", botOrRateLimit: false, fatalForVideo: false)
    }

    private func fetchPlayer(videoId: String, client: ClientKind, visitor: String?, sts: Int?) async -> [String: Any]? {
        var embed: EmbedTokens?
        if client == .webEmbedded {
            embed = await fetchEmbedTokens(videoId: videoId, userAgent: client.userAgent)
            guard embed != nil else { return nil }
        }

        let effectiveVisitor = embed?.visitor ?? visitor
        let effectiveVersion = embed?.version ?? client.clientVersion

        var clientObj: [String: Any] = [
            "clientName": client.clientName,
            "clientVersion": effectiveVersion,
            "hl": "en",
            "gl": "US",
        ]
        for (k, v) in client.extraClientFields {
            clientObj[k] = v
        }
        if let effectiveVisitor {
            clientObj["visitorData"] = effectiveVisitor
        }

        var contentPlayback: [String: Any] = ["html5Preference": "HTML5_PREF_WANTS"]
        if let sts {
            contentPlayback["signatureTimestamp"] = sts
        }
        if let flags = embed?.flags {
            contentPlayback["encryptedHostFlags"] = flags
        }

        var context: [String: Any] = ["client": clientObj]
        if let embed {
            context["thirdParty"] = [
                "embedUrl": Self.embedURL,
                "embeddedPlayerContext": [
                    "embeddedPlayerEncryptedContext": embed.ctx,
                    "ancestorOriginsSupported": false,
                ],
            ]
        }

        let body: [String: Any] = [
            "context": context,
            "videoId": videoId,
            "contentCheckOk": true,
            "racyCheckOk": true,
            "playbackContext": ["contentPlaybackContext": contentPlayback],
        ]

        let urlString: String
        if client == .visionos01 || client == .visionos {
            urlString = "https://www.youtube.com/youtubei/v1/player?prettyPrint=false&key=\(Self.androidKey)"
        } else {
            urlString = "https://\(client.host)/youtubei/v1/player?prettyPrint=false"
        }

        guard let url = URL(string: urlString),
              let bodyData = try? JSONSerialization.data(withJSONObject: body) else {
            return nil
        }

        var req = URLRequest(url: url)
        req.httpMethod = "POST"
        req.httpBody = bodyData
        req.timeoutInterval = 10
        let origin = "https://\(client.host)"
        req.setValue("application/json", forHTTPHeaderField: "Content-Type")
        req.setValue(client.userAgent, forHTTPHeaderField: "User-Agent")
        req.setValue(origin, forHTTPHeaderField: "Origin")
        req.setValue(client.clientId, forHTTPHeaderField: "X-YouTube-Client-Name")
        req.setValue(effectiveVersion, forHTTPHeaderField: "X-YouTube-Client-Version")
        if let effectiveVisitor {
            req.setValue(effectiveVisitor, forHTTPHeaderField: "X-Goog-Visitor-Id")
        }

        guard let (data, response) = try? await URLSession.shared.data(for: req),
              let http = response as? HTTPURLResponse else {
            return nil
        }
        if http.statusCode == 429 {
            rateLimitedAt = Date()
            return nil
        }
        guard (200..<300).contains(http.statusCode),
              let json = try? JSONSerialization.jsonObject(with: data) as? [String: Any] else {
            return nil
        }
        return json
    }

    private func fetchEmbedTokens(videoId: String, userAgent: String) async -> EmbedTokens? {
        guard let url = URL(string: "https://www.youtube.com/embed/\(videoId)?html5=1") else { return nil }
        var req = URLRequest(url: url)
        req.timeoutInterval = 8
        req.setValue(userAgent, forHTTPHeaderField: "User-Agent")
        req.setValue(Self.embedURL, forHTTPHeaderField: "Referer")
        guard let (data, response) = try? await URLSession.shared.data(for: req),
              let http = response as? HTTPURLResponse, (200..<300).contains(http.statusCode),
              let html = String(data: data, encoding: .utf8),
              let ctx = Self.extractJSONField(html, key: "embeddedPlayerEncryptedContext"),
              let flags = Self.extractJSONField(html, key: "encryptedHostFlags") else {
            return nil
        }
        return EmbedTokens(
            ctx: ctx,
            flags: flags,
            version: Self.extractJSONField(html, key: "INNERTUBE_CLIENT_VERSION"),
            visitor: Self.extractJSONField(html, key: "VISITOR_DATA")
        )
    }

    private func inspectPlayability(_ json: [String: Any], videoId: String) -> AttemptOutcome? {
        if json["streamingData"] != nil { return nil }
        let ps = json["playabilityStatus"] as? [String: Any]
        let status = ps?["status"] as? String ?? ""
        let reason = ps?["reason"] as? String ?? ""
        let lower = reason.lowercased()

        if status == "LOGIN_REQUIRED" && lower.contains("not a bot") {
            return .failure(reason: "not playable: \(reason)", botOrRateLimit: true, fatalForVideo: false)
        }
        if lower.contains("try again later") {
            rateLimitedAt = Date()
            return .failure(reason: "YouTube rate limit: \(reason)", botOrRateLimit: true, fatalForVideo: true)
        }
        if ps?["desktopLegacyAgeGateReason"] != nil
            || status == "AGE_CHECK_REQUIRED"
            || status == "AGE_VERIFICATION_REQUIRED"
            || lower.contains("confirm your age")
            || lower.contains("age-restricted") {
            return .failure(reason: "Age-restricted track", botOrRateLimit: false, fatalForVideo: true)
        }
        if lower.contains("country") {
            return .failure(reason: "Unavailable in your region", botOrRateLimit: false, fatalForVideo: true)
        }
        if status == "ERROR" || lower.contains("private") || lower.contains("removed") || lower.contains("no longer available") {
            return .failure(reason: reason.isEmpty ? "Track unavailable" : reason, botOrRateLimit: false, fatalForVideo: true)
        }
        return .failure(reason: reason.isEmpty ? "YouTube returned no streams" : reason, botOrRateLimit: false, fatalForVideo: false)
    }

    private func verifyStreamURL(_ url: URL, userAgent: String) async -> Bool {
        var req = URLRequest(url: url)
        req.timeoutInterval = 8
        req.setValue(userAgent, forHTTPHeaderField: "User-Agent")
        req.setValue("bytes=0-0", forHTTPHeaderField: "Range")
        guard let (data, response) = try? await URLSession.shared.data(for: req),
              let http = response as? HTTPURLResponse else {
            return false
        }
        return (200..<300).contains(http.statusCode) && !data.isEmpty
    }

    private func cachedURL(for videoId: String) -> URL? {
        guard let entry = urlCache[videoId] else { return nil }
        let now = Date()
        if let exp = Self.urlExpiry(entry.url.absoluteString) {
            if now.addingTimeInterval(600) < exp && now.timeIntervalSince(entry.fetchedAt) < Self.maxCacheAge {
                return entry.url
            }
        } else if now.timeIntervalSince(entry.fetchedAt) < 240 {
            return entry.url
        }
        urlCache.removeValue(forKey: videoId)
        return nil
    }

    private func cacheURL(_ url: URL, for videoId: String) {
        if urlCache.count >= 64 { urlCache.removeAll() }
        urlCache[videoId] = CachedURL(url: url, fetchedAt: Date())
    }

    private static func audioCandidates(from json: [String: Any]) -> [Candidate] {
        guard let streaming = json["streamingData"] as? [String: Any] else { return [] }
        let adaptive = streaming["adaptiveFormats"] as? [[String: Any]] ?? []
        let muxed = streaming["formats"] as? [[String: Any]] ?? []
        var out: [Candidate] = []

        for fmt in adaptive + muxed {
            if fmt["drmFamilies"] != nil { continue }
            if (fmt["type"] as? String) == "FORMAT_STREAM_TYPE_OTF" { continue }
            let mime = (fmt["mimeType"] as? String ?? "").lowercased()
            guard mime.hasPrefix("audio/mp4") || mime.contains("mp4a") else { continue }

            let itag = fmt["itag"] as? Int ?? 0
            let bitrate = fmt["bitrate"] as? Int ?? 0
            let isAudioOnly = mime.hasPrefix("audio/")
            let itagBonus = itag == 140 ? 2_000_000 : (isAudioOnly ? 1_000_000 : 0)
            let score = itagBonus + bitrate

            if let u = fmt["url"] as? String, isProgressiveURL(u) {
                out.append(Candidate(score: score, url: u, sig: nil))
            } else if let sc = fmt["signatureCipher"] as? String, let parsed = parseCipher(sc), isProgressiveURL(parsed.url) {
                out.append(Candidate(score: score, url: parsed.url, sig: (parsed.s, parsed.sp)))
            }
        }

        return out.sorted { $0.score > $1.score }
    }

    private static func isProgressiveURL(_ url: String) -> Bool {
        url.hasPrefix("https://") && !url.contains("/api/manifest/") && !url.contains(".m3u8")
    }

    private static func parseCipher(_ cipher: String) -> (url: String, s: String, sp: String)? {
        var comps = URLComponents()
        comps.percentEncodedQuery = cipher
        guard let items = comps.queryItems else { return nil }
        var url: String?
        var s: String?
        var sp = "signature"
        for item in items {
            switch item.name {
            case "url": url = item.value
            case "s": s = item.value
            case "sp": if let v = item.value, !v.isEmpty { sp = v }
            default: break
            }
        }
        guard let u = url, let sig = s else { return nil }
        return (u, sig, sp)
    }

    private static func applySolved(_ candidate: Candidate, solved: SolvedChallenges?) -> String? {
        var url = candidate.url
        if let sig = candidate.sig {
            guard let decoded = solved?.sig[sig.s],
                  let updated = appendQueryParam(url, name: sig.sp, value: decoded) else {
                return nil
            }
            url = updated
        }
        if let n = queryParam(url, key: "n"), let decodedN = solved?.n[n] {
            url = replaceQueryParam(url, name: "n", value: decodedN) ?? url
        }
        return url
    }

    private static func queryParam(_ urlString: String, key: String) -> String? {
        URLComponents(string: urlString)?.queryItems?.first(where: { $0.name == key })?.value
    }

    private static func appendQueryParam(_ urlString: String, name: String, value: String) -> String? {
        guard var comps = URLComponents(string: urlString) else { return nil }
        var items = comps.queryItems ?? []
        items.removeAll { $0.name == name }
        items.append(URLQueryItem(name: name, value: value))
        comps.queryItems = items
        return comps.string
    }

    private static func replaceQueryParam(_ urlString: String, name: String, value: String) -> String? {
        appendQueryParam(urlString, name: name, value: value)
    }

    private static func urlExpiry(_ urlString: String) -> Date? {
        guard let expStr = queryParam(urlString, key: "expire"),
              let exp = TimeInterval(expStr) else {
            return nil
        }
        return Date(timeIntervalSince1970: exp)
    }

    private static func extractJSONField(_ html: String, key: String) -> String? {
        let needle = "\"\(key)\":\""
        guard let start = html.range(of: needle)?.upperBound else { return nil }
        let rest = html[start...]
        guard let end = rest.firstIndex(of: "\"") else { return nil }
        let value = String(rest[..<end])
        return value.isEmpty ? nil : value
    }

    private static func parseVisitorData(from body: String) -> String? {
        guard let idx = body.firstIndex(of: "["),
              let data = String(body[idx...]).data(using: .utf8),
              let arr = try? JSONSerialization.jsonObject(with: data) as? [Any],
              let e0 = arr.first as? [Any], e0.count > 2,
              let e2 = e0[2] as? [Any],
              let e20 = e2.first as? [Any],
              let e200 = e20.first as? [Any], e200.count > 13,
              let vd = e200[13] as? String else {
            return nil
        }
        let trimmed = vd.trimmingCharacters(in: .whitespacesAndNewlines)
        guard (16...2048).contains(trimmed.count) else { return nil }
        return trimmed
    }

    private static func isValidVideoId(_ id: String) -> Bool {
        id.count == 11 && id.unicodeScalars.allSatisfy { scalar in
            CharacterSet.alphanumerics.contains(scalar) || scalar == "-" || scalar == "_"
        }
    }
}
