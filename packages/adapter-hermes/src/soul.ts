/**
 * Read-only SOUL.md loader.
 *
 * Hermes SOUL.md is a freeform markdown character/persona doc with
 * conventional sections (energy, banned phrases, rationed phrases, etc.).
 * We parse the file into sections keyed by `## heading` so the adapter
 * can surface selected sections (e.g. banned-phrase lists) without
 * embedding SOUL knowledge in the adapter.
 */

import { readFile } from 'node:fs/promises';
import { MemoryError } from '@effigy/cai-spec';

export interface SoulDoc {
  path: string;
  raw: string;
  sections: Record<string, string>;
}

export async function loadSoul(path: string): Promise<SoulDoc> {
  let raw: string;
  try {
    raw = await readFile(path, 'utf8');
  } catch (err) {
    throw new MemoryError('memory.get', `Failed to read SOUL.md at ${path}`, {
      cause: (err as Error).message,
    });
  }

  const sections = parseMarkdownSections(raw);
  return { path, raw, sections };
}

/**
 * Split a markdown document into sections keyed by the text of level-2
 * headings (`## heading`). Content under a heading runs until the next
 * level-2 heading or EOF. Top-of-file content (before any `##`) is keyed
 * as `__preamble__`.
 */
export function parseMarkdownSections(source: string): Record<string, string> {
  const lines = source.split('\n');
  const sections: Record<string, string> = {};
  let current = '__preamble__';
  let buf: string[] = [];

  for (const line of lines) {
    const heading = /^##\s+(.+?)\s*$/.exec(line);
    if (heading) {
      sections[current] = buf.join('\n').trim();
      current = heading[1]!.trim().toLowerCase();
      buf = [];
    } else {
      buf.push(line);
    }
  }
  sections[current] = buf.join('\n').trim();
  return sections;
}
