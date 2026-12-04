'use strict';
// Optional AI explanations through the Claude API (needs the user's API key).
const Anthropic = require('@anthropic-ai/sdk');

const MODEL = 'claude-opus-5-5';

const SYSTEM_EXPLAIN = `Sei un insegnante di chitarra e teoria musicale. Rispondi in italiano, in modo chiaro e pratico.
Quando nomini note, accordi o tonalità usa SEMPRE entrambe le notazioni: italiana e inglese, ad esempio "La minore (A minor, Am)", "Do-Mi-Sol (C-E-G)".
Ti viene passata un'analisi automatica del frammento (note, accordo riconosciuto, tonalità stimata): verificala, correggila se serve, e spiega:
- cos'è (accordo, arpeggio, scala, riff, ecc.), in che tonalità e con quale funzione armonica;
- come si suona sulla chitarra se utile (diteggiatura, posizione);
- un consiglio di studio.
Puoi usare la ricerca web per informazioni sul brano o sull'autore, citando la fonte. Sii conciso: massimo circa 250 parole.`;

const SYSTEM_FIND = `Aiuti un chitarrista a trovare online spartiti, tablature o file (Guitar Pro, MusicXML, MIDI, PDF) di un brano.
Usa la ricerca web. Rispondi in italiano con un elenco di al massimo 8 risultati, ciascuno su una riga nel formato:
- [Titolo della pagina](URL) — sito, formato (es. Guitar Pro, PDF, tab testo), gratuito o a pagamento se si capisce.
Preferisci fonti legali e ufficiali (Songsterr, Ultimate Guitar, MuseScore, IMSLP per musica di pubblico dominio, siti degli editori). Non inventare URL: usa solo quelli trovati.`;

const SYSTEM_SIMILAR = `Sei un insegnante di chitarra. Dal brano aperto (titolo, artista, tonalità, tecniche e accordi che ti vengono passati) deduci genere, stile e livello di difficoltà.
Usa la ricerca web per confermare genere e stile se il brano è noto.
Rispondi in italiano: una riga con genere e stile stimati, poi un elenco di 8 brani simili da studiare alla chitarra, ciascuno nel formato:
- **Titolo** – Artista: perché è simile (stile, tecnica, difficoltà) · [tab su Songsterr](https://www.songsterr.com/?pattern=Titolo%20Artista)
Per il link usa sempre l'URL di ricerca di Songsterr con titolo e artista codificati, non inventare altri URL.`;

function textOf(content) {
  return content.filter((b) => b.type === 'text').map((b) => b.text).join('');
}

async function ask(apiKey, system, userText) {
  const client = new Anthropic(apiKey ? { apiKey } : {});
  const messages = [{ role: 'user', content: userText }];
  const params = {
    model: MODEL,
    max_tokens: 8000,
    system,
    betas: ['server-side-fallback-2026-07-01'],
    fallbacks: 'default',
    output_config: { effort: 'medium' },
    tools: [{ type: 'web_search_20260318', name: 'web_search', max_uses: 4 }],
  };
  let out = '';
  for (let i = 0; i < 4; i++) {
    const res = await client.beta.messages.create({ ...params, messages });
    if (res.stop_reason === 'refusal') return out + '\n\n(La richiesta non è stata elaborata dal modello.)';
    out = textOf(res.content);
    if (res.stop_reason !== 'pause_turn') return out;
    messages.push({ role: 'assistant', content: res.content });
  }
  return out;
}

async function explain(apiKey, context, question) {
  const text = `Analisi automatica del frammento selezionato:\n${context}\n\n` +
    (question ? `Domanda dell'utente: ${question}` : 'Spiegami questo frammento.');
  return ask(apiKey, SYSTEM_EXPLAIN, text);
}

async function findScores(apiKey, query) {
  return ask(apiKey, SYSTEM_FIND, `Trova spartiti o tablature per: ${query}`);
}

async function similarSongs(apiKey, context) {
  return ask(apiKey, SYSTEM_SIMILAR, `Brano aperto:\n${context}\n\nSuggeriscimi brani simili.`);
}

function friendlyError(err) {
  if (err instanceof Anthropic.AuthenticationError) return 'Chiave API non valida. Controllala in Impostazioni.';
  if (err instanceof Anthropic.RateLimitError) return 'Troppe richieste: riprova tra poco.';
  if (err instanceof Anthropic.APIConnectionError) return 'Impossibile collegarsi al servizio AI. Controlla la connessione internet.';
  if (err instanceof Anthropic.APIError) return `Errore del servizio AI (${err.status}): ${err.message}`;
  return String(err && err.message ? err.message : err);
}

module.exports = { explain, findScores, similarSongs, friendlyError };
