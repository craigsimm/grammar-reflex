# Grammar Reflex

Grammar Reflex is a private, typed-first Japanese grammar recall app for JLPT N5–N4 learners. It uses adaptive scenarios, progressive hints, structured AI assessment, D1 persistence, and calm progress insights without streak pressure.

## Local development

Requirements: Node.js 22.13 or newer.

```bash
npm ci
copy .env.example .env.local
npm run dev
```

Set `OPENAI_API_KEY` in `.env.local`. Scenario and assessment models can be changed with `OPENAI_GENERATION_MODEL` and `OPENAI_ASSESSMENT_MODEL`.

## Validation

```bash
npm run build
npm test
```

The checked-in evaluation corpus contains 200 Japanese responses across 25 grammar points. A live model evaluation is opt-in because it makes API calls:

```bash
npm run eval:live
```

Use `EVAL_LIMIT` for a smoke subset. Full runs enforce the 97% valid-answer acceptance, 90% outcome agreement, and critical-minor-error guardrails.

## Data and deployment

`.openai/hosting.json` declares the D1 binding. `drizzle/0000_grammar_reflex.sql` contains the initial migration. Sites owns production authentication, database provisioning, runtime secrets, and private deployment access.
