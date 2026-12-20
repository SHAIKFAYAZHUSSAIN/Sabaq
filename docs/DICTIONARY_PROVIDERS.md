# Online Dictionary Providers (Verified Live)

| Provider | Endpoint | Live Status | API Key | Persistent Local Storage | License |
| :--- | :--- | :---: | :---: | :---: | :--- |
| **Free Dictionary API** | `https://api.dictionaryapi.dev/api/v2/entries/en/{word}` | HTTP 200 verified | None | Permitted with attribution | `CC BY-SA 3.0` |
| **English Wiktionary REST API** | `https://en.wiktionary.org/api/rest_v1/page/definition/{word}` | HTTP 200 verified | None | Permitted with attribution | `CC BY-SA 4.0` |

## Verification Snapshot
- `serendipity`: Free Dictionary API → HTTP 200 (`CC BY-SA 3.0`, 1 meaning block); Wiktionary REST → HTTP 200 (Noun).
- `doomscroll` (modern word absent from OEWN): Free Dictionary API → HTTP 404; **Wiktionary REST → HTTP 200 (Verb)** — proving sequential provider fallback recovers modern vocabulary cleanly.
