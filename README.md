# SayItBetter — webmail writing assistant

Write naturally. Sound professionally.

SayItBetter adds a **Polish email** button to Gmail compose and reply windows. One click rewrites your rough draft into a clear, correct, professional email using **your own Groq API key** (bring-your-own-key). Your draft goes straight from your browser to Groq; there is no SayItBetter server.

## Install (Load unpacked)

1. Unzip this folder.
2. Open `chrome://extensions` and turn on **Developer mode**.
3. Click **Load unpacked** and select the folder that contains `manifest.json`.
4. The settings page opens automatically. Go to **AI Provider**, paste a key from <https://console.groq.com/keys>, click **Save settings** (it also tests the connection).
5. Open Gmail (reload any open Gmail tabs), start a compose or reply, and click **Polish email**.

No build step is needed: the extension is plain JavaScript (Manifest V3).

## Using it

- Click **Polish email** (bottom-right of the compose window), or press **Alt+Shift+P** while typing.
- Quoted reply text and signatures are left untouched; only your own text is rewritten.
- **Undo** appears in the toast for 12 seconds. Gmail's own Ctrl/Cmd+Z also works in most cases.
- **Cancel** (×) stops a request in progress.
- Turn on **Preview before replacing** (General) to review each rewrite first.
- Confetti plays only after a rewrite was successfully applied (turn off in Writing Preferences; disabled with reduced motion).

## New in 1.4

- **Reply panel.** The Reply button now opens a panel with five one-click **quick replies** (Accept, Decline politely, Ask for more info, Say thanks, Reschedule), a **Short / Normal / Detailed** length control (remembered; default in Writing Preferences), and a box for your own notes. A quick reply with nothing typed writes a brief general reply from the message; anything you type is added as details. The AI is told never to invent dates, commitments or facts.
- **Tweak after a rewrite.** After Polish or Reply, the toast has **Tweak**, which opens the result with **Try again**, **Shorter** and **More formal**. Undo always returns to your original draft, however many tweaks you make.
- **Snippets & signatures** (Settings → Snippets & Templates, then ⌃ menu → Snippets & templates). Snippets insert at your cursor; signatures are added after your own text and above the quoted reply.
- **Templates with variables.** Use `{name}`, `{date}`, `{time}`, `{weekday}`, `{tomorrow}` or any `{your_own}`. Dates and times fill in automatically; the rest are asked for when you insert. Leave one empty to keep the `{placeholder}`. Up to 25 snippets and 25 templates, synced via your Chrome profile.
- Panels now open downward when there isn't enough room above the buttons.

## New in 1.3

- **Reply button:** a **Reply** button appears next to *Polish email* only when you are answering a message (inline reply, popped-out reply, or any compose box with a quoted message or a `Re:` subject). It does not appear for new emails or forwards. Click it to turn short notes (or an empty box, which asks for notes) into a full reply.
- **Add-on Marketplace** (Settings → Add-ons): cards for each mail website with an on/off switch right on the card. Click a card for its details page (website, the sites it runs on, permission, features, status) and a switch there too.
  - Gmail is built in. Outlook, Yahoo Mail and Fastmail are **beta**. Zoho Mail and Proton Mail are listed as **coming soon**.
  - Turning an add-on on asks Chrome for access to that site only, registers the assistant for it, and starts it in tabs you already have open. Turning it off unregisters it and gives the access back.
- Because new permissions are optional and requested at toggle time, installing or updating never grants access to other mail sites by itself.

### Adding another platform

Add an entry to `SIB.ADDONS` in `addons.js` (name, hosts, and an `adapter` with the compose-editor selectors), and add its `https://host/*` origins to `optional_host_permissions` in `manifest.json`. The marketplace card, details page, permission prompt and script registration are generated from that entry.

Beta adapters use best-effort selectors that have not been tested against every account type or layout. If the buttons don't appear on a site, the selectors in `addons.js` are the only place to adjust.

## New in 1.2

- **Per-email tone picker:** the chevron next to the button sets the tone for that one email (Default uses your setting).
- **Draft reply:** chevron menu → Draft reply (replies only; subject suggestions appear for new emails only). Type short notes (or write them in the draft first); the extension reads the quoted message and writes the reply. It only says what your notes say.
- **Suggest subject lines:** chevron menu → three options. Click one to fill Gmail's subject field (Undo available); inline replies without a subject field copy it instead.
- **Change view:** after a rewrite choose **View changes** to see a word-level diff (added / removed), or review it first with Preview before replacing.
- **Quick actions on selected text:** select text in your draft for Fix grammar, Shorten, Expand, Formal, Friendly (and a translate button when an output language is set). Quoted text and signatures are never touched.
- **Custom instructions:** Writing Preferences, up to 600 characters, added to every rewrite and reply.

## Settings

**Output language:** under Writing Preferences (also in the toolbar popup), choose "Same as my draft" (default) or one of 28 languages. With a language chosen, drafts in any language are rewritten and translated into it, including greeting and sign-off.

General · AI Provider (key, model list from Groq, test, remove) · Writing Preferences (tone, length, greeting, sign-off, formatting, confetti) · Appearance (button style/side, settings theme, reduce motion) · Privacy · About. All writing preferences are fed into the rewrite prompt.

## Privacy and security

- The API key lives in `chrome.storage.local` only (never synced, never in localStorage, never hardcoded). Only the background service worker reads it; the Gmail page and content script never see it.
- Email text is read only when you trigger polishing, and is sent only to `api.groq.com`.
- Groq processes the text under its own terms and retention policy; check them before using sensitive content.
- Nothing is sent automatically and no emails are ever sent by the extension.
- Permissions: `storage`, `scripting`, host access to `mail.google.com` and `api.groq.com`, and *optional* access to other mail sites that Chrome asks for only when you enable that add-on.

## Troubleshooting

| Problem | Fix |
|---|---|
| No button in Gmail | Reload the Gmail tab; check "Floating assistant" is on; the compose window must be large enough (not minimized). |
| "Add your Groq API key" | Save a key under AI Provider. |
| "Groq rejected your API key" | Re-create the key at console.groq.com/keys and save it again. |
| "Selected model is unavailable" | AI Provider → Refresh list, pick another model (Groq retires models over time). |
| Rate limit message | Wait a few seconds and retry. |
| "Extension was updated… reload" | Reload the Gmail tab after reloading the extension. |
| Draft not replaced | Gmail changes its markup occasionally; use Preview mode and copy the text, and please check `EDITOR_SEL` in `content.js`. |

## Branding

The wordmark lives in `icons/logo.png` (real transparent PNG, black; inverted automatically in dark mode). Toolbar icons are the wordmark's “s” on black.

## Files

```
manifest.json   shared.js   addons.js (add-on catalogue + per-site selectors)
background.js (Groq calls, prompt, add-on script registration)   content.js (compose UI)
options/        popup/      vendor/ (canvas-confetti, ISC)         icons/    ui.css
```

## Not included

The landing page (Next.js) from the master prompt is not part of this package.
