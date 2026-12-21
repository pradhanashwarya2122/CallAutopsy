import test from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { measure, toTurns } from '../../src/botcheck/measure.js';
import { judge, type JudgeLlm } from '../../src/botcheck/judge.js';
import { buildReport, recheck } from '../../src/botcheck/report.js';
import { channelCount, similarity, snapToSentences } from '../../src/botcheck/transcribe.js';
import type { Side, Turn, Word } from '../../src/botcheck/types.js';
import { readEvent, twilioSignature, verifyRetell } from '../../src/imports/providers.js';
import { downloadAudio, isPublicAddress } from '../../src/net/safeFetch.js';
import { isSlackWebhook } from '../../src/alerts/notify.js';

const turn = (who: Side, start: number, end: number, text: string): Turn => ({ who, voice: who === 'bot' ? 0 : 1, start, end, text });
const say = (voice: number, start: number, text: string, per = 0.3): Word[] => text.split(' ').map((w, i) => ({ text: w, start: start + i * per, end: start + (i + 1) * per - 0.02, voice }));
const types = (turns: Turn[], duration: number, stereo = true) => measure(turns, duration, stereo).issues.map((i) => i.type);
const reply = (o: unknown): JudgeLlm => async () => ({ content: JSON.stringify(o), promptTokens: 100, completionTokens: 50 });

test('a normal call has no measured problems', () => {
  const m = measure([turn('bot', 0, 2, 'Hi, how can I help?'), turn('caller', 2.5, 4, 'Book a table please.'), turn('bot', 5, 7, 'Sure, for how many people?'), turn('caller', 7.5, 8, 'Two.')], 8.5, true);
  assert.deepEqual(m.issues, []);
  assert.deepEqual(m.replyTimes, [1]);
});

test('silence is the bot\'s only after the caller has finished', () => {
  assert.deepEqual(types([turn('bot', 0, 2, 'What is your name?'), turn('caller', 12, 13, 'Sorry, Peterson.'), turn('bot', 13.5, 15, 'Thank you very much.')], 15.5), []);
  const late = measure([turn('caller', 0, 2, 'When will it be back?'), turn('bot', 7, 9, 'By six this evening.')], 9, true).issues[0];
  assert.equal(late.type, 'dead_air'); assert.equal(late.severity, 'minor'); assert.equal(late.at, 2);
  assert.equal(measure([turn('caller', 0, 2, 'When will it be back?'), turn('caller', 11, 12, 'Hello?')], 12, true).issues[0].severity, 'serious');
  assert.deepEqual(types([turn('caller', 0, 2, 'Okay, thank you, bye.')], 5), []); // a few quiet seconds at the end are normal
});

test('repeats: three times is a loop, a repeat at the end of a long call is not', () => {
  const ask = 'Please tell me your last name.';
  const loop = [turn('bot', 0, 2, ask), turn('caller', 3, 4, 'Peterson.'), turn('bot', 5, 7, ask), turn('caller', 8, 9, 'Peterson.'), turn('bot', 10, 12, ask)];
  assert.equal(measure(loop, 12, true).issues[0].severity, 'serious');
  const polite = [turn('bot', 0, 1, 'How can I help you today?'), ...[2, 4, 6, 8].map((t) => turn(t % 4 ? 'caller' : 'bot', t, t + 1, `Something different number ${t} here.`)), turn('bot', 10, 11, 'How can I help you today?')];
  assert.deepEqual(types(polite, 11), []);
});

test('talking over needs real overlap, real words and separate channels', () => {
  const t = [turn('bot', 0, 9, 'We have many offers this summer.'), turn('caller', 4, 6, 'I just need to change my flight.')];
  assert.deepEqual(types(t, 9), ['talked_over']);
  assert.deepEqual(types(t, 9, false), []);
  assert.deepEqual(types([turn('bot', 0, 9, 'We have many offers.'), turn('caller', 4, 4.4, 'Mm-hmm.')], 9), []);
});

test('a call that stops mid-sentence is a dropped call', () => {
  assert.deepEqual(types([turn('caller', 0, 4, 'I really need to be there by')], 4.2), ['connection_drop']);
  assert.deepEqual(types([turn('caller', 0, 4, 'No that is all thanks')], 4.2), []);
});

test('pauses inside one person\'s speech stay visible as separate turns', () => {
  const t = toTurns([...say(1, 0, 'When will it be back?'), ...say(1, 12, 'Hello?')]);
  assert.equal(t.length, 2);
  assert.equal(t[1].start, 12);
});

test('speaker changes move to the nearest sentence end', () => {
  const w = [...say(0, 0, 'How can I help? Hi.'), ...say(1, 1.5, 'I need a refund.')];
  w[4].voice = 0; w[3].voice = 0;
  snapToSentences(w);
  assert.ok(w.every((x) => x.voice === (x.start < 1.45 ? 0 : 1)));
  const late = [...say(0, 0, 'Sure. Thank'), ...say(1, 0.6, 'you.')];
  snapToSentences(late);
  assert.equal(new Set(late.slice(1).map((x) => x.voice)).size, 1);
});

const talk = [turn('bot', 0, 2, 'We offer a lifetime refund.'), turn('caller', 3, 4, 'Really? The site says thirty days.')];
const facts = [{ title: 'Returns', content: 'Returns are accepted within 30 days.' }];
test('the model\'s findings only count when the transcript and the facts back them up', async () => {
  const j = await judge(talk, facts, 0, reply({ bot: 'A', goal_met: 'no', issues: [
    { type: 'invented_answer', line: 0, quote: 'A: We offer a lifetime refund.', fact: 'Returns are accepted within 30 days.', severity: 'serious', what: 'x' },
    { type: 'invented_answer', line: 0, quote: 'lifetime refund', fact: 'A fact nobody wrote.', severity: 'serious', what: 'x' },
    { type: 'misheard', line: 0, quote: 'words that were never said', severity: 'serious', what: 'x' },
    { type: 'misheard', line: 1, quote: 'thirty days', severity: 'serious', what: 'the caller cannot mishear for the bot' },
    { type: 'made_up_type', line: 0, quote: 'refund', severity: 'serious', what: 'x' },
  ] }));
  assert.equal(j.issues.length, 1);
  assert.equal(j.issues[0].fact, 'Returns are accepted within 30 days.');
  assert.equal(j.dropped, 4);
});

const words = [...say(0, 0, 'Hello, how can I help?'), ...say(1, 2, 'Pause my membership please.'), ...say(0, 4, 'I have cancelled it.')];
const stt = { words, duration: 6, speakers: 'channels' as const, provider: 'deepgram' as const, costUsd: 0.01, notes: [] };
test('an unavailable model gives "incomplete", never "healthy"', async () => {
  const { report } = await buildReport(stt, [], 'auto', async () => { throw new Error('down'); });
  assert.equal(report.verdict, 'incomplete');
  const one = await buildReport({ ...stt, words: words.filter((w) => w.voice === 0), speakers: 'single' }, [], 'auto', reply({}));
  assert.equal(one.report.verdict, 'incomplete');
});
test('a caller who did not get what they wanted is never called healthy', async () => {
  const { report } = await buildReport(stt, [], 'auto', reply({ bot: 'A', goal_met: 'no', issues: [] }));
  assert.equal(report.verdict, 'minor');
});
test('swapping bot and caller on a stored report changes who is who', async () => {
  const { report } = await buildReport(stt, [], 'auto', reply({ bot: 'A', goal_met: 'yes', issues: [] }));
  assert.equal(report.verdict, 'healthy'); assert.equal(report.turns[0].who, 'bot');
  assert.equal((await recheck(report, [], 'right', reply({ bot: 'A', goal_met: 'yes', issues: [] }))).report.turns[0].who, 'caller');
});

test('channel count and text similarity', () => {
  const wav = (ch: number) => { const b = Buffer.alloc(60); b.write('RIFF', 0); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(ch, 22); return b; };
  assert.equal(channelCount(wav(2)), 2); assert.equal(channelCount(wav(1)), 1); assert.equal(channelCount(Buffer.from('junk')), 1);
  assert.equal(similarity('Tell me your name.', 'tell me your NAME'), 1);
  assert.ok(similarity('Tell me your name', 'The weather is nice') < 0.2);
});

test('private and special addresses are never downloaded from', async () => {
  for (const ip of ['127.0.0.1', '10.1.2.3', '172.20.0.1', '192.168.1.1', '169.254.169.254', '100.64.0.1', '0.0.0.0', '::1', 'fd00::1', 'fe80::1', '::ffff:127.0.0.1', '64:ff9b::7f00:1', '2002:7f00:1::']) assert.equal(isPublicAddress(ip), false, ip);
  for (const ip of ['8.8.8.8', '1.1.1.1', '2606:4700::1111']) assert.equal(isPublicAddress(ip), true, ip);
  for (const u of ['http://example.com/a.wav', 'https://127.0.0.1/a', 'https://[::1]/a', 'https://localhost/a', 'https://2130706433/a', 'https://[::ffff:10.0.0.1]/a', 'file:///etc/passwd', 'nonsense']) await assert.rejects(downloadAudio(u, { maxBytes: 10 }), Error, u);
});

test('webhook signatures', () => {
  // The worked example in Twilio's own documentation.
  const params = { CallSid: 'CA1234567890ABCDE', Caller: '+14158675310', Digits: '1234', From: '+14158675310', To: '+18005551212' };
  assert.equal(twilioSignature('12345', 'https://example.com/myapp.php?foo=1&bar=2', params), createHmac('sha1', '12345').update('https://example.com/myapp.php?foo=1&bar=2CallSidCA1234567890ABCDECaller+14158675310Digits1234From+14158675310To+18005551212').digest('base64'));
  const raw = Buffer.from('{"a":1}'); const now = Date.now();
  const sig = (t: number, body = raw) => `v=${t},d=${createHmac('sha256', 'key').update(body.toString() + t).digest('hex')}`;
  assert.equal(verifyRetell('key', raw, sig(now), now), true);
  assert.equal(verifyRetell('key', Buffer.from('{"a":2}'), sig(now), now), false);
  assert.equal(verifyRetell('key', raw, sig(now - 600_000), now), false);
  assert.equal(verifyRetell('key', raw, '', now), false);
});

test('provider events: only finished recordings, and Twilio links are rebuilt from ids', () => {
  const sid = `AC${'a'.repeat(32)}`; const rec = `RE${'b'.repeat(32)}`;
  assert.equal(readEvent('twilio', { AccountSid: sid, RecordingSid: rec, RecordingStatus: 'completed', RecordingUrl: 'https://evil.example/x' }, sid)!.url, `https://api.twilio.com/2010-04-01/Accounts/${sid}/Recordings/${rec}`);
  assert.equal(readEvent('twilio', { AccountSid: `AC${'c'.repeat(32)}`, RecordingSid: rec, RecordingStatus: 'completed' }, sid), null);
  assert.equal(readEvent('vapi', { message: { type: 'status-update', call: { id: 'abcdefgh-1' } } }), null);
  assert.equal(readEvent('vapi', { message: { type: 'end-of-call-report', call: { id: '../../etc' } } }), null);
  assert.equal(readEvent('vapi', { message: { type: 'end-of-call-report', call: { id: 'abcdefgh-1' } } })!.externalId, 'abcdefgh-1');
  assert.equal(readEvent('retell', { event: 'call_ended', call: { call_id: 'call_123456', recording_url: 'm', recording_multi_channel_url: 's' } })!.url, 's');
  assert.equal(readEvent('retell', { event: 'call_started', call: { call_id: 'call_123456' } }), null);
});

test('only real Slack webhook addresses are accepted', () => {
  assert.equal(isSlackWebhook('https://hooks.slack.com/services/T0/B0/xyz'), true);
  for (const u of ['http://hooks.slack.com/services/T0/B0/x', 'https://hooks.slack.com.evil.io/services/x', 'https://evil.io/?https://hooks.slack.com/services/a']) assert.equal(isSlackWebhook(u), false, u);
});

test('every example call has a recording, a description and a group', async () => {
  const { EXAMPLES, readExample } = await import('../../src/botcheck/examples.js');
  assert.ok(EXAMPLES.length >= 10);
  assert.equal(new Set(EXAMPLES.map((e) => e.id)).size, EXAMPLES.length);
  for (const e of EXAMPLES) {
    assert.ok(e.title && e.about && e.group, e.id);
    assert.equal((await readExample(e.id)).subarray(0, 4).toString(), 'RIFF', e.id);
  }
});

test('talking over the caller leads the report, ahead of the missed request it causes', async () => {
  const over = [...say(0, 0, 'Before we begin let me tell you about our many summer offers on flights hotels and cars today'), ...say(1, 0.8, 'Hi I need to change my flight please')];
  const line = toTurns(over).findIndex((t) => t.voice === 0 && t.text.includes('Before we begin'));
  const { report } = await buildReport({ ...stt, words: over }, [], 'auto', reply({ bot: 'A', goal_met: 'no', issues: [
    { type: 'wrong_action', line, quote: 'Before we begin', severity: 'serious', what: 'x' },
  ] }));
  assert.deepEqual(report.issues.map((i) => i.type), ['talked_over', 'wrong_action']);
});
