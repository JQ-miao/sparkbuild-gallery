# SparkBuild Gallery · 作品库

[![Made with SparkBuild](https://img.shields.io/badge/Made%20with-SparkBuild-067a5c)](https://apps.apple.com/app/id6821768303)

Community mini apps made with [SparkBuild](https://apps.apple.com/app/id6821768303). Try them in a browser at **https://sparkbuild2026.github.io/sparkbuild-gallery/**, or download one and keep improving it in the app.

社区用 SparkBuild（口袋小程序）做的小程序。可以在浏览器里直接体验，也能下载后导入 App 继续改。

## Use a work · 使用作品

- **Browser**: open its page from the gallery. Features that need iPhone hardware (camera, reminders…) ask you to open the app.
- **SparkBuild app**: download the ZIP from the gallery, then in the app go to My Apps → Import Project.
- **Clone**: every work lives in `apps/<author>/<name>/` and runs as a static site.

## Submit · 投稿 <a id="submit"></a>

1. In SparkBuild, open your work → **Submit to Gallery** (作品详情 → 投稿到作品库).
2. The app forks this repository to your GitHub account and opens a pull request that adds `apps/<your-login>/<name>/`.
3. Automated checks run on the pull request (see the check's Summary for details). A maintainer reviews it; once merged, the work appears on the gallery site.

Submitting an update while the pull request is open adds it to the same pull request.

### Rules · 规则

- One work per pull request, only inside `apps/<your-login>/`. You can't change other people's works.
- Released under the MIT License; the work's `LICENSE.txt` names you as the copyright holder.
- No secrets (API keys, tokens, private keys), malware, tracking, or content that breaks the [GitHub Community Guidelines](https://docs.github.com/site-policy/github-terms/github-community-guidelines).
- Each file ≤ 5 MB, each work ≤ 25 MB and ≤ 500 files. Images and documents go in `assets/`.
- Works are reviewed by a person. We may decline or remove a work at any time.

## Layout · 目录

```
apps/<login>/<name>/
  index.html, pocket.json, …   the work (browser-ready)
  pocket-runtime/bootstrap.js  SparkBuild browser runtime
  pocket.info.json             description and notes for the app
  sparkbuild/app.json          gallery metadata (category, language, languages)
  LICENSE.txt                  MIT, by the author
translations/metadata.json     optional maintainer-managed 7-language metadata cache
scripts/                       checks, metadata translation, and site build (Node, no dependencies)
site/                          gallery home page
```

`index.json` on the site lists every work for apps and tools (`format: sparkbuild.gallery`), including `language`, `languages`, and localized `i18n` titles/descriptions across SparkBuild's 7 supported languages (`zh-Hans`, `zh-Hant`, `en`, `ja`, `ko`, `de`, `fr`).

### Automatic metadata translation · 自动多语言简介

When publishing `main`, `scripts/translate-metadata.mjs` caches and translates each work's `name` and `description` without touching author files under `apps/`. Configure either an OpenAI-compatible secret (`GALLERY_TRANSLATE_API_KEY`, optional variables `GALLERY_TRANSLATE_BASE_URL` and `GALLERY_TRANSLATE_MODEL`) or `GEMINI_API_KEY` (optional variable `GEMINI_TRANSLATE_MODEL`) in repository settings. If no key is configured, the workflow still builds cleanly using cached translations.

## Report a problem · 举报

Open an issue with the work's folder and the reason, use "Report" on the work in the SparkBuild app, or email sparkbuild2026@outlook.com. Reported works are reviewed within 24 hours and removed if they break these rules; repeat offenders are blocked from submitting.

The tooling in this repository is MIT-licensed (see `LICENSE`). Each work is licensed by its author under the `LICENSE.txt` in its folder.
