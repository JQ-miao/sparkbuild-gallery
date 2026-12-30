#!/usr/bin/env node
// Withdraws merged works: deletes apps/<login>/<slug>/ in one commit. Pushing is left to the caller.
// Usage: node scripts/remove-work.mjs --works="login/slug, login/other" --reason="test submission" [--dry-run]
//        node scripts/remove-work.mjs --list
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const args = Object.fromEntries(process.argv.slice(2).map((arg) => {
  const [key, ...value] = arg.replace(/^--/, '').split('=');
  return [key, value.length ? value.join('=') : 'true'];
}));
const LOGIN = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})$/;
const SLUG = /^[A-Za-z0-9._-]{1,100}$/;

if (args.list === 'true') {
  for (const login of list('apps')) for (const slug of list(join('apps', login))) console.log(`${login}/${slug}`);
  process.exit(0);
}

const ids = String(args.works ?? '').split(/[\s,]+/).filter(Boolean)
  .map((id) => id.replace(/^apps\//, '').replace(/\/$/, ''));
if (!ids.length) fail('Pass --works="login/slug" (comma or space separated), or --list.');

const folders = [...new Set(ids.map((id) => {
  const [login, slug, ...rest] = id.split('/');
  if (rest.length || !LOGIN.test(login ?? '') || !SLUG.test(slug ?? '') || slug === '.' || slug === '..') fail(`Not a work id: ${id}`);
  const folder = `apps/${login}/${slug}`;
  if (!existsSync(join(folder, 'sparkbuild', 'app.json'))) fail(`No work at ${folder}/`);
  return folder;
}))];

for (const folder of folders) console.log(`remove ${folder}/`);
if (args['dry-run'] === 'true') process.exit(0);

execFileSync('git', ['rm', '-r', '-q', '--', ...folders], { stdio: 'inherit' });
const cacheFile = 'translations/metadata.json';
if (existsSync(cacheFile)) {
  try {
    const cache = JSON.parse(readFileSync(cacheFile, 'utf8'));
    let pruned = false;
    for (const folder of folders) {
      const id = folder.slice('apps/'.length);
      if (cache?.works && id in cache.works) {
        delete cache.works[id];
        pruned = true;
      }
    }
    if (pruned) {
      writeFileSync(cacheFile, JSON.stringify(cache, null, 2) + '\n');
      execFileSync('git', ['add', cacheFile], { stdio: 'inherit' });
    }
  } catch {}
}
const reason = String(args.reason ?? '').trim();
const subject = folders.length === 1 ? `Remove ${folders[0].slice('apps/'.length)}` : `Remove ${folders.length} works`;
const body = [...(folders.length > 1 ? folders.map((folder) => `- ${folder}`) : []), ...(reason && reason !== 'true' ? [`Reason: ${reason}`] : [])];
execFileSync('git', ['commit', '-q', '-m', subject, ...(body.length ? ['-m', body.join('\n')] : [])], { stdio: 'inherit' });
console.log(`Committed: ${subject}`);

function list(dir) {
  if (!existsSync(dir)) return [];
  return readdirSync(dir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && !entry.name.startsWith('.'))
    .map((entry) => entry.name)
    .sort();
}

function fail(message) {
  console.error(message);
  process.exit(1);
}
