/** A stand-in for Jev on 127.0.0.1, for dry-run.sh: well-formed, meaningless answers. Logs only counts, to stand-in.jsonl. */
import { appendFileSync, existsSync } from 'node:fs';
import { createServer } from 'node:http';

let one: string | undefined;
createServer((req, res) => {
  let body = '';
  req.on('data', (d) => (body += d));
  req.on('end', () => {
    const { model, state, questions } = JSON.parse(body) as { model: string; state: unknown; questions: Record<string, { type: string; criteria?: object }> };
    const task = JSON.stringify(state), keys = Object.keys(questions), reread = keys.filter((k) => k.startsWith('fit_')).length;
    // fail-some: about one request in twelve gets HTTP 500 every time. fail-one: only the first request seen does.
    if (existsSync('fail-one')) one ??= task;
    if ((existsSync('fail-some') && task.length % 12 === 0) || task === one) return void res.writeHead(500).end('{}');
    appendFileSync('stand-in.jsonl', JSON.stringify({ model, ...(reread ? { reread } : { candidates: Object.keys(questions.pick!.criteria!).length - 1 }) }) + '\n');
    const answers = Object.fromEntries(keys.map((k) => {
      const q = questions[k]!;
      if (q.type === 'noul') return [k, { type: 'noul', noul: k === 'general_enough' ? 0.2 : 0.9 }];
      if (q.type === 'score') return [k, { type: 'score', probabilities: { 3: k === 'fit_0' ? 0.9 : 0.2, 1: k === 'fit_0' ? 0.1 : 0.8 } }];
      const [a, b] = Object.keys(q.criteria!);
      return [k, { type: 'choice', probabilities: { [a!]: 0.8, [b!]: 0.2 } }];
    }));
    res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ model, answers, usage: { input_tokens: reread ? 4700 : 8240, output_tokens: 0 } }));
  });
}).listen(8923, '127.0.0.1', () => console.log('ready'));
