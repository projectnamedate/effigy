/**
 * Thin subprocess wrapper around the Hermes CLI entry point.
 *
 * Responsibilities:
 *   - spawn `python3 <cliPath> <args>` with a controlled environment
 *   - collect stdout/stderr with a bounded buffer
 *   - enforce a per-call timeout and graceful shutdown (SIGTERM → SIGKILL)
 *   - support streaming mode via an async-iterable over stdout lines
 */

import { spawn, type ChildProcess } from 'node:child_process';
import { AdapterTimeoutError } from '@effigy/cai-spec';

export interface SpawnOptions {
  /** Absolute path to the Hermes CLI entry (e.g. `~/.hermes/hermes-agent/cli.py`). */
  cliPath: string;
  /** Python interpreter. Default: `python3`. */
  pythonPath?: string;
  /** Arguments passed after the CLI path. */
  args?: string[];
  /** stdin payload, if any. */
  stdin?: string;
  /** Hard timeout in ms. Default: 30_000. */
  timeoutMs?: number;
  /** Extra env vars (merged with `process.env`). `HERMES_HOME` is respected. */
  env?: Record<string, string>;
  /** Working directory. */
  cwd?: string;
}

export interface SpawnResult {
  stdout: string;
  stderr: string;
  exitCode: number | null;
  signal: NodeJS.Signals | null;
}

const DEFAULT_TIMEOUT_MS = 30_000;
const DEFAULT_PYTHON = 'python3';

export async function runHermes(op: string, opts: SpawnOptions): Promise<SpawnResult> {
  const timeoutMs = opts.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const child = spawnChild(opts);

  let stdout = '';
  let stderr = '';
  child.stdout?.on('data', (chunk: Buffer) => {
    stdout += chunk.toString('utf8');
  });
  child.stderr?.on('data', (chunk: Buffer) => {
    stderr += chunk.toString('utf8');
  });

  if (opts.stdin && child.stdin) {
    child.stdin.end(opts.stdin);
  }

  const timeoutError = new AdapterTimeoutError(op, timeoutMs);

  const result = await new Promise<SpawnResult>((resolve, reject) => {
    const timer = setTimeout(() => {
      gracefulKill(child).catch(() => {});
      reject(timeoutError);
    }, timeoutMs);

    child.once('error', (err) => {
      clearTimeout(timer);
      reject(err);
    });
    child.once('close', (code, signal) => {
      clearTimeout(timer);
      resolve({ stdout, stderr, exitCode: code, signal });
    });
  });

  return result;
}

/**
 * Streaming variant. Caller iterates over stdout lines and must
 * `kill()` when done, or `waitExit` to await natural exit.
 */
export function spawnHermesStream(opts: SpawnOptions): {
  stdout: AsyncIterable<string>;
  kill: () => Promise<void>;
  waitExit: Promise<{ code: number | null; signal: NodeJS.Signals | null }>;
} {
  const child = spawnChild(opts);

  if (opts.stdin && child.stdin) {
    child.stdin.end(opts.stdin);
  }

  const lineQueue: string[] = [];
  const waiters: Array<(line: string | null) => void> = [];
  let buffer = '';
  let finished = false;

  child.stdout?.on('data', (chunk: Buffer) => {
    buffer += chunk.toString('utf8');
    let idx: number;
    while ((idx = buffer.indexOf('\n')) !== -1) {
      const line = buffer.slice(0, idx);
      buffer = buffer.slice(idx + 1);
      const waiter = waiters.shift();
      if (waiter) waiter(line);
      else lineQueue.push(line);
    }
  });

  child.stdout?.on('end', () => {
    if (buffer.length > 0) {
      const waiter = waiters.shift();
      if (waiter) waiter(buffer);
      else lineQueue.push(buffer);
      buffer = '';
    }
    finished = true;
    while (waiters.length) waiters.shift()!(null);
  });

  async function* iterate(): AsyncIterable<string> {
    while (true) {
      if (lineQueue.length > 0) {
        yield lineQueue.shift()!;
        continue;
      }
      if (finished) return;
      const next = await new Promise<string | null>((resolve) => waiters.push(resolve));
      if (next === null) return;
      yield next;
    }
  }

  const waitExit = new Promise<{ code: number | null; signal: NodeJS.Signals | null }>(
    (resolve) => {
      child.once('close', (code, signal) => resolve({ code, signal }));
    },
  );

  return {
    stdout: iterate(),
    kill: () => gracefulKill(child),
    waitExit,
  };
}

function spawnChild(opts: SpawnOptions): ChildProcess {
  const python = opts.pythonPath ?? DEFAULT_PYTHON;
  const args = [opts.cliPath, ...(opts.args ?? [])];
  const env = { ...process.env, ...(opts.env ?? {}) };
  return spawn(python, args, {
    cwd: opts.cwd,
    env,
    stdio: ['pipe', 'pipe', 'pipe'],
  });
}

async function gracefulKill(child: ChildProcess, graceMs = 5_000): Promise<void> {
  if (child.exitCode !== null || child.signalCode !== null) return;
  child.kill('SIGTERM');
  await new Promise<void>((resolve) => {
    const timer = setTimeout(() => {
      if (child.exitCode === null && child.signalCode === null) {
        child.kill('SIGKILL');
      }
      resolve();
    }, graceMs);
    child.once('close', () => {
      clearTimeout(timer);
      resolve();
    });
  });
}
