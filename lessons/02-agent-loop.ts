// Lesson: the agent loop (Claude Platform 101), TypeScript version.
// Run: npx tsx lessons/02-agent-loop.ts

// 1. Load the API key from .env.local into process.env.
//    The SDK reads process.env.ANTHROPIC_API_KEY automatically.
import { config } from "dotenv";
config({ path: ".env.local" });

import Anthropic from "@anthropic-ai/sdk";

const client = new Anthropic();

// 2. Describe the tool to the model. This is only a description (name,
//    what it does, which arguments it takes). The model never runs code:
//    it can only ASK us to run a tool.
const tools: Anthropic.Tool[] = [
  {
    name: "get_weather",
    description: "Get the current weather for a city.",
    input_schema: {
      type: "object",
      properties: {
        city: { type: "string", description: "City name, e.g. Austin" },
      },
      required: ["city"],
    },
  },
];

// 3. The real implementation lives in OUR code. Here it's fake data.
//    In the inbox agent this will be find_policy_doc, draft_reply, etc.
function runTool(name: string, input: unknown): unknown {
  if (name === "get_weather") {
    const { city } = input as { city: string };
    return { city, temp_f: 88, conditions: "sunny" };
  }
  return { error: `Unknown tool: ${name}` };
}

async function main() {
  // 4. The conversation so far. We keep appending to this array:
  //    the model has no memory between calls, it only sees `messages`.
  const messages: Anthropic.MessageParam[] = [
    { role: "user", content: "What should I wear in Austin today?" },
  ];

  // 5. THE LOOP. Ask the model, run the tools it asks for, send results back,
  //    repeat until it stops asking. The cap prevents an endless loop.
  for (let turn = 1; turn <= 10; turn++) {
    const response = await client.messages.create({
      model: "claude-haiku-5-5",
      max_tokens: 1024,
      tools,
      messages,
    });

    console.log(`--- turn ${turn} (stop_reason=${response.stop_reason}) ---`);

    // 6. Save the model's answer into the history, as-is. It may contain
    //    text AND tool_use blocks; the next call must see both.
    messages.push({ role: "assistant", content: response.content });

    // 7. Exit condition: the model didn't ask for a tool, so it's done.
    if (response.stop_reason !== "tool_use") {
      const text = response.content
        .filter((block) => block.type === "text")
        .map((block) => block.text)
        .join("\n");
      console.log("FINAL:", text);
      return;
    }

    // 8. The model asked for one or more tools. Run each one and collect
    //    a tool_result per request, linked by tool_use_id.
    const toolResults: Anthropic.ToolResultBlockParam[] = [];
    for (const block of response.content) {
      if (block.type === "tool_use") {
        const result = runTool(block.name, block.input);
        console.log(`  tool: ${block.name}(${JSON.stringify(block.input)}) -> ${JSON.stringify(result)}`);
        toolResults.push({
          type: "tool_result",
          tool_use_id: block.id,
          content: JSON.stringify(result),
        });
      }
    }

    // 9. Tool results go back as a USER message. Then the loop calls the
    //    model again with the full history.
    messages.push({ role: "user", content: toolResults });
  }

  console.log("Stopped: too many turns.");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
