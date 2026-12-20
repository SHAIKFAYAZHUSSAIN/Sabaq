# Sabaq Privacy Policy

**Last updated:** December 20, 2026

Sabaq is engineered so that **your reading stays yours**.

## What Sabaq Does NOT Collect
- Sabaq does **not** transmit selected text, sentences, URLs, or browsing history to any external server.
- Sabaq does **not** require an account, email, sign-in, or API key.
- Sabaq does **not** include analytics, tracking pixels, crash-reporting beacons, or advertisements.
- Sabaq does **not** read password fields, editable inputs, hidden nodes, or unrelated background tabs.

## Optional Online Dictionary Fallback (V3.1)
Online fallback is **disabled by default**. If you explicitly enable it in Settings (or via the one-time prompt *"Let your dictionary grow"*):
- Sabaq sends **only the isolated lookup word or short phrase** (never the sentence, paragraph, page URL, title, saved vocabulary, or reading history) to `api.dictionaryapi.dev` or `en.wiktionary.org`.
- Emails, URLs, numbers, tokens, and strings longer than 3 words are blocked locally before any request.
- Standard network metadata (such as your IP address) is visible to the dictionary provider when a lookup is made.
- Turning on **Strict offline mode** overrides every online lookup feature and guarantees zero external dictionary requests.

## Data Stored Locally on Your Device
All data stays inside your browser's local storage (`chrome.storage.local` and `IndexedDB`):
- **Preferences:** theme, icon size, explanation level, and paused website hostnames.
- **Saved Vocabulary:** words/phrases you explicitly click **Save** on, plus optional notes and original sentences (can be disabled in Settings).
- **Local Familiarity Profile:** optional lookup counts and "understood" markers so explanations avoid unfamiliar words (can be disabled or reset anytime).
- **Lookup History:** optional list of recent lookups (can be disabled or cleared anytime).
- **Temporary Cache:** bounded in-memory context-aware cache (never leaves memory, cleared on request or worker restart).

## Browser Permissions Explained
| Permission | Why It Is Needed |
| :--- | :--- |
| `storage` | Store settings, vocabulary library, and preferences locally on your device. |
| `activeTab` | Read the current site hostname only when you open the popup to pause/resume Sabaq on that site. |
| Content script (`http://*/*`, `https://*/*`) | Show the floating icon and extract the immediate sentence around text you explicitly select. Processing happens entirely locally. |

## Pronunciation
Pronunciation uses your browser's built-in `speechSynthesis` API and prefers **local device English voices** (`voice.localService === true`).

## Website Feedback & Reviews
When you submit feedback on the Sabaq website:
- Ratings (1–5 stars), optional/mandatory explanation, optional name, and optional email are stored securely in Supabase PostgreSQL with Row Level Security.
- **1, 2, and 3-star feedback** is strictly private and visible only to the authorized administrator for product improvement.
- **4 and 5-star feedback** is also private by default. A review becomes eligible to appear in the public **Featured Reviews** section **only** when you explicitly check the publication consent box, provide a written explanation, and the administrator approves it.
- Email addresses are never displayed publicly.

## Deleting Your Data
Open **Settings & Privacy** in Sabaq to:
- Clear temporary cache
- Clear lookup history
- Reset personalization profile
- Delete all locally stored data with one click
