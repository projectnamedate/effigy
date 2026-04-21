/**
 * Zod runtime schemas matching `./types.ts`.
 *
 * Adapters (and their callers) can validate input/output at the adapter
 * boundary. The type assertions at the bottom prove schema ≡ TS type —
 * if they ever drift, TS compile fails.
 */

import { z } from 'zod';
import type {
  AgentChunk,
  AgentResponse,
  ModelConfig,
  Prompt,
  RunResult,
  RunStatus,
  RuntimeConfig,
  RuntimeStatus,
  SkillRef,
  ToolSpec,
  WebhookEvent,
} from './types.js';

export const ModelConfigSchema = z.object({
  provider: z.string().min(1),
  model: z.string().min(1),
  baseUrl: z.string().url().optional(),
});

export const RuntimeConfigSchema = z.object({
  identityPath: z.string().min(1),
  memoryPath: z.string().min(1),
  model: ModelConfigSchema,
  adapter: z.record(z.string(), z.unknown()).optional(),
});

export const RuntimeStatusSchema = z.object({
  model: z.enum(['ok', 'unreachable']),
  memory: z.enum(['ok', 'readonly', 'missing']),
  adapter: z.string().min(1),
  raw: z.record(z.string(), z.unknown()).optional(),
});

export const PromptSchema = z.object({
  text: z.string().min(1),
  metadata: z.record(z.string(), z.unknown()).optional(),
});

export const TokenUsageSchema = z.object({
  input: z.number().int().nonnegative(),
  output: z.number().int().nonnegative(),
});

export const AgentResponseSchema = z.object({
  text: z.string(),
  runId: z.string().optional(),
  usage: TokenUsageSchema.optional(),
  metadata: z.record(z.string(), z.unknown()).optional(),
});

export const AgentChunkSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('text'),
    content: z.string(),
  }),
  z.object({
    type: z.literal('tool_use'),
    tool: z.string().min(1),
    input: z.record(z.string(), z.unknown()),
  }),
  z.object({
    type: z.literal('done'),
    response: AgentResponseSchema,
  }),
]);

export const SkillRefSchema = z.object({
  namespace: z.string().optional(),
  name: z.string().min(1),
});

const RunStatusStateSchema = z.enum(['succeeded', 'failed', 'running', 'cancelled']);

const RunErrorSchema = z.object({
  code: z.string().min(1),
  message: z.string(),
  details: z.record(z.string(), z.unknown()).optional(),
});

export const RunResultSchema = z.object({
  runId: z.string().min(1),
  status: RunStatusStateSchema,
  output: z.record(z.string(), z.unknown()).optional(),
  error: RunErrorSchema.optional(),
});

export const RunStatusSchema = RunResultSchema.extend({
  startedAt: z.string().min(1),
  endedAt: z.string().optional(),
});

const ToolImplementationSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('command'),
    cwd: z.string().optional(),
    command: z.string().min(1),
    args: z.array(z.string()).optional(),
  }),
  z.object({
    type: z.literal('mcp'),
    server: z.string().min(1),
    tool: z.string().min(1),
  }),
]);

export const ToolSpecSchema = z.object({
  name: z.string().min(1),
  description: z.string().min(1),
  inputSchema: z.record(z.string(), z.unknown()),
  implementation: ToolImplementationSchema,
});

export const WebhookEventSchema = z.object({
  type: z.string().min(1),
  payload: z.record(z.string(), z.unknown()),
  timestamp: z.string().optional(),
  source: z.string().optional(),
});

// ───────── Type-level conformance assertions ─────────
// If a Zod schema ever stops being structurally assignable to its TS
// counterpart, TSC fails at build. Uses bidirectional assignability
// rather than strict equality so that minor index-signature or
// partial-record nuances from Zod inference don't cause false drift.

type MutuallyAssignable<A, B> = [A] extends [B] ? ([B] extends [A] ? true : false) : false;

type _ModelConfigOk = MutuallyAssignable<ModelConfig, z.infer<typeof ModelConfigSchema>>;
type _RuntimeConfigOk = MutuallyAssignable<RuntimeConfig, z.infer<typeof RuntimeConfigSchema>>;
type _RuntimeStatusOk = MutuallyAssignable<RuntimeStatus, z.infer<typeof RuntimeStatusSchema>>;
type _PromptOk = MutuallyAssignable<Prompt, z.infer<typeof PromptSchema>>;
type _AgentResponseOk = MutuallyAssignable<AgentResponse, z.infer<typeof AgentResponseSchema>>;
type _AgentChunkOk = MutuallyAssignable<AgentChunk, z.infer<typeof AgentChunkSchema>>;
type _SkillRefOk = MutuallyAssignable<SkillRef, z.infer<typeof SkillRefSchema>>;
type _RunResultOk = MutuallyAssignable<RunResult, z.infer<typeof RunResultSchema>>;
type _RunStatusOk = MutuallyAssignable<RunStatus, z.infer<typeof RunStatusSchema>>;
type _ToolSpecOk = MutuallyAssignable<ToolSpec, z.infer<typeof ToolSpecSchema>>;
type _WebhookEventOk = MutuallyAssignable<WebhookEvent, z.infer<typeof WebhookEventSchema>>;

// Reference each to force the compiler to evaluate them.
// They're intentionally `true` — a false would be a compile error by design.
const _specConformance: readonly true[] = [
  true as _ModelConfigOk,
  true as _RuntimeConfigOk,
  true as _RuntimeStatusOk,
  true as _PromptOk,
  true as _AgentResponseOk,
  true as _AgentChunkOk,
  true as _SkillRefOk,
  true as _RunResultOk,
  true as _RunStatusOk,
  true as _ToolSpecOk,
  true as _WebhookEventOk,
] as const;
void _specConformance;
