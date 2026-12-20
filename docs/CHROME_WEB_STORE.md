# Chrome Web Store Submission Materials

- **Extension Name:** Sabaq — Contextual Reading Companion
- **Short Name:** Sabaq
- **Short Description (≤ 132 chars):** Every word, in your words. Offline, privacy-first contextual dictionary that explains words in place without leaving the page.
- **Category:** Productivity / Education
- **Single Purpose Statement:** Help readers understand unfamiliar English words, phrases, and idioms directly within their original sentence using locally bundled offline linguistic resources.

## Permission Justifications
- `storage`: Stores user preferences, saved vocabulary library, optional lookup history, and local familiarity profile entirely on the device.
- `activeTab`: Reads the current tab's hostname only when the user opens the toolbar popup so they can pause/resume Sabaq on that site.
- Host permissions (`http://*/*`, `https://*/*` content script): Displays the floating Sabaq icon and extracts the immediate sentence surrounding text explicitly selected by the user.

## Data-Use Disclosure
- **Does this extension collect or transmit user data?** **No.** All processing happens locally offline. Zero text, URLs, or usage analytics leave the user's browser.
- **Does it use remote code?** **No.** All scripts and dictionary/model resources are bundled inside the extension package.
