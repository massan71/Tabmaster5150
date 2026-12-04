import Foundation

/// Minimal Claude Messages API client (raw HTTP: there is no official Swift SDK).
enum ClaudeAPI {
    static let model = "claude-opus-5-5"
    static let endpoint = URL(string: "https://api.anthropic.com/v1/messages")!

    struct APIError: LocalizedError {
        let message: String
        var errorDescription: String? { message }
    }

    static let explainSystem = """
    Sei un insegnante di chitarra e teoria musicale. Rispondi in italiano, in modo chiaro e pratico.
    Quando nomini note, accordi o tonalità usa SEMPRE entrambe le notazioni: italiana e inglese, ad esempio "La minore (A minor, Am)", "Do-Mi-Sol (C-E-G)".
    Ti viene passata un'analisi automatica del frammento (note, accordo riconosciuto, tonalità stimata): verificala, correggila se serve, e spiega:
    - cos'è (accordo, arpeggio, scala, riff, ecc.), in che tonalità e con quale funzione armonica;
    - come si suona sulla chitarra se utile (diteggiatura, posizione);
    - un consiglio di studio.
    Puoi usare la ricerca web per informazioni sul brano o sull'autore, citando la fonte. Sii conciso: massimo circa 250 parole.
    """

    static let findSystem = """
    Aiuti un chitarrista a trovare online spartiti, tablature o file (Guitar Pro, MusicXML, MIDI, PDF) di un brano.
    Usa la ricerca web. Rispondi in italiano con un elenco di al massimo 8 risultati, ciascuno su una riga nel formato:
    - [Titolo della pagina](URL) — sito, formato (es. Guitar Pro, PDF, tab testo), gratuito o a pagamento se si capisce.
    Preferisci fonti legali e ufficiali (Songsterr, Ultimate Guitar, MuseScore, IMSLP per musica di pubblico dominio, siti degli editori). Non inventare URL: usa solo quelli trovati.
    """

    static let similarSystem = """
    Sei un insegnante di chitarra. Dal brano aperto (titolo, artista, tonalità, tecniche e accordi che ti vengono passati) deduci genere, stile e livello di difficoltà.
    Usa la ricerca web per confermare genere e stile se il brano è noto.
    Rispondi in italiano: una riga con genere e stile stimati, poi un elenco di 8 brani simili da studiare alla chitarra, ciascuno nel formato:
    - **Titolo** – Artista: perché è simile (stile, tecnica, difficoltà) · [tab su Songsterr](https://www.songsterr.com/?pattern=Titolo%20Artista)
    Per il link usa sempre l'URL di ricerca di Songsterr con titolo e artista codificati, non inventare altri URL.
    """

    static func explain(key: String, context: String, question: String) async throws -> String {
        let text = "Analisi automatica del frammento selezionato:\n\(context)\n\n" +
            (question.isEmpty ? "Spiegami questo frammento." : "Domanda dell'utente: \(question)")
        return try await ask(key: key, system: explainSystem, user: text)
    }

    static func findScores(key: String, query: String) async throws -> String {
        try await ask(key: key, system: findSystem, user: "Trova spartiti o tablature per: \(query)")
    }

    static func similarSongs(key: String, context: String) async throws -> String {
        try await ask(key: key, system: similarSystem, user: "Brano aperto:\n\(context)\n\nSuggeriscimi brani simili.")
    }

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
                throw APIError(message: "Impossibile collegarsi al servizio AI. Controlla la connessione internet.")
            }
            let status = (response as? HTTPURLResponse)?.statusCode ?? 0
            let json = (try? JSONSerialization.jsonObject(with: data)) as? [String: Any] ?? [:]
            guard status == 200 else {
                let msg = ((json["error"] as? [String: Any])?["message"] as? String) ?? "HTTP \(status)"
                switch status {
                case 401: throw APIError(message: "Chiave API non valida. Controllala in Impostazioni.")
                case 429: throw APIError(message: "Troppe richieste: riprova tra poco.")
                default: throw APIError(message: "Errore del servizio AI (\(status)): \(msg)")
                }
            }
            let content = json["content"] as? [[String: Any]] ?? []
            text = content.filter { ($0["type"] as? String) == "text" }.compactMap { $0["text"] as? String }.joined()
            let stop = json["stop_reason"] as? String ?? ""
            if stop == "refusal" { return text + "\n\n(La richiesta non è stata elaborata dal modello.)" }
            if stop != "pause_turn" { return text }
            messages.append(["role": "assistant", "content": content])
        }
        return text
    }
}
