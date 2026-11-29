# Testing OpenAI and paid iPhone mode

- **Local desktop OpenAI test:** set `OPENAI_API_KEY` privately in your process
  environment; set `OPENAI_MODEL` to `gpt-5.4-nano` or `gpt-5.4-mini`; run
  `node start-openai.cjs`. Use the printed pairing code with the existing Chrome
  extension. Stop any Gemini helper first. Switching models requires restarting
  this developer helper. API use is billed to your own OpenAI project.
- **iPhone model selection and Apple purchases:** use the updated Xcode project
  in `ios/`. See the [paid backend guide](https://github.com/MasterPlanMan/ThePinkGlasses/blob/main/service/README.md).
  Both models are selectable after purchasing a pack; nano costs 1 credit/comment,
  mini costs 4. Free pilot accounts get 500 nano credits.
- **Status:** backend and purchase UI source are prepared. No live service is
  deployed, no product is created in App Store Connect, and no Apple sandbox
  purchase or real OpenAI call has been tested. Xcode compilation is still required
  on the Mac. The default service URL deliberately disables paid mode.

Never put the owner's OpenAI key in the iPhone project, extension, ZIP, or Git.
This pilot requires operator-issued account codes; it is not a public signup flow.
