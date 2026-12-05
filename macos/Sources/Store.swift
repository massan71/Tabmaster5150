import Foundation
import Security

/// Persistent data: library.json and practice.json in ~/Library/Application Support/TabMaster5150,
/// or in iCloud Drive/TabMaster5150 when iCloud sync is on (shared by all the user's Macs).
final class Store {
    static let shared = Store()

    struct Item: Codable {
        var path: String
        var title: String
        var artist: String?
        var favorite: Bool
        var addedAt: Double
        var lastOpened: Double?
    }
    struct Setlist: Codable {
        var name: String
        var items: [String]
    }
    struct Library: Codable {
        var items: [Item] = []
        var setlists: [Setlist] = []
    }

    private let fm = FileManager.default
    let localDir: URL
    /// Where library.json and practice.json live: local, or the iCloud Drive folder when sync is on.
    private(set) var dataDir: URL
    private(set) var library = Library()
    private var libraryStamp: Date?
    private var libraryURL: URL { dataDir.appendingPathComponent("library.json") }
    private var practiceURL: URL { dataDir.appendingPathComponent("practice.json") }

    // MARK: iCloud Drive
    static let iCloudRoot = URL(fileURLWithPath: NSHomeDirectory()).appendingPathComponent("Library/Mobile Documents/com~apple~CloudDocs")
    static var iCloudAvailable: Bool { FileManager.default.fileExists(atPath: iCloudRoot.path) }
    var iCloudDir: URL { Store.iCloudRoot.appendingPathComponent("TabMaster5150") }
    /// Files opened while sync is on are copied here so every Mac can open them.
    var iCloudSongsDir: URL { iCloudDir.appendingPathComponent(Prefs.lang == "en" ? "Songs" : "Brani") }
    var iCloudOn: Bool { Prefs.iCloud && Store.iCloudAvailable }

    var downloadsDir: URL {
        let d = fm.urls(for: .downloadsDirectory, in: .userDomainMask)[0].appendingPathComponent("TabMaster5150")
        try? fm.createDirectory(at: d, withIntermediateDirectories: true)
        return d
    }

    private init() {
        localDir = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0].appendingPathComponent("TabMaster5150")
        try? FileManager.default.createDirectory(at: localDir, withIntermediateDirectories: true)
        dataDir = localDir
        if iCloudOn {
            dataDir = iCloudDir
            try? fm.createDirectory(at: dataDir, withIntermediateDirectories: true)
        }
        library = readLibrary(at: libraryURL) ?? Library()
        libraryStamp = stamp(libraryURL)
    }

    private func stamp(_ url: URL) -> Date? { (try? fm.attributesOfItem(atPath: url.path))?[.modificationDate] as? Date }

    private func readLibrary(at url: URL) -> Library? {
        ensureDownloaded(url)
        guard let data = try? Data(contentsOf: url), var lib = try? JSONDecoder().decode(Library.self, from: data) else { return nil }
        // Paths are stored relative to the home folder ("~/...") so they work on every Mac.
        for i in lib.items.indices { lib.items[i].path = Store.portable(lib.items[i].path) }
        for s in lib.setlists.indices { lib.setlists[s].items = lib.setlists[s].items.map(Store.portable) }
        return lib
    }

    private func save() {
        let enc = JSONEncoder()
        enc.outputFormatting = [.prettyPrinted]
        if let data = try? enc.encode(library) { try? data.write(to: libraryURL, options: .atomic) }
        libraryStamp = stamp(libraryURL)
    }

    /// Re-reads the library if another Mac changed it through iCloud. Returns true if it changed.
    @discardableResult
    func reloadIfChanged() -> Bool {
        guard iCloudOn, let s = stamp(libraryURL), s != libraryStamp, let lib = readLibrary(at: libraryURL) else { return false }
        library = lib
        libraryStamp = s
        return true
    }

    static func portable(_ path: String) -> String {
        let home = NSHomeDirectory()
        if path.hasPrefix(home + "/") { return "~" + path.dropFirst(home.count) }
        // Library written on a Mac with another user name: /Users/<other>/...
        let parts = path.split(separator: "/", omittingEmptySubsequences: true)
        if parts.count > 2, parts[0] == "Users", !FileManager.default.fileExists(atPath: path) {
            return "~/" + parts.dropFirst(2).joined(separator: "/")
        }
        return path
    }
    static func expand(_ path: String) -> String { (path as NSString).expandingTildeInPath }

    /// If an iCloud file is only in the cloud, asks macOS to download it (waits up to 30 s).
    func ensureDownloaded(_ url: URL) {
        guard url.path.hasPrefix(Store.iCloudRoot.path), !fm.fileExists(atPath: url.path) else { return }
        let placeholder = url.deletingLastPathComponent().appendingPathComponent("." + url.lastPathComponent + ".icloud")
        guard fm.fileExists(atPath: placeholder.path) else { return }
        try? fm.startDownloadingUbiquitousItem(at: url)
        let p = Process()
        p.executableURL = URL(fileURLWithPath: "/usr/bin/brctl")
        p.arguments = ["download", url.path]
        try? p.run()
        for _ in 0..<60 where !fm.fileExists(atPath: url.path) { Thread.sleep(forTimeInterval: 0.5) }
    }

    /// With sync on, a file outside iCloud is copied into the iCloud songs folder; returns the path to open.
    func pathForOpening(_ path: String) -> String {
        guard iCloudOn, !path.hasPrefix(Store.iCloudRoot.path),
              Store.supportedExtensions.contains((path as NSString).pathExtension.lowercased()) else { return path }
        return copyToICloud(path) ?? path
    }

    private func copyToICloud(_ path: String) -> String? {
        try? fm.createDirectory(at: iCloudSongsDir, withIntermediateDirectories: true)
        let src = URL(fileURLWithPath: path)
        var dst = iCloudSongsDir.appendingPathComponent(src.lastPathComponent)
        if fm.fileExists(atPath: dst.path) {
            if fm.contentsEqual(atPath: src.path, andPath: dst.path) { return dst.path }
            let base = src.deletingPathExtension().lastPathComponent, ext = src.pathExtension
            var n = 2
            repeat { dst = iCloudSongsDir.appendingPathComponent("\(base) \(n).\(ext)"); n += 1 } while fm.fileExists(atPath: dst.path)
        }
        do { try fm.copyItem(at: src, to: dst) } catch { return nil }
        return dst.path
    }

    /// Turns iCloud sync on or off. Turning it on merges this Mac's library and diary with the
    /// ones already in iCloud and copies the library's files into iCloud.
    func setICloud(_ on: Bool) throws {
        if on {
            guard Store.iCloudAvailable else { throw AppError(L.t("iCloud Drive non è attivo su questo Mac: attivalo in Impostazioni di Sistema → [il tuo nome] → iCloud.")) }
            try fm.createDirectory(at: iCloudDir, withIntermediateDirectories: true)
            let localLib = library
            let localPractice = practiceLog()
            Prefs.iCloud = true
            dataDir = iCloudDir
            var merged = readLibrary(at: libraryURL) ?? Library()
            var remap: [String: String] = [:]
            for item in localLib.items {
                var it = item
                if fm.fileExists(atPath: Store.expand(it.path)), let copied = copyToICloud(Store.expand(it.path)) { it.path = Store.portable(copied) }
                let old = item.path
                if let i = merged.items.firstIndex(where: { $0.path == it.path }) {
                    merged.items[i].favorite = merged.items[i].favorite || it.favorite
                    merged.items[i].lastOpened = max(merged.items[i].lastOpened ?? 0, it.lastOpened ?? 0)
                } else {
                    merged.items.append(it)
                }
                remap[old] = it.path
            }
            for s in localLib.setlists {
                let items = s.items.map { remap[$0] ?? $0 }
                if let i = merged.setlists.firstIndex(where: { $0.name == s.name }) {
                    for p in items where !merged.setlists[i].items.contains(p) { merged.setlists[i].items.append(p) }
                } else {
                    merged.setlists.append(Setlist(name: s.name, items: items))
                }
            }
            library = merged
            save()
            var all = practiceLog()
            for e in localPractice {
                let id = e["id"] as? String
                if id == nil || !all.contains(where: { ($0["id"] as? String) == id }) { all.append(e) }
            }
            writePractice(all)
        } else {
            // Keep working with a local copy of what is in iCloud.
            let lib = library, practice = practiceLog()
            Prefs.iCloud = false
            dataDir = localDir
            library = lib
            save()
            writePractice(practice)
        }
    }

    static let supportedExtensions = ["gp3", "gp4", "gp5", "gpx", "gp", "xml", "musicxml", "mxl", "capx", "cap", "atex", "alphatex",
                                      "mid", "midi", "kar", "rmi", "cho", "chopro", "chordpro", "crd", "pro", "txt", "tab", "btab",
                                      "pdf", "png", "jpg", "jpeg", "gif", "webp", "svg", "bmp"]

    // MARK: recent files
    var recent: [String] {
        (UserDefaults.standard.stringArray(forKey: "recent") ?? []).filter { FileManager.default.fileExists(atPath: $0) }
    }
    func addRecent(_ path: String) {
        var r = UserDefaults.standard.stringArray(forKey: "recent") ?? []
        r.removeAll { $0 == path }
        r.insert(path, at: 0)
        UserDefaults.standard.set(Array(r.prefix(10)), forKey: "recent")
    }

    // MARK: library (public functions take absolute paths)
    @discardableResult
    func add(_ absPath: String, title: String? = nil, artist: String? = nil) -> Item {
        let path = Store.portable(absPath)
        let now = Date().timeIntervalSince1970 * 1000
        if let i = library.items.firstIndex(where: { $0.path == path }) {
            if let t = title, !t.isEmpty { library.items[i].title = t }
            if let a = artist, !a.isEmpty { library.items[i].artist = a }
            save()
            return library.items[i]
        }
        let base = ((path as NSString).lastPathComponent as NSString).deletingPathExtension
        let item = Item(path: path, title: (title?.isEmpty == false ? title! : base), artist: artist ?? "", favorite: false, addedAt: now, lastOpened: nil)
        library.items.append(item)
        save()
        return item
    }
    func touch(_ absPath: String) {
        add(absPath)
        let path = Store.portable(absPath)
        if let i = library.items.firstIndex(where: { $0.path == path }) {
            library.items[i].lastOpened = Date().timeIntervalSince1970 * 1000
            save()
        }
    }
    func isFavorite(_ absPath: String) -> Bool {
        let path = Store.portable(absPath)
        return library.items.first { $0.path == path }?.favorite ?? false
    }
    func toggleFavorite(_ absPath: String) -> Bool {
        add(absPath)
        let path = Store.portable(absPath)
        guard let i = library.items.firstIndex(where: { $0.path == path }) else { return false }
        library.items[i].favorite.toggle()
        save()
        return library.items[i].favorite
    }
    func remove(_ absPath: String) {
        let path = Store.portable(absPath)
        library.items.removeAll { $0.path == path }
        for i in library.setlists.indices { library.setlists[i].items.removeAll { $0 == path } }
        save()
    }
    func scanFolder(_ dir: URL) -> Int {
        var count = 0
        let keys: [URLResourceKey] = [.isRegularFileKey]
        if let e = fm.enumerator(at: dir, includingPropertiesForKeys: keys, options: [.skipsHiddenFiles, .skipsPackageDescendants]) {
            for case let url as URL in e where Store.supportedExtensions.contains(url.pathExtension.lowercased()) {
                add(url.path)
                count += 1
                if count >= 5000 { break }
            }
        }
        return count
    }
    func createSetlist(_ name: String) {
        if !library.setlists.contains(where: { $0.name == name }) { library.setlists.append(Setlist(name: name, items: [])) }
        save()
    }
    func deleteSetlist(_ name: String) { library.setlists.removeAll { $0.name == name }; save() }
    func addToSetlist(_ name: String, _ absPath: String) {
        createSetlist(name)
        add(absPath)
        let path = Store.portable(absPath)
        if let i = library.setlists.firstIndex(where: { $0.name == name }), !library.setlists[i].items.contains(path) {
            library.setlists[i].items.append(path)
        }
        save()
    }
    func removeFromSetlist(_ name: String, _ absPath: String) {
        let path = Store.portable(absPath)
        if let i = library.setlists.firstIndex(where: { $0.name == name }) { library.setlists[i].items.removeAll { $0 == path } }
        save()
    }
    func moveInSetlist(_ name: String, _ absPath: String, _ dir: Int) {
        let path = Store.portable(absPath)
        guard let s = library.setlists.firstIndex(where: { $0.name == name }),
              let i = library.setlists[s].items.firstIndex(of: path) else { return }
        let j = i + dir
        guard j >= 0, j < library.setlists[s].items.count else { return }
        library.setlists[s].items.swapAt(i, j)
        save()
    }
    /// JSON-friendly snapshot for the web UI (absolute paths).
    func snapshot() -> [String: Any] {
        let items: [[String: Any]] = library.items.map { i in
            let abs = Store.expand(i.path)
            let placeholder = (abs as NSString).deletingLastPathComponent + "/." + (abs as NSString).lastPathComponent + ".icloud"
            let exists = fm.fileExists(atPath: abs) || fm.fileExists(atPath: placeholder)
            var d: [String: Any] = ["path": abs, "title": i.title, "artist": i.artist ?? "", "favorite": i.favorite,
                                    "addedAt": i.addedAt, "missing": !exists]
            if let l = i.lastOpened { d["lastOpened"] = l }
            return d
        }
        let sets: [[String: Any]] = library.setlists.map { ["name": $0.name, "items": $0.items.map(Store.expand)] }
        return ["items": items, "setlists": sets]
    }

    // MARK: practice diary (array of entries, one per session)
    func appendPractice(_ entry: [String: Any]) {
        var all = practiceLog()
        // An entry with an "id" replaces the earlier save of the same session.
        if let id = entry["id"] as? String, let i = all.firstIndex(where: { ($0["id"] as? String) == id }) {
            all[i] = entry
        } else {
            all.append(entry)
        }
        writePractice(all)
    }
    private func writePractice(_ all: [[String: Any]]) {
        if let data = try? JSONSerialization.data(withJSONObject: all, options: [.prettyPrinted]) {
            try? data.write(to: practiceURL, options: .atomic)
        }
    }
    func practiceLog() -> [[String: Any]] {
        ensureDownloaded(practiceURL)
        guard let data = try? Data(contentsOf: practiceURL),
              let arr = try? JSONSerialization.jsonObject(with: data) as? [[String: Any]] else { return [] }
        return arr
    }
}

/// Per-Mac preferences.
enum Prefs {
    private static let d = UserDefaults.standard
    static var lang: String {
        get { d.string(forKey: "lang") ?? (Locale.preferredLanguages.first?.hasPrefix("it") == true ? "it" : "en") }
        set { d.set(newValue, forKey: "lang") }
    }
    static var provider: String {
        get { d.string(forKey: "aiProvider") ?? "claude" }
        set { d.set(newValue, forKey: "aiProvider") }
    }
    static var ollamaURL: String {
        get { d.string(forKey: "ollamaURL") ?? "http://localhost:11434" }
        set { d.set(newValue, forKey: "ollamaURL") }
    }
    static var ollamaModel: String {
        get { d.string(forKey: "ollamaModel") ?? "" }
        set { d.set(newValue, forKey: "ollamaModel") }
    }
    static var iCloud: Bool {
        get { d.bool(forKey: "iCloudSync") }
        set { d.set(newValue, forKey: "iCloudSync") }
    }
}

/// API keys in the login Keychain (service "TabMaster5150").
enum Keychain {
    private static let service = "TabMaster5150"
    static let claude = "anthropic-api-key"
    static let ollama = "ollama-api-key"

    static func get(_ account: String = claude) -> String? {
        let q: [String: Any] = [kSecClass as String: kSecClassGenericPassword, kSecAttrService as String: service,
                                kSecAttrAccount as String: account, kSecReturnData as String: true, kSecMatchLimit as String: kSecMatchLimitOne]
        var out: CFTypeRef?
        guard SecItemCopyMatching(q as CFDictionary, &out) == errSecSuccess, let data = out as? Data else {
            return ProcessInfo.processInfo.environment[account == claude ? "ANTHROPIC_API_KEY" : "OLLAMA_API_KEY"]
        }
        return String(data: data, encoding: .utf8)
    }

    static func set(_ key: String, account: String = claude) {
        let base: [String: Any] = [kSecClass as String: kSecClassGenericPassword, kSecAttrService as String: service,
                                   kSecAttrAccount as String: account]
        SecItemDelete(base as CFDictionary)
        guard !key.isEmpty else { return }
        var add = base
        add[kSecValueData as String] = Data(key.utf8)
        add[kSecAttrLabel as String] = account == claude ? "TabMaster5150 – Claude API key" : "TabMaster5150 – Ollama API key"
        SecItemAdd(add as CFDictionary, nil)
    }
}
