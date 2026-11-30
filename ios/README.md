# Pink Glasses for iPhone — Safari testing build

This folder contains a ready-to-open **Xcode project**, a SwiftUI companion app,
and a Safari Web Extension. No Node installation or Windows helper is needed on
the phone. Gemini runs directly with the user's key. The new optional OpenAI paid
mode requires an operator-hosted backend and an App Store Connect monthly subscription.
The extension follows the phone's language (EN/PT-BR/FR), with a saved override.
The native configuration app is still Brazilian Portuguese.

## OpenAI monthly subscription mode

The app's **OpenAI · assinatura mensal** screen purchases or restores a StoreKit
subscription, shows the current period's allowance, and selects GPT-6 Luna
(1 unit/comment) or GPT-6.1 Terra (10 units/comment). The target plan is a $1.99
base-storefront price for 500 monthly units; Apple's product controls the actual
localized display price. There is no public free OpenAI allowance.
The owner's OpenAI key stays on the backend, never in
this app. Gemini remains available separately; saving a configuration switches
the active service. A verified Apple entitlement creates or recovers the anonymous
account automatically; legacy pilot recovery codes remain accepted.

Paid mode points to LaCo's HTTPS API prefix but remains unavailable until the
isolated backend is deployed and an Apple monthly subscription product is configured.
Follow `service/README.md` in the full GitHub repository
for backend setup, Apple sandbox testing, and launch prerequisites. No real Apple
purchase or OpenAI call has been verified in this build. The instructions below
describe the original direct Gemini mode; its local daily limit does not apply to
the paid server, which enforces its own monthly allowance, IP pacing, and emergency
daily API-cost ceiling.

The popup usage link (e.g. **Free - 15% left**) opens `pinkglasses://subscription`
in the containing app. A touch device has no hover tooltip, so the same label is
always visible in the popup. Desktop browsers also receive the toolbar title.
Tap/click rewritten text, or use Enter/Space when focused, to compare it with the
original without another request. Selecting/copying text should not toggle it.

**Build status:** the unsigned iOS Simulator build compiles successfully on the Mac.
A signed build from the current paid-service source still requires physical-device
verification. Facebook/Instagram mobile DOM
compatibility, Safari native messaging, signing, and Keychain sharing require
on-device verification. This is a testing build, not an App Store release.

## Open on your Mac

1. Copy/extract the complete `ios` folder to your Mac, or clone the repository.
2. Double-click **PinkGlasses.xcodeproj**. Select the **PinkGlasses** scheme.
   Use Xcode 16 or newer, with the iOS SDK installed. Deployment target: iOS 16+.
3. Edit `Signing.xcconfig`: replace `com.example.PinkGlasses` with a unique reverse-DNS
   identifier you control, for example `com.yourname.PinkGlassesTest`.
   Both target bundle IDs and their shared Keychain group derive from this value.
4. In **Signing & Capabilities**, choose your Apple development team for **both**
   `PinkGlasses` and `PinkGlassesExtension`; keep automatic signing enabled.
   The shared Keychain Sharing entitlement is already included. Both targets must
   resolve to the same `TEAM_PREFIX.<your base identifier>.shared` group.
   Do not replace the identifiers independently: that can break shared key access.
5. Connect and trust your iPhone, enable Developer Mode if iOS asks, select the
   phone as the run destination, and press **Run** on the **PinkGlasses** scheme.

You can set the team centrally instead by creating an untracked
`Signing.local.xcconfig` next to `Signing.xcconfig`:

```text
DEVELOPMENT_TEAM = YOUR_TEAM_ID
PINK_APP_ID = com.yourname.PinkGlassesTest
```

No API keys belong in this file, Xcode build settings, source code, or Git.
If your signing account cannot provision the shared Keychain entitlement, resolve
that in Apple signing before testing. Do not disable the entitlement to bypass it.

## Mac compile check

In Terminal, from this folder:

```sh
bash verify-mac.sh
```

This validates the property lists and builds for the iOS Simulator without signing.
A successful build is not proof of physical-device Keychain or Safari behavior.
The project uses a placeholder app icon; App Store artwork, privacy declarations,
distribution signing, and review preparation are not included.

## Configure and test on your iPhone

1. Open the **Pink Glasses app** from the Home Screen.
2. Enter your Gemini API key in the secure field. Set the model identifier to one
   available in your AI Studio project (default: `gemini-flash-lite-latest`).
   Use **Verificar chave e modelo**, then **Salvar no Keychain**.
   Verification checks the model catalog; the first rewrite checks generation
   access and quota. Obtain a key at https://aistudio.google.com/api-keys.
3. Go to **Settings > Apps > Safari > Extensions > Pink Glasses** and enable it.
   Older iOS versions list Safari directly under Settings. Permit access only to
   the Facebook/Instagram sites you intend to test.
4. In **Safari**, open a public Facebook post or Reel and open its comments.
   Open the Safari page menu, select **Pink Glasses**, and tap
   **Ativar reescrita ao vivo**. Start with a few visible comments, not all loaded
   comments, to keep the first test small.
5. Gray should pulse while queued/processing. Green means unchanged; pink means
   rewritten. Tap **Ver originais / pausar** and confirm all original text and
   backgrounds return.
6. Switch Reels in the same tab and confirm the previous Reel's results do not
   appear on the new one. Refreshing the page or opening a new tab requires enabling again.
7. Test Instagram separately. If nothing is detected, open the popup breakdown.
   Try **Request Desktop Website** in Safari as a diagnostic; neither mobile nor
   desktop-request mode is guaranteed until tested on your account's layout.

The adapter intentionally skips unrecognized layouts. It must not rewrite captions,
private messages, navigation, authors, likes, or reply counts. If one of those is
modified, pause and report the page type and a screenshot without private data.

## Architecture and limits

`Safari content script → extension background → native SafariWebExtensionHandler
→ GeminiService → Google Gemini`

The app stores the key/model/configuration revision together in a Keychain item
shared only with its signed extension. The item is device-only and accessible when
unlocked; it is not synced through iCloud. The extension's JavaScript never receives
the API key, and there is no key in browser storage or the ZIP. A health check reveals
only the model, counts, and a configuration revision. Saving a new key/model changes
that revision so old displayed rewrites/cache are cleared when the extension checks again.

The native extension makes HTTPS requests with an ephemeral URLSession. It accepts
only `health` and `rewrite` messages and validates batch/settings/output limits.
Comment text still goes to Google. Linked names are masked locally, but other
personal information can remain. Use public discussions only. Free-tier content
may be used by Google to improve its products. Review your project's billing.

- Maximum 20 comments / 12,000 UTF-16 units per batch; 4,000 per input comment.
- At least 15 seconds between generation requests.
- Maximum **100 generation attempts per UTC day**, persisted in the extension's
  local container with an interprocess file lock. Failed requests count too.
  App/extension restarts do not reset it. It resets on a later UTC day; changing the
  device clock or reinstalling can affect this local counter. It is not a billing cap.
- No automatic retry after an error. Original text is restored when paused.
- No service worker memory is relied on for secrets or request budgeting.
- iOS may suspend a tab or extension. Resume/re-enable if a request is interrupted.
- This version bundles `prompt.json`; changing it requires rebuilding/reinstalling.
  It does not live-reload a Windows file. Tone controls still work immediately.

## Troubleshooting

- **No key / Keychain error:** open the app, save the key, check both targets' Team
  and Keychain group, and unlock the phone. Never paste the key into a bug report.
- **Native extension unavailable:** run the containing app once, enable the Safari
  extension, check that the extension is embedded under the app target, and rebuild.
- **No comments detected:** the current mobile layout may differ. Use the diagnostic
  counts and desktop-site mode; share the public URL for selector debugging.
- **Quota/model error:** choose another available model or check AI Studio access.
  Saving configuration does not grant additional quota.
- **Build failure:** share the first Xcode error and its filename/line. Do not include
  your API key or signing certificates. Windows validation cannot catch Apple SDK errors.

## Maintaining this port

From the repository root, `node ios/build-ios.cjs` re-syncs shared extension UI/content
scripts and the prompt, then regenerates the deterministic project. Native iOS code
and overrides live under `ios/App`, `ios/Shared`, `ios/Extension`, and `ios/Web`.
Keep `Signing.local.xcconfig` local. Do not edit generated `Extension/Resources`
directly. There are no external native dependencies or package downloads.

Apple references:
- https://developer.apple.com/documentation/safariservices/messaging-between-the-app-and-javascript-in-a-safari-web-extension
- https://developer.apple.com/documentation/security/sharing-access-to-keychain-items-among-a-collection-of-apps
