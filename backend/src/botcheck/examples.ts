import fs from 'node:fs';
import path from 'node:path';
import type { Fact } from './judge.js';

// Ready-made two-voice calls with a known problem, so a visitor can see a report without a recording of their own.
// To add one: put the recording in samples/bot-calls and describe it in manifest.json there.
// They are always checked against their own facts, never the visitor's.
export interface Example { id: string; title: string; about: string; group: string; facts?: Fact[] }
const DIR = path.resolve(process.cwd(), 'samples', 'bot-calls');
export const EXAMPLES: Example[] = JSON.parse(fs.readFileSync(path.join(DIR, 'manifest.json'), 'utf8'));
export const findExample = (id: unknown) => EXAMPLES.find((e) => e.id === id);
export const readExample = (id: string) => fs.promises.readFile(path.join(DIR, path.basename(id)));
