/**
 * Hermes skill discovery + registration.
 *
 * Layout convention (per Hermes): `<hermesHome>/skills/<category>/<name>/`.
 * Each skill directory contains a `SKILL.md` manifest plus a `scripts/`
 * subdirectory with the entry script.
 *
 * `scanSkills` builds a registry from the filesystem.
 * `registerSkill` generates a new skill directory from a CAI `ToolSpec`.
 */

import { readdir, readFile, writeFile, mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { ToolRegistrationError, type ToolSpec } from '@effigy/cai-spec';

export interface HermesSkill {
  category: string;
  name: string;
  path: string;
  manifest: SkillManifest;
}

export interface SkillManifest {
  name: string;
  description: string;
  scripts: string[];
  requiresToolsets?: string[];
  raw: string;
}

export async function scanSkills(hermesHome: string): Promise<HermesSkill[]> {
  const skillsRoot = join(hermesHome, 'skills');
  const skills: HermesSkill[] = [];

  let categories: string[];
  try {
    categories = await readdir(skillsRoot);
  } catch {
    return skills;
  }

  for (const category of categories) {
    const categoryPath = join(skillsRoot, category);
    let names: string[];
    try {
      names = await readdir(categoryPath);
    } catch {
      continue;
    }

    for (const name of names) {
      const skillPath = join(categoryPath, name);
      const manifestPath = join(skillPath, 'SKILL.md');
      try {
        const raw = await readFile(manifestPath, 'utf8');
        const manifest = parseSkillManifest(raw, name);
        skills.push({ category, name, path: skillPath, manifest });
      } catch {
        // Skip dirs without a SKILL.md; don't error on a single broken skill.
      }
    }
  }

  return skills;
}

export async function registerSkill(hermesHome: string, spec: ToolSpec): Promise<HermesSkill> {
  if (spec.implementation.type !== 'command') {
    throw new ToolRegistrationError(
      'Only command-type tool implementations are registrable as Hermes skills',
      { type: spec.implementation.type },
    );
  }

  const [category, name] = parseSkillName(spec.name);
  const skillPath = join(hermesHome, 'skills', category, name);
  const scriptsDir = join(skillPath, 'scripts');
  const manifestPath = join(skillPath, 'SKILL.md');
  const entryPath = join(scriptsDir, 'main.py');

  await mkdir(scriptsDir, { recursive: true });

  const manifest = renderSkillManifest(name, spec);
  await writeFile(manifestPath, manifest, 'utf8');

  const shim = renderSkillShim(spec.implementation.command, spec.implementation.args ?? []);
  await writeFile(entryPath, shim, 'utf8');

  return {
    category,
    name,
    path: skillPath,
    manifest: parseSkillManifest(manifest, name),
  };
}

function parseSkillName(raw: string): [string, string] {
  const parts = raw.split('/').map((p) => p.trim()).filter(Boolean);
  if (parts.length === 2 && parts[0] && parts[1]) return [parts[0], parts[1]];
  if (parts.length === 1 && parts[0]) return ['effigy', parts[0]];
  throw new ToolRegistrationError(
    `Tool name must be 'category/name' or 'name' (got '${raw}')`,
  );
}

export function parseSkillManifest(raw: string, fallbackName: string): SkillManifest {
  const descMatch = /^#\s+(.+?)\s*$/m.exec(raw);
  const description = descMatch?.[1]?.trim() ?? fallbackName;
  const scriptMatches = Array.from(
    raw.matchAll(/`scripts\/([A-Za-z0-9_\-./]+)`/g),
    (m) => m[1]!,
  );
  return {
    name: fallbackName,
    description,
    scripts: scriptMatches,
    raw,
  };
}

function renderSkillManifest(name: string, spec: ToolSpec): string {
  return [
    `# ${spec.description}`,
    '',
    `skill: \`${name}\``,
    '',
    '## description',
    '',
    spec.description,
    '',
    '## input schema',
    '',
    '```json',
    JSON.stringify(spec.inputSchema, null, 2),
    '```',
    '',
    '## entry',
    '',
    '`scripts/main.py`',
    '',
  ].join('\n');
}

function renderSkillShim(command: string, args: readonly string[]): string {
  const argLine = args.map((a) => JSON.stringify(a)).join(', ');
  return [
    '#!/usr/bin/env python3',
    '"""Auto-generated Hermes skill shim. Do not edit by hand."""',
    'import json',
    'import subprocess',
    'import sys',
    '',
    'def main() -> int:',
    `    cmd = [${JSON.stringify(command)}, ${argLine}]`,
    '    # Append any extra args passed to the skill at invocation time.',
    '    cmd.extend(sys.argv[1:])',
    '    proc = subprocess.run(cmd, capture_output=True, text=True)',
    '    sys.stdout.write(proc.stdout)',
    '    sys.stderr.write(proc.stderr)',
    '    return proc.returncode',
    '',
    'if __name__ == "__main__":',
    '    sys.exit(main())',
    '',
  ].join('\n');
}
