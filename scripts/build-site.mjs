#!/usr/bin/env node
// Builds the gallery website: every work runs at apps/<login>/<slug>/, plus index.json and importable ZIPs.
import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const args = Object.fromEntries(process.argv.slice(2).map((arg) => {
  const [key, ...value] = arg.replace(/^--/, '').split('=');
  return [key, value.join('=')];
}));
const out = args.out ?? '_site';
const base = (args.base ?? 'https://sparkbuild2026.github.io/sparkbuild-gallery/').replace(/\/?$/, '/');
const repository = args.repository ?? 'https://github.com/SparkBuild2026/sparkbuild-gallery';
const branch = args.branch ?? 'main';

rmSync(out, { recursive: true, force: true });
mkdirSync(join(out, 'downloads'), { recursive: true });
cpSync('site', out, { recursive: true });
writeFileSync(join(out, '.nojekyll'), '');

const works = [];
for (const login of list('apps')) {
  for (const slug of list(join('apps', login))) {
    const folder = join('apps', login, slug);
    const metadataPath = join(folder, 'sparkbuild', 'app.json');
    if (!existsSync(metadataPath)) {
      console.warn(`skip ${folder}: no sparkbuild/app.json`);
      continue;
    }
    let metadata;
    try { metadata = JSON.parse(readFileSync(metadataPath, 'utf8')); } catch {
      console.warn(`skip ${folder}: invalid sparkbuild/app.json`);
      continue;
    }
    cpSync(folder, join(out, folder), { recursive: true });
    const download = `downloads/${login}--${slug}.zip`;
    zipForImport(folder, join(process.cwd(), out, download));
    const own = /^https:\/\/[^\s"'<>]+$/.test(metadata.url ?? '') && !metadata.url.startsWith(base) ? metadata.url : null;
    works.push({
      id: `${login}/${slug}`,
      name: String(metadata.name ?? slug),
      description: String(metadata.description ?? ''),
      author: String(metadata.author ?? login),
      slug,
      version: String(metadata.version ?? ''),
      icon: metadata.icon ?? null,
      license: metadata.license ?? null,
      nativeCapabilities: Array.isArray(metadata.nativeCapabilities) ? metadata.nativeCapabilities : [],
      url: `${base}${folder}/`,
      download: base + download,
      source: `${repository}/tree/${branch}/${folder}`,
      authorPage: own,
      updatedAt: lastChange(folder),
    });
  }
}
works.sort((a, b) => (b.updatedAt ?? '').localeCompare(a.updatedAt ?? '') || a.id.localeCompare(b.id));

const index = { format: 'sparkbuild.gallery', formatVersion: 1, generatedAt: new Date().toISOString(), works };
writeFileSync(join(out, 'index.json'), JSON.stringify(index, null, 2) + '\n');
console.log(`Built ${works.length} work${works.length === 1 ? '' : 's'} into ${out}`);

function list(dir) {
  if (!existsSync(dir)) return [];
  return readdirSync(dir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && !entry.name.startsWith('.'))
    .map((entry) => entry.name)
    .sort();
}

/** The work's folder imports into the app as-is, except gallery metadata, which would become a project file. */
function zipForImport(folder, destination) {
  execFileSync('zip', ['-q', '-r', '-X', '-D', destination, '.', '-x', 'sparkbuild/*'], { cwd: folder });
}

function lastChange(folder) {
  try {
    return execFileSync('git', ['log', '-1', '--format=%cI', '--', folder], { encoding: 'utf8' }).trim() || null;
  } catch {
    return null;
  }
}
