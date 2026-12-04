import AppKit
import SwiftUI
import WebKit

/// "Cerca spartiti online": a small browser with presets for tab/score sites.
/// Downloaded files go to ~/Downloads/TabMaster5150 and open automatically.
@MainActor
final class SearchModel: NSObject, ObservableObject, WKNavigationDelegate, WKDownloadDelegate, WKUIDelegate {
    struct Site: Identifiable { let id: Int; let name: String; let desc: String; let url: String }
    static let sites: [Site] = [
        Site(id: 0, name: "Songsterr", desc: "tab interattive", url: "https://www.songsterr.com/?pattern={q}"),
        Site(id: 1, name: "Ultimate Guitar", desc: "tab, accordi, Guitar Pro", url: "https://www.ultimate-guitar.com/search.php?search_type=title&value={q}"),
        Site(id: 2, name: "MuseScore", desc: "spartiti, MusicXML", url: "https://musescore.com/sheetmusic?text={q}"),
        Site(id: 3, name: "IMSLP", desc: "classica, pubblico dominio", url: "https://imslp.org/index.php?title=Special:Search&search={q}"),
        Site(id: 4, name: "Guitar Pro (web)", desc: "file .gp/.gp5", url: "https://duckduckgo.com/?q={q}+guitar+pro+tab+gp5+OR+gpx+OR+gp"),
        Site(id: 5, name: "PDF spartiti", desc: "spartiti PDF", url: "https://duckduckgo.com/?q={q}+spartito+OR+sheet+music+filetype%3Apdf"),
        Site(id: 6, name: "MIDI", desc: "file MIDI", url: "https://duckduckgo.com/?q={q}+midi+file+download"),
        Site(id: 7, name: "Accordi", desc: "accordi e testo", url: "https://duckduckgo.com/?q={q}+accordi+chitarra"),
    ]

    @Published var query = ""
    @Published var site = UserDefaults.standard.integer(forKey: "searchSite")
    @Published var status = "I file scaricati (Guitar Pro, MusicXML, MIDI, PDF…) si aprono in TabMaster5150 e restano in Download/TabMaster5150."
    @Published var aiText: AttributedString?
    @Published var aiBusy = false
    @Published var canGoBack = false
    @Published var canGoForward = false

    let webView: WKWebView
    private var destinations: [ObjectIdentifier: URL] = [:]

    override init() {
        let cfg = WKWebViewConfiguration()
        cfg.websiteDataStore = .default()
        webView = WKWebView(frame: .zero, configuration: cfg)
        super.init()
        webView.navigationDelegate = self
        webView.uiDelegate = self
        webView.allowsBackForwardNavigationGestures = true
    }

    func search() {
        let q = query.trimmingCharacters(in: .whitespaces)
        guard !q.isEmpty else { return }
        UserDefaults.standard.set(site, forKey: "searchSite")
        let enc = q.addingPercentEncoding(withAllowedCharacters: .urlQueryAllowed)?.replacingOccurrences(of: "&", with: "%26") ?? q
        if let url = URL(string: Self.sites[site].url.replacingOccurrences(of: "{q}", with: enc)) {
            webView.load(URLRequest(url: url))
        }
    }

    func load(_ url: URL) { webView.load(URLRequest(url: url)) }

    func askAI() {
        let q = query.trimmingCharacters(in: .whitespaces)
        guard !q.isEmpty else { return }
        guard let key = Keychain.get(), !key.isEmpty else {
            aiText = AttributedString("Aggiungi la tua chiave API Claude in Impostazioni (⌘,) nella finestra principale.")
            return
        }
        aiBusy = true
        aiText = AttributedString("Cerco sul web con l'AI…")
        Task { @MainActor in
            do {
                let md = try await ClaudeAPI.findScores(key: key, query: q)
                self.aiText = (try? AttributedString(markdown: md, options: .init(interpretedSyntax: .inlineOnlyPreservingWhitespace))) ?? AttributedString(md)
            } catch {
                self.aiText = AttributedString(error.localizedDescription)
            }
            self.aiBusy = false
        }
    }

    // MARK: navigation
    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        canGoBack = webView.canGoBack
        canGoForward = webView.canGoForward
        if let u = webView.url { status = u.absoluteString }
    }
    func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) {
        status = "Errore di caricamento: \(error.localizedDescription)"
    }
    func webView(_ webView: WKWebView, createWebViewWith configuration: WKWebViewConfiguration, for navigationAction: WKNavigationAction, windowFeatures: WKWindowFeatures) -> WKWebView? {
        // target=_blank: open in the same view
        if navigationAction.targetFrame == nil { webView.load(navigationAction.request) }
        return nil
    }
    func webView(_ webView: WKWebView, decidePolicyFor navigationAction: WKNavigationAction, decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        decisionHandler(navigationAction.shouldPerformDownload ? .download : .allow)
    }
    func webView(_ webView: WKWebView, decidePolicyFor navigationResponse: WKNavigationResponse, decisionHandler: @escaping (WKNavigationResponsePolicy) -> Void) {
        let ext = navigationResponse.response.url?.pathExtension.lowercased() ?? ""
        let attachment = ((navigationResponse.response as? HTTPURLResponse)?.value(forHTTPHeaderField: "Content-Disposition") ?? "").lowercased().contains("attachment")
        if !navigationResponse.canShowMIMEType || attachment || (Store.supportedExtensions.contains(ext) && !["pdf", "png", "jpg", "jpeg", "gif", "webp", "svg", "txt"].contains(ext)) {
            decisionHandler(.download)
        } else {
            decisionHandler(.allow)
        }
    }
    func webView(_ webView: WKWebView, navigationAction: WKNavigationAction, didBecome download: WKDownload) { download.delegate = self }
    func webView(_ webView: WKWebView, navigationResponse: WKNavigationResponse, didBecome download: WKDownload) { download.delegate = self }

    // MARK: downloads
    func download(_ download: WKDownload, decideDestinationUsing response: URLResponse, suggestedFilename: String, completionHandler: @escaping (URL?) -> Void) {
        let dir = Store.shared.downloadsDir
        let base = (suggestedFilename as NSString).deletingPathExtension
        let ext = (suggestedFilename as NSString).pathExtension
        var target = dir.appendingPathComponent(suggestedFilename)
        var i = 2
        while FileManager.default.fileExists(atPath: target.path) {
            target = dir.appendingPathComponent(ext.isEmpty ? "\(base) (\(i))" : "\(base) (\(i)).\(ext)")
            i += 1
        }
        destinations[ObjectIdentifier(download)] = target
        status = "Scarico \(target.lastPathComponent)…"
        completionHandler(target)
    }
    func downloadDidFinish(_ download: WKDownload) {
        guard let url = destinations.removeValue(forKey: ObjectIdentifier(download)) else { return }
        status = "Scaricato \(url.lastPathComponent)"
        if Store.supportedExtensions.contains(url.pathExtension.lowercased()) {
            AppModel.shared.open(url)
            status += ": aperto in TabMaster5150."
        }
    }
    func download(_ download: WKDownload, didFailWithError error: Error, resumeData: Data?) {
        destinations.removeValue(forKey: ObjectIdentifier(download))
        status = "Download non riuscito: \(error.localizedDescription)"
    }
}

struct WebViewHost: NSViewRepresentable {
    let webView: WKWebView
    func makeNSView(context: Context) -> WKWebView { webView }
    func updateNSView(_ nsView: WKWebView, context: Context) {}
}

struct SearchView: View {
    @ObservedObject var model: SearchModel

    var body: some View {
        VStack(spacing: 0) {
            HStack(spacing: 8) {
                Button { model.webView.goBack() } label: { Image(systemName: "chevron.left") }.disabled(!model.canGoBack)
                Button { model.webView.goForward() } label: { Image(systemName: "chevron.right") }.disabled(!model.canGoForward)
                TextField("Titolo e artista, es. Eruption Van Halen", text: $model.query)
                    .textFieldStyle(.roundedBorder)
                    .onSubmit { model.search() }
                Button("Cerca") { model.search() }.keyboardShortcut(.defaultAction)
                Button { model.askAI() } label: { Label("Trova con AI", systemImage: "sparkles") }.disabled(model.aiBusy)
                Button { if let u = model.webView.url { NSWorkspace.shared.open(u) } } label: { Image(systemName: "safari") }
                    .help("Apri nel browser")
            }
            .padding(10)
            ScrollView(.horizontal, showsIndicators: false) {
                HStack(spacing: 6) {
                    ForEach(SearchModel.sites) { s in
                        Button(s.name) { model.site = s.id; model.search() }
                            .buttonStyle(.bordered)
                            .tint(model.site == s.id ? .orange : nil)
                            .help(s.desc)
                    }
                }
                .padding(.horizontal, 10)
            }
            .padding(.bottom, 8)
            Divider()
            HStack(spacing: 0) {
                WebViewHost(webView: model.webView)
                if let ai = model.aiText {
                    Divider()
                    VStack(alignment: .leading) {
                        HStack {
                            Label("Risultati AI", systemImage: "sparkles").font(.headline)
                            Spacer()
                            Button { model.aiText = nil } label: { Image(systemName: "xmark") }.buttonStyle(.borderless)
                        }
                        ScrollView { Text(ai).textSelection(.enabled).frame(maxWidth: .infinity, alignment: .leading) }
                    }
                    .padding(12)
                    .frame(width: 360)
                    .environment(\.openURL, OpenURLAction { url in model.load(url); return .handled })
                }
            }
            Divider()
            Text(model.status).font(.caption).foregroundStyle(.secondary).lineLimit(1)
                .frame(maxWidth: .infinity, alignment: .leading).padding(.horizontal, 10).padding(.vertical, 5)
        }
    }
}
