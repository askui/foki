// Changes in a repository on GitHub. An agent edits files in a copy and nothing else: no Git, no GitHub, no shell and no tools.
// The app makes the branch and opens the pull request, after the person approved the card. Nothing here merges, and nothing here writes to the base branch.
// It uses the sign-in of "gh" on this computer. It never asks for a key and never stores one.
import fs from 'node:fs'; import path from 'node:path'; import crypto from 'node:crypto';
import { launch } from './store.mjs';

const bad = (m, status = 400) => Object.assign(new Error(m), { status });
export const REPORT = 'FOKI-REPORT.md', BRANCH = /^agent\/[A-Za-z0-9][\w-]{0,80}$/;
const GUARDED = f => /^\.github\//i.test(f) ? 'The folder .github can start programs with the keys of the repository.' : /(^|\/)\.env(\.(?!example$|sample$|template$)[^/]*)?$/i.test(f) ? 'This file can hold keys.' : /(^|\/)\.git(\/|$|modules$)/i.test(f) ? 'This file belongs to Git.' : '';
export const repoName = t => { const m = /^(?:https:\/\/github\.com\/)?([\w-]+\/[\w.-]+?)(?:\.git)?\/?$/.exec(String(t || '').trim()); if (!m) throw bad('Write the repository as owner/name, for example example/website.'); return m[1]; };
const slug = t => String(t || '').normalize('NFKD').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40).replace(/-+$/, '');
const tail = (t, n = 12) => String(t || '').replace(/\u001b\[[\d;]*m/g, '').trim().split('\n').slice(-n).join('\n').slice(-1200);

export function makeCode({ find, folder, agent, read, write, repos, prompt, logFile, mark, taken, free }) {
  const queue = []; let job = null;
  // Ends a program with everything that it started. A check command can start more programs.
  const end = c => { try { if (c.group && process.platform !== 'win32') process.kill(-c.pid, 'SIGTERM'); else c.kill(); } catch { } };
  function run(command, args, { cwd, env, ms = 120000, log, group, shell } = {}) {
    return new Promise((yes, no) => {
      if (job?.stopped) return no(bad('stopped')); let out = '', err = '', c; try { c = launch(command, args, { cwd, env, shell, detached: !!group && process.platform !== 'win32', stdio: ['ignore', 'pipe', 'pipe'] }); } catch (e) { return no(e); }
      c.group = group; if (job) job.child = c; let late = false; const t = setTimeout(() => { late = true; end(c); }, ms);
      const add = (d, e) => { if (e) err = (err + d).slice(-200000); else out = (out + d).slice(-4e6); if (log) try { fs.appendFileSync(log, d); } catch { } };
      c.stdout.setEncoding('utf8'); c.stderr.setEncoding('utf8'); c.stdout.on('data', d => add(d)); c.stderr.on('data', d => add(d, true));
      c.on('error', e => { clearTimeout(t); no(e); }); c.on('close', code => { clearTimeout(t); if (job?.child === c) job.child = null; if (job?.stopped) return no(bad('stopped')); yes({ code: late ? -1 : code, late, out, err }); });
    });
  }
  const clean = (more = {}) => { const e = { ...process.env, GIT_TERMINAL_PROMPT: '0', GIT_LFS_SKIP_SMUDGE: '1', GH_PROMPT_DISABLED: '1', NO_COLOR: '1', ...more }; for (const k of ['GIT_DIR', 'GIT_WORK_TREE', 'GIT_INDEX_FILE']) if (!(k in more)) delete e[k]; return e; };
  async function gh(args, o = {}) {
    let r; try { r = await run(find('gh'), args, { env: clean(), cwd: folder(), ...o }); } catch (e) { if (e.message === 'stopped') throw e; throw bad('The GitHub command line "gh" is not on this computer. Install it from cli.github.com, then run "gh auth login" in a terminal.'); }
    if (r.code) throw bad(/auth login|not logged|authentication|401/i.test(r.err) ? 'GitHub is not signed in on this computer. Run "gh auth login" in a terminal.' : /could not resolve|not found|404/i.test(r.err) ? 'GitHub does not show this repository to your account.' : 'GitHub answered: ' + (tail(r.err, 3) || 'no answer')); return r.out;
  }
  async function look(name) {
    fs.mkdirSync(folder(), { recursive: true }); const d = JSON.parse(await gh(['repo', 'view', repoName(name), '--json', 'nameWithOwner,url,isArchived,visibility,viewerPermission,defaultBranchRef']));
    if (d.isArchived) throw bad('This repository is archived. Nobody can change it.'); if (!['ADMIN', 'MAINTAIN', 'WRITE'].includes(d.viewerPermission)) throw bad('Your GitHub account can read this repository but not write to it.');
    return { name: d.nameWithOwner, url: d.url, open: d.visibility === 'PUBLIC', base: d.defaultBranchRef?.name || '' };
  }
  // The check runs code of the repository. It gets no key of the app and no key of the terminal.
  const checkEnv = () => { const e = { CI: '1', NO_COLOR: '1' }; for (const k of ['PATH', 'HOME', 'USER', 'LOGNAME', 'SHELL', 'LANG', 'LC_ALL', 'TMPDIR', 'TEMP', 'TMP', 'SystemRoot', 'SystemDrive', 'ComSpec', 'PATHEXT', 'USERPROFILE', 'APPDATA', 'LOCALAPPDATA', 'ProgramFiles']) if (process.env[k]) e[k] = process.env[k]; if (process.platform !== 'win32') e.PATH = [...new Set([...(e.PATH || '').split(':'), '/opt/homebrew/bin', '/usr/local/bin', '/usr/bin', '/bin'])].filter(Boolean).join(':'); return e; };

  const step = (id, t) => { const d = read(id); if (d?.status === 'running') write(id, { ...d, step: t }); };
  // The person can stop the card or take it back while the app works. Then nothing goes to GitHub.
  const still = id => { if (job?.stopped || read(id)?.status !== 'running') throw bad('stopped'); };
  async function change(j) {
    const { id, card } = j, set = repos().find(r => r.name.toLowerCase() === String(card.repo).toLowerCase()); if (!set) throw bad('The repository ' + card.repo + ' is not in the list. Add it in Settings, General. Then let an agent try again.');
    step(id, 'Gets the files'); const info = await look(set.name), base = set.base || info.base, root = path.join(folder(), id.replace(/[^\w-]/g, '') + '-' + crypto.randomBytes(4).toString('hex')), files = path.join(root, 'files'), dir = path.join(root, 'git'); j.root = root;
    if (!base) throw bad('The repository has no branch yet.'); fs.mkdirSync(files, { recursive: true }); const helper = '!"' + find('gh').replace(/\\/g, '/') + '" auth git-credential';
    const git = async (...a) => { const o = typeof a.at(-1) === 'object' ? a.pop() : {}, r = await run(find('git'), ['--git-dir=' + dir, '--work-tree=' + files, '-c', 'core.hooksPath=' + path.join(root, 'none'), '-c', 'commit.gpgsign=false', '-c', 'core.quotePath=false', '-c', 'credential.helper=', '-c', 'credential.helper=' + helper, ...a], { cwd: files, env: clean(), ms: 900000 }).catch(e => { throw e.message === 'stopped' ? e : bad('Git is not on this computer. Install it first.'); }); if (r.code && !o.ok) throw bad('Git answered: ' + tail(r.err, 4)); return r; };
    await git('init', '-q');
    // A second change on the same card goes into the same pull request, if it is still open.
    let branch = '', pull = ''; const was = card.pr; if (was?.url && was.repo === info.name && BRANCH.test(was.branch || '')) { const s = JSON.parse(await gh(['pr', 'view', was.url, '--repo', info.name, '--json', 'state,headRefName,url'])); if (s.state === 'OPEN' && s.headRefName === was.branch) { branch = was.branch; pull = s.url; } }
    await git('fetch', '-q', '--depth', '1', '--no-tags', info.url, 'refs/heads/' + (branch || base)); await git('checkout', '-q', '--detach', 'FETCH_HEAD'); const start = (await git('rev-parse', 'HEAD')).out.trim();
    if (!branch) { const b = 'agent/' + id + (slug(card.title) ? '-' + slug(card.title) : ''), l = (await git('ls-remote', '--heads', info.url)).out; branch = b; for (let n = 2; l.includes('refs/heads/' + branch + '\n') || branch === base; n++) branch = b + '-' + n; }
    still(id); step(id, 'An agent edits the files'); const code = await agent({ cwd: files, log: j.log, prompt: prompt({ id, card, repo: info.name, open: info.open, again: !!pull }), onChild: c => { j.child = c; } }); j.child = null; still(id);
    const rf = path.join(files, REPORT); let report = ''; try { report = fs.readFileSync(rf, 'utf8').trim(); fs.unlinkSync(rf); } catch { }
    if (code) throw bad('The agent stopped with an error before it finished. Nothing went to GitHub.'); const ask = /^QUESTION:\s*([\s\S]+)/.exec(report); if (ask) { const question = ask[1].trim().slice(0, 8000); throw Object.assign(bad('The agent has a question: ' + question + '\nNothing went to GitHub.'), { question }); }
    await git('add', '-A'); const list = (await git('diff', '--cached', '--name-only', '--no-renames', '-z')).out.split('\0').filter(Boolean); if (!list.length) throw bad('The agent changed no file. ' + (report ? 'It wrote: ' + report.slice(0, 600) : 'It gave no reason.'));
    const no = list.find(GUARDED); if (no) throw bad('The agent changed the file ' + no + '. ' + GUARDED(no) + ' Foki does not put such a change into a pull request. Change it yourself.');
    const lines = report.split('\n'), title = (lines[0] || '').replace(/^#+\s*/, '').trim().slice(0, 100) || 'Change for ' + id, text = lines.slice(1).join('\n').trim();
    const who = (await git('config', 'user.email', { ok: true })).out.trim() ? [] : ['-c', 'user.name=Foki', '-c', 'user.email=foki@localhost']; await git(...who, 'commit', '-q', '-m', title, '-m', 'Card ' + id + ' in Foki'); const sha = (await git('rev-parse', 'HEAD')).out.trim(); if (sha === start) throw bad('The change was not saved.');
    if (set.check) {
      step(id, 'Checks the change'); fs.appendFileSync(j.log, '\n# check: ' + set.check + '\n'); const r = await run(set.check, [], { cwd: files, env: checkEnv(), ms: 1800000, log: j.log, group: true, shell: true });
      if (r.code) throw bad('The check "' + set.check + '" ' + (r.late ? 'took more than 30 minutes.' : 'failed.') + ' Nothing went to GitHub. The last lines:\n' + tail(r.err.trim() ? r.err : r.out, 6));
    }
    still(id); step(id, 'Opens the pull request'); await git('push', '-q', info.url, sha + ':refs/heads/' + branch); // no force: a branch with other changes stays as it is
    const pr = { repo: info.name, base, branch, url: pull, files: list.length, check: set.check ? 'passed' : 'none', at: new Date().toISOString() }; j.pr = pr;
    if (!pull) { const bf = path.join(root, 'text.md'); fs.writeFileSync(bf, [text, '---\nCard ' + id + ' in Foki. ' + (set.check ? 'The check `' + set.check + '` passed on the computer of the author.' : 'No check ran before this pull request.')].filter(Boolean).join('\n\n') + '\n'); const o = await gh(['pr', 'create', '--repo', info.name, '--base', base, '--head', branch, '--title', title, '--body-file', bf]).catch(e => { throw e.message === 'stopped' ? e : bad('The branch ' + branch + ' is on GitHub, but the pull request did not open. ' + e.message); }); pr.url = /https:\/\/\S+\/pull\/\d+/.exec(o)?.[0] || ''; if (!pr.url) throw bad('The branch ' + branch + ' is on GitHub, but GitHub gave no link to the pull request. Look at it there.'); }
    const show = list.slice(0, 5).join(', ') + (list.length > 5 ? ' and ' + (list.length - 5) + ' more' : '');
    return { pr, link: pr.url, result: [(pull ? 'The change is in the open pull request' : 'The pull request is open') + ': ' + title + '.', 'Changed files: ' + show + '.', set.check ? 'The check "' + set.check + '" passed.' : 'No check ran. You can set one in Settings, General.', 'It changes ' + base + ' only after you merge it on GitHub.'].join('\n- ').replace('\n- ', '\n\n- ') };
  }
  async function work() {
    if (job) return; taken({ kill() { if (job) { job.stopped = true; if (job.child) end(job.child); } } });
    try {
      while ((job = queue.shift() || null)) {
        const j = job, now = () => new Date().toISOString(), over = p => { j.over = true; const d = read(j.id); if (d?.status === 'running') write(j.id, { ...d, step: '', filed: false, question: '', at: now(), ...p }); }; let ok = false;
        try { if (read(j.id)?.status !== 'running') continue; j.log = logFile(j.id); mark(j.id, j.log, 'RUNNING'); const r = await change(j); ok = true; over({ status: 'done', note: '', ...r }); }
        catch (e) { const t = e.message === 'stopped' ? '' : e.message; if (t) { try { fs.appendFileSync(j.log, '\n# ' + t + '\n'); } catch { } } over({ status: 'failed', result: t || 'You stopped this before the pull request was open.', ...(e.question ? { question: e.question } : {}), ...(j.pr ? { pr: j.pr } : {}) }); }
        finally { mark(j.id, j.log, ok ? 'SUCCEEDED' : j.stopped ? 'STOPPED' : 'FAILED'); if (j.root) await fs.promises.rm(j.root, { recursive: true, force: true, maxRetries: 3 }).catch(() => { }); }
      }
    } finally { job = null; free(); }
  }
  return {
    look,
    // card: the text that the person approved. A later change of the file by an agent does not change the job.
    // A finished job still cleans up its copy. A new wish for the same card then waits in the queue.
    add(id, card) { const d = read(id); if (!d || job?.id === id && !job.over || queue.some(q => q.id === id)) return false; write(id, { ...d, status: 'running', step: 'Waits for its turn', result: '' }); queue.push({ id, card }); work().catch(e => console.error('[code]', e.message)); return true; },
    stop(id) { const i = queue.findIndex(q => q.id === id); if (i >= 0) { queue.splice(i, 1); return true; } if (job?.id !== id || job.over) return false; job.stopped = true; if (job.child) end(job.child); return true; },
    has: id => job?.id === id || queue.some(q => q.id === id), refs: () => [job, ...queue].filter(Boolean).map(q => 'items/' + q.id)
  };
}
