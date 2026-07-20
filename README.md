# Grammar Reflex

Grammar Reflex is a private, collection-based English-to-Japanese recall app. Each user receives an editable copy of the bundled 55-collection, 1,269-phrase catalogue. Exact recall, rolling-five mastery, spaced review, active-time recall bands, and error history work without AI credentials.

OpenAI is used only for optional error classification and on-demand phrase or grammar explanations. It never decides whether an answer is correct.

## Local development

Requirements: Node.js 22.13 or newer.

```bash
npm ci
copy .env.example .env.local
npm run dev
```

`OPENAI_API_KEY` is optional locally. Error classification defaults to `gpt-5.6-sol`; helper explanations default to `gpt-5.6-terra`. Both can be overridden through the model variables in `.env.example`.

## Validation

```bash
npm run test:unit
npm run lint
npm run build
node --test tests/*.test.mjs
```

The tests validate the seed catalogue, Japanese normalization, grapheme diffs, recurring-error fingerprints, rolling-five mastery, timing boundaries, interval scaling, weighted selection, and strict OpenAI contracts.

## Data and deployment

`.openai/hosting.json` declares the Sites project and D1 binding. Migration `0001_collection_recall.sql` creates the new personal-library and study tables, then removes the legacy onboarding, grammar, scenario, hint, and assessment tables. Users and display settings are preserved.

The bundled catalogue is copied into an account only when its `library_meta` record is first created. Later edits are personal and are never overwritten by the seed file. The production API key belongs in the server-side Sites secret `OPENAI_API_KEY`; it must never be exposed to the browser.
