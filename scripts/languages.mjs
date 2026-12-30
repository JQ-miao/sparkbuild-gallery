// Shared language codes, normalization, script-based auto-detection, and metadata hashing for SparkBuild Gallery.
import { createHash } from 'node:crypto';

export const SUPPORTED_LANGUAGES = ['zh-Hans', 'zh-Hant', 'en', 'ja', 'ko', 'de', 'fr'];

export const LANGUAGE_NAMES = {
  'zh-Hans': '简体中文',
  'zh-Hant': '繁體中文',
  en: 'English',
  ja: '日本語',
  ko: '한국어',
  de: 'Deutsch',
  fr: 'Français',
};

const TRADITIONAL_HINTS = new Set([...'體繁這說時來會為記網頁檔案個點與後發開關設備編譯刪語選單錄歷標題視圖樂預覽門問間經對動機電無應進現義產業專東兩書買習雲親僅從眾優傳價認讓議計訂訊許論試話該詳請讀課調談謝財責貨質購費資賬轉輕載較輸運還連適邏鐘錢錯鍵長閉聞閱隊際隨難風飛飯飲館驗']);
const SIMPLIFIED_HINTS = new Set([...'体简这说时来会为记网页档案个点与后发开关设备编译删语选单录历标题视图乐预览门问间经对动机电网应进现义产业专东两书买习云亲仅从众优传价认让议计订讯许论试话该详请读课调谈谢财责货质购费资账转轻载较输运还连适逻钟钱错键长闭闻阅队际随难风飞饭饮馆验']);

export function normalizeLanguage(raw) {
  if (typeof raw !== 'string') return null;
  const cleaned = raw.trim().replaceAll('_', '-');
  if (!cleaned) return null;
  const lower = cleaned.toLowerCase();
  if (lower === 'zh' || lower.startsWith('zh-hans') || lower.startsWith('zh-cn') || lower.startsWith('zh-sg')) {
    return 'zh-Hans';
  }
  if (lower.startsWith('zh-hant') || lower.startsWith('zh-tw') || lower.startsWith('zh-hk') || lower.startsWith('zh-mo')) {
    return 'zh-Hant';
  }
  const primary = lower.split('-')[0];
  if (['en', 'ja', 'ko', 'de', 'fr'].includes(primary)) return primary;
  return null;
}

export function normalizeLanguages(rawList, fallbackPrimary = null) {
  const seen = new Set();
  const result = [];
  if (Array.isArray(rawList)) {
    for (const item of rawList) {
      const code = normalizeLanguage(item);
      if (code && !seen.has(code)) {
        seen.add(code);
        result.push(code);
      }
    }
  }
  if (!result.length && fallbackPrimary) {
    const primary = normalizeLanguage(fallbackPrimary);
    if (primary) result.push(primary);
  }
  return result;
}

export function extractHtmlLang(html) {
  if (typeof html !== 'string' || !html) return null;
  const match = /<html\b[^>]*\blang\s*=\s*["']([^"']+)["']/i.exec(html);
  return match ? normalizeLanguage(match[1]) : null;
}

export function extractVisibleText(html) {
  if (typeof html !== 'string' || !html) return '';
  return html
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, ' ')
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 4000);
}

/**
 * Detects a work's primary UI language from its name, description, and index.html.
 * Script signals from real visible content take priority over boilerplate `<html lang>`.
 */
export function detectLanguage({ name = '', description = '', html = '' } = {}) {
  const htmlLang = extractHtmlLang(html);
  const sample = [name, description, extractVisibleText(html)].filter(Boolean).join('\n');

  let kana = 0;
  let hangul = 0;
  let han = 0;
  let trad = 0;
  let simp = 0;
  let germanHints = 0;
  let frenchHints = 0;

  for (const ch of sample) {
    const cp = ch.codePointAt(0);
    if ((cp >= 0x3040 && cp <= 0x309f) || (cp >= 0x30a0 && cp <= 0x30ff)) {
      kana++;
    } else if ((cp >= 0xac00 && cp <= 0xd7af) || (cp >= 0x1100 && cp <= 0x11ff)) {
      hangul++;
    } else if (cp >= 0x4e00 && cp <= 0x9fff) {
      han++;
      if (TRADITIONAL_HINTS.has(ch)) trad++;
      else if (SIMPLIFIED_HINTS.has(ch)) simp++;
    } else if ('äöüßÄÖÜ'.includes(ch)) {
      germanHints++;
    } else if ('àâçéèêëîïôùûÿœæÀÂÇÉÈÊËÎÏÔÙÛŸŒÆ'.includes(ch)) {
      frenchHints++;
    }
  }

  if (kana >= 2) return 'ja';
  if (hangul >= 2) return 'ko';
  if (han >= 2) {
    if (htmlLang === 'zh-Hant') return 'zh-Hant';
    if (trad > simp) return 'zh-Hant';
    return 'zh-Hans';
  }
  if (htmlLang && ['en', 'de', 'fr', 'ja', 'ko', 'zh-Hans', 'zh-Hant'].includes(htmlLang)) {
    return htmlLang;
  }
  if (germanHints >= 2 && germanHints > frenchHints) return 'de';
  if (frenchHints >= 2 && frenchHints >= germanHints) return 'fr';
  return 'en';
}

export function metadataSourceHash({ language, name, description }) {
  const payload = JSON.stringify({
    language: normalizeLanguage(language) ?? 'en',
    name: String(name ?? '').trim(),
    description: String(description ?? '').trim(),
  });
  return createHash('sha256').update(payload).digest('hex').slice(0, 16);
}
