# @effigy/adapter-hermes

Hermes runtime adapter for [`@effigy/cai-spec`](../cai-spec).

## Install

```bash
pnpm add @effigy/adapter-hermes @effigy/cai-spec
```

## Usage

```ts
import { HermesAdapter } from '@effigy/adapter-hermes';

const adapter = new HermesAdapter({
  cliPath: '/path/to/hermes-agent/cli.py',
  hermesHome: process.env.HERMES_HOME,
});

const handle = await adapter.runtime.init({
  identityPath: `${process.env.HERMES_HOME}/SOUL.md`,
  memoryPath: `${process.env.HERMES_HOME}/memories/default/MEMORY.md`,
  model: { provider: 'openrouter', model: 'x-ai/grok-4.1-fast' },
});

const response = await adapter.agent.invoke(handle, { text: 'hello' });
console.log(response.text);

await adapter.runtime.shutdown(handle);
```

## What it maps

Each CAI op is backed by a Hermes-native call:

| CAI op | Implementation |
|---|---|
| `runtime.*` | CLI subprocess lifecycle + SOUL.md load + memory path validation |
| `agent.invoke` | `cli.py -q` subprocess |
| `agent.stream` | streamed stdout lines from `cli.py --stream` |
| `agent.run` | subprocess exec of `scripts/main.py` inside the skill dir |
| `run.status` | scan `*.jsonl` run logs for a matching `runId` |
| `memory.*` | read/write `MEMORY.md` sections |
| `tool.register` | generate `SKILL.md` + entry shim under `skills/<cat>/<name>/` |
| `webhook.emit` | MVP no-op (Hermes has no native webhook layer) |

## Requirements

- Node.js ≥ 20
- A local Hermes install or fixture (`HERMES_HOME` pointing at `.hermes/` root)
- `python3` on PATH (or supply `pythonPath` in options)

## License

Apache-2.0
