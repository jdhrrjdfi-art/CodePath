import path from 'node:path';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
process.env.TUTOR_ENABLED = 'true';
process.env.TUTOR_PROVIDER = 'embedded';
const resources = path.resolve(root, '../CodePathAI-native-resources');
process.env.CODEPATH_MODEL_RESOURCES ||= ['windows-qwen3-4b-q4km-cuda', 'windows-qwen3-4b-q4km-vulkan', 'windows-qwen3-4b-q4km'].map(name => path.join(resources, name)).find(directory => existsSync(path.join(directory, 'bundle.json'))) ?? path.join(resources, 'windows-qwen3-4b-q4km');
await import('../../server/index.mjs');
