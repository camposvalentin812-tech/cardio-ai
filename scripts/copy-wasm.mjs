// Copia los binarios WASM de MediaPipe a /public para servirlos localmente (sin CDN).
import { cpSync, existsSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const src = join(root, 'node_modules/@mediapipe/tasks-vision/wasm');
const dst = join(root, 'public/mediapipe/wasm');
if (!existsSync(src)) { console.error('No se encontró', src); process.exit(1); }
mkdirSync(dst, { recursive: true });
for (const f of ['vision_wasm_internal.js', 'vision_wasm_internal.wasm']) cpSync(join(src, f), join(dst, f));
console.log('MediaPipe WASM copiado a public/mediapipe/wasm');
