import Foundation
import JavaScriptCore

struct PlayerInfo: Sendable {
    let id: String
    let sts: Int?
}

struct SolvedChallenges: Sendable {
    let n: [String: String]
    let sig: [String: String]
}

actor PlayerJSSolver {
    static let shared = PlayerJSSolver()

    private static let chromeUA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"
    private static let idTTL: TimeInterval = 3600

    private static let glueJS = #"""
    globalThis.__zs = {};
    globalThis.__zprep = (player) =>
      jsc({ type: 'player', player, requests: [], output_preprocessed: true }).preprocessed_player;
    globalThis.__zload = (id, pp) => {
      const s = { n: null, sig: null };
      Function('_result', pp)(s);
      globalThis.__zs = {};
      globalThis.__zs[id] = s;
    };
    globalThis.__zsolve = (id, raw) => {
      const s = globalThis.__zs[id];
      const req = JSON.parse(raw);
      const out = { n: {}, sig: {}, err: [] };
      for (const kind of ['n', 'sig']) {
        for (const c of req[kind] || []) {
          if (!s || !s[kind]) { out.err.push(kind + ' function missing'); continue; }
          try { out[kind][c] = s[kind](c); } catch (e) { out.err.push(kind + ': ' + String(e)); }
        }
      }
      return JSON.stringify(out);
    };
    """#

    private var currentInfo: (info: PlayerInfo, fetchedAt: Date)?
    private var context: JSContext?
    private var loadedPlayerId: String?

    private var cacheDir: URL? {
        FileManager.default.urls(for: .cachesDirectory, in: .userDomainMask).first?
            .appending(path: "mellya-player-js", directoryHint: .isDirectory)
    }

    func currentPlayer() async -> PlayerInfo? {
        if let currentInfo, Date().timeIntervalSince(currentInfo.fetchedAt) < Self.idTTL {
            return currentInfo.info
        }
        guard let iframeURL = URL(string: "https://www.youtube.com/iframe_api") else { return nil }
        var req = URLRequest(url: iframeURL)
        req.timeoutInterval = 10
        req.setValue(Self.chromeUA, forHTTPHeaderField: "User-Agent")
        guard let (data, response) = try? await URLSession.shared.data(for: req),
              let http = response as? HTTPURLResponse, (200..<300).contains(http.statusCode),
              let body = String(data: data, encoding: .utf8),
              let playerId = Self.parsePlayerId(from: body) else {
            return nil
        }

        let sts = loadCachedSTS(for: playerId)
        let info = PlayerInfo(id: playerId, sts: sts)
        currentInfo = (info, Date())
        return info
    }

    func forget() {
        currentInfo = nil
        loadedPlayerId = nil
        context = nil
    }

    func solve(playerId: String, n: [String], sig: [String]) async -> SolvedChallenges? {
        guard !n.isEmpty || !sig.isEmpty else {
            return SolvedChallenges(n: [:], sig: [:])
        }
        guard await ensureLoaded(playerId: playerId), let ctx = context else {
            return nil
        }
        guard let reqData = try? JSONSerialization.data(withJSONObject: ["n": n, "sig": sig]),
              let reqJSON = String(data: reqData, encoding: .utf8),
              let fn = ctx.objectForKeyedSubscript("__zsolve"),
              let resVal = fn.call(withArguments: [playerId, reqJSON]),
              !resVal.isUndefined, !resVal.isNull,
              let resStr = resVal.toString(),
              let resData = resStr.data(using: .utf8),
              let obj = try? JSONSerialization.jsonObject(with: resData) as? [String: Any] else {
            return nil
        }
        let nMap = obj["n"] as? [String: String] ?? [:]
        let sigMap = obj["sig"] as? [String: String] ?? [:]
        return SolvedChallenges(n: nMap, sig: sigMap)
    }

    private func ensureLoaded(playerId: String) async -> Bool {
        if loadedPlayerId == playerId, context != nil { return true }
        let ctx = ensureContext()
        guard let ctx else { return false }

        let pp: String
        if let cachedPP = loadCachedPreprocessed(for: playerId) {
            pp = cachedPP
        } else {
            guard let baseJS = await fetchBaseJS(playerId: playerId) else { return false }
            if let sts = Self.parseSTS(from: baseJS) {
                saveCachedSTS(sts, for: playerId)
                if let current = currentInfo, current.info.id == playerId {
                    currentInfo = (PlayerInfo(id: playerId, sts: sts), current.fetchedAt)
                }
            }
            guard let prepFn = ctx.objectForKeyedSubscript("__zprep"),
                  let prepVal = prepFn.call(withArguments: [baseJS]),
                  !prepVal.isUndefined, !prepVal.isNull else {
                return false
            }
            let prepared = prepVal.toString() ?? ""
            guard !prepared.isEmpty else { return false }
            saveCachedPreprocessed(prepared, for: playerId)
            pp = prepared
        }

        ctx.objectForKeyedSubscript("__zload")?.call(withArguments: [playerId, pp])
        if ctx.exception != nil {
            ctx.exception = nil
            return false
        }
        loadedPlayerId = playerId
        return true
    }

    private func ensureContext() -> JSContext? {
        if let context { return context }
        guard let libURL = Bundle.main.url(forResource: "lib.min", withExtension: "js", subdirectory: "EJS"),
              let coreURL = Bundle.main.url(forResource: "core.min", withExtension: "js", subdirectory: "EJS"),
              let libJS = try? String(contentsOf: libURL, encoding: .utf8),
              let coreJS = try? String(contentsOf: coreURL, encoding: .utf8),
              let ctx = JSContext() else {
            return nil
        }
        ctx.evaluateScript(libJS)
        ctx.evaluateScript(coreJS)
        ctx.evaluateScript(Self.glueJS)
        if ctx.exception != nil {
            ctx.exception = nil
            return nil
        }
        context = ctx
        return ctx
    }

    private func fetchBaseJS(playerId: String) async -> String? {
        guard let url = URL(string: "https://www.youtube.com/s/player/\(playerId)/player_ias.vflset/en_US/base.js") else {
            return nil
        }
        var req = URLRequest(url: url)
        req.timeoutInterval = 15
        req.setValue(Self.chromeUA, forHTTPHeaderField: "User-Agent")
        guard let (data, response) = try? await URLSession.shared.data(for: req),
              let http = response as? HTTPURLResponse, (200..<300).contains(http.statusCode) else {
            return nil
        }
        return String(data: data, encoding: .utf8)
    }

    private func loadCachedPreprocessed(for playerId: String) -> String? {
        guard let dir = cacheDir else { return nil }
        return try? String(contentsOf: dir.appending(path: "pp-\(playerId).js"), encoding: .utf8)
    }

    private func saveCachedPreprocessed(_ pp: String, for playerId: String) {
        guard let dir = cacheDir else { return }
        try? FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
        try? pp.write(to: dir.appending(path: "pp-\(playerId).js"), atomically: true, encoding: .utf8)
    }

    private func loadCachedSTS(for playerId: String) -> Int? {
        guard let dir = cacheDir,
              let text = try? String(contentsOf: dir.appending(path: "sts-\(playerId).txt"), encoding: .utf8) else {
            return nil
        }
        return Int(text.trimmingCharacters(in: .whitespacesAndNewlines))
    }

    private func saveCachedSTS(_ sts: Int, for playerId: String) {
        guard let dir = cacheDir else { return }
        try? FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
        try? String(sts).write(to: dir.appending(path: "sts-\(playerId).txt"), atomically: true, encoding: .utf8)
    }

    static func parsePlayerId(from iframeAPI: String) -> String? {
        var rest = iframeAPI[...]
        while let range = rest.range(of: "player") {
            rest = rest[range.upperBound...]
            let trimmed = rest.drop { $0 == "\\" || $0 == "/" }
            let hex = trimmed.prefix { $0.isHexDigit }
            if hex.count == 8 {
                let after = trimmed.dropFirst(8).drop { $0 == "\\" }
                if after.first == "/" {
                    return String(hex)
                }
            }
        }
        return nil
    }

    static func parseSTS(from js: String) -> Int? {
        for key in ["signatureTimestamp", "sts"] {
            var rest = js[...]
            while let range = rest.range(of: key) {
                rest = rest[range.upperBound...]
                let trimmed = rest.drop { $0.isWhitespace }
                guard trimmed.first == ":" else { continue }
                let afterColon = trimmed.dropFirst().drop { $0.isWhitespace }
                let digits = afterColon.prefix { $0.isNumber }
                if digits.count == 5, let val = Int(digits) {
                    return val
                }
            }
        }
        return nil
    }
}
