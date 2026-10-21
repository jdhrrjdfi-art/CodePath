import path from 'node:path';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
process.env.TUTOR_ENABLED = 'true';
process.env.TUTOR_PROVIDER = 'embedded';
const accelerated = path.resolve(root, '../CodePathAI-native-resources/windows-qwen3-4b-q4km-vulkan');
process.env.CODEPATH_MODEL_RESOURCES ||= existsSync(path.join(accelerated, 'bundle.json')) ? accelerated : path.resolve(root, '../CodePathAI-native-resources/windows-qwen3-4b-q4km');
await import('../../server/index.mjs');
