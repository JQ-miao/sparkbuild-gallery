#!/usr/bin/env node
// Builds the gallery website: every work runs at apps/<login>/<slug>/, plus index.json and importable ZIPs.
import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { SUPPORTED_LANGUAGES, detectLanguage, metadataSourceHash, normalizeLanguage, normalizeLanguages } from './languages.mjs';
import { loadLocalCache } from './translate-metadata.mjs';

const args = Object.fromEntries(process.argv.slice(2).map((arg) => {
  const [key, ...value] = arg.replace(/^--/, '').split('=');
  return [key, value.join('=')];
}));
const out = args.out ?? '_site';
const base = (args.base ?? 'https://sparkbuild2026.github.io/sparkbuild-gallery/').replace(/\/?$/, '/');
const repository = args.repository ?? 'https://github.com/SparkBuild2026/sparkbuild-gallery';
const branch = args.branch ?? 'main';
const translationsPath = args.translations ?? (existsSync('translations/metadata.json') ? 'translations/metadata.json' : '');
// Keep in sync with GalleryCategory in the SparkBuild app and check-submission.mjs. `test` works are listed only in debug builds of the app.
const CATEGORIES = ['tools', 'life', 'learning', 'games', 'creative', 'finance', 'other', 'test'];

const translationCache = loadLocalCache(translationsPath);
const emittedTranslations = { format: 'sparkbuild.gallery.translations', formatVersion: 1, works: {} };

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
    const id = `${login}/${slug}`;
    const name = String(metadata.name ?? slug);
    const description = String(metadata.description ?? '');
    const htmlPath = join(folder, 'index.html');
    const html = existsSync(htmlPath) ? readFileSync(htmlPath, 'utf8') : '';
    const language = normalizeLanguage(metadata.language) ?? detectLanguage({ name, description, html });
    const languages = normalizeLanguages(metadata.languages, language);
    const sourceHash = metadataSourceHash({ language, name, description });

    const cached = translationCache.works[id];
    const i18n = {};
    if (cached && cached.sourceHash === sourceHash) {
      for (const code of SUPPORTED_LANGUAGES) {
        const entry = cached.translations[code];
        if (entry?.name) {
          i18n[code] = { name: entry.name, description: entry.description ?? '' };
        }
      }
    }
    if (Object.keys(i18n).length > 0) {
      i18n[language] = { name, description };
      emittedTranslations.works[id] = { sourceHash, translations: i18n };
    }

    const work = {
      id,
      name,
      description,
      author: String(metadata.author ?? login),
      slug,
      version: String(metadata.version ?? ''),
      category: CATEGORIES.includes(metadata.category) ? metadata.category : 'other',
      language,
      languages,
      icon: metadata.icon ?? null,
      license: metadata.license ?? null,
      nativeCapabilities: Array.isArray(metadata.nativeCapabilities) ? metadata.nativeCapabilities : [],
      url: `${base}${folder}/`,
      download: base + download,
      source: `${repository}/tree/${branch}/${folder}`,
      authorPage: own,
      submittedAt: firstChange(folder),
      updatedAt: lastChange(folder),
    };
    if (Object.keys(i18n).length > 0) {
      work.i18n = i18n;
    }
    works.push(work);
  }
}
works.sort((a, b) => (b.updatedAt ?? '').localeCompare(a.updatedAt ?? '') || a.id.localeCompare(b.id));

const index = {
  format: 'sparkbuild.gallery',
  formatVersion: 1,
  generatedAt: new Date().toISOString(),
  categories: CATEGORIES,
  languages: SUPPORTED_LANGUAGES,
  works,
};
writeFileSync(join(out, 'index.json'), JSON.stringify(index, null, 2) + '\n');
writeFileSync(join(out, 'translations.json'), JSON.stringify(emittedTranslations, null, 2) + '\n');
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
    return execFileSync('git', ['log', '-1', '--format=%cI', '--', folder], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim() || null;
  } catch {
    return null;
  }
}

/** When the work was accepted: the earliest commit on the published branch that touched its folder. */
function firstChange(folder) {
  try {
    const dates = execFileSync('git', ['log', '--format=%cI', '--reverse', '--', folder], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
    return dates.split('\n')[0] || null;
  } catch {
    return null;
  }
}
