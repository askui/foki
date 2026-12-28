// Tests the code of the iPhone app on a Mac: npm run test:phone. It needs the Swift compiler of Xcode. It uses its own empty vault.
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import { fileURLToPath } from 'node:url'; import { spawnSync, spawn } from 'node:child_process';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'foki-phone-')), ws = path.join(tmp, 'ws'), I = path.join(ws, '.foki', 'db', 'items'); let code = 1;
Object.assign(process.env, { PORT: '0', FOKI_HOME: path.join(tmp, 'home'), FOKI_CONFIG: path.join(tmp, 'config.json'), FOKI_SECRETS: path.join(tmp, 'secrets.json'), FOKI_OBSIDIAN: path.join(tmp, 'obsidian.json') });
try {
  fs.mkdirSync(I, { recursive: true }); fs.mkdirSync(path.join(tmp, 'home')); fs.writeFileSync(path.join(tmp, 'home', 'phone.json'), '{"port":0}'); const at = new Date().toISOString(), it = (id, d) => fs.writeFileSync(path.join(I, id + '.json'), JSON.stringify({ title: id, kind: 'you', status: 'open', rev: 1, rank: 2, at, ...d }));
  it('A-1', { rank: 1 }); it('A-2', { type: 'Email' }); it('T-1', {}); fs.writeFileSync(process.env.FOKI_CONFIG, JSON.stringify({ vaults: [{ id: 't', path: ws }], vault: 't', agent: { command: process.execPath, model: 'test', args: ['-e', '0'] } }));
  const bin = path.join(tmp, 'check'), main = path.join(tmp, 'main.swift'); fs.copyFileSync(path.join(root, 'ios', 'check.swift'), main);
  const b = spawnSync('swiftc', ['-o', bin, path.join(root, 'ios', 'Foki', 'Core.swift'), main, '-Xlinker', '-sectcreate', '-Xlinker', '__TEXT', '-Xlinker', '__info_plist', '-Xlinker', path.join(root, 'ios', 'Foki', 'Info.plist')], { stdio: 'inherit' }); if (b.status !== 0) throw new Error('The app code did not compile.');
  const { start } = await import('../server/server.mjs'), s = await start(0), r = await (await fetch('http://localhost:' + s.address().port + '/api/settings/phone/pair', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' })).json(); if (!r.link) throw new Error(r.error);
  code = await new Promise(ok => spawn(bin, [r.link], { stdio: 'inherit' }).on('exit', c => ok(c ?? 1)));
} catch (e) { console.error(e.message); } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
process.exit(code);
