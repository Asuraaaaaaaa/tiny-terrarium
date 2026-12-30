// An open WKWebView may still import its own hashed workshop after an app swap.
// Pin that process's dependency graph across repeated builds, not the union
// of every version ever installed. Only the temporary staging bundle is edited.
import { execFileSync } from 'node:child_process';
import { copyFileSync, existsSync, readFileSync, readdirSync, statSync, unlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const [candidate, running] = process.argv.slice(2);
const assets = 'Contents/Resources/web/assets';
const marker = 'Contents/Resources/live-assets.json';
const files = app => readdirSync(join(app, assets), { withFileTypes: true })
  .filter(f => f.isFile() && /\.(js|css)$/.test(f.name)).map(f => f.name);
const read = app => JSON.parse(readFileSync(join(app, marker), 'utf8'));

if (!running) {
  // A distribution image has no live clients.
  const { extras } = read(candidate);
  for (const name of files(candidate)) {
    if (extras.includes(name)) unlinkSync(join(candidate, assets, name));
  }
  unlinkSync(join(candidate, marker));
} else {
  const executable = join(running, 'Contents/MacOS/TinyTerrarium');
  const processes = execFileSync('/bin/ps', ['-Aww', '-o', 'pid=,lstart=,comm='],
    { encoding: 'utf8', env: { ...process.env, LC_ALL: 'C' } });
  const row = processes.split('\n').find(line => line.endsWith(' ' + executable));
  const session = row?.slice(0, -executable.length).trim();
  const last = existsSync(join(running, marker)) ? read(running) : null;
  const index = join(running, 'Contents/Resources/web/index.html');
  const all = files(running);
  const started = Date.parse(session?.replace(/^\d+\s+/, '') ?? '');
  let pinned;
  if (session && session === last?.session) {
    pinned = last.pinned;
  } else if (started >= statSync(index).mtimeMs) {
    const graph = new Set();
    function visit(text) {
      for (const name of all) {
        if (!graph.has(name) && text.includes(name)) {
          graph.add(name);
          visit(readFileSync(join(running, assets, name), 'utf8'));
        }
      }
    }
    visit(readFileSync(index, 'utf8'));
    if ([...graph].some(name => name.endsWith('.js'))) pinned = [...graph];
  }
  // Legacy swap with no provenance: retain the old assets until the next launch.
  pinned ??= all;
  const extras = [];
  for (const name of pinned) {
    if (!all.includes(name)) throw Error('Missing live asset: ' + name);
    const dest = join(candidate, assets, name);
    if (existsSync(dest)) continue;
    copyFileSync(join(running, assets, name), dest);
    extras.push(name);
  }
  writeFileSync(join(candidate, marker), JSON.stringify({ session, pinned, extras }));
}
