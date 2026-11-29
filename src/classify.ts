import { readFileSync } from "node:fs";
import { callModel } from "./model";

export type Message = {
  id: string;
  channel: string;
  from: string;
  text: string;
  attachments: string[];
};

type DomainConfig = {
  intents: string[];
  sensitiveIntents: string[];
};

export type Classification = {
  intents: string[];
  sensitive: boolean;
  reason: string;
};

const domain: DomainConfig = JSON.parse(readFileSync("config/tenant.json", "utf8"));
const promptTemplate = readFileSync("src/prompts/classify.md", "utf8");

export async function classify(message: Message): Promise<Classification> {
  const system = promptTemplate.replace("{{INTENTS}}", domain.intents.join(", "));

  const userText = [
    `<message channel="${message.channel}" attachments="${message.attachments.length}">`,
    `From: ${message.from}`,
    message.text,
    `</message>`,
  ].join("\n");

  const raw = await callModel(system, userText);
  let parsed: { intents?: unknown };
  try {
    parsed = JSON.parse(extractJson(raw));
  } catch {
    // Unreadable reply: never drop the message, send it to a human.
    return { intents: [], sensitive: true, reason: "could not parse model reply" };
  }

  // Keep only labels we know. The model may invent new ones.
  const intents = Array.isArray(parsed.intents)
    ? parsed.intents.filter((i): i is string => typeof i === "string" && domain.intents.includes(i))
    : [];

  // The model only names intents. Code decides what goes to a human.
  if (intents.length === 0) {
    return { intents, sensitive: true, reason: "could not classify" };
  }
  const sensitiveHits = intents.filter((i) => domain.sensitiveIntents.includes(i));
  return {
    intents,
    sensitive: sensitiveHits.length > 0,
    reason: sensitiveHits.length > 0 ? `sensitive: ${sensitiveHits.join(", ")}` : "",
  };
}

// Models sometimes wrap JSON in text or code fences. Take the part between the braces.
function extractJson(raw: string): string {
  const start = raw.indexOf("{");
  const end = raw.lastIndexOf("}");
  if (start === -1 || end === -1) {
    throw new Error(`No JSON in model reply: ${raw}`);
  }
  return raw.slice(start, end + 1);
}

// Run: npx tsx src/classify.ts msg-002
async function main() {
  const id = process.argv[2] ?? "msg-002";
  const message: Message = JSON.parse(readFileSync(`data/messages/${id}.json`, "utf8"));
  const labels = JSON.parse(readFileSync("evals/labels.json", "utf8"));

  const result = await classify(message);

  console.log("MESSAGE: ", message.text);
  console.log("GOT:     ", result);
  console.log("EXPECTED:", labels[id]);
}

if (require.main === module) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
