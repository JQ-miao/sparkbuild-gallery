#!/usr/bin/env node
// Translates gallery work metadata (name & description) into all 7 SparkBuild languages.
// Zero dependencies (Node 22 built-in fetch). Never modifies author files under apps/.
//
// Usage:
//   node scripts/translate-metadata.mjs \
//     [--apps=apps] \
//     [--cache=translations/metadata.json] \
//     [--remote-cache=https://sparkbuild2026.github.io/sparkbuild-gallery/translations.json] \
//     [--out=translations-built.json] \
//     [--write-cache]
//
// Environment variables (optional; if none are set, reuses cached translations cleanly):
//   GALLERY_TRANSLATE_API_KEY   OpenAI-compatible API key (OpenAI, DeepSeek, OpenRouter, etc.)
//   GALLERY_TRANSLATE_BASE_URL  Optional base URL (default: https://api.openai.com/v1)
//   GALLERY_TRANSLATE_MODEL     Optional model name (default: gpt-4o-mini)
//   GEMINI_API_KEY              Alternative: Google Gemini API key
//   GEMINI_TRANSLATE_MODEL      Optional Gemini model (default: gemini-2.5-flash)
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { LANGUAGE_NAMES, SUPPORTED_LANGUAGES, detectLanguage, metadataSourceHash, normalizeLanguage } from './languages.mjs';

export function listWorks(appsDir = 'apps') {
  const works = [];
  if (!existsSync(appsDir)) return works;
  for (const login of listDirs(appsDir)) {
    for (const slug of listDirs(join(appsDir, login))) {
      const folder = join(appsDir, login, slug);
      const metadataPath = join(folder, 'sparkbuild', 'app.json');
      if (!existsSync(metadataPath)) continue;
      let metadata;
      try { metadata = JSON.parse(readFileSync(metadataPath, 'utf8')); } catch { continue; }
      const htmlPath = join(folder, 'index.html');
      const html = existsSync(htmlPath) ? readFileSync(htmlPath, 'utf8') : '';
      const name = String(metadata.name ?? slug).trim();
      const description = String(metadata.description ?? '').trim();
      const language = normalizeLanguage(metadata.language) ?? detectLanguage({ name, description, html });
      works.push({
        id: `${login}/${slug}`,
        folder,
        name,
        description,
        language,
        sourceHash: metadataSourceHash({ language, name, description }),
      });
    }
  }
  return works;
}

export function sanitizeCache(raw) {
  const works = {};
  const source = raw && typeof raw === 'object' && raw.works && typeof raw.works === 'object' ? raw.works : raw;
  if (!source || typeof source !== 'object') return { format: 'sparkbuild.gallery.translations', formatVersion: 1, works };
  for (const [id, entry] of Object.entries(source)) {
    if (!entry || typeof entry !== 'object') continue;
    const sourceHash = typeof entry.sourceHash === 'string' ? entry.sourceHash : '';
    const rawTranslations = entry.translations && typeof entry.translations === 'object' ? entry.translations : {};
    const translations = {};
    for (const [lang, value] of Object.entries(rawTranslations)) {
      const code = normalizeLanguage(lang);
      if (!code || !value || typeof value !== 'object') continue;
      const name = typeof value.name === 'string' ? value.name.trim() : '';
      const description = typeof value.description === 'string' ? value.description.trim() : '';
      if (name || description) translations[code] = { name, description };
    }
    if (sourceHash && Object.keys(translations).length) {
      works[id] = { sourceHash, translations };
    }
  }
  return { format: 'sparkbuild.gallery.translations', formatVersion: 1, works };
}

export function loadLocalCache(cachePath) {
  if (!cachePath || !existsSync(cachePath)) return sanitizeCache(null);
  try {
    return sanitizeCache(JSON.parse(readFileSync(cachePath, 'utf8')));
  } catch {
    return sanitizeCache(null);
  }
}

export async function loadRemoteCache(url, fetchImpl = fetch) {
  if (!url || !/^https:\/\/[^\s]+$/i.test(url)) return sanitizeCache(null);
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 15_000);
    const response = await fetchImpl(url, { signal: controller.signal, headers: { Accept: 'application/json' } });
    clearTimeout(timer);
    if (!response.ok) return sanitizeCache(null);
    return sanitizeCache(await response.json());
  } catch {
    return sanitizeCache(null);
  }
}

export function resolveProvider(env = process.env) {
  const openAiKey = (env.GALLERY_TRANSLATE_API_KEY ?? '').trim();
  if (openAiKey) {
    const baseUrl = (env.GALLERY_TRANSLATE_BASE_URL ?? 'https://api.openai.com/v1').trim().replace(/\/+$/, '');
    const model = (env.GALLERY_TRANSLATE_MODEL ?? 'gpt-4o-mini').trim() || 'gpt-4o-mini';
    return { kind: 'openai', apiKey: openAiKey, baseUrl, model };
  }
  const geminiKey = (env.GEMINI_API_KEY ?? '').trim();
  if (geminiKey) {
    const model = (env.GEMINI_TRANSLATE_MODEL ?? 'gemini-2.5-flash').trim() || 'gemini-2.5-flash';
    return { kind: 'gemini', apiKey: geminiKey, model };
  }
  return null;
}

export function buildPrompt(work, targets) {
  const targetList = targets.map((code) => `"${code}" (${LANGUAGE_NAMES[code]})`).join(', ');
  return [
    'Translate this SparkBuild mini-app gallery listing (name and description) into the requested languages.',
    'Return ONLY a single valid JSON object mapping each requested language code to {"name": "...", "description": "..."}.',
    'Rules:',
    '- Keep app names natural, concise, and idiomatic in each target language (do not add quotes or explanations).',
    '- If description is empty, return "" for description.',
    '- Preserve brand names, acronyms, and technical terms cleanly.',
    '- Do not wrap the JSON in markdown code fences.',
    '',
    `Source language: ${work.language} (${LANGUAGE_NAMES[work.language] ?? work.language})`,
    `Target languages: ${targetList}`,
    `Source JSON: ${JSON.stringify({ name: work.name, description: work.description })}`,
  ].join('\n');
}

export function extractJsonObject(rawText) {
  const trimmed = String(rawText ?? '').trim();
  if (!trimmed) return null;
  const fenced = /```(?:json)?\s*([\s\S]*?)```/i.exec(trimmed);
  const candidate = fenced ? fenced[1].trim() : trimmed;
  try {
    const parsed = JSON.parse(candidate);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : null;
  } catch {
    const start = candidate.indexOf('{');
    const end = candidate.lastIndexOf('}');
    if (start >= 0 && end > start) {
      try {
        const parsed = JSON.parse(candidate.slice(start, end + 1));
        return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : null;
      } catch {
        return null;
      }
    }
    return null;
  }
}

export async function translateWorkWithProvider(work, targets, provider, fetchImpl = fetch) {
  if (!provider || !targets.length) return {};
  const prompt = buildPrompt(work, targets);
  let text = '';

  if (provider.kind === 'openai') {
    const response = await fetchImpl(`${provider.baseUrl}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${provider.apiKey}`,
      },
      body: JSON.stringify({
        model: provider.model,
        temperature: 0.2,
        response_format: { type: 'json_object' },
        messages: [
          { role: 'system', content: 'You are a precise software localization translator. Output strict JSON only.' },
          { role: 'user', content: prompt },
        ],
      }),
    });
    if (!response.ok) throw new Error(`OpenAI-compatible translation HTTP ${response.status}`);
    const body = await response.json();
    text = body?.choices?.[0]?.message?.content ?? '';
  } else if (provider.kind === 'gemini') {
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(provider.model)}:generateContent?key=${encodeURIComponent(provider.apiKey)}`;
    const response = await fetchImpl(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ role: 'user', parts: [{ text: prompt }] }],
        generationConfig: { temperature: 0.2, responseMimeType: 'application/json' },
      }),
    });
    if (!response.ok) throw new Error(`Gemini translation HTTP ${response.status}`);
    const body = await response.json();
    text = body?.candidates?.[0]?.content?.parts?.map((p) => p.text ?? '').join('') ?? '';
  }

  const parsed = extractJsonObject(text);
  if (!parsed) throw new Error('Translation response was not valid JSON');

  const out = {};
  for (const target of targets) {
    const item = parsed[target];
    if (!item || typeof item !== 'object') continue;
    const name = typeof item.name === 'string' ? item.name.trim() : '';
    const description = typeof item.description === 'string' ? item.description.trim() : '';
    if (name) out[target] = { name, description: work.description ? description : '' };
  }
  return out;
}

export async function buildTranslationMap({
  works,
  localCache,
  remoteCache,
  provider,
  fetchImpl = fetch,
  log = console.log,
  warn = console.warn,
}) {
  const result = { format: 'sparkbuild.gallery.translations', formatVersion: 1, works: {} };
  let translatedCount = 0;
  let reusedCount = 0;
  let skippedMissingKey = 0;

  for (const work of works) {
    const merged = {};
    const remoteEntry = remoteCache?.works?.[work.id];
    if (remoteEntry && remoteEntry.sourceHash === work.sourceHash) {
      Object.assign(merged, remoteEntry.translations);
    }
    const localEntry = localCache?.works?.[work.id];
    if (localEntry && localEntry.sourceHash === work.sourceHash) {
      Object.assign(merged, localEntry.translations);
    }
    merged[work.language] = { name: work.name, description: work.description };

    const missing = SUPPORTED_LANGUAGES.filter((code) => !merged[code] || !merged[code].name);
    if (!missing.length) {
      reusedCount++;
    } else if (provider) {
      try {
        const fresh = await translateWorkWithProvider(work, missing, provider, fetchImpl);
        Object.assign(merged, fresh);
        translatedCount++;
      } catch (error) {
        warn(`Warning: could not translate ${work.id}: ${error.message}`);
      }
    } else {
      skippedMissingKey++;
    }

    const ordered = {};
    for (const code of SUPPORTED_LANGUAGES) {
      if (merged[code]?.name) ordered[code] = merged[code];
    }
    result.works[work.id] = { sourceHash: work.sourceHash, translations: ordered };
  }

  log(`Metadata translations: ${works.length} work(s), ${reusedCount} cached, ${translatedCount} newly translated${skippedMissingKey ? `, ${skippedMissingKey} awaiting API key` : ''}.`);
  return result;
}

function listDirs(dir) {
  return readdirSync(dir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && !entry.name.startsWith('.'))
    .map((entry) => entry.name)
    .sort();
}

async function main() {
  const args = Object.fromEntries(process.argv.slice(2).map((arg) => {
    const [key, ...value] = arg.replace(/^--/, '').split('=');
    return [key, value.length ? value.join('=') : 'true'];
  }));
  const appsDir = args.apps ?? 'apps';
  const cachePath = args.cache ?? 'translations/metadata.json';
  const outPath = args.out ?? '';
  const writeCache = args['write-cache'] === 'true';

  const works = listWorks(appsDir);
  const localCache = loadLocalCache(cachePath);
  const remoteCache = await loadRemoteCache(args['remote-cache'] ?? '');
  const provider = resolveProvider(process.env);

  const built = await buildTranslationMap({ works, localCache, remoteCache, provider });
  const serialized = JSON.stringify(built, null, 2) + '\n';

  if (outPath) {
    mkdirSync(dirname(outPath), { recursive: true });
    writeFileSync(outPath, serialized);
  }
  if (writeCache) {
    mkdirSync(dirname(cachePath), { recursive: true });
    writeFileSync(cachePath, serialized);
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  await main();
}
