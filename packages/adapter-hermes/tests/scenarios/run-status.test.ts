import { describe, expect, it } from 'vitest';
import { useScratch } from '../harness.js';
import { RunNotFoundError } from '@effigy/cai-spec';

describe('run.status', () => {
  it('happy · finds a succeeded run in the jsonl log', async () => {
    await useScratch(async ({ adapter, handle }) => {
      const status = await adapter.run.status(handle, 'run-0001');
      expect(status.status).toBe('succeeded');
      expect(status.runId).toBe('run-0001');
      expect(status.output).toEqual({ post_id: 'abc' });
    });
  });

  it('error · unknown runId throws RunNotFoundError', async () => {
    await useScratch(async ({ adapter, handle }) => {
      await expect(adapter.run.status(handle, 'never-existed')).rejects.toBeInstanceOf(
        RunNotFoundError,
      );
    });
  });
});
