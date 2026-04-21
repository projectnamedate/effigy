export { HermesAdapter, type HermesAdapterOptions } from './adapter.js';

export { runHermes, spawnHermesStream, type SpawnOptions, type SpawnResult } from './hermes-cli.js';

export { loadSoul, parseMarkdownSections, type SoulDoc } from './soul.js';

export {
  readMemory,
  writeMemory,
  listMemoryKeys,
  memoryExists,
} from './memory.js';

export {
  scanSkills,
  registerSkill,
  parseSkillManifest,
  type HermesSkill,
  type SkillManifest,
} from './skills.js';

export { findRun, toRunStatus, type RunLogEntry } from './jsonl-log.js';
