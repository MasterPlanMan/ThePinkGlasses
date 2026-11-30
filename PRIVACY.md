# Pink Glasses Privacy Policy

Effective: November 28, 2026

Pink Glasses changes how public Facebook and Instagram comments are displayed in
your browser. It does not post, edit, like, or reply on those services.

## Information processed

When you use the optional Pink Glasses OpenAI subscription, selected comment text
and your rewrite settings are sent over HTTPS to the Pink Glasses service and then
to the OpenAI API to generate rewrites. Public comments can still contain names or
other personal information. Use this feature only with public discussions that you
are permitted to process.

The service stores:

- a random anonymous account identifier and hashed access tokens;
- verified App Store transaction identifiers, subscription expiry, and allowance;
- request timestamps, model, cost, and a one-way input fingerprint for replay and
  abuse protection; and
- generated results temporarily for retry handling and a short cache.

The service does not intentionally store the original comment text. Completed
generated results become eligible for deletion after 48 hours. Daily aggregate
model, token, request-count, and cost totals are retained without account identifiers
for budgeting and service operation. Account,
subscription, and transaction records are retained while needed to deliver the
service, prevent duplicate fulfillment, handle refunds, secure the service, and
meet legal obligations.

Account deletion is available in the subscription screen. It removes access
tokens, account-linked usage jobs, cached results, balances, and transaction links immediately.
A minimal random UUID and deletion timestamp remain as a tombstone so delayed
Apple notifications cannot silently recreate the deleted account. Apple manages
the subscription separately, so cancel it in Apple Account settings before deletion.

The iPhone stores its random access token and chosen model in the device-only
Keychain. It is not synchronized through iCloud. Apple processes subscription
payments; Pink Glasses does not receive your full payment-card details.

When you use the separate Gemini option with your own API key, requests go from
your iPhone to Google. That key remains in the device-only Keychain. Google's terms
and privacy practices apply to that mode.

## Service providers

Pink Glasses uses Apple for App Store purchases and OpenAI for subscribed rewrite
generation. The OpenAI request uses `store: false`, but OpenAI may still process or
retain data as described in its API terms, safety practices, and privacy policy.
Hosting and network providers process encrypted traffic and operational data as
needed to run and secure the service.

## Sharing and tracking

Pink Glasses does not sell personal information and does not include advertising or
cross-app tracking. Information may be disclosed when required by law or necessary
to protect users and the service.

## Your choices

You can stop processing at any time, switch to your own Gemini key, delete the
Pink Glasses account in the subscription screen, remove a saved configuration, or
cancel the Apple subscription in your Apple Account settings. For other privacy
requests, use the developer contact listed at
<https://github.com/MasterPlanMan/ThePinkGlasses>. Do not post an account recovery
code in a public issue.

This policy may be updated when the product or its providers change. Material
changes will be reflected by updating the effective date.
