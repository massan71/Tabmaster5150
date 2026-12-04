import AppKit
import WebKit

/// WKWebView that opens dropped files natively (keeps their real path).
@MainActor
final class DropWebView: WKWebView {
    var onDropFiles: (([URL]) -> Void)?

    override init(frame: CGRect, configuration: WKWebViewConfiguration) {
        super.init(frame: frame, configuration: configuration)
        registerForDraggedTypes([.fileURL])
    }
    required init?(coder: NSCoder) { fatalError("init(coder:) not used") }

    private func fileURLs(_ info: NSDraggingInfo) -> [URL] {
        (info.draggingPasteboard.readObjects(forClasses: [NSURL.self], options: [.urlReadingFileURLsOnly: true]) as? [URL]) ?? []
    }
    override func draggingEntered(_ sender: NSDraggingInfo) -> NSDragOperation {
        fileURLs(sender).isEmpty ? super.draggingEntered(sender) : .copy
    }
    override func draggingUpdated(_ sender: NSDraggingInfo) -> NSDragOperation {
        fileURLs(sender).isEmpty ? super.draggingUpdated(sender) : .copy
    }
    override func performDragOperation(_ sender: NSDraggingInfo) -> Bool {
        let urls = fileURLs(sender)
        if urls.isEmpty { return super.performDragOperation(sender) }
        onDropFiles?(urls)
        return true
    }
}

/// Owns the main web view and the JS <-> Swift bridge ("tm" message handler).
@MainActor
final class WebController: NSObject, WKScriptMessageHandlerWithReply, WKNavigationDelegate, WKUIDelegate {
    let webView: DropWebView
    let schemes = AppSchemeHandler()
    private var loaded = false
    private var queue: [() -> Void] = []

    override init() {
        let cfg = WKWebViewConfiguration()
        cfg.setURLSchemeHandler(schemes, forURLScheme: "app")
        cfg.preferences.isElementFullscreenEnabled = true
        cfg.mediaTypesRequiringUserActionForPlayback = []
        webView = DropWebView(frame: .zero, configuration: cfg)
        super.init()
        cfg.userContentController.addScriptMessageHandler(self, contentWorld: .page, name: "tm")
        webView.navigationDelegate = self
        webView.uiDelegate = self
        if #available(macOS 13.3, *) { webView.isInspectable = true }
        webView.onDropFiles = { urls in urls.forEach { AppModel.shared.open($0) } }
        webView.load(URLRequest(url: URL(string: "app://tabmaster/index.html")!))
    }

    /// Runs `body` with `args` once the page has loaded.
    func call(_ body: String, _ args: [String: Any] = [:]) {
        let run = { [weak self] in
            guard let self else { return }
            self.webView.callAsyncJavaScript(body, arguments: args, in: nil, in: .page) { result in
                if case .failure(let err) = result { NSLog("TabMaster5150 JS error: \(err)") }
            }
        }
        if loaded { run() } else { queue.append(run) }
    }

    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        loaded = true
        let q = queue
        queue.removeAll()
        q.forEach { $0() }
    }

    // External links open in the default browser
    func webView(_ webView: WKWebView, decidePolicyFor navigationAction: WKNavigationAction, decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        if let url = navigationAction.request.url, ["http", "https", "mailto"].contains(url.scheme ?? "") {
            NSWorkspace.shared.open(url)
            decisionHandler(.cancel)
            return
        }
        decisionHandler(.allow)
    }
    func webView(_ webView: WKWebView, createWebViewWith configuration: WKWebViewConfiguration, for navigationAction: WKNavigationAction, windowFeatures: WKWindowFeatures) -> WKWebView? {
        if let url = navigationAction.request.url { NSWorkspace.shared.open(url) }
        return nil
    }
    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
        loaded = false
        webView.reload()
    }

    // MARK: bridge
    func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage,
                               replyHandler: @escaping (Any?, String?) -> Void) {
        guard let body = message.body as? [String: Any], let cmd = body["cmd"] as? String else {
            replyHandler(nil, "Messaggio non valido")
            return
        }
        let args = body["args"] as? [Any] ?? []
        Task { @MainActor in
            do {
                let result = try await Bridge.handle(cmd, args)
                replyHandler(result, nil)
            } catch {
                replyHandler(nil, error.localizedDescription)
            }
        }
    }
}
