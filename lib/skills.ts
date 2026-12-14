// @/lib/skills.ts
import { readFile } from "node:fs/promises";
import path from "node:path";

// A skill is a Markdown file with instructions an agent loads when it needs
// them. The file starts with a small header (name and description) and the
// rest is the instructions themselves. Skills live in /skills/<name>/SKILL.md.

export type Skill = {
  name: string;
  description: string;
  instructions: string;
};

export async function loadSkill(name: string): Promise<Skill> {
  const file = path.join(process.cwd(), "skills", name, "SKILL.md");
  const raw = await readFile(file, "utf8");

  // Split the "---" header from the body
  const match = raw.match(/^---\n([\s\S]*?)\n---\n([\s\S]*)$/);
  const header = match?.[1] ?? "";
  const description = header.match(/^description:\s*(.+)$/m)?.[1] ?? "";

  return {
    name,
    description: description.trim(),
    instructions: (match?.[2] ?? raw).trim(),
  };
}
