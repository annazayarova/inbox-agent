import { config } from "dotenv";
config({ path: ".env.local", quiet: true });

import Anthropic from "@anthropic-ai/sdk";

const client = new Anthropic();
const MODEL = "claude-haiku-5-5";

// The only place that talks to a model provider. Swap the provider here.
export async function callModel(system: string, userText: string): Promise<string> {
  const response = await client.messages.create({
    model: MODEL,
    max_tokens: 1024,
    system,
    messages: [{ role: "user", content: userText }],
  });

  return response.content
    .filter((block) => block.type === "text")
    .map((block) => block.text)
    .join("\n");
}

// Agent calls need a full message history and tools.
// Note: this still uses Anthropic's types; a second provider would need its own adapter here.
export async function callModelWithTools(
  system: string,
  messages: Anthropic.MessageParam[],
  tools: Anthropic.Tool[],
): Promise<Anthropic.Message> {
  return client.messages.create({
    model: MODEL,
    max_tokens: 1024,
    system,
    messages,
    tools,
  });
}
