import { readFileSync } from "node:fs";
import type Anthropic from "@anthropic-ai/sdk";
import { callModelWithTools } from "./model";
import { classify, type Message } from "./classify";
import { tools, runTool, skills, type ToolContext } from "./tools";
import { skillCatalog } from "./skills";

const MAX_TURNS = 10;

// Generic agent instructions + the catalog of this tenant's skills (names and descriptions only).
const system = readFileSync("src/prompts/agent.md", "utf8") + "\n\n" + skillCatalog(skills);

// "Maria Georgiou <maria@example.com>" -> "maria@example.com"; a phone number stays as is.
function senderOf(message: Message): string {
  const match = message.from.match(/<([^>]+)>/);
  return match ? match[1] : message.from.trim();
}

// One tool call, as the evals see it.
export type ToolCall = { turn: number; name: string; input: unknown; result: Record<string, unknown> };

export async function runAgent(message: Message, trace: ToolCall[] = []): Promise<boolean> {
  const ctx: ToolContext = { messageId: message.id, sender: senderOf(message) };
  const attachments = message.attachments.map((a) => a.split("/").pop()).join(", ") || "none";

  const messages: Anthropic.MessageParam[] = [
    {
      role: "user",
      content: [
        `<message channel="${message.channel}">`,
        `From: ${message.from}`,
        `Attachments: ${attachments}`,
        message.text,
        `</message>`,
      ].join("\n"),
    },
  ];

  for (let turn = 1; turn <= MAX_TURNS; turn++) {
    const response = await callModelWithTools(system, messages, tools);
    console.log(`--- turn ${turn} (stop_reason=${response.stop_reason}) ---`);
    messages.push({ role: "assistant", content: response.content });

    if (response.stop_reason !== "tool_use") return false; // finished without a draft

    const results: Anthropic.ToolResultBlockParam[] = [];
    let drafted = false;
    for (const block of response.content) {
      if (block.type !== "tool_use") continue;
      const result = runTool(block.name, block.input, ctx);
      trace.push({ turn, name: block.name, input: block.input, result });
      console.log(`  ${block.name}(${JSON.stringify(block.input)})`);
      console.log(`  -> ${JSON.stringify(result)}`);
      if (block.name === "draft_reply" && result.saved === true) drafted = true;
      results.push({ type: "tool_result", tool_use_id: block.id, content: JSON.stringify(result) });
    }
    messages.push({ role: "user", content: results });

    if (drafted) return true; // the draft is the end of the job
  }

  console.log("Stopped: too many turns.");
  return false;
}

// Run: npx tsx src/agent.ts msg-001
async function main() {
  const id = process.argv[2] ?? "msg-001";
  const message: Message = JSON.parse(readFileSync(`data/messages/${id}.json`, "utf8"));
  console.log("MESSAGE:", message.text, "\n");

  // Step 1: workflow. Code decides whether the agent may touch this message.
  const classification = await classify(message);
  console.log("INTENTS:", classification.intents.join(", "));
  if (classification.sensitive) {
    console.log(`-> Human: ${classification.reason}. The agent does not touch this message.`);
    return;
  }

  // Step 2: agent. The model decides which tools to use.
  const drafted = await runAgent(message);
  if (!drafted) {
    console.log("-> Human: the agent finished without a draft.");
    return;
  }
  console.log("\nDRAFT:\n" + readFileSync(`data/drafts/${id}.json`, "utf8"));
}

if (require.main === module) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
