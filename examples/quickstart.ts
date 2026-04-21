/**
 * Quickstart · runs a full init → invoke → stream → memory round-trip
 * against the adapter-hermes test fixture (mock cli, no model call).
 *
 * Usage:
 *   pnpm tsx examples/quickstart.ts
 *
 * This does not hit any external service. It proves the adapter wiring
 * end-to-end and prints the CAI surface in action.
 */

import { HermesAdapter } from '@effigy/adapter-hermes';
import { cp, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const FIXTURE_ROOT = resolve(
  __dirname,
  '..',
  'packages',
  'adapter-hermes',
  'tests',
  'fixtures',
);
const FIXTURE_CLI = join(FIXTURE_ROOT, 'mock-cli.py');
const FIXTURE_HOME = join(FIXTURE_ROOT, 'hermes-home');

async function main(): Promise<void> {
  // Isolate: copy fixture to a tempdir so the demo doesn't mutate the repo.
  const scratch = await mkdtemp(join(tmpdir(), 'effigy-quickstart-'));
  const HERMES_HOME = join(scratch, 'hermes-home');
  const CLI = join(scratch, 'cli.py');
  await cp(FIXTURE_HOME, HERMES_HOME, { recursive: true });
  await cp(FIXTURE_CLI, CLI);

  const adapter = new HermesAdapter({
    cliPath: CLI,
    hermesHome: HERMES_HOME,
    defaultTimeoutMs: 5_000,
  });

  console.log('── runtime.init ──');
  const handle = await adapter.runtime.init({
    identityPath: join(HERMES_HOME, 'SOUL.md'),
    memoryPath: join(HERMES_HOME, 'memories', 'default', 'MEMORY.md'),
    model: { provider: 'openrouter', model: 'stub/echo' },
  });
  console.log(`  handle.id = ${handle.id}`);
  console.log(`  handle.adapter = ${handle.adapter}`);

  console.log('\n── runtime.status ──');
  const status = await adapter.runtime.status(handle);
  console.log(`  model=${status.model} memory=${status.memory}`);

  console.log('\n── agent.invoke ──');
  const response = await adapter.agent.invoke(handle, {
    text: 'quickstart',
    metadata: { traceId: 'qs-001' },
  });
  console.log(`  response.text = "${response.text}"`);
  console.log(`  response.runId = ${response.runId}`);

  console.log('\n── agent.stream ──');
  const chunks: string[] = [];
  for await (const chunk of adapter.agent.stream(handle, { text: 'streaming chunks' })) {
    if (chunk.type === 'text') {
      chunks.push(chunk.content);
      process.stdout.write(`  · ${chunk.content}\n`);
    } else if (chunk.type === 'done') {
      console.log(`  [done] runId=${chunk.response.runId}`);
    }
  }

  console.log('\n── memory.set / memory.get ──');
  await adapter.memory.set(handle, 'quickstart-ran-at', new Date().toISOString());
  const saved = await adapter.memory.get(handle, 'quickstart-ran-at');
  console.log(`  quickstart-ran-at = ${saved}`);

  console.log('\n── runtime.shutdown ──');
  await adapter.runtime.shutdown(handle);
  console.log('  handle invalidated · done.');

  await rm(scratch, { recursive: true, force: true });
}

main().catch((err) => {
  console.error('quickstart failed:', err);
  process.exitCode = 1;
});
