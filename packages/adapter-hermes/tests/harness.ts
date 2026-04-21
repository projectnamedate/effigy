/**
 * Shared test harness — scratch fixture per test so writes are isolated.
 */

import { afterEach, beforeEach } from 'vitest';
import { cp, mkdtemp, rm, chmod } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { HermesAdapter, type HermesAdapterOptions } from '../src/index.js';
import type { RuntimeConfig, RuntimeHandle } from '@effigy/cai-spec';

const __dirname = dirname(fileURLToPath(import.meta.url));
export const FIXTURE_ROOT = resolve(__dirname, 'fixtures');
export const FIXTURE_HERMES_HOME = join(FIXTURE_ROOT, 'hermes-home');
export const FIXTURE_MOCK_CLI = join(FIXTURE_ROOT, 'mock-cli.py');

export interface ScratchCtx {
  scratchDir: string;
  hermesHome: string;
  adapter: HermesAdapter;
  handle: RuntimeHandle;
}

export async function useScratch(
  fn: (ctx: ScratchCtx) => Promise<void>,
  overrides: Partial<HermesAdapterOptions> = {},
): Promise<void> {
  const scratchDir = await mkdtemp(join(tmpdir(), 'effigy-test-'));
  const hermesHome = join(scratchDir, 'hermes-home');
  await cp(FIXTURE_HERMES_HOME, hermesHome, { recursive: true });
  // Copy the mock CLI into the scratch (so each test has its own python file).
  const scratchCli = join(scratchDir, 'cli.py');
  await cp(FIXTURE_MOCK_CLI, scratchCli);
  await chmod(scratchCli, 0o755);
  // Ensure the echo skill scripts are executable.
  await chmod(join(hermesHome, 'skills', 'effigy', 'echo', 'scripts', 'main.py'), 0o755);
  await chmod(join(hermesHome, 'skills', 'effigy', 'fail', 'scripts', 'main.py'), 0o755);

  const adapter = new HermesAdapter({
    cliPath: scratchCli,
    hermesHome,
    defaultTimeoutMs: 5_000,
    ...overrides,
  });

  const config: RuntimeConfig = {
    identityPath: join(hermesHome, 'SOUL.md'),
    memoryPath: join(hermesHome, 'memories', 'default', 'MEMORY.md'),
    model: { provider: 'openrouter', model: 'stub/echo' },
  };
  const handle = await adapter.runtime.init(config);

  try {
    await fn({ scratchDir, hermesHome, adapter, handle });
  } finally {
    await rm(scratchDir, { recursive: true, force: true });
  }
}

export function installCleanup(): void {
  const temps: string[] = [];
  beforeEach(() => {
    temps.length = 0;
  });
  afterEach(async () => {
    for (const t of temps) {
      await rm(t, { recursive: true, force: true });
    }
  });
}
