import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import type Anthropic from "@anthropic-ai/sdk";
import { loadTenantSkills, skillTools, runSkillTool } from "./skills";

// A customer's record: a policy, contract, booking... whatever this business tracks.
type CustomerRecord = { reference: string; kind: string; expiry: string; document: string };
type Customer = {
  contact: string;
  name: string;
  documentsReceived: string[];
  records: CustomerRecord[];
};

const db: { customers: Customer[] } = JSON.parse(readFileSync("data/db.json", "utf8"));
const domain: {
  requiredDocs: Record<string, string[]>;
  business: { name: string; hours: string; address: string };
  skills: string[];
} = JSON.parse(readFileSync("config/tenant.json", "utf8"));

export const skills = loadTenantSkills(domain.skills);

// What the model sees: names, descriptions and arguments. No code.
export const tools: Anthropic.Tool[] = [
  {
    name: "get_business_info",
    description: "Get the business name, office hours and address.",
    input_schema: { type: "object", properties: {}, required: [] },
  },
  {
    name: "find_customer",
    description:
      "Look up the sender of the current message: their name, records (reference, kind, expiry) " +
      "and the documents we already have from them. Returns found: false for a new customer.",
    input_schema: { type: "object", properties: {}, required: [] },
  },
  {
    name: "list_required_docs",
    description: "List the documents needed for a kind of record.",
    input_schema: {
      type: "object",
      properties: {
        kind: { type: "string", enum: Object.keys(domain.requiredDocs) },
      },
      required: ["kind"],
    },
  },
  {
    name: "draft_reply",
    description:
      "Save the reply draft for a human to review. Nothing is sent. Call exactly once, at the end.",
    input_schema: {
      type: "object",
      properties: {
        body: { type: "string", description: "The reply text." },
        attach_record: {
          type: "string",
          description: "Reference of the customer's record whose document should be attached, if they asked for it.",
        },
        needs_human: { type: "boolean" },
        reason: {
          type: "string",
          description: "One line: why a human must check this. Empty if needs_human is false.",
        },
      },
      required: ["body", "needs_human"],
    },
  },
  ...skillTools,
];

// Who the agent is working for right now. Set by our code, never by the model.
export type ToolContext = { messageId: string; sender: string };

function currentCustomer(ctx: ToolContext): Customer | undefined {
  return db.customers.find((c) => c.contact === ctx.sender);
}

// What actually runs when the model asks for a tool.
export function runTool(name: string, input: unknown, ctx: ToolContext): Record<string, unknown> {
  switch (name) {
    case "get_business_info":
      return domain.business;

    case "find_customer": {
      // No arguments on purpose: the model can only look up the sender, never another customer.
      const customer = currentCustomer(ctx);
      if (!customer) return { found: false };
      return {
        found: true,
        name: customer.name,
        documentsReceived: customer.documentsReceived,
        records: customer.records.map(({ reference, kind, expiry }) => ({ reference, kind, expiry })),
      };
    }

    case "list_required_docs": {
      const { kind } = input as { kind: string };
      const documents = domain.requiredDocs[kind];
      if (!documents) return { error: `Unknown kind: ${kind}` };
      return { kind, documents };
    }

    case "draft_reply": {
      const { body, attach_record, needs_human, reason } = input as {
        body: string;
        attach_record?: string;
        needs_human: boolean;
        reason?: string;
      };

      // Only this customer's own record can be attached.
      const record = attach_record
        ? currentCustomer(ctx)?.records.find((r) => r.reference === attach_record)
        : undefined;
      if (attach_record && !record) {
        return { error: `Record ${attach_record} does not belong to this customer.` };
      }

      const draft = {
        messageId: ctx.messageId,
        to: ctx.sender,
        body,
        attachments: record ? [record.document] : [],
        needsHuman: needs_human,
        reason: reason ?? "",
      };
      mkdirSync("data/drafts", { recursive: true });
      writeFileSync(`data/drafts/${ctx.messageId}.json`, JSON.stringify(draft, null, 2));
      return { saved: true };
    }

    default:
      return runSkillTool(skills, name, input) ?? { error: `Unknown tool: ${name}` };
  }
}
