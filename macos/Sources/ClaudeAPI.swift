import Foundation

/// AI explanations: Claude Messages API (raw HTTP, there is no official Swift SDK) with
/// web search, or Ollama (local server or Ollama Cloud) with Ollama web search when an
/// ollama.com API key is set. Prompts and messages come from src/shared/prompts.json.
enum AI {
    static func explain(context: String, question: String) async throws -> String {
        let text = L.p("explainUser", ["context": context]) + (question.isEmpty ? L.p("explainDefault") : L.p("explainQuestion", ["question": question]))
        let title = firstMatch(#"(?m)^(?:Titolo|Title): (.+)$"#, in: context)
        return try await ask("explain", text, search: title.map { "\($0) guitar chords key" })
    }

    static func findScores(query: String) async throws -> String {
        try await ask("find", L.p("findUser", ["query": query]), search: "\(query) guitar pro tab sheet music")
    }

    static func similarSongs(context: String) async throws -> String {
        let q = [firstMatch(#"(?m)^(?:Titolo|Title): (.+)$"#, in: context), firstMatch(#"(?m)^(?:Artista|Artist): (.+)$"#, in: context)]
            .compactMap { $0 }.joined(separator: " ")
        return try await ask("similar", L.p("similarUser", ["context": context]), search: q.isEmpty ? nil : "\(q) genre style similar songs")
    }

    private static func firstMatch(_ pattern: String, in s: String) -> String? {
        guard let re = try? NSRegularExpression(pattern: pattern),
              let m = re.firstMatch(in: s, range: NSRange(s.startIndex..., in: s)),
              let r = Range(m.range(at: 1), in: s) else { return nil }
        return String(s[r])
    }

    private static func ask(_ kind: String, _ user: String, search: String?) async throws -> String {
        let system = L.p(kind)
        if Prefs.provider == "ollama" { return try await Ollama.chat(system: system, user: user, search: search) }
        guard let key = Keychain.get(), !key.isEmpty else { throw AppError(L.p("noKey")) }
        return try await ClaudeAPI.ask(key: key, system: system, user: user)
    }
}

enum ClaudeAPI {
    static let model = "claude-opus-5-5"
    static let endpoint = URL(string: "https://api.anthropic.com/v1/messages")!

    static func ask(key: String, system: String, user: String) async throws -> String {
        var messages: [[String: Any]] = [["role": "user", "content": user]]
        var text = ""
        for _ in 0..<4 {
            let body: [String: Any] = [
                "model": model,
                "max_tokens": 8000,
                "system": system,
                "messages": messages,
                "fallbacks": "default",
                "output_config": ["effort": "medium"],
                "tools": [["type": "web_search_20260318", "name": "web_search", "max_uses": 4]],
            ]
            var req = URLRequest(url: endpoint)
            req.httpMethod = "POST"
            req.timeoutInterval = 300
            req.setValue(key, forHTTPHeaderField: "x-api-key")
            req.setValue("2026-10-21", forHTTPHeaderField: "anthropic-version")
            req.setValue("server-side-fallback-2026-07-01", forHTTPHeaderField: "anthropic-beta")
            req.setValue("application/json", forHTTPHeaderField: "content-type")
            req.httpBody = try JSONSerialization.data(withJSONObject: body)

            let data: Data
            let response: URLResponse
            do {
                (data, response) = try await URLSession.shared.data(for: req)
            } catch {
                throw AppError(L.p("offline"))
            }
            let status = (response as? HTTPURLResponse)?.statusCode ?? 0
            let json = (try? JSONSerialization.jsonObject(with: data)) as? [String: Any] ?? [:]
            guard status == 200 else {
                let msg = ((json["error"] as? [String: Any])?["message"] as? String) ?? "HTTP \(status)"
                switch status {
                case 401: throw AppError(L.p("badKey"))
                case 429: throw AppError(L.p("rateLimit"))
                default: throw AppError(L.p("serviceError", ["status": "\(status)", "message": msg]))
                }
            }
            let content = json["content"] as? [[String: Any]] ?? []
            text = content.filter { ($0["type"] as? String) == "text" }.compactMap { $0["text"] as? String }.joined()
            let stop = json["stop_reason"] as? String ?? ""
            if stop == "refusal" { return text + "\n\n" + L.p("refused") }
            if stop != "pause_turn" { return text }
            messages.append(["role": "assistant", "content": content])
        }
        return text
    }
}

/// Ollama native API: POST /api/chat, GET /api/tags; web search on ollama.com.
enum Ollama {
    static var baseURL: String {
        var u = Prefs.ollamaURL.trimmingCharacters(in: .whitespaces)
        if u.isEmpty { u = "http://localhost:11434" }
        while u.hasSuffix("/") { u.removeLast() }
        return u
    }

    private static func request(_ path: String, base: String = baseURL, key: String? = Keychain.get(Keychain.ollama),
                                body: [String: Any]?, timeout: TimeInterval = 600) async throws -> [String: Any] {
        guard let url = URL(string: base + path) else { throw AppError(L.p("ollamaOffline", ["url": base])) }
        var req = URLRequest(url: url)
        req.httpMethod = body == nil ? "GET" : "POST"
        req.timeoutInterval = timeout
        req.setValue("application/json", forHTTPHeaderField: "content-type")
        if let k = key, !k.isEmpty { req.setValue("Bearer \(k)", forHTTPHeaderField: "Authorization") }
        if let b = body { req.httpBody = try JSONSerialization.data(withJSONObject: b) }
        let data: Data
        let response: URLResponse
        do {
            (data, response) = try await URLSession.shared.data(for: req)
        } catch {
            throw AppError(L.p("ollamaOffline", ["url": base]))
        }
        let status = (response as? HTTPURLResponse)?.statusCode ?? 0
        let json = (try? JSONSerialization.jsonObject(with: data)) as? [String: Any] ?? [:]
        guard (200..<300).contains(status) else {
            let msg = json["error"] as? String ?? "HTTP \(status)"
            switch status {
            case 401, 403: throw AppError(L.p("badKey"))
            case 404 where msg.lowercased().contains("model"): throw AppError(L.p("ollamaModelMissing", ["model": Prefs.ollamaModel]))
            case 429: throw AppError(L.p("rateLimit"))
            default: throw AppError(L.p("serviceError", ["status": "\(status)", "message": msg]))
            }
        }
        return json
    }

    static func models(url: String?, key: String?) async throws -> [String] {
        var base = (url ?? baseURL).trimmingCharacters(in: .whitespaces)
        while base.hasSuffix("/") { base.removeLast() }
        let k = (key?.isEmpty == false) ? key : Keychain.get(Keychain.ollama)
        let json = try await request("/api/tags", base: base.isEmpty ? baseURL : base, key: k, body: nil, timeout: 20)
        let list = json["models"] as? [[String: Any]] ?? []
        return list.compactMap { ($0["name"] as? String) ?? ($0["model"] as? String) }.sorted()
    }

    /// Ollama web search (needs an ollama.com API key); "" when not available.
    static func webSearch(_ query: String) async -> String {
        guard let key = Keychain.get(Keychain.ollama), !key.isEmpty,
              let json = try? await request("/api/web_search", base: "https://ollama.com", key: key,
                                            body: ["query": query, "max_results": 6], timeout: 30) else { return "" }
        let results = json["results"] as? [[String: Any]] ?? []
        let lines = results.map { r -> String in
            let content = (r["content"] as? String ?? "").split(whereSeparator: \.isWhitespace).joined(separator: " ")
            return "- \(r["title"] as? String ?? "") (\(r["url"] as? String ?? "")): \(content.prefix(600))"
        }
        return lines.isEmpty ? "" : L.p("webResults", ["results": lines.joined(separator: "\n")])
    }

    static func chat(system: String, user: String, search: String?) async throws -> String {
        let model = Prefs.ollamaModel
        guard !model.isEmpty else { throw AppError(L.p("noModel")) }
        var web = ""
        if let q = search { web = await webSearch(q) }
        let json = try await request("/api/chat", body: [
            "model": model,
            "stream": false,
            "messages": [
                ["role": "system", "content": system + L.p("noWeb")],
                ["role": "user", "content": user + web],
            ],
        ])
        return ((json["message"] as? [String: Any])?["content"] as? String) ?? ""
    }
}
