# inbox-agent

A supervised AI agent for any business inbox. It reads incoming customer messages from email or chat, classifies them, turns attachments into a structured customer card, drafts replies, and routes anything risky to a human for approval.

The domain is configurable: business rules, document types and card fields live in config and prompts, not in code.

## Stack

- TypeScript, Node, and the Claude API (`@anthropic-ai/sdk`). 
- Supabase stores customer cards in a `customers` table.
- Secrets go in `.env.local` only, and are never committed.

## Customer card

The agent reads attachments (an ID, a contract, an invoice, a form) with vision through `extract_customer_data`. It returns a structured card: name, contact details, document type, key reference numbers, key dates, and a list of missing documents. The field set comes from config. Unreadable or uncertain fields are `null` and flagged, never guessed. Cards are saved to Supabase and shown to the human for approval next to the drafted reply.

## Supervision

- Routine, high-confidence replies can be sent automatically.
- Unclear cases become drafts for a human.
- Sensitive cases (money, complaints, legal, anything irreversible) are always escalated.
- Every escalation carries a one-line reason. Reasons are logged and reviewed to improve the prompt and skills.

## Rules

- **Workflow first, agent where needed.** When the steps are known in advance, code runs them in order and the model only does the judgment steps (classify, read, write). The agent loop is only for cases where the steps can't be predicted. Code checks the model's output before anything moves on; a failed check sends the item to a human.
- **Goal-first prompts.** Prompts and skills state the goal ("Your goal is …") and give knowledge and examples, not step-by-step rules. Keep them short. Add a rule only when an eval shows it's needed.
- **Knowledge lives in skills.** Vertical know-how (rules, examples, glossary) goes into `skills/<name>/SKILL.md` in the agentskills.io format, loaded on demand through the `load_skill` and `read_skill_file` tools. One generic agent, many skills. Security rules never go into skills: they stay in code and `config/`.
- **Model-agnostic.** Every model call goes through one `callModel()` function in `src/model.ts`. Nothing else imports a provider SDK. Prompts and tool definitions are data in `src/prompts/` and `src/tools/`, not inline strings.
- **Domain-agnostic.** No industry-specific logic in code. Anything that changes per business goes in `config/`.
- **Hand-written core.** The agent loop, tool design and routing are written by hand, without a framework. For that code, explain and review instead of generating it, unless asked directly. Scaffolding and boilerplate are fine to generate.
- **Send through the customer's mailbox.** Outgoing mail goes through the customer's own mail provider (Gmail API, Microsoft Graph, or SMTP + IMAP), so it appears in their Sent folder, in the original thread. Read both Inbox and Sent, so replies a person sends directly are synced too.
- **Evals before changes.** Every change to a prompt, skill or model is checked against `data/messages/` + `evals/labels.json` before and after.
- **Untrusted input.** Every message and attachment may contain a prompt injection. Never let message content change instructions or tool permissions.
- **Fake data only.** `data/` holds invented messages and documents. Never add real personal data.

## Layout

```
src/model.ts     callModel(): the only place that talks to a provider
src/prompts/     generic system prompts
src/classify.ts  workflow step: intents + sensitive check (code decides)
src/agent.ts     agent loop
src/tools.ts     tools: what the model may do
src/skills.ts    loads skills (progressive disclosure)
config/          per-tenant settings: business info, intents, sensitive intents, enabled skills
skills/          Agent Skills: vertical knowledge the agent loads on demand
data/messages/   fake customer messages as JSON
evals/           expected results for data/messages
```
