#!/usr/bin/env node
// Checks a gallery pull request. The submission checkout is read as data only and never executed.
// Rules mirror the SparkBuild app (RuntimeRules / AppSource.normalizing / GitHubSitePackage.galleryFiles).
import { existsSync, lstatSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { SUPPORTED_LANGUAGES, normalizeLanguage } from './languages.mjs';

const args = Object.fromEntries(process.argv.slice(2).map((arg) => {
  const [key, ...value] = arg.replace(/^--/, '').split('=');
  return [key, value.join('=')];
}));
const root = args.root ?? 'pr';
const author = (args.author ?? '').toLowerCase();
const maintainer = ['OWNER', 'MEMBER', 'COLLABORATOR'].includes(args.association);
const changes = readFileSync(args.changed, 'utf8').split('\n').filter(Boolean).map((line) => {
  const [status, path, previous] = line.split('\t');
  return { status, path, previous: previous || null };
});

const MB = 1024 * 1024;
const LIMITS = { file: 5 * MB, work: 25 * MB, files: 500 };
const TEXT_EXT = ['html', 'css', 'js', 'svg', 'json', 'txt', 'md', 'csv'];
const BINARY_EXT = ['png', 'jpg', 'jpeg', 'gif', 'webp', 'heic', 'heif', 'tiff', 'tif', 'bmp', 'avif', 'ico', 'pdf', 'docx'];
const HOST_FILES = new Set(['LICENSE.txt', 'pocket.info.json', 'pocket-runtime/bootstrap.js', 'sparkbuild/app.json']);
const REQUIRED = ['index.html', 'pocket.json', 'pocket-runtime/bootstrap.js', 'LICENSE.txt', 'sparkbuild/app.json'];
const SLUG = /^[A-Za-z0-9._-]{1,100}$/;
const CATEGORIES = ['tools', 'life', 'learning', 'games', 'creative', 'finance', 'other', 'test'];
const SOURCE_PATH = /^[A-Za-z0-9_./-]+$/;
const SECRETS = [
  /sk-(?:ant-|proj-)?[A-Za-z0-9_-]{20,}/g,
  /gh[pousr]_[A-Za-z0-9]{30,}/g,
  /github_pat_[A-Za-z0-9_]{20,}/g,
  /AKIA[0-9A-Z]{16}/g,
  /AIza[0-9A-Za-z_-]{35}/g,
  /xox[abprs]-[A-Za-z0-9-]{10,}/g,
  /-----BEGIN [A-Z ]*PRIVATE KEY-----/g,
];

const errors = [];
const warnings = [];
const works = [];
const code = (text) => '`' + String(text).replaceAll('`', "'") + '`';

const workOf = (path) => {
  const match = /^apps\/([^/]+)\/([^/]+)\/.+$/.exec(path);
  return match ? { login: match[1], slug: match[2], key: `apps/${match[1]}/${match[2]}/` } : null;
};

// Where the pull request writes: contributors only touch their own folder, one work at a time.
const touched = new Set();
for (const change of changes) {
  for (const path of [change.path, change.previous].filter(Boolean)) {
    const work = workOf(path);
    if (!work) {
      if (!maintainer) errors.push(`${code(path)}: submissions may only change files under ${code(`apps/${author}/<name>/`)}.`);
      continue;
    }
    if (!maintainer && work.login !== author) {
      errors.push(`${code(path)}: you can only add or change works in ${code(`apps/${author}/`)}.`);
    }
    touched.add(work.key);
  }
}
if (!maintainer && touched.size > 1) errors.push(`Submit one work per pull request; this one changes ${touched.size}.`);

for (const key of [...touched].sort()) {
  const dir = join(root, key);
  if (!isRealDirectory(root, key)) {
    if (existsSync(dir)) errors.push(`${code(key)}: the folder must be a real directory.`);
    else works.push(`- ${code(key)}: removed`);
    continue;
  }
  checkWork(key, dir);
}

const report = [
  '## SparkBuild gallery check',
  '',
  errors.length ? `❌ ${errors.length} problem${errors.length === 1 ? '' : 's'} must be fixed before review.` : '✅ All automated checks passed. A maintainer will review the submission.',
  '',
];
if (works.length) report.push('### Works', '', ...works, '');
if (errors.length) report.push('### Problems', '', ...errors.map((line) => `- ${line}`), '');
if (warnings.length) report.push('### Notes', '', ...warnings.map((line) => `- ${line}`), '');
report.push('<sub>Submissions from the SparkBuild app pass these checks automatically. Every work is still reviewed by a person.</sub>', '');
writeFileSync(args.report ?? 'report.md', report.join('\n'));
console.log(report.join('\n'));
process.exitCode = errors.length ? 1 : 0;

function checkWork(key, dir) {
  const [, login, slug] = key.split('/');
  const problem = (message) => errors.push(`${code(key)}: ${message}`);
  if (!SLUG.test(slug) || slug === '.' || slug === '..' || slug.toLowerCase().endsWith('.git')) {
    problem('the folder name may only use letters, digits, “-”, “_” or “.”, up to 100 characters.');
  }

  const files = [];
  walk(dir, '', files, problem);
  const total = files.reduce((sum, file) => sum + file.size, 0);
  if (files.length > LIMITS.files) problem(`too many files (${files.length}; limit ${LIMITS.files}).`);
  if (total > LIMITS.work) problem(`the work is ${size(total)}; the limit is ${size(LIMITS.work)}.`);

  const paths = new Set(files.map((file) => file.path));
  const lower = new Set();
  for (const file of files) {
    if (!lower.add(file.path.toLowerCase())) problem(`${code(file.path)} differs from another file only by letter case.`);
    if (file.size > LIMITS.file) problem(`${code(file.path)} is ${size(file.size)}; each file may be at most ${size(LIMITS.file)}.`);
    if (HOST_FILES.has(file.path)) continue;
    if (file.path.startsWith('pocket-runtime/') || file.path.startsWith('sparkbuild/')) {
      problem(`${code(file.path)} is in a folder reserved for SparkBuild.`);
      continue;
    }
    const ext = file.path.includes('.') ? file.path.split('.').pop().toLowerCase() : '';
    if (!SOURCE_PATH.test(file.path) || file.path.includes('..') || file.path.includes('//')) {
      problem(`${code(file.path)}: file names may only use ASCII letters, digits, “_”, “-”, “.” and “/”.`);
    } else if (![...TEXT_EXT, ...BINARY_EXT].includes(ext)) {
      problem(`${code(file.path)}: .${ext || '(none)'} files are not supported.`);
    } else if (BINARY_EXT.includes(ext) && !file.path.startsWith('assets/')) {
      problem(`${code(file.path)}: images and documents belong in ${code('assets/')}.`);
    }
  }
  for (const required of REQUIRED) if (!paths.has(required)) problem(`${code(required)} is missing.`);

  const texts = new Map();
  for (const file of files) {
    const ext = file.path.split('.').pop().toLowerCase();
    if (!TEXT_EXT.includes(ext)) continue;
    if (file.size > LIMITS.file) continue;
    const text = readFileSync(file.full, 'utf8');
    texts.set(file.path, text);
    for (const pattern of SECRETS) {
      for (const match of text.matchAll(pattern)) {
        const line = text.slice(0, match.index).split('\n').length;
        problem(`${code(`${file.path}:${line}`)} looks like a secret key (${code(match[0].slice(0, 6) + '…')}). Remove it and revoke the key.`);
      }
    }
    if (ext === 'json') {
      try { JSON.parse(text); } catch { problem(`${code(file.path)} is not valid JSON.`); }
    }
  }

  const manifest = parse(texts.get('pocket.json'));
  if (manifest) {
    if (manifest.format !== 'pocket.app') problem(`${code('pocket.json')} must use format ${code('pocket.app')}.`);
    if (!String(manifest.app?.name ?? '').trim()) problem(`${code('pocket.json')} needs an app name.`);
    if (manifest.runtime?.entry !== 'index.html') problem(`${code('pocket.json')} must use ${code('index.html')} as its entry.`);
  }

  const metadata = parse(texts.get('sparkbuild/app.json'));
  if (metadata) {
    if (metadata.format !== 'sparkbuild.app') problem(`${code('sparkbuild/app.json')} must use format ${code('sparkbuild.app')}.`);
    if (metadata.license !== 'MIT') problem('gallery works must be released under the MIT License.');
    if (String(metadata.author ?? '').toLowerCase() !== login) problem(`${code('sparkbuild/app.json')} names author ${code(metadata.author)}, but the folder belongs to ${code(login)}.`);
    if (metadata.slug !== slug) problem(`${code('sparkbuild/app.json')} names slug ${code(metadata.slug)}, but the folder is ${code(slug)}.`);
    if (!String(metadata.name ?? '').trim()) problem(`${code('sparkbuild/app.json')} needs a name.`);
    if (metadata.category === undefined) {
      warnings.push(`${code(key)}: no category; it will be listed under ${code('other')}.`);
    } else if (!CATEGORIES.includes(metadata.category)) {
      problem(`${code('sparkbuild/app.json')} category must be one of ${CATEGORIES.map(code).join(', ')}.`);
    }
    if (metadata.language !== undefined) {
      if (typeof metadata.language !== 'string' || !normalizeLanguage(metadata.language)) {
        problem(`${code('sparkbuild/app.json')} language must be one of ${SUPPORTED_LANGUAGES.map(code).join(', ')}.`);
      }
    }
    if (metadata.languages !== undefined) {
      if (!Array.isArray(metadata.languages) || metadata.languages.length === 0 ||
          metadata.languages.some((item) => typeof item !== 'string' || !normalizeLanguage(item))) {
        problem(`${code('sparkbuild/app.json')} languages must be a non-empty list of ${SUPPORTED_LANGUAGES.map(code).join(', ')}.`);
      }
    }
  }

  const license = texts.get('LICENSE.txt') ?? '';
  if (paths.has('LICENSE.txt') && !(/MIT License/.test(license) && /Copyright \(c\)/.test(license))) {
    problem(`${code('LICENSE.txt')} must be the MIT License with a copyright line.`);
  }

  const index = texts.get('index.html') ?? '';
  if (paths.has('index.html') && !index.includes('pocket-runtime/bootstrap.js')) {
    problem(`${code('index.html')} does not load ${code('pocket-runtime/bootstrap.js')}; submit from the SparkBuild app so the page runs in a browser.`);
  }
  for (const [path, text] of texts) {
    if (!path.endsWith('.html')) continue;
    if (/<iframe\b/i.test(text)) problem(`${code(path)} uses an iframe, which SparkBuild does not support.`);
    if (/<(script|link)\b[^>]*\b(src|href)\s*=\s*["']http:\/\//i.test(text)) problem(`${code(path)} loads an insecure http:// resource.`);
    const remote = [...text.matchAll(/<(?:script|link)\b[^>]*\b(?:src|href)\s*=\s*["']https:\/\/([^/"']+)/gi)].map((match) => match[1]);
    if (remote.length) warnings.push(`${code(key + path)} loads code from ${[...new Set(remote)].map(code).join(', ')}.`);
  }

  const capabilities = Array.isArray(metadata?.nativeCapabilities) && metadata.nativeCapabilities.length
    ? ` · app only: ${metadata.nativeCapabilities.join(', ')}` : '';
  const name = metadata?.name ?? manifest?.app?.name ?? slug;
  const category = CATEGORIES.includes(metadata?.category) ? ` · ${metadata.category}` : '';
  const langList = Array.isArray(metadata?.languages) ? metadata.languages.map(normalizeLanguage).filter(Boolean) : [];
  const primaryLang = normalizeLanguage(metadata?.language) ?? langList[0] ?? null;
  const langLabel = langList.length > 1 ? ` · multi (${[...new Set(langList)].join(', ')})` : (primaryLang ? ` · ${primaryLang}` : '');
  works.push(`- ${code(key)}: **${escapeMarkdown(name)}** v${escapeMarkdown(metadata?.version ?? '?')} by @${login}${category}${langLabel}${capabilities} · ${files.length} files, ${size(total)}`);
}

function walk(dir, prefix, files, problem) {
  for (const name of readdirSync(dir).sort()) {
    const path = prefix + name;
    const full = join(dir, name);
    const stat = lstatSync(full);
    if (name.startsWith('.')) { problem(`hidden file ${code(path)} is not allowed.`); continue; }
    if (stat.isSymbolicLink()) { problem(`${code(path)} is a symbolic link.`); continue; }
    if (stat.isDirectory()) { walk(full, path + '/', files, problem); continue; }
    if (!stat.isFile()) { problem(`${code(path)} is not a regular file.`); continue; }
    files.push({ path, full, size: stat.size });
  }
}

/** Every component must be a real directory, so a symlink cannot point the checks elsewhere. */
function isRealDirectory(base, relative) {
  let current = base;
  for (const part of relative.split('/').filter(Boolean)) {
    current = join(current, part);
    if (!existsSync(current)) return false;
    const stat = lstatSync(current);
    if (stat.isSymbolicLink() || !stat.isDirectory()) return false;
  }
  return true;
}

function parse(text) {
  if (text === undefined) return null;
  try { return JSON.parse(text); } catch { return null; }
}

function size(bytes) {
  return bytes >= MB ? `${(bytes / MB).toFixed(1)} MB` : `${Math.ceil(bytes / 1024)} KB`;
}

function escapeMarkdown(text) {
  return String(text).replace(/[\\`*_[\]<>|]/g, (character) => '\\' + character).replace(/\s+/g, ' ').slice(0, 120);
}
