import { describe, expect, it, vi } from 'vitest';
import { useScratch } from '../harness.js';
import { InvalidHandleError } from '@effigy/cai-spec';

describe('webhook.emit', () => {
  it('mvp · is a no-op that warns but resolves', async () => {
    await useScratch(async ({ adapter, handle }) => {
      const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
      await adapter.webhook.emit(handle, {
        type: 'test.event',
        payload: { hello: 'world' },
      });
      expect(warnSpy).toHaveBeenCalledTimes(1);
      expect(warnSpy.mock.calls[0]?.[0]).toContain('webhook.emit');
      warnSpy.mockRestore();
    });
  });

  it('error · still validates handle', async () => {
    await useScratch(async ({ adapter, handle }) => {
      await adapter.runtime.shutdown(handle);
      await expect(
        adapter.webhook.emit(handle, { type: 't', payload: {} }),
      ).rejects.toBeInstanceOf(InvalidHandleError);
    });
  });
});
