// Local MOCK model for the off-topic filter (Ollama /api/chat + /api/tags, OpenAI /v1/chat/completions).
// It labels segments by keywords only: it proves plumbing/UI, not real model accuracy.
// Usage: PORT=11500 node mock-ramble-ai.mjs    (logs every request to LOG file when DC_MOCK_LOG is set)
import http from 'http';
import fs from 'fs';
const OFF = /\b(taxes|insurance|recipe|football|groceries|dentist|mortgage|tires|garage|laundry|wifi|milk)\b/i;
const MAYBE = /\b(i guess|whatever|not sure)\b/i;
export function answer(prompt, system = '') {
  const segs = [...prompt.matchAll(/^\[(\d+)\] (.*)$/gm)].map((m) => ({ id: Number(m[1]), text: m[2] }));
  // One-segment re-check ("Reply with ONE word"): plain word. MOCK_BATCH_UNSURE=1 makes batches answer unsure so the re-check is exercised.
  if (/ONE word/.test(system) && segs.length === 1) return OFF.test(segs[0].text) ? 'off' : MAYBE.test(segs[0].text) ? 'unsure' : 'on';
  if (process.env.MOCK_BATCH_UNSURE && segs.length > 1) return JSON.stringify(segs.map((s) => ({ id: s.id, label: 'unsure' })));
  return JSON.stringify(segs.map((s) => ({ id: s.id, label: OFF.test(s.text) ? 'off' : MAYBE.test(s.text) ? 'unsure' : 'on' })));
}
export function startMock(port) {
  const seen = [];
  const server = http.createServer((req, res) => {
    const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*', 'Access-Control-Allow-Methods': 'GET,POST,OPTIONS' };
    if (req.method === 'OPTIONS') { res.writeHead(204, cors); return res.end(); }
    let raw = ''; req.on('data', (c) => (raw += c));
    req.on('end', () => {
      let body = {}; try { body = JSON.parse(raw); } catch {}
      const user = (body.messages || []).find((m) => m.role === 'user')?.content || '';
      seen.push({ url: req.url, user });
      if (process.env.DC_MOCK_LOG) fs.appendFileSync(process.env.DC_MOCK_LOG, JSON.stringify({ t: new Date().toISOString(), url: req.url, chars: user.length, user }) + '\n');
      const h = { ...cors, 'Content-Type': 'application/json' };
      if (req.url === '/api/tags') { res.writeHead(200, h); return res.end(JSON.stringify({ models: [{ name: 'mock-model' }] })); }
      if (req.url.endsWith('/models')) { res.writeHead(200, h); return res.end(JSON.stringify({ data: [{ id: 'mock-model' }] })); }
      const system = (body.messages || []).find((m) => m.role === 'system')?.content || '';
      const text = answer(user, system);
      res.writeHead(200, h);
      if (req.url === '/api/chat') return res.end(JSON.stringify({ message: { role: 'assistant', content: text }, done: true }));
      return res.end(JSON.stringify({ choices: [{ message: { role: 'assistant', content: text } }] }));
    });
  });
  return new Promise((r) => server.listen(port, '127.0.0.1', () => r({ server, seen })));
}
if (process.argv[1] && process.argv[1].endsWith('mock-ramble-ai.mjs')) {
  const port = Number(process.env.PORT || 11500);
  await startMock(port);
  console.log('mock-ramble-ai listening', port);
}
