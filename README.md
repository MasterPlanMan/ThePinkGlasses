# Pink Glasses

Take the sting out of your Facebook comment section. Keep the slang, the spelling mistakes, the way people talk. Just turn down the hostility.

An experimental Chrome extension with a local Gemini helper. The playful controls are optional: the main goal is making hostile discussions easier to read without erasing the original voice.

[See the examples and download](https://pink-glasses-comment-lab.aduntoredas.chatgpt.site)

## Setup

Requires desktop Chrome and a Gemini API key. The Windows launcher prepares its own Node.js runtime when needed; macOS/Linux users need Node.js 22 or newer.

1. Download or clone this repository.
2. On Windows, double-click **Start Pink Glasses.cmd**. It opens a visual guide and prepares Node.js automatically if needed, without administrator access. On macOS/Linux, run `node helper.cjs`.
3. Create your own key at https://aistudio.google.com/api-keys and enter it at the hidden prompt.
4. Press Enter for the suggested text model, or choose a model number. Listing does not guarantee model access or free quota.
5. Open `chrome://extensions`, enable Developer mode, select **Load unpacked**, and choose this repository's `extension` folder.
6. The extension's Setup page opens on first installation. When the Windows helper is ready, it copies the pairing code to your clipboard. Paste it and click **Connect**. Keep the helper running.
7. Pin the icon, open comments on a public Facebook Reel, click the icon, and select **Enable live rewrites**.

## Get a Gemini API key

1. Open [Google AI Studio's API Keys page](https://aistudio.google.com/api-keys) and sign in with your Google account. Review and accept Google's terms if prompted.
2. New users may already have a default key. Otherwise, click **Create API key**, choose or create a project, and create the key. If an existing project is missing, import it from AI Studio's **Projects** page first.
3. Copy the key and paste it into the helper's hidden prompt when asked. Keep it private; the extension's Setup field takes the separate **pairing code**, not your Gemini key.
4. Check the project's quota and billing tier. Free access depends on the model and project.

[Google's API-key guide](https://ai.google.dev/gemini-api/docs/api-key)

## Controls

- **Politeness:** Vulgar / As is / Polite. Polite is the default. As is preserves the existing level of swearing.
- **Annoyance:** calm through exasperated.
- **Clown:** plain through absurd.
- **Echo chamber:** center preserves the viewpoint. Left and right deliberately transform opinions as local parody.
- **Batch loaded comments:** include already-loaded offscreen comments, instead of only visible comments.

Settings remain with the tab when the popup closes. Pause restores originals. Refreshing Facebook resets the tab session. No comments are posted or edited on Facebook.

## Instagram support (experimental)

Desktop Instagram comments now use a separate detector. Open a public post or Reel and its comments, then enable Pink Glasses. The adapter requires recognizable comment structure; captions, messages, likes, and unloaded replies are outside its scope. Fixture tests pass, but live validation against the current Instagram layout is still pending. If detection finds no comments, the popup reports it rather than rewriting arbitrary page text.

## Comment progress

Pulsing gray means queued or processing; pale green means processed with no wording changes; pink means rewritten. Green is not a fact check. Switch between Reels in the same tab to keep scanning automatically. After a full page refresh or in a new tab, enable again. Open **Why are some comments unchanged?** in the popup for skipped, queued, and offscreen counts.

To update an existing unpacked installation, replace its files, reload Pink Glasses at `chrome://extensions`, and refresh Facebook.

## Privacy and limits

Comment text goes to Google Gemini. Linked mention labels are replaced with placeholders and restored locally. Other names or identifying details can remain in prose; this is not guaranteed anonymization. Use public discussions only. Google free-tier content may be used to improve its products.

The key and rewrite cache stay in helper memory. Enter the Gemini key each time you start the helper. Chrome stores the pairing code. The Windows launcher keeps the same code across restarts, encrypted with Windows DPAPI in `%LOCALAPPDATA%\PinkGlasses\pairing.dpapi`, restricted to the current Windows user and SYSTEM. It also remembers the model in `preferences.json`. Direct Node launches still generate temporary pairing codes. No keys or pairing codes are included in this repository.

The launcher downloads Node 24 LTS only from `nodejs.org` and checks the archive against the official SHA-256 checksum before running it. The local runtime is kept under `%LOCALAPPDATA%\PinkGlasses`; it does not change system PATH or install a service. The launcher uses a process-scoped PowerShell execution-policy override, without changing the machine's policy. Uninstall by removing the Chrome extension, stopping the helper, and deleting the extracted project and this local app-data folder.

Batches contain up to 20 comments / 12,000 characters. A helper session permits up to 100 rewrite requests, at least 15 seconds apart. This does not guarantee free use: check your project's pricing and limits. Prompt or setting changes can use additional requests. The extension expands “See more” but does not fetch new comment pages or reply threads.

Pink text is generated wording. Screenshots of rewritten opinions must not be presented as authentic statements by the original commenters. The screenshots in `website/assets` are demonstration outputs, not endorsements or verified quotations.

## Change the prompt

Edit `prompt.json`. The running helper reads it automatically and the enabled extension checks for prompt changes every five seconds. Old results are invalidated without restarting or re-pairing. Invalid JSON pauses rewriting until fixed and resumed. Helper code changes still require restarting; extension code changes require reloading it and refreshing Facebook.

## Development

### iPhone Safari testing build

The `ios/` folder contains a ready-to-open Xcode project and a SwiftUI configuration
app with a native Gemini bridge. Open `ios/PinkGlasses.xcodeproj` on your Mac and
follow [the iPhone setup guide](ios/README.md). No Windows helper is needed.
The unsigned iOS Simulator build compiles on the Mac; current-source signing,
Keychain sharing, and mobile comment detection must still be tested on the physical
iPhone before release. Extension UI: device language with EN/PT-BR/FR
override. Native configuration app: Brazilian Portuguese.

Run `node ios/build-ios.cjs` to sync shared resources, `node --test ios/ios.test.cjs`
for package/bridge checks, and `build-ios-download.ps1` to make the iPhone source ZIP.

### Desktop development

No third-party runtime packages are required.

```sh
npm test
```

Tests use mock model responses and local loopback servers. They do not call Gemini. `website/` contains the static public page and its download; it can be served by any static HTTP server. Run `build-download.ps1` to rebuild the download from an explicit file allowlist. The Windows first-run download and interactive Chrome installation still require an end-to-end manual check.

Providers: **Gemini**, plus an **OpenAI integration for testing** with GPT-6 Luna
and GPT-6.1 Terra. For local desktop testing, set `OPENAI_API_KEY` and optionally
`OPENAI_MODEL=gpt-6.1-terra`, then run `node start-openai.cjs`. The key stays in the
local helper. This is separate from the hosted paid iPhone service.

The iPhone app includes OpenAI model selection and a StoreKit monthly subscription:
GPT-6 Luna uses 1 monthly unit per comment and GPT-6.1 Terra uses 10. The target
plan is $1.99/month in the chosen base storefront for a 500-unit monthly allowance
(set and localize the actual price in App Store Connect).
The Safari popup shows Free/Paid and percentage remaining; tapping it opens the app's
subscription screen. The extension follows device language (English, Brazilian
Portuguese or French), with a saved manual override. Tap/click pink text to toggle
original and rewritten wording locally; keyboard Enter/Space works too.
The server keeps the owner's OpenAI key, verifies Apple transactions, and tracks
allowance usage. It will share LaCo's AWS Lightsail host and public API at
`https://api.conversationalistduo.com/pink-glasses`, while retaining an isolated
container, SQLite volume, Apple configuration, and credentials. **Not deployed or
tested with real purchases yet.** See
[paid-service setup and Apple sandbox checklist](service/README.md).
Claude and local-model integration remain unimplemented.

Independent project; not affiliated with Meta, Google, OpenAI, or Anthropic.
