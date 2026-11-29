# Test data

All messages, names, numbers and documents here are invented. Never add real personal data.

- `messages/`: one JSON file per incoming message (`id`, `channel`, `from`, `text`, `attachments`).
- `docs/`: attachments referenced by messages (added later; paths may not exist yet).

Expected results live separately in `evals/labels.json`, so the agent never sees the answers.
