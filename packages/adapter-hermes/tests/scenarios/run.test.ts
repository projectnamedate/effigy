import { describe, expect, it } from 'vitest';
import { useScratch } from '../harness.js';
import { InvokeError } from '@effigy/cai-spec';

describe('agent.run', () => {
  it('happy · invokes echo skill and parses JSON output', async () => {
    await useScratch(async ({ adapter, handle }) => {
      const result = await adapter.agent.run(
        handle,
        { namespace: 'effigy', name: 'echo' },
        { text: 'hi', approved: true },
      );
      expect(result.status).toBe('succeeded');
      expect(result.output).toBeDefined();
      const args = (result.output as { args: Record<string, unknown> }).args;
      expect(args['text']).toBe('hi');
      expect(args['approved']).toBe(true);
    });
  });

  it('edge · skill that fails returns RunResult with status=failed', async () => {
    await useScratch(async ({ adapter, handle }) => {
      const result = await adapter.agent.run(
        handle,
        { namespace: 'effigy', name: 'fail' },
        {},
      );
      expect(result.status).toBe('failed');
      expect(result.error?.code).toBe('SKILL_EXIT_NONZERO');
    });
  });

  it('error · missing skill throws InvokeError', async () => {
    await useScratch(async ({ adapter, handle }) => {
      await expect(
        adapter.agent.run(handle, { namespace: 'effigy', name: 'nope' }, {}),
      ).rejects.toBeInstanceOf(InvokeError);
    });
  });
});
