import Foundation

struct AppError: LocalizedError {
    let message: String
    init(_ message: String) { self.message = message }
    var errorDescription: String? { message }
}

/// Interface language. Source strings are Italian; `L.t` returns the English
/// translation when the user picked English in Settings.
enum L {
    static var isEnglish: Bool { Prefs.lang == "en" }

    static func t(_ it: String) -> String { isEnglish ? (en[it] ?? it) : it }

    /// Shared AI prompts and messages (src/shared/prompts.json, copied into the app bundle).
    static let prompts: [String: [String: String]] = {
        guard let url = Bundle.main.url(forResource: "prompts", withExtension: "json", subdirectory: "web"),
              let data = try? Data(contentsOf: url),
              let json = try? JSONSerialization.jsonObject(with: data) as? [String: [String: String]] else { return [:] }
        return json
    }()
    static func p(_ key: String, _ vars: [String: String] = [:]) -> String {
        var s = prompts[isEnglish ? "en" : "it"]?[key] ?? key
        for (k, v) in vars { s = s.replacingOccurrences(of: "{\(k)}", with: v) }
        return s
    }

    /// English UI strings, shared with the web UI (src/renderer/i18n-en.json).
    static let en: [String: String] = {
        guard let url = Bundle.main.url(forResource: "i18n-en", withExtension: "json", subdirectory: "web"),
              let data = try? Data(contentsOf: url),
              let json = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
              let strings = json["strings"] as? [String: String] else { return [:] }
        return strings
    }()
}
