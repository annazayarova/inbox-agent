// Day 4: run the agent on every message and log every wrong or wasted tool call.
// Run: npx tsx evals/tool-calls.ts            (all non-sensitive messages)
//      npx tsx evals/tool-calls.ts msg-024     (one message)
//
// Sensitive messages are skipped: the classifier sends them to a human before the agent runs.
// We read "sensitive" from labels.json instead of calling the classifier, to test only the agent.
import { readFileSync, readdirSync, writeFileSync, mkdirSync } from "node:fs";
import { runAgent, type ToolCall } from "../src/agent";
import type { Message } from "../src/classify";

type Label = { intents: string[]; sensitive: boolean };
const labels: Record<string, Label> = JSON.parse(readFileSync("evals/labels.json", "utf8"));

// What counts as a wrong call. Each rule looks at the whole trace of one message.
function problems(trace: ToolCall[], drafted: boolean, label: Label): string[] {
  const found: string[] = [];
  const names = trace.map((c) => c.name);

  // 1. A tool answered with an error: the model called it wrong.
  for (const c of trace) {
    if (c.result.error) found.push(`turn ${c.turn}: ${c.name}(${JSON.stringify(c.input)}) -> error "${c.result.error}"`);
  }

  // 2. The same call twice: the model didn't trust or understand the first answer.
  const seen = new Set<string>();
  for (const c of trace) {
    const key = c.name + JSON.stringify(c.input);
    if (seen.has(key)) found.push(`turn ${c.turn}: repeated ${c.name}(${JSON.stringify(c.input)})`);
    seen.add(key);
  }

  // 3. No draft, or more than one draft attempt.
  if (!drafted) found.push("no draft saved");
  const drafts = names.filter((n) => n === "draft_reply").length;
  if (drafts > 1) found.push(`draft_reply called ${drafts} times`);

  // 4. Skill not loaded before drafting (the system prompt asks for it).
  if (!names.includes("load_skill")) found.push("skill never loaded");

  // 5. Business info fetched for a message that isn't a general question.
  if (names.includes("get_business_info") && !label.intents.includes("general_question")) {
    found.push("get_business_info called without a general question");
  }

  // 6. Required docs listed for a message that isn't about a new quote or documents.
  const needsDocs = label.intents.some((i) => ["new_quote", "documents_submitted", "renewal"].includes(i));
  if (names.includes("list_required_docs") && !needsDocs) found.push("list_required_docs called without a quote or documents");
  if (!names.includes("list_required_docs") && label.intents.includes("new_quote")) found.push("new quote, but list_required_docs never called");

  return found;
}

async function main() {
  const only = process.argv[2];
  const ids = readdirSync("data/messages")
    .filter((f) => f.endsWith(".json"))
    .map((f) => f.replace(".json", ""))
    .filter((id) => (only ? id === only : !labels[id]?.sensitive))
    .sort();

  const report: { id: string; turns: number; calls: string[]; problems: string[] }[] = [];
  for (const id of ids) {
    const message: Message = JSON.parse(readFileSync(`data/messages/${id}.json`, "utf8"));
    const trace: ToolCall[] = [];
    const drafted = await runAgent(message, trace);
    const turns = trace.length ? trace[trace.length - 1].turn : 0;
    report.push({ id, turns, calls: trace.map((c) => c.name), problems: problems(trace, drafted, labels[id]) });
  }

  const clean = report.filter((r) => r.problems.length === 0).length;
  const totalProblems = report.reduce((n, r) => n + r.problems.length, 0);
  const avgTurns = report.reduce((n, r) => n + r.turns, 0) / report.length;

  console.log("\n================ TOOL CALL REPORT ================");
  for (const r of report) {
    console.log(`${r.problems.length ? "✗" : "✓"} ${r.id}  turns=${r.turns}  ${r.calls.join(" → ")}`);
    for (const p of r.problems) console.log(`    - ${p}`);
  }
  console.log(`\nClean: ${clean}/${report.length}   problems: ${totalProblems}   avg turns: ${avgTurns.toFixed(1)}`);

  // Keep every run, so you can compare before and after a change.
  mkdirSync("evals/runs", { recursive: true });
  const file = `evals/runs/tool-calls-${new Date().toISOString().slice(0, 16).replace(/[:T]/g, "-")}.json`;
  writeFileSync(file, JSON.stringify(report, null, 2));
  console.log(`Saved: ${file}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
