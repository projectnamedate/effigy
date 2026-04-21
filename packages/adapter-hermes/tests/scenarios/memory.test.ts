import { describe, expect, it } from 'vitest';
import { useScratch } from '../harness.js';
import { InvalidInputError } from '@effigy/cai-spec';

describe('memory.get', () => {
  it('happy · reads existing key from MEMORY.md', async () => {
    await useScratch(async ({ adapter, handle }) => {
      const value = await adapter.memory.get(handle, 'brand-name');
      expect(value).toBe('effigy');
    });
  });

  it('edge · missing key returns null', async () => {
    await useScratch(async ({ adapter, handle }) => {
      const value = await adapter.memory.get(handle, 'not-there');
      expect(value).toBeNull();
    });
  });

  it('error · empty key rejects', async () => {
    await useScratch(async ({ adapter, handle }) => {
      await expect(adapter.memory.get(handle, '')).rejects.toBeInstanceOf(InvalidInputError);
    });
  });
});

describe('memory.set', () => {
  it('happy · writes a new key and reads it back', async () => {
    await useScratch(async ({ adapter, handle }) => {
      await adapter.memory.set(handle, 'deploy-url', 'https://effigydeck.vercel.app');
      const value = await adapter.memory.get(handle, 'deploy-url');
      expect(value).toBe('https://effigydeck.vercel.app');
    });
  });

  it('happy · updates an existing key', async () => {
    await useScratch(async ({ adapter, handle }) => {
      await adapter.memory.set(handle, 'brand-name', 'effigy-v2');
      const value = await adapter.memory.get(handle, 'brand-name');
      expect(value).toBe('effigy-v2');
    });
  });

  it('error · empty key rejects', async () => {
    await useScratch(async ({ adapter, handle }) => {
      await expect(adapter.memory.set(handle, '', 'whatever')).rejects.toBeInstanceOf(
        InvalidInputError,
      );
    });
  });
});
