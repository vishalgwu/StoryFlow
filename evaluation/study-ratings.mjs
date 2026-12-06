import { readFile } from 'node:fs/promises';
import { summarizeBlindRatings } from '../src/study.js';
const [keyPath, ...paths] = process.argv.slice(2);
if (!keyPath || !paths.length) throw new Error('Usage: npm run study:ratings -- PRIVATE-condition-key.json ratings.json [more-ratings.json]');
const read = async path => { const text = await readFile(path, 'utf8'); if (Buffer.byteLength(text) > 25_000_000) throw new Error('Input exceeds 25 MB.'); return JSON.parse(text); };
const key = await read(keyPath), ratings = [];
for (const path of paths) { const data = await read(path); if (!Array.isArray(data)) throw new Error('Expected ratings array.'); ratings.push(...data); }
console.log(JSON.stringify(summarizeBlindRatings(key, ratings), null, 2));
