import { describe, expect, it } from 'vitest';
import { useScratch } from '../harness.js';
import { ToolRegistrationError } from '@effigy/cai-spec';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

describe('tool.register', () => {
  it('happy · creates a new skill directory under hermesHome', async () => {
    await useScratch(async ({ adapter, handle, hermesHome }) => {
      await adapter.tool.register(handle, {
        name: 'effigy/greet',
        description: 'print a greeting',
        inputSchema: { type: 'object', properties: { who: { type: 'string' } } },
        implementation: {
          type: 'command',
          command: 'echo',
          args: ['hello'],
        },
      });

      const manifestPath = join(hermesHome, 'skills', 'effigy', 'greet', 'SKILL.md');
      const raw = await readFile(manifestPath, 'utf8');
      expect(raw).toContain('print a greeting');
      const shimPath = join(hermesHome, 'skills', 'effigy', 'greet', 'scripts', 'main.py');
      const shim = await readFile(shimPath, 'utf8');
      expect(shim).toContain('"echo"');
    });
  });

  it('error · rejects mcp-type implementation (not supported in Hermes MVP)', async () => {
    await useScratch(async ({ adapter, handle }) => {
      await expect(
        adapter.tool.register(handle, {
          name: 'effigy/mcp-thing',
          description: 'nope',
          inputSchema: {},
          implementation: { type: 'mcp', server: 'x', tool: 'y' },
        }),
      ).rejects.toBeInstanceOf(ToolRegistrationError);
    });
  });
});
