/**
 * Read the JSONL run logs scattered around the Hermes home directory.
 *
 * Hermes skills write newline-delimited JSON lines (per the `kira-post.jsonl`
 * pattern). We search for a matching `runId` across log files for
 * `run.status`.
 */

import { readdir, readFile, stat } from 'node:fs/promises';
import { join } from 'node:path';
import type { RunStatus } from '@effigy/cai-spec';

export interface RunLogEntry {
  runId: string;
  status: 'succeeded' | 'failed' | 'running' | 'cancelled';
  startedAt: string;
  endedAt?: string;
  output?: Record<string, unknown>;
  error?: { code: string; message: string; details?: Record<string, unknown> };
  raw: Record<string, unknown>;
}

/** Find a run by id. Returns null if not present in any log. */
export async function findRun(hermesHome: string, runId: string): Promise<RunLogEntry | null> {
  const logs = await listLogFiles(hermesHome);
  for (const path of logs) {
    const entry = await scanForRun(path, runId);
    if (entry) return entry;
  }
  return null;
}

export function toRunStatus(entry: RunLogEntry): RunStatus {
  const status: RunStatus = {
    runId: entry.runId,
    status: entry.status,
    startedAt: entry.startedAt,
  };
  if (entry.endedAt !== undefined) status.endedAt = entry.endedAt;
  if (entry.output !== undefined) status.output = entry.output;
  if (entry.error !== undefined) status.error = entry.error;
  return status;
}

async function listLogFiles(hermesHome: string): Promise<string[]> {
  const out: string[] = [];
  try {
    const entries = await readdir(hermesHome);
    for (const e of entries) {
      if (e.endsWith('.jsonl')) {
        out.push(join(hermesHome, e));
      }
    }
  } catch {
    return out;
  }
  return out;
}

async function scanForRun(path: string, runId: string): Promise<RunLogEntry | null> {
  try {
    const s = await stat(path);
    if (!s.isFile()) return null;
  } catch {
    return null;
  }

  const raw = await readFile(path, 'utf8');
  const lines = raw.split('\n');
  for (const line of lines) {
    if (!line.trim()) continue;
    try {
      const obj = JSON.parse(line) as Record<string, unknown>;
      if (obj['run_id'] === runId || obj['runId'] === runId || obj['id'] === runId) {
        return toEntry(obj);
      }
    } catch {
      // Skip unparseable lines — Hermes occasionally writes plain-text debug.
    }
  }
  return null;
}

function toEntry(obj: Record<string, unknown>): RunLogEntry {
  const runId = String(obj['run_id'] ?? obj['runId'] ?? obj['id'] ?? '');
  const statusRaw = String(obj['status'] ?? 'succeeded').toLowerCase();
  const status: RunLogEntry['status'] =
    statusRaw === 'failed' || statusRaw === 'running' || statusRaw === 'cancelled'
      ? statusRaw
      : 'succeeded';
  const startedAt = String(
    obj['started_at'] ?? obj['startedAt'] ?? obj['timestamp'] ?? new Date(0).toISOString(),
  );
  const endedAt = obj['ended_at'] ?? obj['endedAt'];
  const output = obj['output'];
  const error = obj['error'];

  const entry: RunLogEntry = {
    runId,
    status,
    startedAt,
    raw: obj,
  };
  if (typeof endedAt === 'string') entry.endedAt = endedAt;
  if (output && typeof output === 'object') entry.output = output as Record<string, unknown>;
  if (error && typeof error === 'object') entry.error = error as RunLogEntry['error'];
  return entry;
}
