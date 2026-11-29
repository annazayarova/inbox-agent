// Compare models on the classifier.
// Run: npx tsx evals/compare-models.ts claude-haiku-5-5 claude-sonnet-5-5
import { readFileSync, readdirSync } from "node:fs";
import { classify, type Message } from "../src/classify";

type Label = { intents: string[]; sensitive: boolean };

const labels: Record<string, Label> = JSON.parse(readFileSync("evals/labels.json", "utf8"));
const domain: { sensitiveIntents: string[] } = JSON.parse(
  readFileSync("config/insurance.json", "utf8"),
);
const messages: Message[] = readdirSync("data/messages")
  .filter((f) => f.endsWith(".json"))
  .sort()
  .map((f) => JSON.parse(readFileSync(`data/messages/${f}`, "utf8")));

const models = process.argv.slice(2);
if (models.length === 0) models.push("claude-haiku-5-5", "claude-sonnet-5-5");

async function evaluate(model: string) {
  let sensitiveOk = 0;
  let missedSensitive = 0; // expected sensitive intents the model didn't find
  let exact = 0;
  let extra = 0; // labels the model added
  let missing = 0; // expected labels the model skipped
  const notes: string[] = [];
  const started = Date.now();

  for (const message of messages) {
    const expected = labels[message.id];
    const got = await classify(message, model);

    if (got.sensitive === expected.sensitive) sensitiveOk++;
    else notes.push(`${message.id}: SENSITIVE WRONG (got ${got.sensitive})`);

    const missedSens = expected.intents.filter(
      (i) => domain.sensitiveIntents.includes(i) && !got.intents.includes(i),
    );
    missedSensitive += missedSens.length;
    if (missedSens.length) notes.push(`${message.id}: missed sensitive ${missedSens.join(", ")}`);

    const added = got.intents.filter((i) => !expected.intents.includes(i));
    const skipped = expected.intents.filter((i) => !got.intents.includes(i));
    extra += added.length;
    missing += skipped.length;
    if (added.length === 0 && skipped.length === 0) exact++;
  }

  return {
    model,
    sensitive: `${sensitiveOk}/${messages.length}`,
    missedSensitive,
    exact: `${exact}/${messages.length}`,
    extraLabels: extra,
    missingLabels: missing,
    seconds: Math.round((Date.now() - started) / 1000),
    notes,
  };
}

async function main() {
  const results = [];
  for (const model of models) {
    console.error(`Running ${model}...`);
    results.push(await evaluate(model));
  }

  console.table(results.map(({ notes, ...row }) => row));
  for (const r of results) {
    if (r.notes.length) console.log(`\n${r.model}:\n  ${r.notes.join("\n  ")}`);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
