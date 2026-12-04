import Foundation
import WebKit
import UniformTypeIdentifiers

/// Serves app://tabmaster/... : the bundled web UI and opened documents (/doc/<id>).
@MainActor
final class AppSchemeHandler: NSObject, WKURLSchemeHandler {
    let webRoot: URL
    private var docs: [String: URL] = [:]
    private var counter = 0

    override init() {
        webRoot = Bundle.main.resourceURL!.appendingPathComponent("web", isDirectory: true).standardizedFileURL
        super.init()
    }

    func register(_ file: URL) -> String {
        counter += 1
        let id = String(counter)
        docs[id] = file
        return "app://tabmaster/doc/\(id)/" + (file.lastPathComponent.addingPercentEncoding(withAllowedCharacters: .urlPathAllowed) ?? "file")
    }

    func webView(_ webView: WKWebView, start urlSchemeTask: WKURLSchemeTask) {
        guard let url = urlSchemeTask.request.url else { return }
        var path = url.path
        if path.isEmpty || path == "/" { path = "/index.html" }
        var file: URL?
        if path.hasPrefix("/doc/") {
            let id = path.dropFirst(5).split(separator: "/").first.map(String.init) ?? ""
            file = docs[id]
        } else {
            let candidate = webRoot.appendingPathComponent(String(path.dropFirst())).standardizedFileURL
            if candidate.path.hasPrefix(webRoot.path) { file = candidate }
        }
        guard let f = file, let data = try? Data(contentsOf: f, options: .mappedIfSafe) else {
            let r = HTTPURLResponse(url: url, statusCode: 404, httpVersion: "HTTP/1.1", headerFields: ["Content-Type": "text/plain"])!
            urlSchemeTask.didReceive(r)
            urlSchemeTask.didReceive(Data("Not found".utf8))
            urlSchemeTask.didFinish()
            return
        }
        let headers = ["Content-Type": Self.mime(for: f), "Content-Length": String(data.count),
                       "Access-Control-Allow-Origin": "*", "Cache-Control": "no-cache"]
        urlSchemeTask.didReceive(HTTPURLResponse(url: url, statusCode: 200, httpVersion: "HTTP/1.1", headerFields: headers)!)
        urlSchemeTask.didReceive(data)
        urlSchemeTask.didFinish()
    }

    func webView(_ webView: WKWebView, stop urlSchemeTask: WKURLSchemeTask) {}

    static func mime(for url: URL) -> String {
        switch url.pathExtension.lowercased() {
        case "html": return "text/html; charset=utf-8"
        case "js", "mjs": return "text/javascript; charset=utf-8"
        case "css": return "text/css; charset=utf-8"
        case "json": return "application/json"
        case "svg": return "image/svg+xml"
        case "woff2": return "font/woff2"
        case "woff": return "font/woff"
        case "otf": return "font/otf"
        case "sf2", "sf3": return "application/octet-stream"
        default:
            return UTType(filenameExtension: url.pathExtension)?.preferredMIMEType ?? "application/octet-stream"
        }
    }
}
