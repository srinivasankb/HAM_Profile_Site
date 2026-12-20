import { copyFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const source = join(root, 'src/data/gallery.json');
const target = join(root, 'public/gallery.json');

copyFileSync(source, target);
console.log('Synced gallery.json → public/gallery.json');