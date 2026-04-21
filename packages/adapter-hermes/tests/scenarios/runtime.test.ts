import { describe, expect, it } from 'vitest';
import { FIXTURE_MOCK_CLI, FIXTURE_HERMES_HOME, useScratch } from '../harness.js';
import { HermesAdapter } from '../../src/index.js';
import { InitError, InvalidHandleError, InvalidInputError } from '@effigy/cai-spec';
import { join } from 'node:path';

describe('runtime.init', () => {
  it('happy · returns a handle with adapter=hermes', async () => {
    await useScratch(async ({ handle }) => {
      expect(handle.adapter).toBe('hermes');
      expect(handle.id).toMatch(/^[0-9a-f-]{36}$/);
    });
  });

  it('error · rejects invalid config (missing paths)', async () => {
    const adapter = new HermesAdapter({
      cliPath: FIXTURE_MOCK_CLI,
      hermesHome: FIXTURE_HERMES_HOME,
    });
    await expect(
      adapter.runtime.init({
        identityPath: '',
        memoryPath: '',
        model: { provider: 'x', model: 'y' },
      }),
    ).rejects.toBeInstanceOf(InvalidInputError);
  });

  it('error · missing SOUL.md throws InitError', async () => {
    const adapter = new HermesAdapter({
      cliPath: FIXTURE_MOCK_CLI,
      hermesHome: FIXTURE_HERMES_HOME,
    });
    await expect(
      adapter.runtime.init({
        identityPath: join(FIXTURE_HERMES_HOME, 'NOT_THERE.md'),
        memoryPath: join(FIXTURE_HERMES_HOME, 'memories', 'default', 'MEMORY.md'),
        model: { provider: 'openrouter', model: 'stub' },
      }),
    ).rejects.toBeInstanceOf(InitError);
  });
});

describe('runtime.shutdown', () => {
  it('happy · marks handle invalid', async () => {
    await useScratch(async ({ adapter, handle }) => {
      await adapter.runtime.shutdown(handle);
      await expect(adapter.memory.get(handle, 'anything')).rejects.toBeInstanceOf(InvalidHandleError);
    });
  });

  it('idempotent · double shutdown is safe-ish (first is fine)', async () => {
    await useScratch(async ({ adapter, handle }) => {
      await adapter.runtime.shutdown(handle);
      // Second shutdown throws since handle is invalid — expected.
      await expect(adapter.runtime.shutdown(handle)).rejects.toBeInstanceOf(InvalidHandleError);
    });
  });
});

describe('runtime.status', () => {
  it('happy · reports memory=ok when fixture has MEMORY.md', async () => {
    await useScratch(async ({ adapter, handle }) => {
      const status = await adapter.runtime.status(handle);
      expect(status.adapter).toBe('hermes');
      expect(status.memory).toBe('ok');
    });
  });

  it('degraded · memory=missing when path doesn\'t exist', async () => {
    await useScratch(async ({ adapter, hermesHome }) => {
      const handle = await adapter.runtime.init({
        identityPath: join(hermesHome, 'SOUL.md'),
        memoryPath: join(hermesHome, 'memories', 'nonexistent', 'MEMORY.md'),
        model: { provider: 'openrouter', model: 'stub' },
      });
      const status = await adapter.runtime.status(handle);
      expect(status.memory).toBe('missing');
    });
  });
});
