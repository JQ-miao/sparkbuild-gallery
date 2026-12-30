import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { detectLanguage, metadataSourceHash, normalizeLanguage, normalizeLanguages, SUPPORTED_LANGUAGES } from './languages.mjs';
import { buildTranslationMap, extractJsonObject, resolveProvider, sanitizeCache } from './translate-metadata.mjs';

const REPO_ROOT = resolve(import.meta.dirname, '..');

test('normalizeLanguage maps common tags to the 7 supported codes', () => {
  assert.equal(normalizeLanguage('zh-CN'), 'zh-Hans');
  assert.equal(normalizeLanguage('zh_Hans'), 'zh-Hans');
  assert.equal(normalizeLanguage('zh'), 'zh-Hans');
  assert.equal(normalizeLanguage('zh-TW'), 'zh-Hant');
  assert.equal(normalizeLanguage('zh-HK'), 'zh-Hant');
  assert.equal(normalizeLanguage('en-US'), 'en');
  assert.equal(normalizeLanguage('ja-JP'), 'ja');
  assert.equal(normalizeLanguage('ko_KR'), 'ko');
  assert.equal(normalizeLanguage('de-DE'), 'de');
  assert.equal(normalizeLanguage('fr-CA'), 'fr');
  assert.equal(normalizeLanguage('es'), null);
  assert.equal(normalizeLanguage(''), null);
  assert.deepEqual(normalizeLanguages(['zh-CN', 'en-US', 'zh-Hans', 'invalid']), ['zh-Hans', 'en']);
});

test('detectLanguage identifies scripts accurately even with boilerplate html lang', () => {
  assert.equal(detectLanguage({ name: '语音备忘录', description: '记录你的日常语音笔记', html: '<html lang="en"><body>开始录音</body></html>' }), 'zh-Hans');
  assert.equal(detectLanguage({ name: '語音備忘錄', description: '記錄網頁檔案與設定編輯', html: '<html lang="zh-TW"><body>開始錄音</body></html>' }), 'zh-Hant');
  assert.equal(detectLanguage({ name: 'ボイスメモ', description: '毎日の音声メモを記録します', html: '<html><body>録音開始</body></html>' }), 'ja');
  assert.equal(detectLanguage({ name: '음성 메모', description: '매일 음성 메모를 기록하세요', html: '<html><body>녹음 시작</body></html>' }), 'ko');
  assert.equal(detectLanguage({ name: 'Notizen', description: 'Übersicht für tägliche Aufgaben', html: '<html lang="de"><body>Größe</body></html>' }), 'de');
  assert.equal(detectLanguage({ name: 'Notes', description: 'Créer des rappels élégants', html: '<html lang="fr"><body>Éditer</body></html>' }), 'fr');
  assert.equal(detectLanguage({ name: 'Voice Notes', description: 'Record short memos.', html: '<html lang="en"><body>Start</body></html>' }), 'en');
});

test('extractJsonObject handles raw and fenced responses', () => {
  assert.deepEqual(extractJsonObject('{"en":{"name":"Timer","description":"Focus"}}'), { en: { name: 'Timer', description: 'Focus' } });
  assert.deepEqual(extractJsonObject('```json\n{"ja":{"name":"タイマー","description":"集中"}}\n```'), { ja: { name: 'タイマー', description: '集中' } });
  assert.equal(extractJsonObject('not json'), null);
});

test('buildTranslationMap merges caches, respects local overrides, and calls provider only on miss', async () => {
  const work = {
    id: 'octo/timer',
    name: '番茄钟',
    description: '专注计时器',
    language: 'zh-Hans',
    sourceHash: metadataSourceHash({ language: 'zh-Hans', name: '番茄钟', description: '专注计时器' }),
  };

  let calls = 0;
  const fakeFetch = async () => {
    calls++;
    return {
      ok: true,
      async json() {
        return {
          choices: [{
            message: {
              content: JSON.stringify({
                'zh-Hant': { name: '番茄鐘', description: '專注計時器' },
                ja: { name: 'ポモドーロ', description: '集中タイマー' },
                ko: { name: '뽀모도로', description: '집중 타이머' },
                de: { name: 'Pomodoro', description: 'Fokus-Timer' },
                fr: { name: 'Pomodoro', description: 'Minuteur de concentration' },
              }),
            },
          }],
        };
      },
    };
  };

  const remoteCache = sanitizeCache({
    works: {
      'octo/timer': {
        sourceHash: work.sourceHash,
        translations: { en: { name: 'Remote Timer', description: 'Remote Focus' } },
      },
    },
  });
  const localCache = sanitizeCache({
    works: {
      'octo/timer': {
        sourceHash: work.sourceHash,
        translations: { en: { name: 'Pomodoro Timer', description: 'Focus timer' } },
      },
    },
  });

  const provider = resolveProvider({ GALLERY_TRANSLATE_API_KEY: 'test-key' });
  const built = await buildTranslationMap({
    works: [work],
    localCache,
    remoteCache,
    provider,
    fetchImpl: fakeFetch,
    log: () => {},
  });

  assert.equal(calls, 1);
  const entry = built.works['octo/timer'];
  assert.equal(entry.translations.en.name, 'Pomodoro Timer', 'local cache overrides remote cache');
  assert.equal(entry.translations['zh-Hans'].name, '番茄钟');
  assert.equal(entry.translations.ja.name, 'ポモドーロ');
  assert.equal(Object.keys(entry.translations).length, SUPPORTED_LANGUAGES.length);

  // Second run with full cache makes zero API calls.
  const second = await buildTranslationMap({
    works: [work],
    localCache: built,
    remoteCache: sanitizeCache(null),
    provider,
    fetchImpl: fakeFetch,
    log: () => {},
  });
  assert.equal(calls, 1, 'cached work must not call API again');
  assert.equal(second.works['octo/timer'].translations.fr.name, 'Pomodoro');
});

test('check-submission and build-site validate and emit language, languages, and i18n', () => {
  const dir = mkdtempSync(join(tmpdir(), 'sb-gallery-test-'));
  try {
    const workDir = join(dir, 'apps', 'octo', 'timer');
    mkdirSync(join(workDir, 'sparkbuild'), { recursive: true });
    mkdirSync(join(workDir, 'pocket-runtime'), { recursive: true });
    mkdirSync(join(dir, 'site'), { recursive: true });
    mkdirSync(join(dir, 'translations'), { recursive: true });

    writeFileSync(join(dir, 'site', 'index.html'), '<!doctype html><html></html>');
    writeFileSync(join(workDir, 'index.html'), '<!doctype html><html lang="zh-CN"><head><script src="pocket-runtime/bootstrap.js"></script></head><body><h1>番茄钟</h1></body></html>');
    writeFileSync(join(workDir, 'pocket-runtime', 'bootstrap.js'), '// runtime');
    writeFileSync(join(workDir, 'pocket.json'), JSON.stringify({ format: 'pocket.app', formatVersion: 2, app: { name: '番茄钟', description: '专注计时' }, runtime: { entry: 'index.html', sdkVersion: 2 }, capabilities: { required: [], optional: [] } }));
    writeFileSync(join(workDir, 'LICENSE.txt'), 'MIT License\n\nCopyright (c) 2026 Octo\n');
    writeFileSync(join(workDir, 'sparkbuild', 'app.json'), JSON.stringify({
      format: 'sparkbuild.app',
      formatVersion: 1,
      name: '番茄钟',
      description: '专注计时',
      author: 'octo',
      slug: 'timer',
      version: '1.0.0',
      category: 'tools',
      language: 'zh-Hans',
      languages: ['zh-Hans'],
      license: 'MIT',
    }));

    const changedFile = join(dir, 'changed.tsv');
    writeFileSync(changedFile, [
      'A\tapps/octo/timer/index.html',
      'A\tapps/octo/timer/pocket-runtime/bootstrap.js',
      'A\tapps/octo/timer/pocket.json',
      'A\tapps/octo/timer/LICENSE.txt',
      'A\tapps/octo/timer/sparkbuild/app.json',
    ].join('\n') + '\n');
    const reportFile = join(dir, 'report.md');
    execFileSync(process.execPath, [
      join(REPO_ROOT, 'scripts', 'check-submission.mjs'),
      `--root=${dir}`,
      `--changed=${changedFile}`,
      '--author=octo',
      '--association=NONE',
      `--report=${reportFile}`,
    ]);
    const report = readFileSync(reportFile, 'utf8');
    assert.match(report, /All automated checks passed/);
    assert.match(report, /zh-Hans/);

    const hash = metadataSourceHash({ language: 'zh-Hans', name: '番茄钟', description: '专注计时' });
    const cacheFile = join(dir, 'translations', 'metadata.json');
    writeFileSync(cacheFile, JSON.stringify({
      format: 'sparkbuild.gallery.translations',
      formatVersion: 1,
      works: {
        'octo/timer': {
          sourceHash: hash,
          translations: {
            en: { name: 'Pomodoro Timer', description: 'Focus timer' },
            ja: { name: 'ポモドーロ', description: '集中タイマー' },
          },
        },
      },
    }));

    execFileSync(process.execPath, [
      join(REPO_ROOT, 'scripts', 'build-site.mjs'),
      '--out=_site',
      `--translations=${cacheFile}`,
    ], { cwd: dir });

    const index = JSON.parse(readFileSync(join(dir, '_site', 'index.json'), 'utf8'));
    assert.deepEqual(index.languages, SUPPORTED_LANGUAGES);
    assert.equal(index.works.length, 1);
    assert.equal(index.works[0].language, 'zh-Hans');
    assert.deepEqual(index.works[0].languages, ['zh-Hans']);
    assert.equal(index.works[0].i18n.en.name, 'Pomodoro Timer');
    assert.equal(index.works[0].i18n['zh-Hans'].name, '番茄钟');
    const translationsOut = JSON.parse(readFileSync(join(dir, '_site', 'translations.json'), 'utf8'));
    assert.equal(translationsOut.works['octo/timer'].sourceHash, hash);

    // Invalid language should fail check-submission.
    writeFileSync(join(workDir, 'sparkbuild', 'app.json'), JSON.stringify({
      format: 'sparkbuild.app',
      formatVersion: 1,
      name: '番茄钟',
      description: '专注计时',
      author: 'octo',
      slug: 'timer',
      version: '1.0.0',
      category: 'tools',
      language: 'xx-invalid',
      license: 'MIT',
    }));
    assert.throws(() => {
      execFileSync(process.execPath, [
        join(REPO_ROOT, 'scripts', 'check-submission.mjs'),
        `--root=${dir}`,
        `--changed=${changedFile}`,
        '--author=octo',
        '--association=NONE',
        `--report=${reportFile}`,
      ], { stdio: 'pipe' });
    });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
