import { describe, expect, it } from 'vitest';
import { useScratch } from '../harness.js';
import { InvalidInputError, StreamError } from '@effigy/cai-spec';

describe('agent.stream', () => {
  it('happy · yields text chunks then done', async () => {
    await useScratch(async ({ adapter, handle }) => {
      const chunks: unknown[] = [];
      for await (const chunk of adapter.agent.stream(handle, { text: 'streaming' })) {
        chunks.push(chunk);
      }
      expect(chunks.length).toBeGreaterThan(1);
      const last = chunks.at(-1) as { type: string };
      expect(last.type).toBe('done');
    });
  });

  it('edge · all chunks before done are type=text', async () => {
    await useScratch(async ({ adapter, handle }) => {
      let sawDone = false;
      for await (const chunk of adapter.agent.stream(handle, { text: 'flag' })) {
        if (chunk.type === 'done') sawDone = true;
        else expect(chunk.type).toBe('text');
      }
      expect(sawDone).toBe(true);
    });
  });

  it('error · rejects empty prompt', async () => {
    await useScratch(async ({ adapter, handle }) => {
      expect(() => adapter.agent.stream(handle, { text: '' })).toThrow(InvalidInputError);
    });
  });

  it('error · StreamError class round-trips', () => {
    const err = new StreamError('test');
    expect(err.code).toBe('STREAM_FAILED');
    expect(err.op).toBe('agent.stream');
  });
});
