 export function createWorker() {
  const workerCode = `
self.onmessage = async (e) => {
  const { code, timeout = 3000 } = e.data || {};
  const send = (msg) => self.postMessage({ type: 'log', data: msg });
  const sendErr = (msg) => self.postMessage({ type: 'error', data: msg });
  const console = { log: (...args) => send(args.map(String).join(' ')), error: (...args) => sendErr(args.join(' ')) };
  try {
    let finished = false;
    const runner = new Function('console', \`(async () => { \${code} })().catch(e => { throw e; });\`);
    const t = setTimeout(() => { if (!finished) { finished = true; self.postMessage({ type: 'error', data: 'Timed out' }); self.close(); } }, timeout);
    Promise.resolve(runner(console)).then(() => { if (!finished) { finished = true; clearTimeout(t); send('<Finished>'); } }).catch(err => { if (!finished) { finished = true; clearTimeout(t); sendErr(String(err)); } });
  } catch (err) { sendErr(String(err)); }
};`;
  const blob = new Blob([workerCode], { type: 'application/javascript' });
  const url = URL.createObjectURL(blob);
  const w = new Worker(url);
  URL.revokeObjectURL(url);
  return w;
}