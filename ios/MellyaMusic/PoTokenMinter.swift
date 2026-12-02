import Foundation
import UIKit
import WebKit

@MainActor
final class PoTokenMinter: NSObject, WKNavigationDelegate {
    static let shared = PoTokenMinter()

    private static let startURL = URL(string: "https://www.youtube.com/embed/")!
    private static let tokenTTL: TimeInterval = 2 * 3600
    private static let idleCloseDelay: TimeInterval = 45
    private static let brokenCooldown: TimeInterval = 15 * 60

    private static let initJS = #"""
    (() => {
      if (window.top !== window || window.__mpMint) return;
      document.addEventListener('play', (e) => {
        const m = e.target;
        if (m && typeof m.pause === 'function') { m.muted = true; m.pause(); }
      }, true);
      const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
      const find = () => {
        const known = window['havuokmhhs-0'];
        if (known && known.bevasrs && typeof known.bevasrs.wpc === 'function') return known.bevasrs.wpc;
        for (const k of Object.getOwnPropertyNames(window)) {
          let v;
          try { v = window[k]; } catch { continue; }
          if (!v || typeof v !== 'object') continue;
          let keys;
          try { keys = Object.keys(v); } catch { continue; }
          for (const k2 of keys) {
            let w;
            try { w = v[k2]; } catch { continue; }
            if (w && typeof w === 'object' && typeof w.wpc === 'function') return w.wpc;
          }
        }
        return null;
      };
      window.__mpMint = async (c) => {
        let wpc = null;
        for (let i = 0; i < 24 && !wpc; i++) {
          wpc = find();
          if (!wpc) await sleep(500);
        }
        if (!wpc) throw new Error('webpo client missing');
        for (let i = 0; i < 14; i++) {
          try {
            const client = await wpc();
            const t = await client.mws({ c, mc: false, me: false });
            if (typeof t === 'string' && t.length > 20) return t;
          } catch (e) {
            if (!String(e).includes('SDF:notready')) throw e;
          }
          await sleep(600);
        }
        throw new Error('webpo client not ready');
      };
    })();
    """#

    private var webView: WKWebView?
    private var loaded = false
    private var loadContinuations: [CheckedContinuation<Bool, Never>] = []
    private var cache: [String: (token: String, expiresAt: Date)] = [:]
    private var fails = 0
    private var brokenAt: Date?
    private var idleTask: Task<Void, Never>?

    private override init() {
        super.init()
    }

    func mint(videoId: String) async -> String? {
        if let brokenAt, Date().timeIntervalSince(brokenAt) < Self.brokenCooldown {
            return nil
        }
        if let entry = cache[videoId], entry.expiresAt > Date() {
            scheduleIdleClose()
            return entry.token
        }
        guard await ensureLoaded() else { return nil }
        guard let webView else { return nil }
        scheduleIdleClose()

        do {
            let result = try await webView.callAsyncJavaScript(
                "return await window.__mpMint(c);",
                arguments: ["c": videoId],
                contentWorld: .page
            )
            if let token = result as? String, token.count > 20 {
                fails = 0
                if cache.count >= 64 { cache.removeAll() }
                cache[videoId] = (token, Date().addingTimeInterval(Self.tokenTTL))
                scheduleIdleClose()
                return token
            }
        } catch {
            // Fall through to failure tracking below.
        }
        recordFailure()
        return nil
    }

    private func ensureLoaded() async -> Bool {
        if loaded, webView != nil { return true }
        if webView == nil {
            let config = WKWebViewConfiguration()
            config.allowsInlineMediaPlayback = true
            config.mediaTypesRequiringUserActionForPlayback = .all
            let script = WKUserScript(source: Self.initJS, injectionTime: .atDocumentStart, forMainFrameOnly: true)
            config.userContentController.addUserScript(script)

            let view = WKWebView(frame: CGRect(x: 0, y: 0, width: 1, height: 1), configuration: config)
            view.alpha = 0.01
            view.isUserInteractionEnabled = false
            view.navigationDelegate = self
            attachToWindow(view)
            webView = view
            loaded = false
            view.load(URLRequest(url: Self.startURL))
        }

        return await withCheckedContinuation { continuation in
            if loaded {
                continuation.resume(returning: true)
                return
            }
            loadContinuations.append(continuation)
            Task { @MainActor [weak self] in
                try? await Task.sleep(for: .seconds(12))
                self?.finishLoad(success: false)
            }
        }
    }

    private func attachToWindow(_ view: WKWebView) {
        let window = UIApplication.shared.connectedScenes
            .compactMap { $0 as? UIWindowScene }
            .flatMap(\.windows)
            .first(where: \.isKeyWindow)
            ?? UIApplication.shared.connectedScenes
            .compactMap { $0 as? UIWindowScene }
            .flatMap(\.windows)
            .first
        window?.addSubview(view)
    }

    private func finishLoad(success: Bool) {
        if success { loaded = true }
        let pending = loadContinuations
        loadContinuations.removeAll()
        for cont in pending {
            cont.resume(returning: success)
        }
    }

    private func recordFailure() {
        fails += 1
        if fails >= 3 {
            brokenAt = Date()
            teardown()
        }
    }

    private func scheduleIdleClose() {
        idleTask?.cancel()
        idleTask = Task { @MainActor [weak self] in
            try? await Task.sleep(for: .seconds(Self.idleCloseDelay))
            guard !Task.isCancelled else { return }
            self?.teardown()
        }
    }

    private func teardown() {
        idleTask?.cancel()
        idleTask = nil
        webView?.stopLoading()
        webView?.navigationDelegate = nil
        webView?.removeFromSuperview()
        webView = nil
        loaded = false
        finishLoad(success: false)
    }

    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        finishLoad(success: true)
    }

    func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) {
        finishLoad(success: false)
    }

    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
        finishLoad(success: false)
    }
}
