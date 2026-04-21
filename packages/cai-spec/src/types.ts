/**
 * Common Agent Interface (CAI) — runtime-neutral type surface.
 *
 * Consumers implement `CaiAdapter` for each runtime they want to bridge
 * (e.g. `@effigy/adapter-hermes` implements it for Hermes).
 *
 * The 11 operations are grouped under five namespaces: runtime, agent,
 * run, memory, tool, webhook.
 *
 * Types here are not marked `readonly` on their properties so that Zod's
 * `z.infer<>` stays structurally identical. Adapters are expected to
 * treat payloads as immutable by convention.
 */

/**
 * Opaque, adapter-specific runtime handle returned by `runtime.init`.
 * Consumers pass this back to every subsequent op; treat it as a black box.
 * Use `raw()` only when you explicitly need framework-specific primitives.
 */
export interface RuntimeHandle {
  readonly id: string;
  readonly adapter: string;
  /**
   * Escape hatch. Returns adapter-specific internals.
   * Returns `unknown` by design — consumers must narrow it at the adapter boundary.
   */
  raw(): unknown;
}

export interface ModelConfig {
  provider: string;
  model: string;
  baseUrl?: string;
}

/** Configuration passed to `runtime.init`. Extensible per-adapter via `adapter`. */
export interface RuntimeConfig {
  /** Filesystem path or URI identifying the agent identity/persona doc. */
  identityPath: string;
  /** Filesystem path or URI to the agent's memory store. */
  memoryPath: string;
  /** Model routing. Providers supported are adapter-defined. */
  model: ModelConfig;
  /** Arbitrary adapter-specific options. Each adapter documents its own shape. */
  adapter?: Record<string, unknown>;
}

export interface RuntimeStatus {
  model: 'ok' | 'unreachable';
  memory: 'ok' | 'readonly' | 'missing';
  adapter: string;
  /** Adapter-specific diagnostics; unstable across versions. */
  raw?: Record<string, unknown>;
}

export interface Prompt {
  text: string;
  /** Free-form channel tag, trace id, user id, etc. Adapter-advisory. */
  metadata?: Record<string, unknown>;
}

export interface TokenUsage {
  input: number;
  output: number;
}

export interface AgentResponse {
  text: string;
  runId?: string;
  usage?: TokenUsage;
  metadata?: Record<string, unknown>;
}

/** Streamed chunks yielded by `agent.stream`. */
export type AgentChunk =
  | { type: 'text'; content: string }
  | { type: 'tool_use'; tool: string; input: Record<string, unknown> }
  | { type: 'done'; response: AgentResponse };

/** Reference to a registered tool/skill. `namespace/name` or just `name` for unscoped. */
export interface SkillRef {
  namespace?: string;
  name: string;
}

export type RunStatusState = 'succeeded' | 'failed' | 'running' | 'cancelled';

export interface RunError {
  code: string;
  message: string;
  details?: Record<string, unknown>;
}

export interface RunResult {
  runId: string;
  status: RunStatusState;
  output?: Record<string, unknown>;
  error?: RunError;
}

export interface RunStatus extends RunResult {
  startedAt: string;
  endedAt?: string;
}

export type ToolImplementation =
  | { type: 'command'; cwd?: string; command: string; args?: string[] }
  | { type: 'mcp'; server: string; tool: string };

/** Shape of a tool registered via `tool.register`. */
export interface ToolSpec {
  name: string;
  /** One-line human summary; used by the runtime when presenting tools to the model. */
  description: string;
  /** JSON-Schema-compatible input schema. Adapter-translated to its native shape. */
  inputSchema: Record<string, unknown>;
  /** How the tool is invoked. */
  implementation: ToolImplementation;
}

export interface WebhookEvent {
  type: string;
  payload: Record<string, unknown>;
  timestamp?: string;
  source?: string;
}

/**
 * The full 11-op interface. Adapters implement this; consumers depend on it.
 */
export interface CaiAdapter {
  runtime: {
    init(config: RuntimeConfig): Promise<RuntimeHandle>;
    shutdown(handle: RuntimeHandle): Promise<void>;
    status(handle: RuntimeHandle): Promise<RuntimeStatus>;
  };
  agent: {
    invoke(handle: RuntimeHandle, prompt: Prompt): Promise<AgentResponse>;
    stream(handle: RuntimeHandle, prompt: Prompt): AsyncIterable<AgentChunk>;
    run(handle: RuntimeHandle, skill: SkillRef, args: Record<string, unknown>): Promise<RunResult>;
  };
  run: {
    status(handle: RuntimeHandle, runId: string): Promise<RunStatus>;
  };
  memory: {
    get(handle: RuntimeHandle, key: string): Promise<string | null>;
    set(handle: RuntimeHandle, key: string, value: string): Promise<void>;
  };
  tool: {
    register(handle: RuntimeHandle, tool: ToolSpec): Promise<void>;
  };
  webhook: {
    emit(handle: RuntimeHandle, event: WebhookEvent): Promise<void>;
  };
}
