// Tiny OpenAI-compatible mock (SSE + JSON) for QA. Reply text from env DC_MOCK_REPLY or the default markdown sample.
import http from 'http';
export const MD_REPLY = [
  'Here is a **bold claim** and an *italic aside*.',
  '',
  '- first bullet',
  '- second bullet with **bold**',
  '',
  '1. step one',
  '2. step two',
  '',
  '```js',
  'const x = 1 < 2 && "<b>not html</b>";',
  '```',
  '',
  'Done.',
].join('\n');
export function startMock(port, reply = MD_REPLY) {
  const seen = [];
  const server = http.createServer((req, res) => {
    const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*', 'Access-Control-Allow-Methods': 'GET,POST,OPTIONS' };
    if (req.method === 'OPTIONS') { res.writeHead(204, cors); return res.end(); }
    let raw = ''; req.on('data', (c) => (raw += c));
    req.on('end', () => {
      let body = {}; try { body = JSON.parse(raw); } catch {}
      seen.push({ url: req.url, body }); console.log(new Date().toISOString(), req.method, req.url, 'stream=' + body.stream, 'msgs=' + (body.messages ? body.messages.length : 0));
      if (req.url.endsWith('/models')) { res.writeHead(200, { ...cors, 'Content-Type': 'application/json' }); return res.end(JSON.stringify({ data: [{ id: 'mock-model' }] })); }
      if (body.stream === false) { res.writeHead(200, { ...cors, 'Content-Type': 'application/json' }); return res.end(JSON.stringify({ choices: [{ message: { role: 'assistant', content: reply } }] })); }
      res.writeHead(200, { ...cors, 'Content-Type': 'text/event-stream' });
      const chunks = reply.match(/[\s\S]{1,24}/g) || [];
      for (const c of chunks) res.write(`data: ${JSON.stringify({ choices: [{ delta: { content: c } }] })}\n\n`);
      res.end('data: [DONE]\n\n');
    });
  });
  return new Promise((r) => server.listen(port, '127.0.0.1', () => r({ server, seen })));
}
if (process.argv[1] && process.argv[1].endsWith('mock-openai.mjs')) {
  const port = Number(process.env.PORT || 59990);
  await startMock(port, process.env.DC_MOCK_REPLY || MD_REPLY);
  console.log('mock listening', port);
}
