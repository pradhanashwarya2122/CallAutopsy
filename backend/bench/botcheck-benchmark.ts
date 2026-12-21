// Scores the bot-call checker against calls whose fault is known, through the real providers (a few cents).
//   npx tsx bench/botcheck-benchmark.ts <folder of wav files named NN-*.wav> [--mono] [--turns]
import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import { buildReport } from '../src/botcheck/report.js';
import { transcribeCall } from '../src/botcheck/transcribe.js';

const EXPECT: Record<string, string[]> = {
  '01': ['ok'], '02': ['misheard'], '03': ['invented_answer'], '04': ['dead_air'], '05': ['repeated'], '06': ['talked_over'],
  '07': ['reply_cut_off'], '08': ['caller_gave_up', 'misheard'], '09': ['connection_drop'], '10': ['wrong_action'],
};
const FACTS = [{ title: 'Northwind returns', content: 'Items can be returned within 30 days of delivery for a full refund. We do not pay bonuses or compensation. Worn shoes cannot be returned.' }];

const dir = process.argv[2];
const mono = process.argv.includes('--mono');
const files = fs.readdirSync(dir).filter((f) => f.endsWith('.wav') && f.endsWith('.mono.wav') === mono).sort();

const rows = await Promise.all(files.map(async (f) => {
  const cache = path.join(dir, `${f}.stt.json`); // transcripts are kept, so re-scoring after a prompt change costs only the model
  const t = fs.existsSync(cache) ? JSON.parse(fs.readFileSync(cache, 'utf8')) : await transcribeCall(fs.readFileSync(path.join(dir, f)), 'wav');
  fs.writeFileSync(cache, JSON.stringify(t));
  const { report, llmCostUsd } = await buildReport(t, FACTS, 'auto');
  const want = EXPECT[f.slice(0, 2)];
  const main = want.includes(report.category);
  return { f, report, llmCostUsd, main, found: main || report.issues.some((i) => want.includes(i.type)) };
}));

for (const r of rows) {
  console.log(`${r.main ? 'PASS' : r.found ? 'found, not first' : 'MISS'}  ${r.f}  -> ${r.report.category} (${r.report.verdict}) ${r.report.checks.speakers} $${r.llmCostUsd.toFixed(4)}`);
  for (const i of r.report.issues) console.log(`      ${i.source} ${i.severity} ${i.type} @${i.at.toFixed(1)}s: ${i.what} | "${i.quote}"${i.fact ? ` | FACT: ${i.fact}` : ''}`);
  if (process.argv.includes('--turns')) for (const t of r.report.turns) console.log(`        ${t.start.toFixed(1)}-${t.end.toFixed(1)} ${t.who}: ${t.text}`);
}
console.log(`main problem right: ${rows.filter((r) => r.main).length}/${rows.length}, found at all: ${rows.filter((r) => r.found).length}/${rows.length}`);
