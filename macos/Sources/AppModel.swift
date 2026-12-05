import AppKit
import SwiftUI
import WebKit

@MainActor
final class AppModel: NSObject, NSWindowDelegate {
    static let shared = AppModel()
    static var disclaimer: String { L.t("TabMaster5150 è un tributo a Eddie Van Halen. Non è affiliato, sponsorizzato o approvato da Fender, EVH o dagli eredi di Eddie Van Halen. Tutti i marchi appartengono ai rispettivi proprietari.") }

    let web = WebController()
    private(set) var window: NSWindow!
    private var searchWindow: NSWindow?
    private var tunerWindow: NSWindow?
    private var searchModel: SearchModel?

    private override init() {
        super.init()
        let w = NSWindow(contentRect: NSRect(x: 0, y: 0, width: 1280, height: 860),
                         styleMask: [.titled, .closable, .miniaturizable, .resizable],
                         backing: .buffered, defer: false)
        w.title = "TabMaster5150"
        w.minSize = NSSize(width: 800, height: 500)
        w.contentView = web.webView
        w.isReleasedWhenClosed = false
        w.collectionBehavior.insert(.fullScreenPrimary)
        w.setFrameAutosaveName("MainWindow")
        if !w.setFrameUsingName("MainWindow") { w.center() }
        w.delegate = self
        window = w
    }

    func showMainWindow() {
        window.makeKeyAndOrderFront(nil)
    }

    func sendMenu(_ cmd: String) {
        web.call("window.__tmNative.menu(cmd)", ["cmd": cmd])
    }

    // MARK: opening files
    func showOpenPanel() {
        let panel = NSOpenPanel()
        panel.title = L.t("Apri spartito o tablatura")
        panel.canChooseFiles = true
        panel.canChooseDirectories = false
        panel.allowsMultipleSelection = false
        panel.beginSheetModal(for: window) { [weak self] resp in
            if resp == .OK, let url = panel.url { self?.open(url) }
        }
    }

    func open(_ url: URL) {
        showMainWindow()
        Store.shared.ensureDownloaded(url.standardizedFileURL)
        let path = Store.shared.pathForOpening(url.standardizedFileURL.path)
        guard FileManager.default.isReadableFile(atPath: path) else {
            let alert = NSAlert()
            alert.messageText = L.t("Impossibile aprire") + " “\(url.lastPathComponent)”"
            alert.informativeText = L.t("Il file non esiste più o non è leggibile.")
            alert.beginSheetModal(for: window)
            return
        }
        let docURL = web.schemes.register(URL(fileURLWithPath: path))
        Store.shared.touch(path)
        Store.shared.addRecent(path)
        NSDocumentController.shared.noteNewRecentDocumentURL(URL(fileURLWithPath: path))
        MenuBuilder.refreshRecent()
        window.representedURL = URL(fileURLWithPath: path)
        window.title = url.lastPathComponent
        web.call("window.__tmNative.fileOpened(info)", ["info": [
            "name": url.lastPathComponent, "path": path, "url": docURL, "favorite": Store.shared.isFavorite(path),
        ]])
    }

    // MARK: window services
    func setFullScreen(_ on: Bool) {
        if window.styleMask.contains(.fullScreen) != on { window.toggleFullScreen(nil) }
    }

    func printScore() {
        let info = NSPrintInfo.shared
        info.horizontalPagination = .fit
        info.verticalPagination = .automatic
        info.isVerticallyCentered = false
        let op = web.webView.printOperation(with: info)
        op.view?.frame = web.webView.bounds
        op.showsPrintPanel = true
        op.showsProgressPanel = true
        op.runModal(for: window, delegate: nil, didRun: nil, contextInfo: nil)
    }

    /// Save panel for exports coming from the web UI. Returns the saved path or nil.
    func saveFile(name: String, base64: String, kind: String) -> String? {
        guard let data = Data(base64Encoded: base64) else { return nil }
        let panel = NSSavePanel()
        panel.nameFieldStringValue = name
        panel.canCreateDirectories = true
        panel.title = kind.isEmpty ? L.t("Esporta") : L.t("Esporta") + " \(kind)"
        guard panel.runModal() == .OK, let url = panel.url else { return nil }
        do {
            try data.write(to: url, options: .atomic)
            return url.path
        } catch {
            NSAlert(error: error).runModal()
            return nil
        }
    }

    // MARK: secondary windows
    func openSearch(query: String) {
        if let w = searchWindow, let m = searchModel {
            w.makeKeyAndOrderFront(nil)
            if !query.isEmpty { m.query = query; m.search() }
            return
        }
        let model = SearchModel()
        model.query = query
        let w = NSWindow(contentRect: NSRect(x: 0, y: 0, width: 1200, height: 850),
                         styleMask: [.titled, .closable, .miniaturizable, .resizable], backing: .buffered, defer: false)
        w.title = L.t("Cerca spartiti online")
        w.contentViewController = NSHostingController(rootView: SearchView(model: model))
        w.setContentSize(NSSize(width: 1200, height: 850))
        w.isReleasedWhenClosed = false
        w.center()
        w.makeKeyAndOrderFront(nil)
        searchWindow = w
        searchModel = model
        if !query.isEmpty { model.search() }
    }

    func showTuner(tuning: [Int], notation: String) {
        tunerWindow?.close()
        let engine = TunerEngine()
        let w = NSPanel(contentRect: NSRect(x: 0, y: 0, width: 440, height: 380),
                        styleMask: [.titled, .closable, .utilityWindow], backing: .buffered, defer: false)
        w.title = L.t("Accordatore")
        w.contentViewController = NSHostingController(rootView: TunerView(engine: engine, tuning: tuning, notation: notation))
        w.isReleasedWhenClosed = false
        w.center()
        w.makeKeyAndOrderFront(nil)
        NotificationCenter.default.addObserver(forName: NSWindow.willCloseNotification, object: w, queue: .main) { _ in
            engine.stop()
        }
        tunerWindow = w
        engine.start()
    }
}
