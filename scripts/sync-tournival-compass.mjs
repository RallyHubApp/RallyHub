import {copyFile} from 'node:fs/promises';
await copyFile(new URL('../src/lib/tournivalCompass.js',import.meta.url),new URL('../base44/shared/tournivalCompass.js',import.meta.url));
