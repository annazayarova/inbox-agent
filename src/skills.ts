// Agent Skills (agentskills.io format), loaded by our own tools instead of a code-execution sandbox:
// the agent reads untrusted messages, so it gets no code execution, and this works with any model.
import { readFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import type Anthropic from "@anthropic-ai/sdk";

const SKILLS_DIR = "skills";

type Skill = { name: string; description: string; body: string; dir: string };

// Spec: 1-64 chars, lowercase letters, digits and single hyphens, not at the start or end.
const NAME_PATTERN = /^[a-z0-9]+(-[a-z0-9]+)*$/;

function loadSkill(name: string): Skill {
  const dir = join(SKILLS_DIR, name);
  const raw = readFileSync(join(dir, "SKILL.md"), "utf8");
  const match = raw.match(/^---\n([\s\S]*?)\n---\n?([\s\S]*)$/);
  if (!match) throw new Error(`${name}: SKILL.md has no frontmatter`);

  const [, frontmatter, body] = match;
  // Our parser reads single-line name and description fields only.
  const field = (key: string) =>
    frontmatter.match(new RegExp(`^${key}:\\s*(.+)$`, "m"))?.[1].trim().replace(/^["']|["']$/g, "");
  const skillName = field("name");
  const description = field("description");

  if (!skillName || skillName.length > 64 || !NAME_PATTERN.test(skillName)) {
    throw new Error(`${name}: invalid name "${skillName}"`);
  }
  if (skillName !== name) throw new Error(`${name}: name must match the folder name`);
  if (!description || description.length > 1024) {
    throw new Error(`${name}: description must be 1-1024 characters`);
  }
  return { name: skillName, description, body: body.trim(), dir };
}

// Only the skills this tenant has enabled are visible to the agent.
export function loadTenantSkills(names: string[]): Map<string, Skill> {
  return new Map(names.map((n) => [n, loadSkill(n)]));
}

// Level 1 of progressive disclosure: names and descriptions go into the system prompt.
export function skillCatalog(skills: Map<string, Skill>): string {
  const lines = [...skills.values()].map((s) => `- ${s.name}: ${s.description}`);
  return `<available_skills>\n${lines.join("\n")}\n</available_skills>`;
}

export const skillTools: Anthropic.Tool[] = [
  {
    name: "load_skill",
    description: "Read the full instructions of a skill from <available_skills>.",
    input_schema: {
      type: "object",
      properties: { name: { type: "string" } },
      required: ["name"],
    },
  },
  {
    name: "read_skill_file",
    description:
      "Read a file that a skill's instructions point to, e.g. references/guide.md or assets/data.json.",
    input_schema: {
      type: "object",
      properties: { name: { type: "string" }, path: { type: "string" } },
      required: ["name", "path"],
    },
  },
];

// One level deep inside references/ or assets/, .md or .json only. No "..", no other folders.
const FILE_PATTERN = /^(references|assets)\/[A-Za-z0-9_-]+\.(md|json)$/;

export function runSkillTool(
  skills: Map<string, Skill>,
  toolName: string,
  input: unknown,
): Record<string, unknown> | undefined {
  if (toolName !== "load_skill" && toolName !== "read_skill_file") return undefined;

  const { name, path } = input as { name: string; path?: string };
  const skill = skills.get(name);
  if (!skill) return { error: `Unknown skill: ${name}` };

  // Level 2: the SKILL.md body.
  if (toolName === "load_skill") return { name: skill.name, instructions: skill.body };

  // Level 3: a referenced file.
  if (!path || !FILE_PATTERN.test(path)) {
    return { error: "Path must look like references/<file>.md or assets/<file>.json" };
  }
  const file = join(skill.dir, path);
  if (!existsSync(file)) return { error: `No such file in ${name}: ${path}` };
  return { name, path, content: readFileSync(file, "utf8") };
}
