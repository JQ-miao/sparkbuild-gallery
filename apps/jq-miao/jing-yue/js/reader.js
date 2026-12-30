(function (global) {
  'use strict';

  var Store = global.JingYueStore;
  var Parser = global.JingYueParser;

  var state = {
    open: false,
    book: null,
    parsed: null,
    chapterIndex: 0,
    blockIndex: 0,
    renderedChapters: [],
    scrollReady: false,
    pageIndex: 0,
    totalPages: 1,
    pageStride: 320,
    hudVisible: false,
    selectMode: false,
    annotations: [],
    aiCache: {},
    tocReversed: false,
    activeChapterIndex: -1,
    activeBlockIndex: -1,
    selectedHlColor: 'amber',
    lastTranslation: '',
    currentQuoteCardData: null,
    saveTimer: null,
    readingTimer: null,
    accumulatedSec: 0,
    longPressTimer: null,
    touchStartX: 0,
    touchStartY: 0,
    touchMoved: false,
    longPressFired: false,
    onCloseCallback: null,
    onDataChangedCallback: null,
    onShowToast: null,
    onOpenSheet: null,
    onCloseSheets: null
  };

  function el(id) {
    return document.getElementById(id);
  }

  function toast(msg) {
    if (state.onShowToast && msg) state.onShowToast(msg);
  }

  function hashText(str) {
    var h = 5381;
    var s = (str || '').slice(0, 120);
    for (var i = 0; i < s.length; i += 1) {
      h = ((h << 5) + h + s.charCodeAt(i)) >>> 0;
    }
    return String(h);
  }

  function appendSafeFormattedText(parent, text, format) {
    var raw = text || '';
    if (format !== 'md') {
      parent.textContent = raw;
      return;
    }
    var tokenRe = /(\*\*[^*]+\*\*|\*[^*]+\*|`[^`]+`)/g;
    var lastIndex = 0;
    var match;
    while ((match = tokenRe.exec(raw)) !== null) {
      if (match.index > lastIndex) {
        parent.appendChild(document.createTextNode(raw.slice(lastIndex, match.index)));
      }
      var token = match[0];
      var node;
      if (token.indexOf('**') === 0) {
        node = document.createElement('strong');
        node.textContent = token.slice(2, -2);
      } else if (token.indexOf('`') === 0) {
        node = document.createElement('code');
        node.textContent = token.slice(1, -1);
      } else {
        node = document.createElement('em');
        node.textContent = token.slice(1, -1);
      }
      parent.appendChild(node);
      lastIndex = tokenRe.lastIndex;
    }
    if (lastIndex < raw.length) {
      parent.appendChild(document.createTextNode(raw.slice(lastIndex)));
    }
  }

  function applyTypographyPrefs(prefs) {
    var root = document.documentElement;
    root.setAttribute('data-theme', prefs.theme || 'paper');
    root.style.setProperty('--reader-size', (prefs.fontSize || 18) + 'px');
    root.style.setProperty('--reader-lh', String(prefs.lineHeight || 1.85));
    var padMap = { compact: '16px', standard: '24px', wide: '36px' };
    root.style.setProperty('--reader-pad-x', padMap[prefs.margin] || '24px');
    var fontMap = {
      serif: 'var(--font-serif)',
      sans: 'var(--font-sans)',
      kai: 'var(--font-kai)'
    };
    root.style.setProperty('--reader-font', fontMap[prefs.fontFamily] || 'var(--font-serif)');
    syncTypographyUI(prefs);
  }

  function syncTypographyUI(prefs) {
    var themeButtons = document.querySelectorAll('#reader-theme-picker .theme-preview-card');
    for (var i = 0; i < themeButtons.length; i += 1) {
      themeButtons[i].classList.toggle('active', themeButtons[i].getAttribute('data-theme') === prefs.theme);
    }
    var modeButtons = document.querySelectorAll('#reader-mode-picker .ios-seg-item');
    for (var j = 0; j < modeButtons.length; j += 1) {
      modeButtons[j].classList.toggle('active', modeButtons[j].getAttribute('data-mode') === prefs.mode);
    }
    var fontButtons = document.querySelectorAll('#reader-font-picker .ios-seg-item');
    for (var k = 0; k < fontButtons.length; k += 1) {
      fontButtons[k].classList.toggle('active', fontButtons[k].getAttribute('data-font') === prefs.fontFamily);
    }
    var marginButtons = document.querySelectorAll('#reader-margin-picker .ios-seg-item');
    for (var m = 0; m < marginButtons.length; m += 1) {
      marginButtons[m].classList.toggle('active', marginButtons[m].getAttribute('data-margin') === prefs.margin);
    }
    var sizeVal = el('val-font-size');
    if (sizeVal) sizeVal.textContent = String(prefs.fontSize);
    var lhVal = el('val-line-height');
    if (lhVal) lhVal.textContent = Number(prefs.lineHeight).toFixed(1);
    var awakeBtn = el('reader-keepawake-toggle');
    if (awakeBtn) awakeBtn.setAttribute('aria-checked', prefs.keepAwake ? 'true' : 'false');
    var transSel = el('para-translate-target');
    if (transSel && prefs.translateTarget) transSel.value = prefs.translateTarget;
  }

  function setHudVisible(visible) {
    state.hudVisible = !!visible;
    var rv = el('reader-view');
    if (rv) rv.classList.toggle('hud-hidden', !state.hudVisible);
  }

  function setSelectMode(enabled) {
    state.selectMode = !!enabled;
    var rv = el('reader-view');
    if (rv) rv.classList.toggle('select-mode', state.selectMode);
    var banner = el('reader-select-banner');
    if (banner) banner.classList.toggle('hidden', !state.selectMode);
    var btn = el('btn-toggle-select-mode');
    if (btn) btn.classList.toggle('active', state.selectMode);
    if (state.selectMode) {
      setHudVisible(false);
    }
  }

  function getChapterAt(idx) {
    if (!state.parsed || !state.parsed.chapters || !state.parsed.chapters.length) return null;
    if (idx < 0 || idx >= state.parsed.chapters.length) return null;
    return state.parsed.chapters[idx];
  }

  function getCurrentChapter() {
    if (!state.parsed || !state.parsed.chapters || state.parsed.chapters.length === 0) return null;
    var idx = Math.max(0, Math.min(state.chapterIndex, state.parsed.chapters.length - 1));
    state.chapterIndex = idx;
    return state.parsed.chapters[idx];
  }

  function computeBookProgress() {
    if (!state.parsed || !state.parsed.chapters.length) return 0;
    var chapters = state.parsed.chapters;
    var totalChars = Math.max(1, state.parsed.totalChars || 1);
    var beforeChars = 0;
    for (var i = 0; i < state.chapterIndex; i += 1) {
      beforeChars += chapters[i].charCount || 0;
    }
    var cur = chapters[state.chapterIndex];
    var blocks = (cur && cur.blocks) || [];
    var prefs = Store.loadPrefs();
    var withinRatio = 0;
    if (prefs.mode === 'paged') {
      withinRatio = state.totalPages <= 1 ? 1 : (state.pageIndex + 1) / state.totalPages;
    } else if (blocks.length > 0) {
      var scrollSurface = el('reader-scroll-surface');
      var atBottom = scrollSurface &&
        state.chapterIndex >= chapters.length - 1 &&
        scrollSurface.scrollHeight - scrollSurface.scrollTop - scrollSurface.clientHeight < 64;
      withinRatio = atBottom ? 1 : Math.min(1, (state.blockIndex + 1) / blocks.length);
    }
    var raw = ((beforeChars + (cur.charCount || 0) * withinRatio) / totalChars) * 100;
    return Math.max(0, Math.min(100, Math.round(raw)));
  }

  function findAnnotationsForBlock(chIdx, bIdx) {
    var result = { bookmark: null, highlight: null };
    for (var i = 0; i < state.annotations.length; i += 1) {
      var a = state.annotations[i];
      if (a.chapterIndex === chIdx && a.blockIndex === bIdx) {
        if (a.kind === 'bookmark') result.bookmark = a;
        if (a.kind === 'highlight') result.highlight = a;
      }
    }
    return result;
  }

  function updateHeaderBookmarkIcon() {
    var hasBm = false;
    for (var i = 0; i < state.annotations.length; i += 1) {
      if (state.annotations[i].kind === 'bookmark' && state.annotations[i].chapterIndex === state.chapterIndex) {
        hasBm = true;
        break;
      }
    }
    var ic = el('reader-bookmark-icon');
    if (ic) {
      ic.className = hasBm ? 'ic ic-bookmark-check' : 'ic ic-bookmark-plus';
    }
  }

  function updateStatusStrip() {
    var ch = getCurrentChapter();
    var prefs = Store.loadPrefs();
    var pct = computeBookProgress();
    var left = el('reader-status-left');
    var right = el('reader-status-right');
    if (left) left.textContent = ch ? ch.title : '';
    if (right) {
      if (prefs.mode === 'paged') {
        right.textContent = (state.pageIndex + 1) + ' / ' + state.totalPages + ' · ' + pct + '%';
      } else {
        right.textContent = pct + '%';
      }
    }
    var sub = el('reader-chapter-subtitle');
    if (sub && ch) {
      sub.textContent = ch.title + ' · ' + pct + '%';
    }
    var range = el('reader-progress-range');
    if (range && state.parsed) {
      range.max = String(Math.max(0, state.parsed.chapters.length - 1));
      range.value = String(state.chapterIndex);
    }
    updateHeaderBookmarkIcon();
  }

  function scheduleSaveProgress(immediate) {
    if (!state.book) return;
    if (state.saveTimer) {
      clearTimeout(state.saveTimer);
      state.saveTimer = null;
    }
    var doSave = async function () {
      if (!state.book) return;
      var pct = computeBookProgress();
      var nextStatus = state.book.status || 'reading';
      if (pct >= 99 && state.chapterIndex >= state.parsed.chapters.length - 1) {
        nextStatus = 'finished';
      } else if (nextStatus === 'unread') {
        nextStatus = 'reading';
      }
      var patch = {
        currentChapter: state.chapterIndex,
        currentBlock: state.blockIndex,
        progress: pct,
        status: nextStatus,
        lastReadAt: Date.now()
      };
      try {
        var updated = await Store.updateBook(state.book.id, patch, state.book.revision);
        if (updated && updated._conflict && updated.latest) {
          state.book = updated.latest;
        } else if (updated) {
          state.book = updated;
        }
        if (state.onDataChangedCallback) state.onDataChangedCallback('progress');
      } catch (e) {}
    };

    if (immediate) {
      doSave();
    } else {
      state.saveTimer = setTimeout(doSave, 700);
    }
  }

  /* =========================================================
   * Block & Chapter Section Builders
   * ========================================================= */
  function buildBlocksFragment(chIdx, chapter) {
    var blocks = chapter.blocks || [];
    var format = state.parsed ? state.parsed.format : 'txt';
    var frag = document.createDocumentFragment();

    for (var i = 0; i < blocks.length; i += 1) {
      var b = blocks[i];
      if (b.type === 'hr') {
        var hr = document.createElement('hr');
        hr.className = 'r-hr';
        frag.appendChild(hr);
        continue;
      }

      var node = document.createElement(b.type === 'heading' ? 'h2' : 'p');
      var cls = 'r-block';
      if (b.type === 'heading') {
        cls += ' r-heading level-' + (b.level || 2);
      } else if (b.type === 'quote') {
        cls += ' r-quote';
      } else if (b.type === 'list') {
        cls += ' r-list';
      } else if (b.type === 'code') {
        cls += ' r-code';
      } else {
        cls += ' r-p';
        if (/^[A-Za-z0-9"'(\[]/.test(b.text || '')) {
          cls += ' latin-lead';
        }
      }

      var anns = findAnnotationsForBlock(chIdx, i);
      if (anns.highlight) {
        cls += ' hl-' + (anns.highlight.color || 'amber');
        node.setAttribute('data-has-annotation', '1');
      }

      node.className = cls;
      node.setAttribute('data-chapter-idx', String(chIdx));
      node.setAttribute('data-block-idx', String(i));
      appendSafeFormattedText(node, b.text, format);

      if (anns.bookmark || (anns.highlight && anns.highlight.note)) {
        var badges = document.createElement('span');
        badges.className = 'r-block-badges';
        if (anns.bookmark) {
          var bmPill = document.createElement('span');
          bmPill.className = 'r-badge-pill';
          bmPill.textContent = '书签';
          bmPill.setAttribute('data-open-ch', String(chIdx));
          bmPill.setAttribute('data-open-block', String(i));
          badges.appendChild(bmPill);
        }
        if (anns.highlight && anns.highlight.note) {
          var notePill = document.createElement('span');
          notePill.className = 'r-badge-pill';
          notePill.textContent = '批注';
          notePill.setAttribute('data-open-ch', String(chIdx));
          notePill.setAttribute('data-open-block', String(i));
          badges.appendChild(notePill);
        }
        node.appendChild(badges);
      }

      frag.appendChild(node);
    }

    return frag;
  }

  function buildChapterSection(chIdx) {
    var chapter = getChapterAt(chIdx);
    var section = document.createElement('section');
    section.className = 'r-chapter';
    section.setAttribute('data-chapter-idx', String(chIdx));
    if (!chapter) return section;

    if (chIdx > 0) {
      var divider = document.createElement('div');
      divider.className = 'r-chapter-divider';
      var lbl = document.createElement('span');
      lbl.className = 'r-chapter-divider-label';
      lbl.textContent = chapter.title;
      divider.appendChild(lbl);
      section.appendChild(divider);
    }

    section.appendChild(buildBlocksFragment(chIdx, chapter));
    return section;
  }

  function updateBookEndVisibility() {
    var endEl = el('reader-book-end');
    if (!endEl || !state.parsed) return;
    var lastMounted = state.renderedChapters.length > 0
      ? state.renderedChapters[state.renderedChapters.length - 1]
      : -1;
    var atLast = lastMounted >= state.parsed.chapters.length - 1;
    endEl.classList.toggle('hidden', !atLast);
  }

  function appendNextChapterIfNeeded() {
    if (!state.parsed || state.renderedChapters.length === 0) return false;
    var total = state.parsed.chapters.length;
    var lastIdx = state.renderedChapters[state.renderedChapters.length - 1];
    if (lastIdx >= total - 1) {
      updateBookEndVisibility();
      return false;
    }

    var scrollSurface = el('reader-scroll-surface');
    var remaining = scrollSurface.scrollHeight - scrollSurface.scrollTop - scrollSurface.clientHeight;
    if (remaining > 960) return false;

    var nextIdx = lastIdx + 1;
    var article = el('reader-article');
    article.appendChild(buildChapterSection(nextIdx));
    state.renderedChapters.push(nextIdx);
    updateBookEndVisibility();
    pruneDistantChapters();
    return true;
  }

  function prependPrevChapterIfNeeded() {
    if (!state.parsed || !state.scrollReady || state.renderedChapters.length === 0) return false;
    var firstIdx = state.renderedChapters[0];
    if (firstIdx <= 0) return false;

    var scrollSurface = el('reader-scroll-surface');
    if (scrollSurface.scrollTop > 520) return false;

    var prevIdx = firstIdx - 1;
    var article = el('reader-article');
    var prevScrollHeight = scrollSurface.scrollHeight;
    var prevScrollTop = scrollSurface.scrollTop;

    var section = buildChapterSection(prevIdx);
    article.insertBefore(section, article.firstChild);
    state.renderedChapters.unshift(prevIdx);

    // Compensate scrollTop synchronously so visual reading position never jumps
    var deltaH = scrollSurface.scrollHeight - prevScrollHeight;
    if (deltaH > 0) {
      scrollSurface.scrollTop = prevScrollTop + deltaH;
    }
    pruneDistantChapters();
    return true;
  }

  function pruneDistantChapters() {
    var MAX_MOUNTED = 8;
    if (state.renderedChapters.length <= MAX_MOUNTED) return;

    var article = el('reader-article');
    var scrollSurface = el('reader-scroll-surface');

    // Prefer pruning farthest chapter from current active chapterIndex
    while (state.renderedChapters.length > MAX_MOUNTED) {
      var firstIdx = state.renderedChapters[0];
      var lastIdx = state.renderedChapters[state.renderedChapters.length - 1];
      var distFirst = state.chapterIndex - firstIdx;
      var distLast = lastIdx - state.chapterIndex;

      if (distFirst >= distLast && distFirst > 2) {
        var firstEl = article.querySelector('.r-chapter[data-chapter-idx="' + firstIdx + '"]');
        if (!firstEl) break;
        var prevH = scrollSurface.scrollHeight;
        var prevTop = scrollSurface.scrollTop;
        article.removeChild(firstEl);
        state.renderedChapters.shift();
        var removedH = prevH - scrollSurface.scrollHeight;
        if (removedH > 0) {
          scrollSurface.scrollTop = Math.max(0, prevTop - removedH);
        }
      } else if (distLast > 2) {
        var lastEl = article.querySelector('.r-chapter[data-chapter-idx="' + lastIdx + '"]');
        if (!lastEl) break;
        article.removeChild(lastEl);
        state.renderedChapters.pop();
        updateBookEndVisibility();
      } else {
        break;
      }
    }
  }

  function fillViewportWithNextChapters() {
    var guard = 0;
    while (guard < 3 && appendNextChapterIfNeeded()) {
      guard += 1;
    }
  }

  function refreshChapterInPlace(chIdx) {
    var prefs = Store.loadPrefs();
    if (prefs.mode === 'paged') {
      if (chIdx === state.chapterIndex) {
        renderChapter(state.blockIndex, false);
      }
      return;
    }
    var article = el('reader-article');
    var existing = article.querySelector('.r-chapter[data-chapter-idx="' + chIdx + '"]');
    if (!existing) return;
    var scrollSurface = el('reader-scroll-surface');
    var prevTop = scrollSurface.scrollTop;
    var fresh = buildChapterSection(chIdx);
    article.replaceChild(fresh, existing);
    scrollSurface.scrollTop = prevTop;
    updateHeaderBookmarkIcon();
  }

  /* =========================================================
   * Paged Mode Layout
   * ========================================================= */
  function layoutPagedSurface(targetBlockIndex, goToLastPage) {
    var viewport = el('reader-paged-viewport');
    var track = el('reader-paged-track');
    if (!viewport || !track) return;

    var gap = 36;
    var pageW = Math.max(220, Math.floor(viewport.clientWidth));
    track.style.columnWidth = pageW + 'px';
    track.style.columnGap = gap + 'px';
    state.pageStride = pageW + gap;

    var totalW = track.scrollWidth;
    state.totalPages = Math.max(1, Math.round((totalW + gap) / state.pageStride));

    if (goToLastPage) {
      state.pageIndex = state.totalPages - 1;
    } else if (typeof targetBlockIndex === 'number' && targetBlockIndex > 0) {
      var targetEl = track.querySelector('[data-block-idx="' + targetBlockIndex + '"]');
      if (targetEl) {
        var computedPage = Math.floor(targetEl.offsetLeft / state.pageStride);
        state.pageIndex = Math.max(0, Math.min(state.totalPages - 1, computedPage));
      } else {
        state.pageIndex = Math.max(0, Math.min(state.totalPages - 1, state.pageIndex));
      }
    } else {
      state.pageIndex = Math.max(0, Math.min(state.totalPages - 1, state.pageIndex));
    }

    applyPageTransform(false);
    updateStatusStrip();
  }

  function applyPageTransform(animate) {
    var track = el('reader-paged-track');
    if (!track) return;
    track.style.transition = animate ? 'transform 0.28s cubic-bezier(0.32, 0.72, 0, 1)' : 'none';
    var offset = state.pageIndex * state.pageStride;
    track.style.transform = 'translate3d(-' + offset + 'px, 0, 0)';
    updatePagedBlockIndex();
  }

  function updatePagedBlockIndex() {
    var track = el('reader-paged-track');
    if (!track) return;
    var blocks = track.querySelectorAll('.r-block');
    var pageStart = state.pageIndex * state.pageStride - 8;
    for (var i = 0; i < blocks.length; i += 1) {
      if (blocks[i].offsetLeft >= pageStart) {
        state.blockIndex = parseInt(blocks[i].getAttribute('data-block-idx'), 10) || 0;
        break;
      }
    }
  }

  async function loadChapterAiCache(chIdx) {
    if (!state.book) return;
    var targetCh = typeof chIdx === 'number' ? chIdx : state.chapterIndex;
    try {
      var notes = await Store.getAiNotes(state.book.id, targetCh);
      for (var i = 0; i < notes.length; i += 1) {
        var n = notes[i];
        var key = n.chapterIndex + ':' + n.promptType + (n.targetHash ? ':' + n.targetHash : '');
        state.aiCache[key] = n.content;
      }
    } catch (e) {}
  }

  function renderChapter(targetBlockIndex, goToLastPage) {
    var ch = getCurrentChapter();
    if (!ch) return;
    var prefs = Store.loadPrefs();
    var scrollSurface = el('reader-scroll-surface');
    var pagedSurface = el('reader-paged-surface');

    var isPaged = prefs.mode === 'paged';
    scrollSurface.classList.toggle('hidden', isPaged);
    pagedSurface.classList.toggle('hidden', !isPaged);

    if (isPaged) {
      var track = el('reader-paged-track');
      track.textContent = '';
      track.appendChild(buildBlocksFragment(state.chapterIndex, ch));
      state.pageIndex = 0;
      state.blockIndex = typeof targetBlockIndex === 'number' ? targetBlockIndex : 0;
      requestAnimationFrame(function () {
        layoutPagedSurface(targetBlockIndex, !!goToLastPage);
      });
    } else {
      state.scrollReady = false;
      var article = el('reader-article');
      article.textContent = '';
      article.appendChild(buildChapterSection(state.chapterIndex));
      state.renderedChapters = [state.chapterIndex];
      state.blockIndex = typeof targetBlockIndex === 'number' ? targetBlockIndex : 0;
      updateBookEndVisibility();

      requestAnimationFrame(function () {
        if (state.blockIndex > 0) {
          var target = article.querySelector(
            '.r-block[data-chapter-idx="' + state.chapterIndex + '"][data-block-idx="' + state.blockIndex + '"]'
          );
          if (target) {
            target.scrollIntoView({ block: 'start' });
            scrollSurface.scrollTop = Math.max(0, scrollSurface.scrollTop - 28);
          } else {
            scrollSurface.scrollTop = 0;
          }
        } else {
          scrollSurface.scrollTop = 0;
        }
        // Pre-append next chapter if current chapter is short or near bottom
        fillViewportWithNextChapters();
        state.scrollReady = true;
        updateStatusStrip();
      });
    }

    updateStatusStrip();
    loadChapterAiCache(state.chapterIndex);
  }

  function goToChapter(index, blockIndex, goToLastPage) {
    if (!state.parsed) return;
    var clamped = Math.max(0, Math.min(index, state.parsed.chapters.length - 1));
    state.chapterIndex = clamped;
    state.blockIndex = typeof blockIndex === 'number' ? blockIndex : 0;
    renderChapter(state.blockIndex, !!goToLastPage);
    scheduleSaveProgress(true);
    Store.playHaptic('selection');
  }

  function turnPage(delta) {
    var prefs = Store.loadPrefs();
    if (prefs.mode !== 'paged') return;
    var nextPage = state.pageIndex + delta;
    if (nextPage < 0) {
      if (state.chapterIndex > 0) {
        goToChapter(state.chapterIndex - 1, 0, true);
      } else {
        toast('已是第一页');
      }
      return;
    }
    if (nextPage >= state.totalPages) {
      if (state.chapterIndex < state.parsed.chapters.length - 1) {
        goToChapter(state.chapterIndex + 1, 0, false);
      } else {
        toast('已读完本书');
      }
      return;
    }
    state.pageIndex = nextPage;
    applyPageTransform(true);
    updateStatusStrip();
    scheduleSaveProgress(false);
  }

  /* =========================================================
   * Paragraph Sheet (Highlight, Bookmark, Translate, AI, Card)
   * ========================================================= */
  function openParagraphSheet(chIdx, blockIndex) {
    var ch = getChapterAt(chIdx);
    if (!ch || !ch.blocks[blockIndex]) return;
    var block = ch.blocks[blockIndex];
    if (!block.text) return;

    state.activeChapterIndex = chIdx;
    state.activeBlockIndex = blockIndex;
    state.lastTranslation = '';

    el('para-quote-preview').textContent = block.text;
    var anns = findAnnotationsForBlock(chIdx, blockIndex);

    var bmBtn = el('btn-para-bookmark');
    var bmLabel = el('para-bookmark-label');
    bmBtn.classList.toggle('active', !!anns.bookmark);
    bmLabel.textContent = anns.bookmark ? '已加书签' : '书签';

    state.selectedHlColor = (anns.highlight && anns.highlight.color) || 'amber';
    syncHighlightColorDots();
    el('para-note-input').value = (anns.highlight && anns.highlight.note) || '';
    el('btn-para-delete-hl').classList.toggle('hidden', !anns.highlight);

    el('para-translate-status').classList.add('hidden');
    el('para-translate-result').classList.add('hidden');
    el('para-translate-result').textContent = '';
    el('btn-para-translate-to-note').classList.add('hidden');

    var explainKey = chIdx + ':paragraph_explain:' + hashText(block.text);
    var cachedExplain = state.aiCache[explainKey];
    el('para-ai-status').classList.add('hidden');
    if (cachedExplain) {
      el('para-ai-result').textContent = cachedExplain;
      el('para-ai-result').classList.remove('hidden');
    } else {
      el('para-ai-result').textContent = '';
      el('para-ai-result').classList.add('hidden');
    }

    loadChapterAiCache(chIdx);
    Store.playHaptic('light');
    if (state.onOpenSheet) state.onOpenSheet('sheet-paragraph');
  }

  function syncHighlightColorDots() {
    var dots = document.querySelectorAll('#para-color-picker .hl-dot');
    for (var i = 0; i < dots.length; i += 1) {
      dots[i].classList.toggle('active', dots[i].getAttribute('data-color') === state.selectedHlColor);
    }
  }

  async function toggleBookmarkForBlock(chIdx, blockIndex) {
    var ch = getChapterAt(chIdx);
    if (!ch || !state.book) return;
    var safeIdx = Math.max(0, Math.min(blockIndex, ch.blocks.length - 1));
    var anns = findAnnotationsForBlock(chIdx, safeIdx);
    try {
      if (anns.bookmark) {
        await Store.removeAnnotation(anns.bookmark);
        toast('已移除书签');
      } else {
        var block = ch.blocks[safeIdx];
        await Store.createAnnotation({
          bookId: state.book.id,
          bookTitle: state.book.title,
          kind: 'bookmark',
          chapterIndex: chIdx,
          chapterTitle: ch.title,
          blockIndex: safeIdx,
          quote: (block && block.text ? block.text : ch.title).slice(0, 140),
          note: '',
          color: 'amber'
        });
        toast('已添加书签');
      }
      Store.playHaptic('success');
      state.annotations = await Store.getAnnotations(state.book.id);
      refreshChapterInPlace(chIdx);
      if (state.activeChapterIndex === chIdx && state.activeBlockIndex === safeIdx) {
        var refreshed = findAnnotationsForBlock(chIdx, safeIdx);
        el('btn-para-bookmark').classList.toggle('active', !!refreshed.bookmark);
        el('para-bookmark-label').textContent = refreshed.bookmark ? '已加书签' : '书签';
      }
      if (state.onDataChangedCallback) state.onDataChangedCallback('annotations');
    } catch (err) {
      toast(Store.friendlyError(err, '书签操作失败'));
    }
  }

  async function saveParagraphHighlight() {
    var chIdx = state.activeChapterIndex;
    var ch = getChapterAt(chIdx);
    if (!ch || !state.book || state.activeBlockIndex < 0) return;
    var block = ch.blocks[state.activeBlockIndex];
    if (!block) return;

    var noteText = (el('para-note-input').value || '').trim();
    var anns = findAnnotationsForBlock(chIdx, state.activeBlockIndex);

    try {
      if (anns.highlight) {
        await Store.updateAnnotation(
          anns.highlight.id,
          { color: state.selectedHlColor, note: noteText },
          anns.highlight.revision
        );
        toast('已更新划线与批注');
      } else {
        await Store.createAnnotation({
          bookId: state.book.id,
          bookTitle: state.book.title,
          kind: 'highlight',
          chapterIndex: chIdx,
          chapterTitle: ch.title,
          blockIndex: state.activeBlockIndex,
          quote: block.text,
          note: noteText,
          color: state.selectedHlColor
        });
        toast('已保存划线与批注');
      }
      Store.playHaptic('success');
      state.annotations = await Store.getAnnotations(state.book.id);
      el('btn-para-delete-hl').classList.remove('hidden');
      refreshChapterInPlace(chIdx);
      if (state.onDataChangedCallback) state.onDataChangedCallback('annotations');
    } catch (err) {
      toast(Store.friendlyError(err, '保存划线失败'));
    }
  }

  async function deleteParagraphHighlight() {
    var chIdx = state.activeChapterIndex;
    if (!state.book || chIdx < 0 || state.activeBlockIndex < 0) return;
    var anns = findAnnotationsForBlock(chIdx, state.activeBlockIndex);
    if (!anns.highlight) return;
    try {
      await Store.removeAnnotation(anns.highlight);
      state.annotations = await Store.getAnnotations(state.book.id);
      el('para-note-input').value = '';
      el('btn-para-delete-hl').classList.add('hidden');
      refreshChapterInPlace(chIdx);
      if (state.onDataChangedCallback) state.onDataChangedCallback('annotations');
      toast('已移除划线');
    } catch (err) {
      toast(Store.friendlyError(err, '移除失败'));
    }
  }

  async function runOfflineTranslate() {
    var ch = getChapterAt(state.activeChapterIndex);
    if (!ch || state.activeBlockIndex < 0) return;
    var block = ch.blocks[state.activeBlockIndex];
    if (!block || !block.text) return;

    var targetLang = el('para-translate-target').value || 'zh-Hans';
    Store.savePrefs({ translateTarget: targetLang });

    var btn = el('btn-para-translate');
    var statusEl = el('para-translate-status');
    var resEl = el('para-translate-result');
    var toNoteBtn = el('btn-para-translate-to-note');

    if (!Store.hasPocket() || typeof global.Pocket.translate !== 'function') {
      statusEl.textContent = '当前预览环境暂不支持端侧翻译，请在 SparkBuild 客户端中体验。';
      statusEl.classList.remove('hidden');
      return;
    }

    btn.disabled = true;
    statusEl.textContent = '正在端侧翻译（首次使用该语言可能需要下载离线语言包）…';
    statusEl.classList.remove('hidden');
    resEl.classList.add('hidden');
    toNoteBtn.classList.add('hidden');

    try {
      var translated = await global.Pocket.translate(block.text, { to: targetLang });
      var out = (translated && translated.text) || (translated && translated.translations && translated.translations[0]) || '';
      if (!out) {
        statusEl.textContent = '未返回译文，已保留原文。';
      } else {
        state.lastTranslation = out;
        resEl.textContent = out;
        resEl.classList.remove('hidden');
        toNoteBtn.classList.remove('hidden');
        var src = translated && translated.source ? ' · 源语言 ' + translated.source : '';
        statusEl.textContent = '端侧翻译完成' + src;
      }
    } catch (err) {
      statusEl.textContent = Store.friendlyError(err, '端侧翻译不可用或语言包下载已取消，已保留原文。');
    } finally {
      btn.disabled = false;
    }
  }

  async function runAiParagraphExplain() {
    var chIdx = state.activeChapterIndex;
    var ch = getChapterAt(chIdx);
    if (!ch || !state.book || state.activeBlockIndex < 0) return;
    var block = ch.blocks[state.activeBlockIndex];
    if (!block || !block.text) return;

    var btn = el('btn-para-ai-explain');
    var statusEl = el('para-ai-status');
    var resEl = el('para-ai-result');

    if (!Store.hasPocket() || !global.Pocket.ai || typeof global.Pocket.ai.chat !== 'function') {
      statusEl.textContent = '当前环境未启用 AI 伴读，请在 SparkBuild 设置中配置后使用。';
      statusEl.classList.remove('hidden');
      return;
    }

    var textHash = hashText(block.text);
    var cacheKey = chIdx + ':paragraph_explain:' + textHash;
    if (state.aiCache[cacheKey]) {
      resEl.textContent = state.aiCache[cacheKey];
      resEl.classList.remove('hidden');
      statusEl.textContent = '已读取本地缓存解析';
      statusEl.classList.remove('hidden');
      return;
    }

    btn.disabled = true;
    statusEl.textContent = '正在精读解析…';
    statusEl.classList.remove('hidden');

    try {
      var reply = await global.Pocket.ai.chat({
        system: '你是一位博学克制的文学伴读助手。请用清晰优雅的纯文本中文对给定段落进行精读赏析（120-200字），点出核心意象、修辞或思想背景。不要使用 Markdown 标题符号。',
        messages: [
          {
            role: 'user',
            content: '书名：《' + state.book.title + '》\n章节：' + ch.title + '\n段落：\n' + block.text.slice(0, 1800)
          }
        ]
      });
      var out = (reply && reply.text) || '';
      if (!out) {
        statusEl.textContent = 'AI 未返回内容，请稍后再试。';
      } else {
        resEl.textContent = out;
        resEl.classList.remove('hidden');
        statusEl.textContent = '解析完成并已本地缓存';
        state.aiCache[cacheKey] = out;
        await Store.saveAiNote({
          bookId: state.book.id,
          chapterIndex: chIdx,
          promptType: 'paragraph_explain',
          targetHash: textHash,
          content: out
        });
      }
    } catch (err) {
      statusEl.textContent = Store.friendlyError(err, 'AI 解析请求未完成，请稍后重试。');
    } finally {
      btn.disabled = false;
    }
  }

  /* =========================================================
   * AI Chapter Companion Sheet
   * ========================================================= */
  function openAiSheet() {
    var ch = getCurrentChapter();
    if (!ch) return;
    el('ai-chapter-label').textContent = ch.title;

    var key = state.chapterIndex + ':chapter_summary';
    var cached = state.aiCache[key];
    var sumRes = el('ai-summary-result');
    var sumStatus = el('ai-summary-status');
    sumStatus.classList.add('hidden');
    if (cached) {
      sumRes.textContent = cached;
      sumRes.classList.remove('hidden');
      el('btn-ai-summarize').textContent = '已缓存';
    } else {
      sumRes.textContent = '';
      sumRes.classList.add('hidden');
      el('btn-ai-summarize').textContent = '生成总结';
    }

    el('ai-qa-status').classList.add('hidden');
    if (state.onOpenSheet) state.onOpenSheet('sheet-ai');
  }

  function getChapterExcerpt(limitChars) {
    var ch = getCurrentChapter();
    if (!ch) return '';
    var parts = [];
    var len = 0;
    for (var i = 0; i < ch.blocks.length; i += 1) {
      var t = ch.blocks[i].text || '';
      if (!t) continue;
      if (len + t.length > limitChars) {
        parts.push(t.slice(0, Math.max(0, limitChars - len)));
        break;
      }
      parts.push(t);
      len += t.length;
    }
    return parts.join('\n');
  }

  async function runAiChapterSummary(force) {
    var ch = getCurrentChapter();
    if (!ch || !state.book) return;

    var btn = el('btn-ai-summarize');
    var statusEl = el('ai-summary-status');
    var resEl = el('ai-summary-result');
    var key = state.chapterIndex + ':chapter_summary';

    if (!force && state.aiCache[key]) {
      resEl.textContent = state.aiCache[key];
      resEl.classList.remove('hidden');
      statusEl.textContent = '已显示本地缓存精要';
      statusEl.classList.remove('hidden');
      return;
    }

    if (!Store.hasPocket() || !global.Pocket.ai || typeof global.Pocket.ai.chat !== 'function') {
      statusEl.textContent = '当前环境未启用 AI 伴读，请在 SparkBuild 客户端中配置后使用。';
      statusEl.classList.remove('hidden');
      return;
    }

    btn.disabled = true;
    statusEl.textContent = '正在提炼本章要点…';
    statusEl.classList.remove('hidden');

    try {
      var excerpt = getChapterExcerpt(5500);
      var reply = await global.Pocket.ai.chat({
        system: '你是一位专业的图书伴读编辑。请用纯文本中文为本章内容输出：1）一句话主旨；2）3条核心要点；3）1个值得思考的问题。总字数控制在 220 字以内。',
        messages: [
          {
            role: 'user',
            content: '书名：《' + state.book.title + '》\n章节：' + ch.title + '\n正文节选：\n' + excerpt
          }
        ]
      });
      var out = (reply && reply.text) || '';
      if (!out) {
        statusEl.textContent = 'AI 未返回有效总结，请稍后再试。';
      } else {
        state.aiCache[key] = out;
        resEl.textContent = out;
        resEl.classList.remove('hidden');
        statusEl.textContent = '已生成并缓存于本地';
        btn.textContent = '已缓存';
        await Store.saveAiNote({
          bookId: state.book.id,
          chapterIndex: state.chapterIndex,
          promptType: 'chapter_summary',
          targetHash: '',
          content: out
        });
      }
    } catch (err) {
      statusEl.textContent = Store.friendlyError(err, '生成总结失败，请稍后重试。');
    } finally {
      btn.disabled = false;
    }
  }

  async function runAiQuestion() {
    var ch = getCurrentChapter();
    if (!ch || !state.book) return;
    var input = el('ai-question-input');
    var q = (input.value || '').trim();
    var statusEl = el('ai-qa-status');
    var resEl = el('ai-qa-result');
    var btn = el('btn-ai-ask');

    if (!q) {
      statusEl.textContent = '请先输入你想探讨的问题';
      statusEl.classList.remove('hidden');
      return;
    }
    if (!Store.hasPocket() || !global.Pocket.ai || typeof global.Pocket.ai.chat !== 'function') {
      statusEl.textContent = '当前环境未启用 AI 伴读，已保留你的提问内容。';
      statusEl.classList.remove('hidden');
      return;
    }

    btn.disabled = true;
    statusEl.textContent = '正在思考回答…';
    statusEl.classList.remove('hidden');

    try {
      var excerpt = getChapterExcerpt(4500);
      var reply = await global.Pocket.ai.chat({
        system: '你是一位克制博学的读书伴侣。请严格结合提供的书籍章节节选回答读者的问题，用纯文本中文简明作答。',
        messages: [
          {
            role: 'user',
            content: '书名：《' + state.book.title + '》\n章节：' + ch.title + '\n节选：\n' + excerpt + '\n\n读者提问：' + q
          }
        ]
      });
      var out = (reply && reply.text) || '';
      if (!out) {
        statusEl.textContent = 'AI 未返回回答，请稍后再试。';
      } else {
        resEl.textContent = out;
        resEl.classList.remove('hidden');
        statusEl.textContent = '回答完成';
      }
    } catch (err) {
      statusEl.textContent = Store.friendlyError(err, '提问未完成，已保留输入内容。');
    } finally {
      btn.disabled = false;
    }
  }

  /* =========================================================
   * Refined Minimal Apple Editorial Quote Card (Canvas)
   * ========================================================= */
  function wrapCanvasLines(ctx, text, maxWidth, maxLines) {
    var lines = [];
    var paragraphs = (text || '').split('\n');
    for (var p = 0; p < paragraphs.length; p += 1) {
      var chars = Array.from(paragraphs[p]);
      var current = '';
      for (var i = 0; i < chars.length; i += 1) {
        var test = current + chars[i];
        if (ctx.measureText(test).width > maxWidth && current) {
          lines.push(current);
          current = chars[i];
          if (lines.length >= maxLines) {
            lines[lines.length - 1] = lines[lines.length - 1].slice(0, -1) + '…';
            return lines;
          }
        } else {
          current = test;
        }
      }
      if (current) lines.push(current);
      if (lines.length >= maxLines) break;
    }
    return lines.slice(0, maxLines);
  }

  function renderQuoteCardCanvas(data) {
    state.currentQuoteCardData = data;
    var canvas = el('quote-card-canvas');
    if (!canvas) return;
    var ctx = canvas.getContext('2d');
    var w = canvas.width;
    var h = canvas.height;

    ctx.fillStyle = '#faf8f4';
    ctx.fillRect(0, 0, w, h);

    ctx.fillStyle = 'rgba(28, 27, 25, 0.14)';
    ctx.fillRect(96, 112, 56, 3);

    ctx.fillStyle = '#1c1b19';
    ctx.font = '42px "Songti SC", "STSong", Georgia, serif';
    var lines = wrapCanvasLines(ctx, data.quote || '', w - 192, 12);
    var startY = 220;
    var lineH = 70;
    for (var i = 0; i < lines.length; i += 1) {
      ctx.fillText(lines[i], 96, startY + i * lineH);
    }

    var footerY = h - 180;
    ctx.fillStyle = 'rgba(28, 27, 25, 0.1)';
    ctx.fillRect(96, footerY - 46, w - 192, 1.5);

    ctx.fillStyle = '#1c1b19';
    ctx.font = '600 32px "Songti SC", "STSong", Georgia, serif';
    ctx.fillText(data.bookTitle || '静阅', 96, footerY + 12);

    ctx.fillStyle = '#6e6c67';
    ctx.font = '24px -apple-system, "PingFang SC", sans-serif';
    var meta = [data.author, data.chapterTitle].filter(Boolean).join(' · ');
    if (meta) {
      ctx.fillText(meta.slice(0, 34), 96, footerY + 56);
    }

    ctx.fillStyle = '#9c9992';
    ctx.font = '22px -apple-system, "PingFang SC", sans-serif';
    ctx.fillText(Store.formatDateKey(new Date()), 96, footerY + 102);
  }

  function openQuoteCard(data) {
    renderQuoteCardCanvas(data);
    if (state.onOpenSheet) state.onOpenSheet('sheet-quote-card');
  }

  async function shareQuoteTextOnly() {
    var d = state.currentQuoteCardData;
    if (!d) return;
    var text = '“' + d.quote + '”\n—— 《' + d.bookTitle + '》' + (d.author ? ' ' + d.author : '');
    if (Store.hasPocket() && typeof global.Pocket.share === 'function') {
      try {
        await global.Pocket.share({ text: text });
        return;
      } catch (err) {
        if (err && err.code === 'cancelled') return;
      }
    }
    try {
      await navigator.clipboard.writeText(text);
      toast('已复制文字到剪贴板');
    } catch (e) {
      toast('当前环境暂不支持分享');
    }
  }

  async function shareQuoteCardImage() {
    var d = state.currentQuoteCardData;
    var canvas = el('quote-card-canvas');
    if (!d || !canvas) return;

    var btn = el('btn-share-quote-image');
    btn.disabled = true;
    try {
      var blob = await new Promise(function (resolve) {
        canvas.toBlob(resolve, 'image/png');
      });
      var caption = '“' + d.quote.slice(0, 80) + '” —— 《' + d.bookTitle + '》';

      if (
        blob &&
        Store.hasPocket() &&
        global.Pocket.media &&
        typeof global.Pocket.media.save === 'function' &&
        typeof global.Pocket.share === 'function'
      ) {
        var saved = await global.Pocket.media.save(blob, { name: 'jingyue-quote-card.png' });
        await global.Pocket.share({
          text: caption,
          files: [saved.id]
        });
        toast('已调起系统分享');
      } else {
        await shareQuoteTextOnly();
      }
    } catch (err) {
      var msg = Store.friendlyError(err, '分享卡片失败，可改用分享文字');
      if (msg) toast(msg);
    } finally {
      btn.disabled = false;
    }
  }

  /* =========================================================
   * TOC & In-Book Search
   * ========================================================= */
  function renderTocList() {
    var listEl = el('toc-list');
    var metaEl = el('toc-meta-bar');
    if (!listEl || !state.parsed) return;

    var chapters = state.parsed.chapters || [];
    metaEl.textContent = '共 ' + chapters.length + ' 章 · 约 ' + Math.max(1, Math.round((state.parsed.totalChars || 0) / 1000)) + ' 千字';
    el('btn-toc-reverse').textContent = state.tocReversed ? '正序' : '倒序';

    listEl.textContent = '';
    var frag = document.createDocumentFragment();
    var indices = [];
    for (var i = 0; i < chapters.length; i += 1) indices.push(i);
    if (state.tocReversed) indices.reverse();

    for (var j = 0; j < indices.length; j += 1) {
      var idx = indices[j];
      var ch = chapters[idx];
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'toc-item' + (idx === state.chapterIndex ? ' active' : '');
      btn.setAttribute('data-toc-idx', String(idx));

      var num = document.createElement('span');
      num.className = 'toc-idx';
      num.textContent = String(idx + 1);

      var title = document.createElement('span');
      title.className = 'toc-label';
      title.textContent = ch.title;

      btn.appendChild(num);
      btn.appendChild(title);
      frag.appendChild(btn);
    }
    listEl.appendChild(frag);

    requestAnimationFrame(function () {
      var activeItem = listEl.querySelector('.toc-item.active');
      if (activeItem) activeItem.scrollIntoView({ block: 'center' });
    });
  }

  function runInBookSearch() {
    var query = (el('book-search-input').value || '').trim();
    var metaEl = el('book-search-meta');
    var resEl = el('book-search-results');
    resEl.textContent = '';

    if (!query || !state.parsed) {
      metaEl.textContent = '请输入关键词';
      return;
    }
    var lower = query.toLowerCase();
    var hits = [];
    var chapters = state.parsed.chapters || [];
    for (var c = 0; c < chapters.length && hits.length < 60; c += 1) {
      var blocks = chapters[c].blocks || [];
      for (var b = 0; b < blocks.length && hits.length < 60; b += 1) {
        var text = blocks[b].text || '';
        var pos = text.toLowerCase().indexOf(lower);
        if (pos !== -1) {
          var start = Math.max(0, pos - 24);
          var end = Math.min(text.length, pos + query.length + 46);
          var snippet = (start > 0 ? '…' : '') + text.slice(start, end) + (end < text.length ? '…' : '');
          hits.push({
            chapterIndex: c,
            chapterTitle: chapters[c].title,
            blockIndex: b,
            snippet: snippet
          });
        }
      }
    }

    metaEl.textContent = hits.length > 0 ? '找到 ' + hits.length + ' 处匹配' : '未找到匹配内容';
    var frag = document.createDocumentFragment();
    for (var i = 0; i < hits.length; i += 1) {
      var h = hits[i];
      var item = document.createElement('button');
      item.type = 'button';
      item.className = 'search-result-item';
      item.setAttribute('data-jump-ch', String(h.chapterIndex));
      item.setAttribute('data-jump-block', String(h.blockIndex));

      var chDiv = document.createElement('div');
      chDiv.className = 'search-result-ch';
      chDiv.textContent = h.chapterTitle;

      var snipDiv = document.createElement('div');
      snipDiv.className = 'search-result-snip';
      snipDiv.textContent = h.snippet;

      item.appendChild(chDiv);
      item.appendChild(snipDiv);
      frag.appendChild(item);
    }
    resEl.appendChild(frag);
  }

  /* =========================================================
   * Reading Session Timer & Lifecycle
   * ========================================================= */
  function startReadingTimer() {
    stopReadingTimer(false);
    state.accumulatedSec = 0;
    state.readingTimer = setInterval(function () {
      if (!state.open || document.visibilityState !== 'visible') return;
      state.accumulatedSec += 5;
      if (state.accumulatedSec >= 60) {
        var mins = Math.floor(state.accumulatedSec / 60);
        state.accumulatedSec -= mins * 60;
        if (state.book) {
          Store.addReadingMinutes(state.book.id, mins).then(function () {
            if (state.onDataChangedCallback) state.onDataChangedCallback('stats');
          }).catch(function () {});
        }
      }
    }, 5000);
  }

  function stopReadingTimer(flushPartial) {
    if (state.readingTimer) {
      clearInterval(state.readingTimer);
      state.readingTimer = null;
    }
    if (flushPartial && state.book && state.accumulatedSec >= 20) {
      var mins = Math.max(1, Math.round(state.accumulatedSec / 60));
      state.accumulatedSec = 0;
      Store.addReadingMinutes(state.book.id, mins).then(function () {
        if (state.onDataChangedCallback) state.onDataChangedCallback('stats');
      }).catch(function () {});
    }
  }

  async function openBook(book, jumpTarget) {
    if (!book) return;
    try {
      var parsed = await Parser.loadBookContent(book);
      state.book = book;
      state.parsed = parsed;
      state.aiCache = {};
      state.renderedChapters = [];
      state.tocReversed = false;
      state.annotations = await Store.getAnnotations(book.id);

      if (jumpTarget && typeof jumpTarget.chapterIndex === 'number') {
        state.chapterIndex = jumpTarget.chapterIndex;
        state.blockIndex = jumpTarget.blockIndex || 0;
      } else {
        state.chapterIndex = Math.max(0, Math.min(book.currentChapter || 0, parsed.chapters.length - 1));
        state.blockIndex = book.currentBlock || 0;
      }

      el('reader-book-title').textContent = book.title;
      el('reader-view').classList.remove('hidden');
      state.open = true;
      setSelectMode(false);
      setHudVisible(false);

      var prefs = Store.loadPrefs();
      applyTypographyPrefs(prefs);
      renderChapter(state.blockIndex, false);
      startReadingTimer();

      if (prefs.keepAwake) {
        Store.setKeepAwake(true);
      }
      scheduleSaveProgress(true);
    } catch (err) {
      toast(Store.friendlyError(err, '打开书籍失败'));
    }
  }

  function closeReader() {
    if (!state.open) return;
    state.open = false;
    state.scrollReady = false;
    setSelectMode(false);
    stopReadingTimer(true);
    scheduleSaveProgress(true);
    Store.setKeepAwake(false);
    if (state.onCloseSheets) state.onCloseSheets();
    el('reader-view').classList.add('hidden');
    if (state.onCloseCallback) state.onCloseCallback();
  }

  /* =========================================================
   * Event Wiring
   * ========================================================= */
  function findBlockElement(target) {
    var cur = target;
    while (cur && cur !== document.body) {
      if (cur.hasAttribute && cur.hasAttribute('data-block-idx')) {
        return cur;
      }
      cur = cur.parentNode;
    }
    return null;
  }

  function getBlockCoords(blockEl) {
    if (!blockEl) return null;
    var chAttr = blockEl.getAttribute('data-chapter-idx');
    var bAttr = blockEl.getAttribute('data-block-idx');
    var chIdx = chAttr !== null ? parseInt(chAttr, 10) : state.chapterIndex;
    var bIdx = bAttr !== null ? parseInt(bAttr, 10) : -1;
    if (isNaN(chIdx) || isNaN(bIdx) || bIdx < 0) return null;
    return { chIdx: chIdx, bIdx: bIdx };
  }

  function bindStageInteractions() {
    var stage = el('reader-stage');
    var scrollSurface = el('reader-scroll-surface');
    var scrollThrottle = null;

    scrollSurface.addEventListener('scroll', function () {
      var prefs = Store.loadPrefs();
      if (!state.open || prefs.mode !== 'scroll') return;

      // Immediately extend chapters when approaching either edge
      appendNextChapterIfNeeded();
      prependPrevChapterIfNeeded();

      if (scrollThrottle) return;
      scrollThrottle = setTimeout(function () {
        scrollThrottle = null;
        if (!state.open) return;
        appendNextChapterIfNeeded();
        prependPrevChapterIfNeeded();

        var blocks = el('reader-article').querySelectorAll('.r-block');
        var topLine = scrollSurface.getBoundingClientRect().top + 48;
        var prevCh = state.chapterIndex;

        for (var i = 0; i < blocks.length; i += 1) {
          var rect = blocks[i].getBoundingClientRect();
          if (rect.bottom >= topLine) {
            var coords = getBlockCoords(blocks[i]);
            if (coords) {
              state.chapterIndex = coords.chIdx;
              state.blockIndex = coords.bIdx;
            }
            break;
          }
        }

        if (state.chapterIndex !== prevCh) {
          loadChapterAiCache(state.chapterIndex);
        }
        updateStatusStrip();
        scheduleSaveProgress(false);
      }, 140);
    }, { passive: true });

    stage.addEventListener('touchstart', function (e) {
      if (!state.open || e.touches.length !== 1) return;
      state.touchStartX = e.touches[0].clientX;
      state.touchStartY = e.touches[0].clientY;
      state.touchMoved = false;
      state.longPressFired = false;

      var coords = getBlockCoords(findBlockElement(e.target));
      if (coords) {
        clearTimeout(state.longPressTimer);
        state.longPressTimer = setTimeout(function () {
          if (!state.touchMoved) {
            state.longPressFired = true;
            openParagraphSheet(coords.chIdx, coords.bIdx);
          }
        }, 380);
      }
    }, { passive: true });

    stage.addEventListener('touchmove', function (e) {
      if (!e.touches.length) return;
      var dx = Math.abs(e.touches[0].clientX - state.touchStartX);
      var dy = Math.abs(e.touches[0].clientY - state.touchStartY);
      if (dx > 10 || dy > 10) {
        state.touchMoved = true;
        clearTimeout(state.longPressTimer);
      }
    }, { passive: true });

    stage.addEventListener('touchend', function (e) {
      clearTimeout(state.longPressTimer);
      if (!state.open || state.longPressFired) return;
      var prefs = Store.loadPrefs();
      if (prefs.mode === 'paged' && !state.selectMode && e.changedTouches.length === 1) {
        var dx = e.changedTouches[0].clientX - state.touchStartX;
        var dy = e.changedTouches[0].clientY - state.touchStartY;
        if (Math.abs(dx) > 42 && Math.abs(dx) > Math.abs(dy) * 1.2) {
          turnPage(dx < 0 ? 1 : -1);
          state.touchMoved = true;
        }
      }
    }, { passive: true });

    stage.addEventListener('click', function (e) {
      if (!state.open) return;
      if (state.longPressFired) {
        state.longPressFired = false;
        return;
      }
      if (e.target.hasAttribute && e.target.hasAttribute('data-open-block')) {
        var pillCh = parseInt(e.target.getAttribute('data-open-ch'), 10);
        var pillIdx = parseInt(e.target.getAttribute('data-open-block'), 10);
        if (!isNaN(pillIdx)) {
          openParagraphSheet(isNaN(pillCh) ? state.chapterIndex : pillCh, pillIdx);
          return;
        }
      }

      var blockEl = findBlockElement(e.target);
      var coords = getBlockCoords(blockEl);

      if (state.selectMode && coords) {
        openParagraphSheet(coords.chIdx, coords.bIdx);
        return;
      }

      if (!state.hudVisible && blockEl && blockEl.getAttribute('data-has-annotation') === '1' && coords) {
        openParagraphSheet(coords.chIdx, coords.bIdx);
        return;
      }

      var prefs = Store.loadPrefs();
      if (prefs.mode === 'paged' && !state.hudVisible) {
        var width = stage.clientWidth || window.innerWidth;
        var relX = e.clientX / width;
        if (relX < 0.26) {
          turnPage(-1);
          return;
        }
        if (relX > 0.74) {
          turnPage(1);
          return;
        }
      }

      setHudVisible(!state.hudVisible);
    });

    stage.addEventListener('dblclick', function (e) {
      if (!state.open) return;
      var coords = getBlockCoords(findBlockElement(e.target));
      if (coords) {
        openParagraphSheet(coords.chIdx, coords.bIdx);
      }
    });

    window.addEventListener('resize', function () {
      if (!state.open) return;
      var prefs = Store.loadPrefs();
      if (prefs.mode === 'paged') {
        layoutPagedSurface(state.blockIndex, false);
      } else {
        fillViewportWithNextChapters();
      }
    });

    document.addEventListener('keydown', function (e) {
      if (!state.open) return;
      if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA')) return;
      var prefs = Store.loadPrefs();
      if (prefs.mode === 'paged') {
        if (e.key === 'ArrowRight' || e.key === ' ') {
          e.preventDefault();
          turnPage(1);
        } else if (e.key === 'ArrowLeft') {
          e.preventDefault();
          turnPage(-1);
        }
      }
    });

    document.addEventListener('visibilitychange', function () {
      if (!state.open) return;
      if (document.visibilityState === 'hidden') {
        scheduleSaveProgress(true);
        Store.setKeepAwake(false);
      } else {
        var prefs = Store.loadPrefs();
        if (prefs.keepAwake) Store.setKeepAwake(true);
      }
    });
  }

  function bindControls() {
    el('btn-reader-back').addEventListener('click', closeReader);
    el('btn-reader-bookmark').addEventListener('click', function () {
      toggleBookmarkForBlock(state.chapterIndex, state.blockIndex);
    });
    el('btn-reader-search').addEventListener('click', function () {
      if (state.onOpenSheet) state.onOpenSheet('sheet-search');
    });

    el('btn-hud-prev-ch').addEventListener('click', function () {
      goToChapter(state.chapterIndex - 1, 0, false);
    });
    el('btn-hud-next-ch').addEventListener('click', function () {
      goToChapter(state.chapterIndex + 1, 0, false);
    });

    el('reader-progress-range').addEventListener('change', function (e) {
      var idx = parseInt(e.target.value, 10) || 0;
      goToChapter(idx, 0, false);
    });

    el('btn-open-toc').addEventListener('click', function () {
      renderTocList();
      if (state.onOpenSheet) state.onOpenSheet('sheet-toc');
    });
    el('btn-toc-reverse').addEventListener('click', function () {
      state.tocReversed = !state.tocReversed;
      renderTocList();
    });
    el('toc-list').addEventListener('click', function (e) {
      var btn = e.target.closest ? e.target.closest('.toc-item') : null;
      if (!btn) return;
      var idx = parseInt(btn.getAttribute('data-toc-idx'), 10);
      if (!isNaN(idx)) {
        if (state.onCloseSheets) state.onCloseSheets();
        goToChapter(idx, 0, false);
      }
    });

    el('btn-open-ai').addEventListener('click', openAiSheet);
    el('btn-ai-summarize').addEventListener('click', function () {
      runAiChapterSummary(false);
    });
    el('btn-ai-ask').addEventListener('click', runAiQuestion);

    el('btn-toggle-select-mode').addEventListener('click', function () {
      setSelectMode(!state.selectMode);
      Store.playHaptic('selection');
    });
    el('btn-exit-select-mode').addEventListener('click', function () {
      setSelectMode(false);
    });

    el('btn-open-typography').addEventListener('click', function () {
      syncTypographyUI(Store.loadPrefs());
      if (state.onOpenSheet) state.onOpenSheet('sheet-typography');
    });

    el('reader-theme-picker').addEventListener('click', function (e) {
      var btn = e.target.closest ? e.target.closest('.theme-preview-card') : null;
      if (!btn) return;
      var next = Store.savePrefs({ theme: btn.getAttribute('data-theme') });
      applyTypographyPrefs(next);
      Store.playHaptic('selection');
      if (state.onDataChangedCallback) state.onDataChangedCallback('prefs');
    });

    el('reader-mode-picker').addEventListener('click', function (e) {
      var btn = e.target.closest ? e.target.closest('.ios-seg-item') : null;
      if (!btn) return;
      var mode = btn.getAttribute('data-mode');
      var next = Store.savePrefs({ mode: mode });
      applyTypographyPrefs(next);
      renderChapter(state.blockIndex, false);
      Store.playHaptic('selection');
      if (state.onDataChangedCallback) state.onDataChangedCallback('prefs');
    });

    el('btn-font-dec').addEventListener('click', function () {
      var p = Store.loadPrefs();
      var next = Store.savePrefs({ fontSize: Math.max(14, (p.fontSize || 18) - 1) });
      applyTypographyPrefs(next);
      Store.playHaptic('selection');
      if (next.mode === 'paged') {
        layoutPagedSurface(state.blockIndex, false);
      } else {
        fillViewportWithNextChapters();
      }
    });
    el('btn-font-inc').addEventListener('click', function () {
      var p = Store.loadPrefs();
      var next = Store.savePrefs({ fontSize: Math.min(28, (p.fontSize || 18) + 1) });
      applyTypographyPrefs(next);
      Store.playHaptic('selection');
      if (next.mode === 'paged') {
        layoutPagedSurface(state.blockIndex, false);
      }
    });

    el('btn-lh-dec').addEventListener('click', function () {
      var p = Store.loadPrefs();
      var lh = Math.max(1.4, Math.round(((p.lineHeight || 1.85) - 0.1) * 10) / 10);
      var next = Store.savePrefs({ lineHeight: lh });
      applyTypographyPrefs(next);
      if (next.mode === 'paged') {
        layoutPagedSurface(state.blockIndex, false);
      } else {
        fillViewportWithNextChapters();
      }
    });
    el('btn-lh-inc').addEventListener('click', function () {
      var p = Store.loadPrefs();
      var lh = Math.min(2.2, Math.round(((p.lineHeight || 1.85) + 0.1) * 10) / 10);
      var next = Store.savePrefs({ lineHeight: lh });
      applyTypographyPrefs(next);
      if (next.mode === 'paged') {
        layoutPagedSurface(state.blockIndex, false);
      }
    });

    el('reader-font-picker').addEventListener('click', function (e) {
      var btn = e.target.closest ? e.target.closest('.ios-seg-item') : null;
      if (!btn) return;
      var next = Store.savePrefs({ fontFamily: btn.getAttribute('data-font') });
      applyTypographyPrefs(next);
      Store.playHaptic('selection');
      if (next.mode === 'paged') layoutPagedSurface(state.blockIndex, false);
    });

    el('reader-margin-picker').addEventListener('click', function (e) {
      var btn = e.target.closest ? e.target.closest('.ios-seg-item') : null;
      if (!btn) return;
      var next = Store.savePrefs({ margin: btn.getAttribute('data-margin') });
      applyTypographyPrefs(next);
      Store.playHaptic('selection');
      if (next.mode === 'paged') layoutPagedSurface(state.blockIndex, false);
    });

    el('reader-keepawake-toggle').addEventListener('click', function () {
      var p = Store.loadPrefs();
      var enabled = !p.keepAwake;
      var next = Store.savePrefs({ keepAwake: enabled });
      applyTypographyPrefs(next);
      Store.setKeepAwake(enabled);
      Store.playHaptic('selection');
      if (state.onDataChangedCallback) state.onDataChangedCallback('prefs');
    });

    el('btn-para-bookmark').addEventListener('click', function () {
      if (state.activeChapterIndex >= 0 && state.activeBlockIndex >= 0) {
        toggleBookmarkForBlock(state.activeChapterIndex, state.activeBlockIndex);
      }
    });
    el('btn-para-copy').addEventListener('click', async function () {
      var ch = getChapterAt(state.activeChapterIndex);
      var block = ch && ch.blocks[state.activeBlockIndex];
      if (!block || !block.text) return;
      try {
        await navigator.clipboard.writeText(block.text);
        toast('已复制段落');
      } catch (e) {
        toast('请长按预览文本手动复制');
      }
    });
    el('btn-para-card').addEventListener('click', function () {
      var ch = getChapterAt(state.activeChapterIndex);
      var block = ch && ch.blocks[state.activeBlockIndex];
      if (!block || !state.book) return;
      openQuoteCard({
        quote: block.text,
        bookTitle: state.book.title,
        author: state.book.author || '',
        chapterTitle: ch.title
      });
    });

    el('para-color-picker').addEventListener('click', function (e) {
      var dot = e.target.closest ? e.target.closest('.hl-dot') : null;
      if (!dot) return;
      state.selectedHlColor = dot.getAttribute('data-color') || 'amber';
      syncHighlightColorDots();
      Store.playHaptic('selection');
    });
    el('btn-para-save-hl').addEventListener('click', saveParagraphHighlight);
    el('btn-para-delete-hl').addEventListener('click', deleteParagraphHighlight);

    el('btn-para-translate').addEventListener('click', runOfflineTranslate);
    el('btn-para-translate-to-note').addEventListener('click', function () {
      if (!state.lastTranslation) return;
      var input = el('para-note-input');
      input.value = input.value ? input.value + '\n[译文] ' + state.lastTranslation : '[译文] ' + state.lastTranslation;
      toast('已填入批注');
    });

    el('btn-para-ai-explain').addEventListener('click', runAiParagraphExplain);

    el('btn-book-search-go').addEventListener('click', runInBookSearch);
    el('book-search-input').addEventListener('keydown', function (e) {
      if (e.key === 'Enter') {
        e.preventDefault();
        runInBookSearch();
      }
    });
    el('book-search-results').addEventListener('click', function (e) {
      var btn = e.target.closest ? e.target.closest('.search-result-item') : null;
      if (!btn) return;
      var chIdx = parseInt(btn.getAttribute('data-jump-ch'), 10);
      var bIdx = parseInt(btn.getAttribute('data-jump-block'), 10);
      if (!isNaN(chIdx)) {
        if (state.onCloseSheets) state.onCloseSheets();
        goToChapter(chIdx, isNaN(bIdx) ? 0 : bIdx, false);
      }
    });

    el('btn-share-quote-text').addEventListener('click', shareQuoteTextOnly);
    el('btn-share-quote-image').addEventListener('click', shareQuoteCardImage);
  }

  function init(callbacks) {
    state.onCloseCallback = callbacks.onClose || null;
    state.onDataChangedCallback = callbacks.onDataChanged || null;
    state.onShowToast = callbacks.onShowToast || null;
    state.onOpenSheet = callbacks.onOpenSheet || null;
    state.onCloseSheets = callbacks.onCloseSheets || null;
    bindStageInteractions();
    bindControls();
  }

  global.JingYueReader = {
    init: init,
    openBook: openBook,
    closeReader: closeReader,
    openQuoteCard: openQuoteCard,
    applyTypographyPrefs: applyTypographyPrefs
  };
})(window);
