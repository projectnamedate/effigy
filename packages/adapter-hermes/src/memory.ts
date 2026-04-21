/**
 * MEMORY.md read/write helpers.
 *
 * Hermes memory is stored as a markdown file with either:
 *   (a) `## <key>\n<value>` section blocks, or
 *   (b) `- <key>: <value>` bullet lines.
 *
 * We support both on read; we write new keys as `## <key>` blocks to
 * match the canonical Hermes convention (`hermes-agent/memory_manager.py`).
 */

import { readFile, writeFile, mkdir, stat } from 'node:fs/promises';
import { dirname } from 'node:path';
import { MemoryError } from '@effigy/cai-spec';
import { parseMarkdownSections } from './soul.js';

export async function readMemory(path: string, key: string): Promise<string | null> {
  let raw: string;
  try {
    raw = await readFile(path, 'utf8');
  } catch (err) {
    const code = (err as NodeJS.ErrnoException).code;
    if (code === 'ENOENT') return null;
    throw new MemoryError('memory.get', `Failed to read MEMORY.md at ${path}`, {
      cause: (err as Error).message,
    });
  }

  const needle = key.trim().toLowerCase();
  const sections = parseMarkdownSections(raw);
  if (needle in sections) return sections[needle] ?? null;

  // Fallback: bullet-line KV (`- key: value`)
  for (const line of raw.split('\n')) {
    const m = /^\s*-\s+([^:]+?)\s*:\s*(.*)$/.exec(line);
    if (m && m[1] && m[1].trim().toLowerCase() === needle) {
      return m[2] ?? '';
    }
  }
  return null;
}

export async function writeMemory(path: string, key: string, value: string): Promise<void> {
  await ensureDir(path);
  const needle = key.trim();
  const normalizedNeedle = needle.toLowerCase();

  let existing = '';
  try {
    existing = await readFile(path, 'utf8');
  } catch (err) {
    const code = (err as NodeJS.ErrnoException).code;
    if (code !== 'ENOENT') {
      throw new MemoryError('memory.set', `Failed to read MEMORY.md at ${path}`, {
        cause: (err as Error).message,
      });
    }
  }

  const sections = parseMarkdownSections(existing);
  sections[normalizedNeedle] = value.trim();

  const body = renderSections(sections, needle);

  try {
    await writeFile(path, body, 'utf8');
  } catch (err) {
    throw new MemoryError('memory.set', `Failed to write MEMORY.md at ${path}`, {
      cause: (err as Error).message,
    });
  }
}

export async function listMemoryKeys(path: string): Promise<string[]> {
  let raw: string;
  try {
    raw = await readFile(path, 'utf8');
  } catch (err) {
    const code = (err as NodeJS.ErrnoException).code;
    if (code === 'ENOENT') return [];
    throw new MemoryError('memory.get', `Failed to read MEMORY.md at ${path}`, {
      cause: (err as Error).message,
    });
  }
  const sections = parseMarkdownSections(raw);
  return Object.keys(sections).filter((k) => k !== '__preamble__');
}

export async function memoryExists(path: string): Promise<boolean> {
  try {
    await stat(path);
    return true;
  } catch {
    return false;
  }
}

async function ensureDir(filePath: string): Promise<void> {
  await mkdir(dirname(filePath), { recursive: true });
}

function renderSections(sections: Record<string, string>, preserveKeyCase: string): string {
  const preamble = sections['__preamble__'] ?? '';
  const entries = Object.entries(sections).filter(([k]) => k !== '__preamble__');
  const body = entries
    .map(([k, v]) => {
      // Use the caller's original key casing for the freshly-written key.
      const keyLabel = k === preserveKeyCase.toLowerCase() ? preserveKeyCase : k;
      return `## ${keyLabel}\n${v}\n`;
    })
    .join('\n');
  return preamble ? `${preamble}\n\n${body}` : body;
}
