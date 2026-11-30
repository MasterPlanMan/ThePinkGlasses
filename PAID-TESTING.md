# Testing OpenAI and paid iPhone mode

- **Local desktop OpenAI test:** set `OPENAI_API_KEY` privately in your process
  environment; set `OPENAI_MODEL` to `gpt-6-luna` or `gpt-6.1-terra`; run
  `node start-openai.cjs`. Use the printed pairing code with the existing Chrome
  extension. Stop any Gemini helper first. Switching models requires restarting
  this developer helper. API use is billed to your own OpenAI project.
- **iPhone model selection and Apple purchases:** use the updated Xcode project
  in `ios/`. See the [paid backend guide](https://github.com/MasterPlanMan/ThePinkGlasses/blob/main/service/README.md).
  The monthly subscription offers both models: Luna costs 1 unit/comment and
  Terra costs 10. Target a $1.99 base-storefront price with 500 units per paid
  period. Configure the actual Apple product and localized prices before testing.
  The usage percentage links to the subscription screen. The extension follows
  phone language (EN/PT-BR/FR) with a saved override. Tap pink text to view originals
  without spending more allowance.
- **Status:** backend and purchase UI source are prepared, the automated suites pass,
  and an unsigned iOS Simulator build compiles on the Mac. No live service is
  deployed, no product is created in App Store Connect, and no Apple sandbox
  purchase or real OpenAI call has been tested. The configured production URL
  returns 404 until the isolated Pink Glasses service is enabled on LaCo's host.

Never put the owner's OpenAI key in the iPhone project, extension, ZIP, or Git.
Public accounts are created only after the backend verifies an active Apple purchase.
