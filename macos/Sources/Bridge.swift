import AppKit

/// Implements window.tabmaster (see src/renderer/native-bridge.js).
@MainActor
enum Bridge {
    struct BridgeError: LocalizedError {
        let message: String
        var errorDescription: String? { message }
    }

    static func handle(_ cmd: String, _ args: [Any]) async throws -> Any? {
        let s = { (i: Int) -> String in (args.count > i ? args[i] as? String : nil) ?? "" }
        let model = AppModel.shared
        let store = Store.shared
        switch cmd {
        case "openDialog": model.showOpenPanel(); return nil
        case "openPath": model.open(URL(fileURLWithPath: s(0))); return nil
        case "openSearch": model.openSearch(query: s(0)); return nil
        case "openExternal":
            if let url = URL(string: s(0)), ["http", "https"].contains(url.scheme ?? "") { NSWorkspace.shared.open(url) }
            return nil
        case "recent": return store.recent
        case "hasApiKey": return !(Keychain.get() ?? "").isEmpty
        case "setApiKey": Keychain.set(s(0).trimmingCharacters(in: .whitespacesAndNewlines)); return true
        case "aiExplain", "aiFind", "aiSimilar":
            guard let key = Keychain.get(), !key.isEmpty else {
                return ["error": "Aggiungi la tua chiave API Claude in Impostazioni (⌘,) per usare l'AI."]
            }
            do {
                let text: String
                switch cmd {
                case "aiExplain": text = try await ClaudeAPI.explain(key: key, context: s(0), question: s(1))
                case "aiFind": text = try await ClaudeAPI.findScores(key: key, query: s(0))
                default: text = try await ClaudeAPI.similarSongs(key: key, context: s(0))
                }
                return ["text": text]
            } catch {
                return ["error": error.localizedDescription]
            }
        case "print": model.printScore(); return nil
        case "lib": return store.snapshot()
        case "libAddFolder":
            let panel = NSOpenPanel()
            panel.canChooseDirectories = true
            panel.canChooseFiles = false
            panel.prompt = "Aggiungi"
            panel.message = "Scegli una cartella: tutti gli spartiti al suo interno entrano in libreria."
            guard panel.runModal() == .OK, let dir = panel.url else { return 0 }
            return store.scanFolder(dir)
        case "libMeta":
            let meta = args.count > 1 ? args[1] as? [String: Any] : nil
            store.add(s(0), title: meta?["title"] as? String, artist: meta?["artist"] as? String)
            return nil
        case "libFav": return store.toggleFavorite(s(0))
        case "libRemove": store.remove(s(0)); return nil
        case "setlistCreate": store.createSetlist(s(0)); return nil
        case "setlistDelete": store.deleteSetlist(s(0)); return nil
        case "setlistAdd": store.addToSetlist(s(0), s(1)); return nil
        case "setlistRemove": store.removeFromSetlist(s(0), s(1)); return nil
        case "setlistMove":
            store.moveInSetlist(s(0), s(1), (args.count > 2 ? (args[2] as? NSNumber)?.intValue : nil) ?? 0)
            return nil
        case "fullscreen":
            model.setFullScreen((args.first as? Bool) ?? false)
            return nil
        case "tuner":
            let opts = args.first as? [String: Any] ?? [:]
            let tuning = (opts["tuning"] as? [NSNumber])?.map { $0.intValue } ?? [64, 59, 55, 50, 45, 40]
            model.showTuner(tuning: tuning, notation: opts["notation"] as? String ?? "both")
            return nil
        case "savePractice":
            if let entry = args.first as? [String: Any] { store.appendPractice(entry) }
            return nil
        case "practiceLog": return store.practiceLog()
        case "saveFile":
            return model.saveFile(name: s(0), base64: s(1), kind: s(2))
        default:
            throw BridgeError(message: "Comando sconosciuto: \(cmd)")
        }
    }
}
