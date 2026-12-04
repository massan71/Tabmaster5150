import Foundation
import Security

/// Persistent data. library.json uses the same format and folder as the
/// Electron version (~/Library/Application Support/TabMaster5150).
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

    let supportDir: URL
    private(set) var library = Library()
    private var libraryURL: URL { supportDir.appendingPathComponent("library.json") }
    private var practiceURL: URL { supportDir.appendingPathComponent("practice.json") }

    var downloadsDir: URL {
        let d = FileManager.default.urls(for: .downloadsDirectory, in: .userDomainMask)[0].appendingPathComponent("TabMaster5150")
        try? FileManager.default.createDirectory(at: d, withIntermediateDirectories: true)
        return d
    }

    private init() {
        supportDir = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0].appendingPathComponent("TabMaster5150")
        try? FileManager.default.createDirectory(at: supportDir, withIntermediateDirectories: true)
        if let data = try? Data(contentsOf: libraryURL), let lib = try? JSONDecoder().decode(Library.self, from: data) {
            library = lib
        }
    }

    private func save() {
        let enc = JSONEncoder()
        enc.outputFormatting = [.prettyPrinted]
        if let data = try? enc.encode(library) { try? data.write(to: libraryURL, options: .atomic) }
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

    // MARK: library
    @discardableResult
    func add(_ path: String, title: String? = nil, artist: String? = nil) -> Item {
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
    func touch(_ path: String) {
        add(path)
        if let i = library.items.firstIndex(where: { $0.path == path }) {
            library.items[i].lastOpened = Date().timeIntervalSince1970 * 1000
            save()
        }
    }
    func isFavorite(_ path: String) -> Bool { library.items.first { $0.path == path }?.favorite ?? false }
    func toggleFavorite(_ path: String) -> Bool {
        add(path)
        guard let i = library.items.firstIndex(where: { $0.path == path }) else { return false }
        library.items[i].favorite.toggle()
        save()
        return library.items[i].favorite
    }
    func remove(_ path: String) {
        library.items.removeAll { $0.path == path }
        for i in library.setlists.indices { library.setlists[i].items.removeAll { $0 == path } }
        save()
    }
    func scanFolder(_ dir: URL) -> Int {
        var count = 0
        let keys: [URLResourceKey] = [.isRegularFileKey]
        if let e = FileManager.default.enumerator(at: dir, includingPropertiesForKeys: keys, options: [.skipsHiddenFiles, .skipsPackageDescendants]) {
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
    func addToSetlist(_ name: String, _ path: String) {
        createSetlist(name)
        add(path)
        if let i = library.setlists.firstIndex(where: { $0.name == name }), !library.setlists[i].items.contains(path) {
            library.setlists[i].items.append(path)
        }
        save()
    }
    func removeFromSetlist(_ name: String, _ path: String) {
        if let i = library.setlists.firstIndex(where: { $0.name == name }) { library.setlists[i].items.removeAll { $0 == path } }
        save()
    }
    func moveInSetlist(_ name: String, _ path: String, _ dir: Int) {
        guard let s = library.setlists.firstIndex(where: { $0.name == name }),
              let i = library.setlists[s].items.firstIndex(of: path) else { return }
        let j = i + dir
        guard j >= 0, j < library.setlists[s].items.count else { return }
        library.setlists[s].items.swapAt(i, j)
        save()
    }
    /// JSON-friendly snapshot for the web UI.
    func snapshot() -> [String: Any] {
        let items: [[String: Any]] = library.items.map { i in
            var d: [String: Any] = ["path": i.path, "title": i.title, "artist": i.artist ?? "", "favorite": i.favorite,
                                    "addedAt": i.addedAt, "missing": !FileManager.default.fileExists(atPath: i.path)]
            if let l = i.lastOpened { d["lastOpened"] = l }
            return d
        }
        let sets: [[String: Any]] = library.setlists.map { ["name": $0.name, "items": $0.items] }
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
        if let data = try? JSONSerialization.data(withJSONObject: all, options: [.prettyPrinted]) {
            try? data.write(to: practiceURL, options: .atomic)
        }
    }
    func practiceLog() -> [[String: Any]] {
        guard let data = try? Data(contentsOf: practiceURL),
              let arr = try? JSONSerialization.jsonObject(with: data) as? [[String: Any]] else { return [] }
        return arr
    }
}

/// Claude API key in the login Keychain.
enum Keychain {
    private static let service = "TabMaster5150"
    private static let account = "anthropic-api-key"

    static func get() -> String? {
        let q: [String: Any] = [kSecClass as String: kSecClassGenericPassword, kSecAttrService as String: service,
                                kSecAttrAccount as String: account, kSecReturnData as String: true, kSecMatchLimit as String: kSecMatchLimitOne]
        var out: CFTypeRef?
        guard SecItemCopyMatching(q as CFDictionary, &out) == errSecSuccess, let data = out as? Data else {
            return ProcessInfo.processInfo.environment["ANTHROPIC_API_KEY"]
        }
        return String(data: data, encoding: .utf8)
    }

    static func set(_ key: String) {
        let base: [String: Any] = [kSecClass as String: kSecClassGenericPassword, kSecAttrService as String: service,
                                   kSecAttrAccount as String: account]
        SecItemDelete(base as CFDictionary)
        guard !key.isEmpty else { return }
        var add = base
        add[kSecValueData as String] = Data(key.utf8)
        add[kSecAttrLabel as String] = "TabMaster5150 – chiave API Claude"
        SecItemAdd(add as CFDictionary, nil)
    }
}
