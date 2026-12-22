// Test only (node --import): answers The Odds API from a local file, with "__NOW__" replaced by the current time,
// and writes each requested address to <file>.calls. No other request is touched.
import fs from 'node:fs';
const real = globalThis.fetch, file = process.env.SENA_FAKE_ODDS_FILE;
globalThis.fetch = async (u, o) => {
  const url = String(u?.url ?? u);
  if (file && url.startsWith('https://api.the-odds-api.com/')) {
    fs.appendFileSync(file + '.calls', url + '\n');
    const now = new Date().toISOString().replace(/\.\d+Z$/, 'Z');
    const sport = new URL(url).pathname.split('/')[3];
    const all = JSON.parse(fs.readFileSync(file, 'utf8').replaceAll('__NOW__', now));
    return new Response(JSON.stringify(all[sport] || []), { status: 200, headers: { 'content-type': 'application/json' } });
  }
  return real(u, o);
};
