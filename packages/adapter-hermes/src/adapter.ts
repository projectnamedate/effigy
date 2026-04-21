/**
 * HermesAdapter — concrete implementation of `@effigy/cai-spec` CaiAdapter.
 *
 * Strategy: stateless per-op subprocess invocation. `runtime.init`
 * validates paths and returns a handle carrying the resolved Hermes
 * home + identity + memory paths. Subsequent ops spawn a fresh
 * `cli.py` (or skill script) each time. This matches how Hermes
 * `-q` mode actually runs and keeps the adapter reasoning simple.
 *
 * A persistent-subprocess variant can be layered in a future version
 * without changing the CAI surface.
 */

import { randomUUID } from 'node:crypto';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { stat } from 'node:fs/promises';
import {
  AdapterUnsupportedError,
  type AgentChunk,
  type AgentResponse,
  type CaiAdapter,
  InitError,
  InvalidHandleError,
  InvalidInputError,
  InvokeError,
  type Prompt,
  type RunResult,
  type RunStatus,
  RunNotFoundError,
  type RuntimeConfig,
  type RuntimeHandle,
  type RuntimeStatus,
  RuntimeConfigSchema,
  type SkillRef,
  StreamError,
  type ToolSpec,
  type WebhookEvent,
} from '@effigy/cai-spec';
import { runHermes, spawnHermesStream } from './hermes-cli.js';
import { loadSoul } from './soul.js';
import { readMemory, writeMemory, memoryExists } from './memory.js';
import { scanSkills, registerSkill } from './skills.js';
import { findRun, toRunStatus } from './jsonl-log.js';

export interface HermesAdapterOptions {
  /** Absolute path to `hermes-agent/cli.py`. Required. */
  cliPath: string;
  /** HERMES_HOME (the `.hermes/` dir). Defaults to `~/.hermes`. */
  hermesHome?: string;
  /** Python interpreter. Default: `python3`. */
  pythonPath?: string;
  /** Default per-op timeout in ms. Default: 30_000. */
  defaultTimeoutMs?: number;
}

interface HermesRuntimeHandleData {
  readonly id: string;
  readonly hermesHome: string;
  readonly identityPath: string;
  readonly memoryPath: string;
  readonly options: Required<Pick<HermesAdapterOptions, 'cliPath' | 'pythonPath' | 'hermesHome' | 'defaultTimeoutMs'>>;
  readonly valid: { current: boolean };
}

function makeHandle(data: HermesRuntimeHandleData): RuntimeHandle {
  return {
    id: data.id,
    adapter: 'hermes',
    raw() {
      return data;
    },
  };
}

function unwrap(handle: RuntimeHandle, op: string): HermesRuntimeHandleData {
  const data = handle.raw();
  if (!data || typeof data !== 'object' || !('hermesHome' in data) || !('valid' in data)) {
    throw new InvalidHandleError(op, { adapter: handle.adapter });
  }
  const h = data as HermesRuntimeHandleData;
  if (!h.valid.current) {
    throw new InvalidHandleError(op, { reason: 'handle was shut down' });
  }
  return h;
}

export class HermesAdapter implements CaiAdapter {
  readonly options: Required<Pick<HermesAdapterOptions, 'cliPath' | 'pythonPath' | 'hermesHome' | 'defaultTimeoutMs'>>;

  constructor(options: HermesAdapterOptions) {
    this.options = {
      cliPath: options.cliPath,
      pythonPath: options.pythonPath ?? 'python3',
      hermesHome: options.hermesHome ?? join(homedir(), '.hermes'),
      defaultTimeoutMs: options.defaultTimeoutMs ?? 30_000,
    };
  }

  runtime = {
    init: async (config: RuntimeConfig): Promise<RuntimeHandle> => {
      const parsed = RuntimeConfigSchema.safeParse(config);
      if (!parsed.success) {
        throw new InvalidInputError('runtime.init', `Invalid RuntimeConfig: ${parsed.error.message}`, {
          issues: parsed.error.issues,
        });
      }

      const hermesHome =
        typeof parsed.data.adapter?.['hermesHome'] === 'string'
          ? parsed.data.adapter['hermesHome']
          : this.options.hermesHome;

      try {
        // Validate identity is readable; fail fast if misconfigured.
        await loadSoul(parsed.data.identityPath);
      } catch (err) {
        throw new InitError(`Failed to load identity at ${parsed.data.identityPath}`, {
          cause: (err as Error).message,
        });
      }

      const data: HermesRuntimeHandleData = {
        id: randomUUID(),
        hermesHome,
        identityPath: parsed.data.identityPath,
        memoryPath: parsed.data.memoryPath,
        options: this.options,
        valid: { current: true },
      };

      return makeHandle(data);
    },

    shutdown: async (handle: RuntimeHandle): Promise<void> => {
      const h = unwrap(handle, 'runtime.shutdown');
      h.valid.current = false;
    },

    status: async (handle: RuntimeHandle): Promise<RuntimeStatus> => {
      const h = unwrap(handle, 'runtime.status');
      const memState: RuntimeStatus['memory'] = (await memoryExists(h.memoryPath))
        ? 'ok'
        : 'missing';
      // Model state is an educated guess: if OPENROUTER_API_KEY (or
      // equivalent) is present, treat as ok. A real health ping can
      // live here later without breaking the contract.
      const modelOk = Boolean(process.env['OPENROUTER_API_KEY'] ?? process.env['OPENAI_API_KEY']);
      return {
        model: modelOk ? 'ok' : 'unreachable',
        memory: memState,
        adapter: 'hermes',
      };
    },
  };

  agent = {
    invoke: async (handle: RuntimeHandle, prompt: Prompt): Promise<AgentResponse> => {
      const h = unwrap(handle, 'agent.invoke');
      if (!prompt.text || typeof prompt.text !== 'string') {
        throw new InvalidInputError('agent.invoke', 'Prompt.text must be a non-empty string');
      }

      const result = await runHermes('agent.invoke', {
        cliPath: h.options.cliPath,
        pythonPath: h.options.pythonPath,
        args: ['-q', prompt.text],
        env: { HERMES_HOME: h.hermesHome },
        timeoutMs: h.options.defaultTimeoutMs,
      });

      if (result.exitCode !== 0) {
        throw new InvokeError(`cli.py exited with code ${result.exitCode}`, {
          stderr: result.stderr.slice(-2_000),
          signal: result.signal,
        });
      }

      const text = result.stdout.trim();
      const runId = randomUUID();
      return {
        text,
        runId,
        metadata: prompt.metadata ? { ...prompt.metadata } : undefined,
      };
    },

    stream: (handle: RuntimeHandle, prompt: Prompt): AsyncIterable<AgentChunk> => {
      const h = unwrap(handle, 'agent.stream');
      if (!prompt.text || typeof prompt.text !== 'string') {
        throw new InvalidInputError('agent.stream', 'Prompt.text must be a non-empty string');
      }

      const runId = randomUUID();
      const { stdout, waitExit } = spawnHermesStream({
        cliPath: h.options.cliPath,
        pythonPath: h.options.pythonPath,
        args: ['--stream', '-q', prompt.text],
        env: { HERMES_HOME: h.hermesHome },
        timeoutMs: h.options.defaultTimeoutMs,
      });

      async function* iterate(): AsyncIterable<AgentChunk> {
        const chunks: string[] = [];
        try {
          for await (const line of stdout) {
            if (!line) continue;
            chunks.push(line);
            yield { type: 'text', content: line };
          }
        } catch (err) {
          throw new StreamError(`Stream failed: ${(err as Error).message}`);
        }
        const exit = await waitExit;
        if (exit.code !== 0) {
          throw new StreamError(`cli.py exited with code ${exit.code}`, { signal: exit.signal });
        }
        yield {
          type: 'done',
          response: {
            text: chunks.join('\n'),
            runId,
          },
        };
      }

      return iterate();
    },

    run: async (
      handle: RuntimeHandle,
      skill: SkillRef,
      args: Record<string, unknown>,
    ): Promise<RunResult> => {
      const h = unwrap(handle, 'agent.run');
      const namespace = skill.namespace ?? 'effigy';
      const skillDir = join(h.hermesHome, 'skills', namespace, skill.name);
      const entry = join(skillDir, 'scripts', 'main.py');

      try {
        const s = await stat(entry);
        if (!s.isFile()) {
          throw new Error('not a file');
        }
      } catch {
        throw new InvokeError(`Skill entry not found at ${entry}`, {
          skill: `${namespace}/${skill.name}`,
        });
      }

      const cliArgs = toCliArgs(args);
      const runId = randomUUID();
      const startedAt = new Date().toISOString();

      const result = await runHermes('agent.run', {
        cliPath: entry,
        pythonPath: h.options.pythonPath,
        args: cliArgs,
        env: { HERMES_HOME: h.hermesHome },
        timeoutMs: h.options.defaultTimeoutMs,
      });

      if (result.exitCode !== 0) {
        return {
          runId,
          status: 'failed',
          error: {
            code: 'SKILL_EXIT_NONZERO',
            message: `Exit code ${result.exitCode}`,
            details: { stderr: result.stderr.slice(-2_000), startedAt },
          },
        };
      }

      let output: Record<string, unknown> | undefined;
      const trimmed = result.stdout.trim();
      if (trimmed) {
        try {
          const parsed: unknown = JSON.parse(trimmed);
          if (parsed && typeof parsed === 'object') {
            output = parsed as Record<string, unknown>;
          } else {
            output = { stdout: trimmed };
          }
        } catch {
          output = { stdout: trimmed };
        }
      }

      return {
        runId,
        status: 'succeeded',
        ...(output !== undefined ? { output } : {}),
      };
    },
  };

  run = {
    status: async (handle: RuntimeHandle, runId: string): Promise<RunStatus> => {
      const h = unwrap(handle, 'run.status');
      const entry = await findRun(h.hermesHome, runId);
      if (!entry) throw new RunNotFoundError(runId, { hermesHome: h.hermesHome });
      return toRunStatus(entry);
    },
  };

  memory = {
    get: async (handle: RuntimeHandle, key: string): Promise<string | null> => {
      const h = unwrap(handle, 'memory.get');
      if (!key) throw new InvalidInputError('memory.get', 'key must be non-empty');
      return readMemory(h.memoryPath, key);
    },
    set: async (handle: RuntimeHandle, key: string, value: string): Promise<void> => {
      const h = unwrap(handle, 'memory.set');
      if (!key) throw new InvalidInputError('memory.set', 'key must be non-empty');
      return writeMemory(h.memoryPath, key, value);
    },
  };

  tool = {
    register: async (handle: RuntimeHandle, tool: ToolSpec): Promise<void> => {
      const h = unwrap(handle, 'tool.register');
      await registerSkill(h.hermesHome, tool);
    },
  };

  webhook = {
    emit: async (handle: RuntimeHandle, event: WebhookEvent): Promise<void> => {
      unwrap(handle, 'webhook.emit');
      // Intentional MVP no-op. Hermes has no native webhook layer;
      // external event routing is handled by the loop engine (Module 2).
      console.warn(
        `[@effigy/adapter-hermes] webhook.emit is a MVP no-op (event.type=${event.type}).`,
      );
    },
  };

  /** Expose skill discovery for test/introspection. */
  async listSkills(handle: RuntimeHandle) {
    const h = unwrap(handle, 'listSkills');
    return scanSkills(h.hermesHome);
  }

  /** Private assertion helper — keeps the unsupported-error class alive for future use. */
  protected _unsupported(op: string, reason: string): never {
    throw new AdapterUnsupportedError(op, reason);
  }
}

/**
 * Convert a flat record of args into CLI argv. `{ text: "hi", dry: true, count: 3 }`
 * becomes `["--text", "hi", "--dry", "--count", "3"]`. Nested values are
 * JSON-encoded. `false` booleans are omitted.
 */
function toCliArgs(args: Record<string, unknown>): string[] {
  const out: string[] = [];
  for (const [key, value] of Object.entries(args)) {
    if (value === undefined || value === null) continue;
    if (value === false) continue;
    if (value === true) {
      out.push(`--${key}`);
      continue;
    }
    if (typeof value === 'string' || typeof value === 'number') {
      out.push(`--${key}`, String(value));
      continue;
    }
    out.push(`--${key}`, JSON.stringify(value));
  }
  return out;
}
