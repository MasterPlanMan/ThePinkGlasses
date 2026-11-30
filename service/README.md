# Pink Glasses monthly subscription service

This directory contains the backend for one auto-renewable monthly subscription.
The price is configured in App Store Connect; the app displays Apple's localized
price and never hard-codes `$2`.

## Product offered

- Recommended base-storefront price: **$1.99/month** in the currency you choose.
- 500 usage units per paid billing period, reset on each verified renewal.
- GPT-6 Luna costs 1 unit per processed comment.
- GPT-6.1 Terra costs 10 units per processed comment.
- No public free API allowance. Gemini with the customer's own key remains separate.
- Failed generations return reserved units. Identical transaction and request replays
  are idempotent.
- OpenAI input/output tokens and calculated API cost are aggregated by UTC day and
  model, including discounted cache reads and separately billed 30-minute/12-hour
  cache writes. A configurable daily dollar ceiling is an emergency owner-spend brake.

The customer-facing copy calls this a monthly allowance, not purchased credits.
Apple's review rules say purchased credits may not expire; this product instead
provides a metered service during each subscription period.

## Purchase and account flow

1. The app loads the product identifier from the public `/v1/catalog` endpoint.
2. StoreKit purchases it with a new anonymous UUID as `appAccountToken`.
3. The app sends StoreKit's signed JWS transaction to `/v1/register`.
4. Apple's official server library verifies the signature, bundle, environment,
   product, quantity, account UUID, revocation state, and expiry.
5. Only then does the service create/recover the account and grant the allowance.
6. StoreKit transactions finish only after durable backend fulfillment.

Restoring an active entitlement issues another device token without invalidating
the first device. Tokens are random, hashed at rest, and stored in the iOS Keychain.
The phone never receives the server's OpenAI API key.

The app also offers authenticated account deletion. It removes credentials, jobs,
cached results, balances, and transaction links. A minimal UUID tombstone prevents
delayed Apple notifications from recreating the deleted guest account; Apple billing
must be canceled separately in the customer's Apple Account settings.

## Local verification

Node 24 or newer is required.

```sh
npm ci
npm test
```

From the repository root, the full mock suite is:

```sh
node --test openai-provider.test.cjs service/service.test.cjs
```

The tests make no OpenAI calls and no real Apple purchases.

## Deploy on LaCo's backend

The production target is LaCo's existing AWS Lightsail host and public API
domain. Caddy serves Pink Glasses below this isolated prefix:

```text
https://api.conversationalistduo.com/pink-glasses
```

The LaCo Compose stack runs this repository's Dockerfile as a separate private
container. It shares the host, TLS proxy, OpenAI project, deployment controls,
and encrypted backup infrastructure, but it has its own SQLite
volume, Apple configuration, routes, and account credentials. A Pink Glasses
failure therefore cannot corrupt LaCo's application database.

On the Lightsail host, the repositories are sibling checkouts:

```text
/home/ec2-user/Conversationalist
/home/ec2-user/ThePinkGlasses
```

The Pink Glasses checkout needs its own read-only GitHub deploy key. Copy
`service/.env.example` to `service/.env.production`, remove `PINK_DOMAIN` and
`OPENAI_API_KEY`, then fill in the Apple and limit settings. LaCo's production
environment supplies the shared OpenAI key.

Use `/data/pink-glasses-sandbox.sqlite` while `APPLE_ENVIRONMENT=Sandbox` and
`/data/pink-glasses-production.sqlite` after the production cutover. The files
may live in the same private Docker volume, but Sandbox and Production must never
open the same ledger. Back up the sandbox ledger before changing environments;
the production file starts clean and accepts only production-signed transactions.

The integrated stack exposes only Caddy. Pink Glasses' port `43129` stays on
the private Compose network:

```sh
curl https://api.conversationalistduo.com/pink-glasses/healthz
curl https://api.conversationalistduo.com/pink-glasses/v1/catalog
```

Use LaCo's production updater after both tested commits are pushed. The updater
must fast-forward both clean checkouts, take verified SQLite snapshots, rebuild
the stack, reload Caddy, and pass both public health checks. Never use
`docker compose down -v`; the Pink Glasses subscription ledger is stored in a
dedicated named volume.

## Optional standalone Docker deployment

Use a small persistent Linux server with ports 80 and 443 open and an A/AAAA DNS
record for the backend hostname. Do not use ephemeral/serverless storage for this
SQLite deployment, and run only one backend replica.

1. Copy `.env.example` to `.env` and fill it in. Never commit `.env`.
2. Create `service/certs/` and download Apple's current root certificate from
   <https://www.apple.com/certificateauthority/> as
   `service/certs/AppleRootCA-G3.cer`.
3. For initial testing use `APPLE_ENVIRONMENT=Sandbox`. Production is a separate
   deployment/database and also requires the numeric `APPLE_APP_ID`.
4. Start the service from this directory:

   ```sh
   docker compose up -d --build
   curl https://YOUR_DOMAIN/healthz
   ```

Caddy obtains and renews TLS automatically. The named `pink-data` volume contains
the SQLite database and must be backed up. The backend rejects browser-originated
requests, limits JSON bodies, hashes account credentials, reserves allowance before
calling OpenAI, rate-limits non-GET traffic by the client IP supplied by the private
trusted proxy, and reserves a conservative estimated API cost before generation.
The default `PINK_DAILY_COST_LIMIT_CENTS=1000` stops new generations when completed
actual costs plus pending estimates would exceed US$10 in a UTC day. Failed model
responses also record usage when OpenAI returns it. Review this ceiling and the
hard-coded model prices whenever OpenAI pricing changes.

The model output ceiling scales with the submitted comment length and is capped at
8,192 tokens instead of granting every request a fixed 16,384-token budget. The
customer's monthly units remain the normal usage limit; the daily dollar ceiling is
only an emergency platform-wide brake.

Inspect the retained daily aggregates without reading customer text:

```sh
PINK_DATABASE=/path/to/pink.sqlite npm run report:paid-usage -- 30
# In the integrated LaCo container:
docker compose --profile pink-glasses exec pink-glasses node usage-report.cjs 30
```

Add host-level uptime/cost alerts before launch. Encrypted Pink Glasses database
backups are provided by the integrated LaCo deployment.

OpenAI response storage is disabled with `store:false`. The ledger stores input
fingerprints and generated retry results, not original comment text; completed job
rows are eligible for deletion after 48 hours. Daily model/token/cost aggregates do
not contain account identifiers and remain available for operating reports. Avoid
request-body and Authorization header logging. Disclose that selected public comment
text passes through your server and OpenAI.

## App Store Connect setup

1. Complete Agreements, Tax, and Banking for paid apps.
2. Use a production bundle identifier (for example
   `com.adamgalarneau.PinkGlasses`) for the app and its Safari extension signing.
3. Under **Subscriptions**, create one subscription group and one auto-renewable
   product. Suggested product identifier:
   `com.adamgalarneau.PinkGlasses.monthly500`.
4. Set duration to **1 month**. Choose the $1.99 price point for your base storefront
   (for example CA$1.99 in Canada or US$1.99 in the United States), then review the
   automatically generated prices for other storefronts.
5. Add localized display name, description, availability, and review screenshot.
   Copy the exact product identifier into `APPLE_PRODUCT_ID`.
6. Configure **App Store Server Notifications V2** for Sandbox and Production at
   `https://api.conversationalistduo.com/pink-glasses/v1/apple-notifications`.
7. Keep Family Sharing, Billing Grace Period, offers, and multiple subscription
   levels disabled for the first launch; those policies are not implemented here.
8. Add a real privacy-policy URL to App Store metadata and the app, and use the
   Apple Standard EULA or provide your own Terms of Use. The purchase screen already
   states the title, monthly duration, localized price, allowance, renewal, restore,
   and cancellation behavior.

Apple pricing is storefront-specific. The customer may see a local equivalent
rather than literally `$1.99`, and Apple controls tax and currency presentation.

## Wire a build to the service

In the ignored `ios/Signing.local.xcconfig` file:

```text
DEVELOPMENT_TEAM = YOUR_TEAM_ID
PINK_APP_ID = your.production.bundle.id
PINK_SERVICE_URL = https:/$()/api.conversationalistduo.com/pink-glasses
```

The `$()` keeps xcconfig from treating `//` as a comment. Never put OpenAI keys,
Apple server keys, or backend secrets in Xcode.

## Required sandbox test before accepting money

- Use a Sandbox Apple Account and a real Apple sandbox transaction. Local Xcode
  StoreKit signatures are deliberately rejected by the production verifier.
- New purchase creates the anonymous account and grants exactly 500 units.
- Luna subtracts 1 per comment; Terra subtracts 10 and is unavailable when expired.
- Cancel and pending purchase grant nothing. Replaying the JWS grants nothing extra.
- Restore works on a second device without disconnecting the first.
- Dropping the network after purchase recovers through unfinished transactions.
- Renewal resets to exactly 500; a repeated renewal does not reset again.
- Refund/revoke ends the matching paid period. Cancellation alone keeps access until
  the signed expiry date.
- Account deletion removes both device tokens and cached account data, cannot be
  undone by replaying the entitlement, and does not cancel Apple billing.
- App Store Server Notification test delivery returns HTTP 200.
- Back up and restore the database before production.

References: Apple's official
[Node server library](https://github.com/apple/app-store-server-library-node),
[subscription setup](https://developer.apple.com/app-store/subscriptions/), and
[OpenAI model catalog](https://developers.openai.com/api/docs/models).
