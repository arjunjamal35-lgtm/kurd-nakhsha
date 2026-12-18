// Writes public/voice/list.json with every audio file in public/voice (runs before each build)
import { readdirSync, writeFileSync, mkdirSync } from 'node:fs';
const dir = new URL('../public/voice/', import.meta.url);
mkdirSync(dir, { recursive: true });
const files = readdirSync(dir).filter((f) => /\.(mp3|m4a|aac|webm|ogg|opus|wav)$/i.test(f)).sort();
writeFileSync(new URL('list.json', dir), JSON.stringify(files));
console.log(`voice clips: ${files.length}`);
