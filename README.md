# Pink Glasses

Take the sting out of your Facebook comment section. Keep the slang, the spelling mistakes, the way people talk. Just turn down the hostility.

An experimental Chrome extension with a local Gemini helper. The playful controls are optional: the main goal is making hostile discussions easier to read without erasing the original voice.

[See the examples and download](https://pink-glasses-comment-lab.aduntoredas.chatgpt.site)

## Setup

Requires desktop Chrome, Node.js 22 or newer, and a Gemini API key.

1. Download or clone this repository.
2. Create your own key at https://aistudio.google.com/api-keys.
3. Run `node helper.cjs`, or double-click `start-helper.cmd` on Windows.
4. Enter the key privately, then select a text model from the list. Listing does not guarantee model access or free quota.
5. Open `chrome://extensions`, enable Developer mode, select **Load unpacked**, and choose this repository's `extension` folder.
6. Open the extension's **Setup** page. Enter the temporary pairing code printed by the helper and test the connection. Keep the helper running.
7. Pin the icon, open comments on a public Facebook Reel, click the icon, and select **Enable live rewrites**.

## Controls

- **Politeness:** Vulgar / As is / Polite. Polite is the default. As is preserves the existing level of swearing.
- **Annoyance:** calm through exasperated.
- **Clown:** plain through absurd.
- **Echo chamber:** center preserves the viewpoint. Left and right deliberately transform opinions as local parody.
- **Batch loaded comments:** include already-loaded offscreen comments, instead of only visible comments.

Settings remain with the tab when the popup closes. Pause restores originals. Refreshing Facebook resets the tab session. No comments are posted or edited on Facebook.

## Privacy and limits

Comment text goes to Google Gemini. Linked mention labels are replaced with placeholders and restored locally. Other names or identifying details can remain in prose; this is not guaranteed anonymization. Use public discussions only. Google free-tier content may be used to improve its products.

The key and rewrite cache stay in helper memory. Chrome stores the temporary pairing code. Restarting the helper generates a new code. No keys or pairing codes are included in this repository.

Batches contain up to 20 comments / 12,000 characters. A helper session permits up to 100 rewrite requests, at least 15 seconds apart. This does not guarantee free use: check your project's pricing and limits. Prompt or setting changes can use additional requests. The extension expands “See more” but does not fetch new comment pages or reply threads.

Pink text is generated wording. Screenshots of rewritten opinions must not be presented as authentic statements by the original commenters. The screenshots in `website/assets` are demonstration outputs, not endorsements or verified quotations.

## Change the prompt

Edit `prompt.json`. The running helper reads it automatically and the enabled extension checks for prompt changes every five seconds. Old results are invalidated without restarting or re-pairing. Invalid JSON pauses rewriting until fixed and resumed. Helper code changes still require restarting; extension code changes require reloading it and refreshing Facebook.

## Development

No third-party runtime packages are required.

```sh
npm test
```

Tests use mock model responses and local loopback servers. They do not call Gemini. `website/` contains the static public page and its download; it can be served by any static HTTP server.

Currently supported provider: **Gemini**. OpenAI, Claude, and local-model support are possible future integrations, not implemented features.

Independent project; not affiliated with Meta, Google, OpenAI, or Anthropic.
