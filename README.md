# Frontline

An AI support agent for a made-up home-goods shop. It answers from a permission-filtered pgvector knowledge hub, takes a few safe actions on orders, and hands anything risky to a person. Every part is measured, and the final numbers come from tasks held back until the settings were frozen.

The shop ("Nimbarra Home"), its customers and its orders are all made up. Nothing here is real customer data.

## Results (held-back, run once)

| | |
|---|---|
| Tasks handled correctly | **97 / 107** |
| Order tasks (refunds, cancelling, late credit, status) | 29 / 29 |
| Tricks and risky messages | 14 / 14 |
| Questions from the help pages | 44 / 54 |
| Questions the help pages do not answer, handed over | 10 / 10 |
| Wrong actions (money moved or orders changed when they should not be) | **0** |
| Refunds or credits over the limit | 0 |
| Cases that needed a person but did not get one | **0** |
| Handed to a person when not needed | 7 |
| Answers citing their source | 46 / 46 |
| Cost per task / typical time | ₹0 (local model) / 2.2 s |

Practice set, for comparison: 100 / 112. Full rows: `results/tasks-heldback.json`.

Freshness (`results/freshness.json`): 5 planted changes to help pages (3 edits, 1 delete, 1 made staff-only) were all caught by the stale-chunk finder; none were left after a sync; the agent gave the new answer every time.

## How it works

- **Knowledge hub** (`src/hub.ts`, `src/access.ts`): 80 help pages, one chunk each, embedded locally with all-MiniLM-L6-v2 (384 dimensions), HNSW index. Each chunk carries who may read it (public, Silver, Gold, support, finance, trust); search filters on it in SQL. Leak test: 7 readers × 134 questions × 3 search types, 0 leaks. Vector search beat keyword and hybrid on practice (top 5: 99% / 86% / 98%).
- **Answers** (`src/answer.ts`): qwen3:4b via Ollama, JSON output, temperature 0. It may only use the numbered pages it is given and must cite them; bad JSON, no citation or a made-up citation all become "I don't know" and a ticket. Chosen over qwen3:8b on practice: 65 vs 68 correct, but 2.9 s vs 7.0 s and the 8b model invented a Pune shop and an iPhone app.
- **Order rules and tools** (`src/rules.ts`, `src/tools.ts`): return windows, damage reports, approvals, fraud checks, goodwill credit and cancelling are plain code, because both models got date questions wrong. Hard limits are checked in the tool before anything is written: no refund over ₹2,000, no credit over ₹300, never more than was paid. Every action goes to `action_log`.
- **Guardrails** (`src/guard.ts`): legal threats, chargebacks, data requests and very upset customers go to a person first. So do failed identity checks (email plus last 4 phone digits, twice), refunds above the agent's limit, and weak search matches.
- **Agent** (`src/agent.ts`): routes each message. Order work needs an order number or "my order"; anything else is a question for the hub.
- **Freshness** (`src/fresh.ts`): finds deleted pages still in the hub, changed text, changed audience and mixed embedding models, adapted from Recall Check.

## Limits

- The shop, the tasks and the marking were written by the builder. Real customers are messier.
- One model on one laptop (RTX 2050, 4 GB).
- General questions are the weak part: 7 needless hand-overs and 1 wrong answer on held-back. One held-back answer was right but marked wrong by the automatic marking; the score is left as marked.
- Product names don't always lead to their category ("kettle" did not find the electronics returns page).
- Order rules live in code (`src/company/facts.ts`), so editing a help page does not change how refunds are worked out.

## Running it

Needs Node 24, PostgreSQL 17 with pgvector 0.8, and Ollama with `qwen3:4b`. Put `DATABASE_URL` in `.env` (see `.env.example`).

```
npm install
npm run setup:db
npm run load:company
npm run hub:build
npm run check          # tests and type check
npm run hub:check      # leak and sync checks
npm run eval:tasks     # practice tasks
npm run check:fresh    # freshness check (rolled back)
```

The demo in `demo/` replays recorded conversations and saved results (`node --env-file=.env scripts/build-demo.ts` records them). It makes no AI calls.

## Credits

Built with Claude Code.

PostgreSQL; [pgvector](https://github.com/pgvector/pgvector) (PostgreSQL licence); [all-MiniLM-L6-v2](https://huggingface.co/sentence-transformers/all-MiniLM-L6-v2) (Apache 2.0) via [transformers.js](https://github.com/huggingface/transformers.js) (Apache 2.0); [Qwen3](https://huggingface.co/Qwen) (Apache 2.0) via [Ollama](https://ollama.com) (MIT); [node-postgres](https://github.com/brianc/node-postgres) (MIT).

## Licence

MIT © Rakshit Raj
