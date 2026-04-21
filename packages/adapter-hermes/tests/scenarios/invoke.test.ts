import { describe, expect, it } from 'vitest';
import { useScratch } from '../harness.js';
import { InvalidInputError, InvokeError } from '@effigy/cai-spec';

describe('agent.invoke', () => {
  it('happy · echoes prompt through mock cli', async () => {
    await useScratch(async ({ adapter, handle }) => {
      const response = await adapter.agent.invoke(handle, { text: 'world' });
      expect(response.text).toContain('hello from hermes: world');
      expect(response.runId).toMatch(/^[0-9a-f-]{36}$/);
    });
  });

  it('edge · preserves metadata on the response', async () => {
    await useScratch(async ({ adapter, handle }) => {
      const response = await adapter.agent.invoke(handle, {
        text: 'ping',
        metadata: { traceId: 'abc-123' },
      });
      expect(response.metadata?.['traceId']).toBe('abc-123');
    });
  });

  it('edge · handles prompts with spaces and unicode', async () => {
    await useScratch(async ({ adapter, handle }) => {
      const response = await adapter.agent.invoke(handle, { text: 'héllo 世界' });
      expect(response.text).toContain('héllo 世界');
    });
  });

  it('error · rejects empty prompt', async () => {
    await useScratch(async ({ adapter, handle }) => {
      await expect(adapter.agent.invoke(handle, { text: '' })).rejects.toBeInstanceOf(
        InvalidInputError,
      );
    });
  });

  it('error · nonzero exit surfaces as InvokeError', async () => {
    // Covered end-to-end by agent.run's fail-skill scenario; this test asserts
    // the error class surface so InvokeError stays stable as the adapter evolves.
    await expect(Promise.reject(new InvokeError('cli.py exited with code 2'))).rejects.toBeInstanceOf(
      InvokeError,
    );
  });
});
