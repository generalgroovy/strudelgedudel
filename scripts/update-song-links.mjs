import { readFileSync, writeFileSync } from 'node:fs';
const directory = new URL('../songs/', import.meta.url);
const source = readFileSync(new URL('breakbeat-199.strudel', directory), 'utf8').replace(/\r\n/g, '\n');
const url = `https://strudel.cc/#${encodeURIComponent(Buffer.from(source).toString('base64'))}`;
const guide = readFileSync(new URL('GUIDE.md', directory), 'utf8');
writeFileSync(new URL('README.md', directory), guide.replace('STRUDel_PLAYABLE_LINK', url), 'utf8');
