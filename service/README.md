# OpenAI + Apple monthly subscription — private pilot

Implemented source, **not a deployed paid product**. The iOS Swift source has not
been compiled on this Windows machine. Automated service tests use mock OpenAI
responses and mock Apple verifier results. Real OpenAI and Apple sandbox tests
remain required before accepting money.

## Rules

- Initial account: 500 free credits, nano only.
- `gpt-5.4-nano`: 1 credit per processed comment.
- `gpt-5.4-mini`: 4 credits per processed comment; available with a paid subscription.
- Target plan: **US$1.99/month**, 500 credits per billing period, **no rollover**.
  Set the monthly product and price in App Store Connect; the app displays Apple's
  actual localized `Product.displayPrice`. No purchase price is hard-coded.
- Unchanged successful results count. Generation failures refund credits.
- At each verified renewal, the allowance resets to 500, not previous balance + 500.
  Monthly credits expire with that paid period. Canceling auto-renew leaves the
  current period available until expiry. Expiry returns to the unused original
  free trial balance; it does not grant another free trial. Model/style changes
  can consume new credits. Legacy consumable balances, if any, remain separate.
- Identical request retries are idempotent. Identical successful batches can be
  revisited free within 24 hours. The extension also has its own in-memory cache.
- Payments use StoreKit's auto-renewable subscriptions, not Apple Pay.
- Usage shows Free/Paid and remaining percentage. Paid uses the current month's
  allowance; free uses the one-time trial. Personal API mode is labeled separately.

## Architecture

Safari -> native iOS extension -> HTTPS service -> OpenAI Responses API.
The owner sets `OPENAI_API_KEY` **only on the server**. The iPhone stores a random
account bearer code in its shared, device-only Keychain; it never receives the
owner's OpenAI key. Gemini with the user's own key remains a separate option.

This pilot has **no public signup endpoint**. The operator creates accounts with
the local admin command, and privately gives each tester their account code.
That prevents unrestricted creation of free trial accounts while the service is
being tested. The code is also the account recovery credential: keep it private.
The app restores current Apple subscription entitlements and unfinished purchases;
reconnecting the same account restores its balance. Self-service sign-in, account deletion,
recovery, support, and abuse controls must be designed before public distribution.

## Backend setup

Use Node 24+, one running service process, persistent disk, and a managed HTTPS
reverse proxy. Do not deploy on ephemeral/serverless storage or run multiple
instances against this ledger: startup recovers/refunds interrupted requests.

1. In `service/`, run `npm ci`. This installs Apple's official server library.
2. Set these through your host's secret/environment settings (never commit keys):

   ```text
   OPENAI_API_KEY=<your server-only OpenAI project key>
   PINK_DATABASE=/persistent/private/pink-glasses.sqlite
   APPLE_BUNDLE_ID=<the containing iOS app's bundle identifier>
   APPLE_ENVIRONMENT=Sandbox
   APPLE_ROOT_CERTS=/private/certs/AppleRootCA-G3.cer
   APPLE_PRODUCT_ID=<your monthly subscription product identifier>
   PINK_PACK_CREDITS=500
   PINK_DAILY_REQUEST_LIMIT=100
   PORT=43129
   ```

   Use the actual Apple root certificates downloaded from
   https://www.apple.com/certificateauthority/ . Supply multiple certificate paths
   separated by your platform's path delimiter (`:` on Linux/macOS, `;` on Windows).
   Online certificate checks are enabled. `Production` also requires the numeric
   `APPLE_APP_ID` from App Store Connect. Sandbox and production must use separate
   databases and deployments so test purchases never grant production credits.
3. Run `node server.cjs`. It binds to loopback only. Terminate HTTPS at your reverse
   proxy and forward to it; do not expose the loopback service without TLS.
4. Configure proxy request-size, IP rate limits, and timeouts. Restrict access to
   the database/backups; the bearer code is hashed at rest. Back up the ledger.
5. Run `node create-account.cjs` locally with the same `PINK_DATABASE` set. This
   prints a new private account code **once**. Give it only to its intended tester.
6. Review the global daily generation-attempt cap before increasing it. Failed
   OpenAI calls may still cost the owner even when users receive refunds. This
   cap and per-account credit reservations are enforced server-side.

OpenAI response storage is disabled with `store:false`; that does not itself
guarantee zero provider retention. Requests send selected comment text to your
server and OpenAI. The ledger retains generated results for retry/cache handling
until eligible for purging after 48 hours on startup or a rewrite request; it stores input fingerprints,
not original comments. Purchase records and balances persist. Avoid logging
request bodies or credentials at the proxy. Disclose this data flow in your
privacy policy and App Store privacy answers before distribution.

## App Store Connect (membership already available)

1. Register a unique App ID matching `PINK_APP_ID`, then create an iOS app record
   in App Store Connect using it. Configure signing for app and Safari extension.
2. Complete Apple's paid-app agreements, tax, and banking setup as required.
3. Create an **auto-renewable subscription** in one subscription group, with a
   **one-month** duration, for example `<your.bundle.id>.monthly500`. Set the US
   storefront price to **US$1.99** (or the desired available tier), availability,
   localized name/description, and review metadata. Use that exact identifier in
   `APPLE_PRODUCT_ID`. Both models draw from the same credit balance.
4. Configure App Store Server Notifications V2 to the matching environment's
   `https://<backend>/v1/apple-notifications`. SUBSCRIBED/DID_RENEW grant the new
   allowance once per transaction. REFUND/REVOKE remove the matching current period.
   Old notifications never reset a newer month's balance. Keep Billing Grace Period
   and Family Sharing disabled for this pilot; neither is implemented. This is one
   tier with no promotional offers or developer renewal extensions yet.
5. Add Sandbox testers. Use a **real Apple sandbox transaction**, not an Xcode
   local StoreKit test receipt: the backend deliberately rejects Xcode-signed data.
6. Set the service URL in untracked `ios/Signing.local.xcconfig`:

   ```text
   PINK_SERVICE_URL = https:/$()/your-backend.example
   ```

   `$()` preserves the `//` in xcconfig. The bundled `.invalid` default disables
   paid requests. Never place the OpenAI key in Xcode, Info.plist, or the ZIP.
7. Compile and run on your Mac/iPhone. Open **OpenAI · nano / mini · créditos**,
   enter a pilot account code, and connect. This activates nano in Safari.
8. Subscribe using Apple's sandbox purchase sheet. Only a verified transaction
   with matching product, app, environment and `appAccountToken` grants credits.
   The app calls `finish()` only after durable server fulfillment. Choose mini,
   save it, then reopen Safari; health checks invalidate the old model cache.

## Required end-to-end checks

- `bash ios/verify-mac.sh`; fix any SDK/compiler issues before device tests.
- One nano comment subtracts 1; one mini comment subtracts 4. Insufficient credits
  and mini before a purchase are blocked server-side.
- Cancel a purchase: no grant. Pending purchase: no grant until verified approval.
- Replay the same signed transaction: grant once. Try another account: reject.
- Drop connectivity after purchase: reopen the credit screen to retry unfinished
  transactions. Check the balance before buying again.
- Refund a sandbox purchase: verify Apple notification removes that paid period.
- Renew: quota resets to exactly 500. Replay: no quota reset. Cancel: access remains
  until signed expiry. Expire: monthly allowance is no longer usable.
- Tap Free/Paid percentage in the Safari popup: open the app's subscription screen.
- Set phone language to English, French, or Portuguese, then override it in the
  extension and reopen it. The selection must persist; Auto follows device language.
- Tap/click a pink comment or use Enter/Space: toggle original/modified locally
  without another API request. Pause/navigation must restore the original DOM.
- Switch models/settings during an in-flight batch: old output must not appear as
  the new model's output. Already-submitted successful work still consumes credits.
- Verify French dialect, original errors, placeholders, unchanged green backgrounds,
  processing gray backgrounds, and pink rewritten text with actual OpenAI responses.
- Verify account-code recovery on a second test device. Back up the ledger and
  test recovery; losing the database would lose balances and deduplication records.

## Tests and operational boundaries

From the repo root: `node --test openai-provider.test.cjs service/service.test.cjs`.
Those tests make no real purchases or paid API calls. The implementation is a
single-instance pilot, not a production launch. Public distribution also needs
Apple review, app artwork, support/privacy pages, account lifecycle and production
monitoring. Add the developer's privacy-policy and subscription terms links before
App Store submission. No claims that App Review or live purchase testing have passed.

References: https://github.com/apple/app-store-server-library-node
and https://developers.openai.com/api/docs/guides/structured-outputs .
