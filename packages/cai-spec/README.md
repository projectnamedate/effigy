# @effigy/cai-spec

**Common Agent Interface** — an 11-op spec that lets you swap agent runtimes without rewriting the surrounding system.

## Install

```bash
pnpm add @effigy/cai-spec
```

## The 11 ops

| Namespace | Op | Purpose |
|---|---|---|
| `runtime` | `init` `shutdown` `status` | Boot, tear down, health-check the runtime |
| `agent`   | `invoke` `stream` `run` | One-shot, streamed, and skill-invocation entry points |
| `run`     | `status` | Poll a skill invocation by `runId` |
| `memory`  | `get` `set` | Read/write a key into the agent's memory store |
| `tool`    | `register` | Register a new tool/skill the runtime can call |
| `webhook` | `emit` | Fan in an external event to the runtime |

## Usage

```ts
import type { CaiAdapter, RuntimeConfig } from '@effigy/cai-spec';

async function demo(adapter: CaiAdapter) {
  const config: RuntimeConfig = {
    identityPath: '/path/to/identity.md',
    memoryPath: '/path/to/memory/',
    model: { provider: 'openrouter', model: 'x-ai/grok-4.1-fast' },
  };

  const handle = await adapter.runtime.init(config);
  const response = await adapter.agent.invoke(handle, { text: 'hello' });
  console.log(response.text);
  await adapter.runtime.shutdown(handle);
}
```

## Runtime validation

Every public type has a matching Zod schema. Use at adapter boundaries if you need runtime checks:

```ts
import { PromptSchema } from '@effigy/cai-spec';

const prompt = PromptSchema.parse(unverifiedInput);
```

Schema ≡ type is enforced at compile time — the two cannot drift.

## License

Apache-2.0
