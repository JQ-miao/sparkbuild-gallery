(function (global) {
  'use strict';

  var Store = global.JingYueStore;
  var Parser = global.JingYueParser;
  var Reader = global.JingYueReader;

  var COVER_THEMES = ['cinnabar', 'pine', 'indigo', 'ochre', 'plum', 'ink'];
  var RING_CIRCUMFERENCE = 2 * Math.PI * 50; // r=50

  var appState = {
    activeTab: 'library',
    books: [],
    annotations: [],
    readingLogs: [],
    capabilities: {},
    shelfFilter: 'all',
    shelfQuery: '',
    notesKindFilter: 'all',
    notesBookFilter: 'all',
    notesQuery: '',
    coverUrls: {},
    editingBook: null,
    editDraft: null,
    pendingRecovery: null,
    toastTimer: null
  };

  function el(id) {
    return document.getElementById(id);
  }

  function showToast(msg) {
    if (!msg) return;
    var node = el('toast');
    if (!node) return;
    node.textContent = msg;
    node.classList.remove('hidden');
    clearTimeout(appState.toastTimer);
    appState.toastTimer = setTimeout(function () {
      node.classList.add('hidden');
    }, 2400);
  }

  /* =========================================================
   * Sheets Coordination
   * ========================================================= */
  var SHEET_IDS = [
    'sheet-toc',
    'sheet-typography',
    'sheet-paragraph',
    'sheet-ai',
    'sheet-search',
    'sheet-book-edit',
    'sheet-quote-card',
    'sheet-import',
    'sheet-daily-goal'
  ];

  function closeAllSheets() {
    for (var i = 0; i < SHEET_IDS.length; i += 1) {
      var s = el(SHEET_IDS[i]);
      if (s) s.classList.add('hidden');
    }
    var bd = el('sheet-backdrop');
    if (bd) bd.classList.add('hidden');
  }

  function openSheet(sheetId) {
    closeAllSheets();
    var target = el(sheetId);
    if (!target) return;
    el('sheet-backdrop').classList.remove('hidden');
    target.classList.remove('hidden');
  }

  /* =========================================================
   * Cover Craft
   * ========================================================= */
  function formatBadgeLabel(format) {
    if (format === 'epub') return 'EPUB';
    if (format === 'docx') return 'DOCX';
    if (format === 'html') return 'HTML';
    if (format === 'md') return 'MD';
    if (format === 'txt') return 'TXT';
    return '典藏';
  }

  function buildCoverElement(book, extraClass) {
    var theme = book.coverTheme || 'cinnabar';
    var cover = document.createElement('div');
    cover.className = 'book-cover book-cover-' + theme + (extraClass ? ' ' + extraClass : '');

    var coverUrl = book.coverMediaId ? appState.coverUrls[book.coverMediaId] : '';
    if (coverUrl) {
      cover.classList.add('has-photo');
      var img = document.createElement('img');
      img.className = 'book-cover-img';
      img.src = coverUrl;
      img.alt = book.title || '';
      cover.appendChild(img);

      var scrim = document.createElement('div');
      scrim.className = 'book-cover-scrim';
      cover.appendChild(scrim);
    }

    var topRow = document.createElement('div');
    topRow.className = 'book-cover-top';
    var badge = document.createElement('span');
    badge.className = 'format-badge';
    badge.textContent = formatBadgeLabel(book.format);
    topRow.appendChild(badge);

    if (book.favorite) {
      var fav = document.createElement('span');
      fav.className = 'ic ic-heart cover-fav-dot';
      topRow.appendChild(fav);
    }
    cover.appendChild(topRow);

    var titleBox = document.createElement('div');
    titleBox.className = 'book-cover-title-box';
    var t = document.createElement('div');
    t.className = 'book-cover-title';
    t.textContent = book.title || '未命名';
    titleBox.appendChild(t);

    if (book.author && extraClass !== 'mini-cover') {
      var a = document.createElement('div');
      a.className = 'book-cover-author';
      a.textContent = book.author;
      titleBox.appendChild(a);
    }
    cover.appendChild(titleBox);

    return cover;
  }

  async function resolveBookCovers() {
    var tasks = [];
    for (var i = 0; i < appState.books.length; i += 1) {
      var b = appState.books[i];
      if (b.coverMediaId && !appState.coverUrls[b.coverMediaId]) {
        (function (mediaId) {
          tasks.push(
            Store.getMediaUrl(mediaId).then(function (url) {
              if (url) appState.coverUrls[mediaId] = url;
            })
          );
        })(b.coverMediaId);
      }
    }
    if (tasks.length > 0) {
      await Promise.all(tasks);
    }
  }

  /* =========================================================
   * Library Rendering (Apple Books Quiet Aesthetic)
   * ========================================================= */
  function statusText(book) {
    if (book.status === 'finished') return '已读完';
    if ((book.progress || 0) > 0) return book.progress + '%';
    return '未读';
  }

  function renderLibrary() {
    var books = appState.books;
    var readingCount = 0;
    for (var i = 0; i < books.length; i += 1) {
      if (books[i].status === 'reading') readingCount += 1;
    }

    // Quiet Spotlight Card
    var heroWrap = el('continue-card-wrap');
    heroWrap.textContent = '';
    if (books.length > 0 && !appState.shelfQuery) {
      var recent = books[0];
      heroWrap.classList.remove('hidden');

      var label = document.createElement('div');
      label.className = 'spotlight-label';
      label.textContent = (recent.progress || 0) > 0 ? '正在阅读' : '最近添加';

      var card = document.createElement('div');
      card.className = 'spotlight-card';
      card.setAttribute('data-open-book-id', recent.id);

      card.appendChild(buildCoverElement(recent, 'mini-cover'));

      var body = document.createElement('div');
      body.className = 'spotlight-body';

      var title = document.createElement('h2');
      title.className = 'spotlight-title';
      title.textContent = recent.title;

      var author = document.createElement('p');
      author.className = 'spotlight-author';
      author.textContent = recent.author || '共 ' + (recent.chapterCount || 1) + ' 章';

      var track = document.createElement('div');
      track.className = 'progress-track';
      var fill = document.createElement('div');
      fill.className = 'progress-fill';
      fill.style.width = (recent.progress || 0) + '%';
      track.appendChild(fill);

      var foot = document.createElement('div');
      foot.className = 'spotlight-foot';
      var fLeft = document.createElement('span');
      fLeft.textContent = statusText(recent);
      var fRight = document.createElement('span');
      fRight.textContent = '共 ' + (recent.chapterCount || 1) + ' 章';
      foot.appendChild(fLeft);
      foot.appendChild(fRight);

      body.appendChild(title);
      body.appendChild(author);
      body.appendChild(track);
      body.appendChild(foot);
      card.appendChild(body);
      heroWrap.appendChild(label);
      heroWrap.appendChild(card);
    } else {
      heroWrap.classList.add('hidden');
    }

    var q = (appState.shelfQuery || '').trim().toLowerCase();
    var filtered = books.filter(function (b) {
      if (appState.shelfFilter === 'reading' && b.status !== 'reading') return false;
      if (appState.shelfFilter === 'finished' && b.status !== 'finished') return false;
      if (appState.shelfFilter === 'favorite' && !b.favorite) return false;
      if (q) {
        var hay = (b.title + ' ' + (b.author || '') + ' ' + ((b.tags || []).join(' '))).toLowerCase();
        if (hay.indexOf(q) === -1) return false;
      }
      return true;
    });

    el('library-summary').textContent = filtered.length > 0
      ? filtered.length + ' 本书' + (appState.shelfFilter === 'all' && readingCount > 0 ? ' · ' + readingCount + ' 本在读' : '')
      : '';

    var container = el('bookshelf-container');
    var emptyEl = el('shelf-empty');
    container.textContent = '';

    var prefs = Store.loadPrefs();
    var isList = prefs.shelfView === 'list';
    container.className = isList ? 'bookshelf-list' : 'bookshelf-grid';
    el('shelf-view-icon').className = isList ? 'ic ic-layout-grid' : 'ic ic-list';

    if (filtered.length === 0) {
      emptyEl.classList.remove('hidden');
      return;
    }
    emptyEl.classList.add('hidden');

    var frag = document.createDocumentFragment();
    for (var k = 0; k < filtered.length; k += 1) {
      var bk = filtered[k];
      if (isList) {
        var row = document.createElement('div');
        row.className = 'book-row-card';
        row.setAttribute('data-open-book-id', bk.id);

        row.appendChild(buildCoverElement(bk, 'mini-cover'));

        var rBody = document.createElement('div');
        rBody.className = 'book-row-body';

        var rTitle = document.createElement('div');
        rTitle.className = 'book-row-title';
        rTitle.textContent = bk.title;

        var rAuthor = document.createElement('div');
        rAuthor.className = 'book-row-author';
        rAuthor.textContent = (bk.author || '佚名') + ' · ' + (bk.chapterCount || 1) + ' 章';

        var rProg = document.createElement('div');
        rProg.className = 'book-row-progress';
        var rTrack = document.createElement('div');
        rTrack.className = 'progress-track';
        var rFill = document.createElement('div');
        rFill.className = 'progress-fill';
        rFill.style.width = (bk.progress || 0) + '%';
        rTrack.appendChild(rFill);
        var rPct = document.createElement('span');
        rPct.textContent = statusText(bk);
        rProg.appendChild(rTrack);
        rProg.appendChild(rPct);

        rBody.appendChild(rTitle);
        rBody.appendChild(rAuthor);
        rBody.appendChild(rProg);
        row.appendChild(rBody);

        var rMore = document.createElement('button');
        rMore.type = 'button';
        rMore.className = 'icon-btn';
        rMore.setAttribute('data-edit-book-id', bk.id);
        rMore.setAttribute('aria-label', '书籍信息');
        var rIc = document.createElement('span');
        rIc.className = 'ic ic-ellipsis';
        rMore.appendChild(rIc);
        row.appendChild(rMore);

        frag.appendChild(row);
      } else {
        var gCard = document.createElement('div');
        gCard.className = 'book-card';

        var coverWrap = document.createElement('div');
        coverWrap.className = 'book-cover-wrap';
        coverWrap.setAttribute('data-open-book-id', bk.id);
        coverWrap.appendChild(buildCoverElement(bk, ''));

        var gMeta = document.createElement('div');
        gMeta.className = 'book-card-meta';

        var gInfo = document.createElement('div');
        gInfo.className = 'book-card-info';
        var gName = document.createElement('div');
        gName.className = 'book-card-name';
        gName.textContent = bk.title;
        var gProg = document.createElement('div');
        gProg.className = 'book-card-prog';
        gProg.textContent = (bk.author ? bk.author + ' · ' : '') + statusText(bk);
        gInfo.appendChild(gName);
        gInfo.appendChild(gProg);

        var gMore = document.createElement('button');
        gMore.type = 'button';
        gMore.className = 'book-more-btn';
        gMore.setAttribute('data-edit-book-id', bk.id);
        gMore.setAttribute('aria-label', '书籍信息');
        var gIc = document.createElement('span');
        gIc.className = 'ic ic-ellipsis';
        gMore.appendChild(gIc);

        gMeta.appendChild(gInfo);
        gMeta.appendChild(gMore);
        gCard.appendChild(coverWrap);
        gCard.appendChild(gMeta);
        frag.appendChild(gCard);
      }
    }
    container.appendChild(frag);
  }

  /* =========================================================
   * Notes Tab Rendering
   * ========================================================= */
  function syncNotesBookSelect() {
    var sel = el('notes-book-select');
    if (!sel) return;
    var prev = appState.notesBookFilter || 'all';
    sel.textContent = '';
    var optAll = document.createElement('option');
    optAll.value = 'all';
    optAll.textContent = '全部书籍';
    sel.appendChild(optAll);
    for (var i = 0; i < appState.books.length; i += 1) {
      var opt = document.createElement('option');
      opt.value = appState.books[i].id;
      opt.textContent = appState.books[i].title;
      sel.appendChild(opt);
    }
    sel.value = prev;
  }

  function formatShortTime(ts) {
    if (!ts) return '';
    var d = new Date(ts);
    if (isNaN(d.getTime())) return '';
    return Store.formatDateKey(d) + ' ' +
      String(d.getHours()).padStart(2, '0') + ':' +
      String(d.getMinutes()).padStart(2, '0');
  }

  function renderNotes() {
    syncNotesBookSelect();
    var all = appState.annotations;
    var q = (appState.notesQuery || '').trim().toLowerCase();
    var filtered = all.filter(function (a) {
      if (appState.notesKindFilter !== 'all' && a.kind !== appState.notesKindFilter) return false;
      if (appState.notesBookFilter !== 'all' && a.bookId !== appState.notesBookFilter) return false;
      if (q) {
        var hay = ((a.bookTitle || '') + ' ' + (a.chapterTitle || '') + ' ' + (a.quote || '') + ' ' + (a.note || '')).toLowerCase();
        if (hay.indexOf(q) === -1) return false;
      }
      return true;
    });

    el('notes-summary').textContent = filtered.length > 0 ? filtered.length + ' 条记录' : '';

    var listEl = el('notes-list');
    var emptyEl = el('notes-empty');
    listEl.textContent = '';

    if (filtered.length === 0) {
      emptyEl.classList.remove('hidden');
      return;
    }
    emptyEl.classList.add('hidden');

    var frag = document.createDocumentFragment();
    for (var i = 0; i < filtered.length; i += 1) {
      var a = filtered[i];
      var card = document.createElement('article');
      card.className = 'note-card hl-' + (a.color || 'amber');

      var head = document.createElement('div');
      head.className = 'note-card-head';
      var src = document.createElement('span');
      src.className = 'note-card-source';
      src.textContent = (a.bookTitle || '未知书籍') + (a.chapterTitle ? ' · ' + a.chapterTitle : '');
      var tag = document.createElement('span');
      tag.textContent = a.kind === 'bookmark' ? '书签' : '划线';
      head.appendChild(src);
      head.appendChild(tag);
      card.appendChild(head);

      var quoteWrap = document.createElement('div');
      quoteWrap.className = 'note-quote-wrap';
      var quote = document.createElement('p');
      quote.className = 'note-quote';
      quote.textContent = a.quote || '';
      quoteWrap.appendChild(quote);
      card.appendChild(quoteWrap);

      if (a.note) {
        var comment = document.createElement('div');
        comment.className = 'note-comment';
        comment.textContent = a.note;
        card.appendChild(comment);
      }

      var footer = document.createElement('div');
      footer.className = 'note-card-footer';
      var dateEl = document.createElement('span');
      dateEl.className = 'note-date';
      dateEl.textContent = formatShortTime(a.createdAt);

      var acts = document.createElement('div');
      acts.className = 'note-actions';

      var jumpBtn = document.createElement('button');
      jumpBtn.type = 'button';
      jumpBtn.className = 'note-action-link primary';
      jumpBtn.textContent = '前往原文';
      jumpBtn.setAttribute('data-note-jump', a.id);

      var cardBtn = document.createElement('button');
      cardBtn.type = 'button';
      cardBtn.className = 'note-action-link';
      cardBtn.textContent = '书摘卡';
      cardBtn.setAttribute('data-note-card', a.id);

      var delBtn = document.createElement('button');
      delBtn.type = 'button';
      delBtn.className = 'note-action-link danger';
      delBtn.textContent = '删除';
      delBtn.setAttribute('data-note-delete', a.id);

      acts.appendChild(jumpBtn);
      acts.appendChild(cardBtn);
      acts.appendChild(delBtn);
      footer.appendChild(dateEl);
      footer.appendChild(acts);
      card.appendChild(footer);
      frag.appendChild(card);
    }
    listEl.appendChild(frag);
  }

  /* =========================================================
   * Stats & Settings (Apple Books Reading Goal + Inset Lists)
   * ========================================================= */
  function formatMinutes(totalMin) {
    if (!totalMin || totalMin <= 0) return '0 分钟';
    if (totalMin < 60) return totalMin + ' 分钟';
    var h = Math.floor(totalMin / 60);
    var m = totalMin % 60;
    return m > 0 ? h + ' 小时 ' + m + ' 分' : h + ' 小时';
  }

  function renderStats() {
    var prefs = Store.loadPrefs();
    var dailyGoal = prefs.dailyGoal || 30;
    var logs = appState.readingLogs;
    var byDate = {};
    var totalMin = 0;
    for (var i = 0; i < logs.length; i += 1) {
      var k = logs[i].dateKey;
      var mins = logs[i].minutes || 0;
      byDate[k] = (byDate[k] || 0) + mins;
      totalMin += mins;
    }

    var today = new Date();
    var todayKey = Store.formatDateKey(today);
    var todayMin = byDate[todayKey] || 0;

    // Streak
    var streak = 0;
    for (var d = 0; d < 365; d += 1) {
      var dt = new Date(today.getFullYear(), today.getMonth(), today.getDate() - d);
      var key = Store.formatDateKey(dt);
      if ((byDate[key] || 0) > 0) {
        streak += 1;
      } else if (d > 0) {
        break;
      }
    }

    // Update Apple Books Goal Ring
    var ratio = Math.min(1, todayMin / Math.max(1, dailyGoal));
    var ring = el('goal-ring-progress');
    if (ring) {
      ring.style.strokeDasharray = String(RING_CIRCUMFERENCE);
      ring.style.strokeDashoffset = String(RING_CIRCUMFERENCE * (1 - ratio));
    }
    el('stat-today-min').textContent = String(todayMin);
    if (todayMin >= dailyGoal) {
      el('stat-goal-headline').textContent = '今日目标已达成';
      el('stat-goal-subline').textContent = '已专注阅读 ' + todayMin + ' 分钟，保持这份节奏';
    } else {
      el('stat-goal-headline').textContent = '今日阅读目标';
      el('stat-goal-subline').textContent = '距离 ' + dailyGoal + ' 分钟目标还差 ' + (dailyGoal - todayMin) + ' 分钟';
    }

    el('stat-streak').textContent = streak + ' 天';
    el('stat-total-time').textContent = formatMinutes(totalMin);
    el('stat-books-count').textContent = appState.books.length + ' 本';
    el('stat-notes-count').textContent = appState.annotations.length + ' 条笔记';

    // Goal preset pills + custom pill indicator
    var presetVals = [15, 30, 60];
    var isPreset = presetVals.indexOf(dailyGoal) !== -1;
    var goalPills = document.querySelectorAll('#daily-goal-picker .mini-pill[data-goal]');
    for (var gp = 0; gp < goalPills.length; gp += 1) {
      goalPills[gp].classList.toggle('active', parseInt(goalPills[gp].getAttribute('data-goal'), 10) === dailyGoal);
    }
    var customGoalBtn = el('btn-custom-goal');
    if (customGoalBtn) {
      customGoalBtn.classList.toggle('active', !isPreset);
      customGoalBtn.textContent = isPreset ? '自定义' : dailyGoal + '分';
    }

    // 7-Day capsule bar chart
    var chartEl = el('week-chart');
    chartEl.textContent = '';
    var days = [];
    var maxVal = Math.max(10, dailyGoal);
    var weekTotal = 0;
    var weekdayLabels = ['日', '一', '二', '三', '四', '五', '六'];
    for (var offset = 6; offset >= 0; offset -= 1) {
      var dayDate = new Date(today.getFullYear(), today.getMonth(), today.getDate() - offset);
      var dk = Store.formatDateKey(dayDate);
      var val = byDate[dk] || 0;
      weekTotal += val;
      if (val > maxVal) maxVal = val;
      days.push({
        label: offset === 0 ? '今' : weekdayLabels[dayDate.getDay()],
        val: val,
        isToday: offset === 0
      });
    }
    el('stat-week-total').textContent = formatMinutes(weekTotal);

    var frag = document.createDocumentFragment();
    for (var j = 0; j < days.length; j += 1) {
      var item = days[j];
      var col = document.createElement('div');
      col.className = 'chart-col';

      var valEl = document.createElement('div');
      valEl.className = 'chart-val';
      valEl.textContent = item.val > 0 ? String(item.val) : '';

      var track = document.createElement('div');
      track.className = 'chart-bar-track';
      var bar = document.createElement('div');
      bar.className = 'chart-bar-fill' + (item.val === 0 ? ' zero' : '');
      bar.style.height = item.val > 0 ? Math.max(10, Math.round((item.val / maxVal) * 100)) + '%' : '0%';
      track.appendChild(bar);

      var dayEl = document.createElement('div');
      dayEl.className = 'chart-day' + (item.isToday ? ' today' : '');
      dayEl.textContent = item.label;

      col.appendChild(valEl);
      col.appendChild(track);
      col.appendChild(dayEl);
      frag.appendChild(col);
    }
    chartEl.appendChild(frag);

    // Sync global settings
    var tDots = document.querySelectorAll('#global-theme-picker .theme-dot');
    for (var t = 0; t < tDots.length; t += 1) {
      tDots[t].classList.toggle('active', tDots[t].getAttribute('data-theme') === prefs.theme);
    }
    var mBtns = document.querySelectorAll('#global-mode-picker .ios-seg-item');
    for (var m = 0; m < mBtns.length; m += 1) {
      mBtns[m].classList.toggle('active', mBtns[m].getAttribute('data-mode') === prefs.mode);
    }
    el('global-keepawake-toggle').setAttribute('aria-checked', prefs.keepAwake ? 'true' : 'false');
    el('global-translate-lang').value = prefs.translateTarget || 'zh-Hans';
  }

  /* =========================================================
   * Book Import Flow
   * ========================================================= */
  async function persistParsedBook(parsed, fileMediaId) {
    var coverMediaId = null;
    if (
      parsed.coverBlob &&
      Store.hasPocket() &&
      global.Pocket.media &&
      typeof global.Pocket.media.save === 'function'
    ) {
      try {
        var savedCover = await global.Pocket.media.save(parsed.coverBlob, { name: 'epub-cover.jpg' });
        if (savedCover && savedCover.id) {
          coverMediaId = savedCover.id;
          if (savedCover.url) appState.coverUrls[savedCover.id] = savedCover.url;
        }
      } catch (e) {
        coverMediaId = null;
      }
    }

    var themeChoice = COVER_THEMES[appState.books.length % COVER_THEMES.length];
    var record = await Store.createBook({
      title: parsed.title || '未命名书籍',
      author: parsed.author || '',
      format: parsed.format || 'txt',
      sampleKey: '',
      fileMediaId: fileMediaId || null,
      coverMediaId: coverMediaId,
      coverTheme: themeChoice,
      totalChars: parsed.totalChars || 0,
      chapterCount: (parsed.chapters && parsed.chapters.length) || 1,
      currentChapter: 0,
      currentBlock: 0,
      progress: 0,
      status: 'unread',
      favorite: false,
      lastReadAt: Date.now(),
      tags: []
    });
    Parser.cacheBookContent(record.id, parsed);
    return record;
  }

  async function handleImportBook() {
    if (Store.hasPocket() && global.Pocket.files && typeof global.Pocket.files.pick === 'function') {
      var picked = null;
      try {
        picked = await global.Pocket.files.pick();
      } catch (err) {
        if (err && err.code === 'cancelled') return;
        if (err && err.code === 'unavailable') {
          el('fallback-file-input').click();
          return;
        }
        showToast(Store.friendlyError(err, '选择文件失败'));
        return;
      }
      if (!picked) return;

      showToast('正在解析《' + (picked.name || '电子书') + '》…');
      var parsed;
      try {
        parsed = await Parser.parsePickedFile(picked);
      } catch (parseErr) {
        showToast(Store.friendlyError(parseErr, '解析失败，请确认文件为 EPUB / TXT / DOCX / MD / HTML 格式'));
        return;
      }

      try {
        var created = await persistParsedBook(parsed, picked.id);
        appState.pendingRecovery = null;
        el('recovery-banner').classList.add('hidden');
        await refreshAllData();
        Store.playHaptic('success');
        showToast('已导入《' + created.title + '》');
      } catch (saveErr) {
        appState.pendingRecovery = { parsed: parsed, fileMediaId: picked.id };
        el('recovery-banner-text').textContent = '《' + parsed.title + '》原文件已安全保留，书架入库失败，可点击重试。';
        el('recovery-banner').classList.remove('hidden');
        showToast(Store.friendlyError(saveErr, '保存书籍记录失败'));
      }
      return;
    }

    el('fallback-file-input').click();
  }

  async function handleFallbackFileChosen(file) {
    if (!file) return;
    showToast('正在解析《' + file.name + '》…');
    try {
      var format = Parser.detectFormat(file.name, file.type);
      var buf = await file.arrayBuffer();
      var parsed;
      if (format === 'epub') {
        parsed = await Parser.parseEpub(buf, file.name);
      } else if (format === 'docx') {
        parsed = await Parser.parseDocx(buf, file.name);
      } else {
        var text = Parser.decodeBytes(buf);
        if (format === 'html') {
          parsed = Parser.parseHtml(text, file.name);
        } else if (format === 'md') {
          parsed = Parser.parseMarkdown(text, file.name);
        } else {
          parsed = Parser.parseTxt(text, file.name);
        }
      }
      var mediaId = null;
      if (Store.hasPocket() && global.Pocket.media && typeof global.Pocket.media.save === 'function') {
        var saved = await global.Pocket.media.save(file, { name: file.name });
        mediaId = saved && saved.id ? saved.id : null;
      }
      var created = await persistParsedBook(parsed, mediaId);
      await refreshAllData();
      showToast('已导入《' + created.title + '》');
    } catch (err) {
      showToast(Store.friendlyError(err, '解析文件失败'));
    }
  }

  /* =========================================================
   * Book Edit & Custom Photo Cover (Pocket.photos)
   * ========================================================= */
  function renderEditCoverPreview() {
    if (!appState.editDraft) return;
    var preview = el('edit-cover-preview');
    var parent = preview.parentNode;
    var tempBook = {
      title: el('edit-book-title').value || appState.editDraft.title,
      author: el('edit-book-author').value || '',
      format: appState.editDraft.format,
      coverTheme: appState.editDraft.coverTheme,
      coverMediaId: appState.editDraft.coverMediaId,
      favorite: appState.editDraft.favorite
    };
    var fresh = buildCoverElement(tempBook, 'preview-cover');
    fresh.id = 'edit-cover-preview';
    parent.replaceChild(fresh, preview);

    el('btn-clear-cover-photo').classList.toggle('hidden', !appState.editDraft.coverMediaId);
    var dots = document.querySelectorAll('#edit-cover-themes .cover-dot');
    for (var i = 0; i < dots.length; i += 1) {
      dots[i].classList.toggle('active', dots[i].getAttribute('data-cover-theme') === appState.editDraft.coverTheme);
    }
  }

  function openBookEditSheet(bookId) {
    var book = findBookById(bookId);
    if (!book) return;
    appState.editingBook = book;
    appState.editDraft = {
      title: book.title || '',
      author: book.author || '',
      format: book.format || 'txt',
      status: book.status || 'unread',
      favorite: !!book.favorite,
      coverTheme: book.coverTheme || 'cinnabar',
      coverMediaId: book.coverMediaId || null
    };

    el('edit-book-title').value = appState.editDraft.title;
    el('edit-book-author').value = appState.editDraft.author;
    el('edit-book-favorite').setAttribute('aria-checked', appState.editDraft.favorite ? 'true' : 'false');
    el('delete-confirm-box').classList.add('hidden');

    var stBtns = document.querySelectorAll('#edit-book-status .ios-seg-item');
    for (var j = 0; j < stBtns.length; j += 1) {
      stBtns[j].classList.toggle('active', stBtns[j].getAttribute('data-status') === appState.editDraft.status);
    }

    renderEditCoverPreview();
    openSheet('sheet-book-edit');
  }

  async function handlePickCoverPhoto() {
    if (!appState.editDraft) return;
    if (!Store.hasPocket() || !global.Pocket.photos || typeof global.Pocket.photos.pick !== 'function') {
      showToast('请在 SparkBuild 客户端中从相册选取封面');
      return;
    }
    try {
      var res = await global.Pocket.photos.pick({ limit: 1 });
      var img = res && res.images && res.images[0];
      if (!img || !img.id) return;
      appState.editDraft.coverMediaId = img.id;
      if (img.url || img.blobURL || img.dataUrl) {
        appState.coverUrls[img.id] = img.url || img.blobURL || img.dataUrl;
      }
      renderEditCoverPreview();
      Store.playHaptic('selection');
      showToast('已选取封面，轻点右上角存储生效');
    } catch (err) {
      var msg = Store.friendlyError(err, '选择图片失败');
      if (msg) showToast(msg);
    }
  }

  async function handleSaveBookEdit() {
    if (!appState.editingBook || !appState.editDraft) return;
    var title = (el('edit-book-title').value || '').trim();
    if (!title) {
      showToast('书名不能为空');
      return;
    }
    var author = (el('edit-book-author').value || '').trim();
    var patch = {
      title: title,
      author: author,
      status: appState.editDraft.status,
      favorite: appState.editDraft.favorite,
      coverTheme: appState.editDraft.coverTheme,
      coverMediaId: appState.editDraft.coverMediaId
    };
    try {
      var updated = await Store.updateBook(appState.editingBook.id, patch, appState.editingBook.revision);
      if (updated && updated._conflict) {
        await refreshAllData();
        showToast('书籍状态已刷新，请重新存储');
        return;
      }
      closeAllSheets();
      await refreshAllData();
      Store.playHaptic('success');
      showToast('已更新书籍信息');
    } catch (err) {
      showToast(Store.friendlyError(err, '保存失败'));
    }
  }

  async function handleDeleteBookConfirm() {
    if (!appState.editingBook) return;
    var target = appState.editingBook;
    try {
      await Store.deleteBookCascade(target);
      Parser.evictBookContent(target.id);
      closeAllSheets();
      await refreshAllData();
      Store.playHaptic('warning');
      showToast('已移除《' + target.title + '》');
    } catch (err) {
      showToast(Store.friendlyError(err, '移除失败'));
    }
  }

  /* =========================================================
   * Export Helpers
   * ========================================================= */
  async function exportTextFile(filename, text) {
    if (Store.hasPocket() && global.Pocket.files && typeof global.Pocket.files.export === 'function') {
      try {
        await global.Pocket.files.export({ name: filename, text: text });
        Store.playHaptic('success');
        showToast('已导出 ' + filename);
        return;
      } catch (err) {
        if (err && err.code === 'cancelled') return;
        if (!err || err.code !== 'unavailable') {
          showToast(Store.friendlyError(err, '导出失败'));
          return;
        }
      }
    }
    try {
      var blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
      var url = URL.createObjectURL(blob);
      var a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      showToast('已下载 ' + filename);
    } catch (e) {
      showToast('当前环境暂不支持文件导出');
    }
  }

  function buildNotesMarkdown() {
    var anns = appState.annotations;
    if (anns.length === 0) return '';
    var grouped = {};
    for (var i = 0; i < anns.length; i += 1) {
      var a = anns[i];
      var key = a.bookTitle || '未知书籍';
      if (!grouped[key]) grouped[key] = [];
      grouped[key].push(a);
    }
    var lines = ['# 静阅 · 书摘与批注', '', '导出日期：' + Store.formatDateKey(new Date()), ''];
    var titles = Object.keys(grouped);
    for (var t = 0; t < titles.length; t += 1) {
      lines.push('## 《' + titles[t] + '》', '');
      var list = grouped[titles[t]];
      for (var j = 0; j < list.length; j += 1) {
        var item = list[j];
        var label = item.kind === 'bookmark' ? '书签' : '划线';
        lines.push('### ' + label + ' · ' + (item.chapterTitle || ''));
        if (item.quote) lines.push('> ' + item.quote);
        if (item.note) lines.push('', '批注：' + item.note);
        lines.push('');
      }
    }
    return lines.join('\n');
  }

  /* =========================================================
   * Data Loading & Navigation
   * ========================================================= */
  async function refreshAllData() {
    try {
      var results = await Promise.all([
        Store.getBooks(),
        Store.getAnnotations(),
        Store.getReadingLogs()
      ]);
      appState.books = results[0] || [];
      appState.annotations = results[1] || [];
      appState.readingLogs = results[2] || [];
      await resolveBookCovers();
      renderLibrary();
      renderNotes();
      renderStats();
    } catch (err) {
      showToast(Store.friendlyError(err, '加载本地数据失败'));
    }
  }

  function switchTab(tabName) {
    appState.activeTab = tabName;
    var panels = document.querySelectorAll('.tab-panel');
    for (var i = 0; i < panels.length; i += 1) {
      panels[i].classList.toggle('active', panels[i].id === 'tab-' + tabName);
    }
    var navs = document.querySelectorAll('.bottom-nav .nav-item');
    for (var j = 0; j < navs.length; j += 1) {
      navs[j].classList.toggle('active', navs[j].getAttribute('data-tab') === tabName);
    }
    Store.playHaptic('selection');
  }

  function findBookById(id) {
    for (var i = 0; i < appState.books.length; i += 1) {
      if (appState.books[i].id === id) return appState.books[i];
    }
    return null;
  }

  function findAnnotationById(id) {
    for (var i = 0; i < appState.annotations.length; i += 1) {
      if (appState.annotations[i].id === id) return appState.annotations[i];
    }
    return null;
  }

  /* =========================================================
   * Event Bindings
   * ========================================================= */
  function bindEvents() {
    var navs = document.querySelectorAll('.bottom-nav .nav-item');
    for (var i = 0; i < navs.length; i += 1) {
      navs[i].addEventListener('click', function () {
        switchTab(this.getAttribute('data-tab'));
      });
    }

    el('sheet-backdrop').addEventListener('click', closeAllSheets);
    var closeBtns = document.querySelectorAll('[data-close-sheet]');
    for (var c = 0; c < closeBtns.length; c += 1) {
      closeBtns[c].addEventListener('click', closeAllSheets);
    }

    // Import book: open format guide sheet first, then trigger file picker on confirm
    el('btn-import-book').addEventListener('click', function () {
      Store.playHaptic('selection');
      openSheet('sheet-import');
    });
    el('btn-empty-import').addEventListener('click', function () {
      Store.playHaptic('selection');
      openSheet('sheet-import');
    });
    el('btn-confirm-import-file').addEventListener('click', function () {
      closeAllSheets();
      handleImportBook();
    });
    el('fallback-file-input').addEventListener('change', function (e) {
      var file = e.target.files && e.target.files[0];
      e.target.value = '';
      if (file) handleFallbackFileChosen(file);
    });
    el('btn-recovery-retry').addEventListener('click', async function () {
      if (!appState.pendingRecovery) return;
      try {
        var created = await persistParsedBook(appState.pendingRecovery.parsed, appState.pendingRecovery.fileMediaId);
        appState.pendingRecovery = null;
        el('recovery-banner').classList.add('hidden');
        await refreshAllData();
        showToast('已恢复入库《' + created.title + '》');
      } catch (err) {
        showToast(Store.friendlyError(err, '重试入库失败'));
      }
    });

    // Shelf search & view toggle
    el('shelf-search-input').addEventListener('input', function (e) {
      appState.shelfQuery = e.target.value || '';
      el('btn-shelf-search-clear').classList.toggle('hidden', !appState.shelfQuery);
      renderLibrary();
    });
    el('btn-shelf-search-clear').addEventListener('click', function () {
      appState.shelfQuery = '';
      el('shelf-search-input').value = '';
      el('btn-shelf-search-clear').classList.add('hidden');
      renderLibrary();
    });
    el('btn-shelf-view-toggle').addEventListener('click', function () {
      var p = Store.loadPrefs();
      Store.savePrefs({ shelfView: p.shelfView === 'list' ? 'grid' : 'list' });
      Store.playHaptic('selection');
      renderLibrary();
    });

    // Shelf segmented filter
    el('shelf-filters').addEventListener('click', function (e) {
      var item = e.target.closest ? e.target.closest('.ios-seg-item') : null;
      if (!item) return;
      appState.shelfFilter = item.getAttribute('data-filter') || 'all';
      var items = el('shelf-filters').querySelectorAll('.ios-seg-item');
      for (var k = 0; k < items.length; k += 1) {
        items[k].classList.toggle('active', items[k] === item);
      }
      Store.playHaptic('selection');
      renderLibrary();
    });

    // Open or edit book
    el('library-scroll').addEventListener('click', function (e) {
      var editBtn = e.target.closest ? e.target.closest('[data-edit-book-id]') : null;
      if (editBtn) {
        e.stopPropagation();
        openBookEditSheet(editBtn.getAttribute('data-edit-book-id'));
        return;
      }
      var openEl = e.target.closest ? e.target.closest('[data-open-book-id]') : null;
      if (openEl) {
        var bk = findBookById(openEl.getAttribute('data-open-book-id'));
        if (bk) Reader.openBook(bk);
      }
    });

    // Book edit sheet
    el('btn-pick-cover-photo').addEventListener('click', handlePickCoverPhoto);
    el('btn-clear-cover-photo').addEventListener('click', function () {
      if (!appState.editDraft) return;
      appState.editDraft.coverMediaId = null;
      renderEditCoverPreview();
    });
    el('edit-cover-themes').addEventListener('click', function (e) {
      var dot = e.target.closest ? e.target.closest('.cover-dot') : null;
      if (!dot || !appState.editDraft) return;
      appState.editDraft.coverTheme = dot.getAttribute('data-cover-theme') || 'cinnabar';
      Store.playHaptic('selection');
      renderEditCoverPreview();
    });
    el('edit-book-title').addEventListener('input', renderEditCoverPreview);
    el('edit-book-author').addEventListener('input', renderEditCoverPreview);
    el('edit-book-status').addEventListener('click', function (e) {
      var btn = e.target.closest ? e.target.closest('.ios-seg-item') : null;
      if (!btn || !appState.editDraft) return;
      appState.editDraft.status = btn.getAttribute('data-status') || 'unread';
      var btns = el('edit-book-status').querySelectorAll('.ios-seg-item');
      for (var k = 0; k < btns.length; k += 1) {
        btns[k].classList.toggle('active', btns[k] === btn);
      }
    });
    el('edit-book-favorite').addEventListener('click', function () {
      if (!appState.editDraft) return;
      appState.editDraft.favorite = !appState.editDraft.favorite;
      this.setAttribute('aria-checked', appState.editDraft.favorite ? 'true' : 'false');
      Store.playHaptic('selection');
      renderEditCoverPreview();
    });
    el('btn-save-book-edit').addEventListener('click', handleSaveBookEdit);
    el('btn-delete-book-ask').addEventListener('click', function () {
      el('delete-confirm-box').classList.remove('hidden');
    });
    el('btn-delete-cancel').addEventListener('click', function () {
      el('delete-confirm-box').classList.add('hidden');
    });
    el('btn-delete-confirm').addEventListener('click', handleDeleteBookConfirm);

    // Notes tab
    el('notes-kind-filters').addEventListener('click', function (e) {
      var item = e.target.closest ? e.target.closest('.ios-seg-item') : null;
      if (!item) return;
      appState.notesKindFilter = item.getAttribute('data-kind') || 'all';
      var items = el('notes-kind-filters').querySelectorAll('.ios-seg-item');
      for (var k = 0; k < items.length; k += 1) {
        items[k].classList.toggle('active', items[k] === item);
      }
      Store.playHaptic('selection');
      renderNotes();
    });
    el('notes-book-select').addEventListener('change', function (e) {
      appState.notesBookFilter = e.target.value || 'all';
      renderNotes();
    });
    el('notes-search-input').addEventListener('input', function (e) {
      appState.notesQuery = e.target.value || '';
      renderNotes();
    });
    el('btn-export-notes').addEventListener('click', function () {
      var md = buildNotesMarkdown();
      if (!md) {
        showToast('暂无可导出的笔记');
        return;
      }
      exportTextFile('静阅读书笔记-' + Store.formatDateKey(new Date()) + '.md', md);
    });

    el('notes-list').addEventListener('click', async function (e) {
      var jumpBtn = e.target.closest ? e.target.closest('[data-note-jump]') : null;
      if (jumpBtn) {
        var ann = findAnnotationById(jumpBtn.getAttribute('data-note-jump'));
        if (!ann) return;
        var bk = findBookById(ann.bookId);
        if (!bk) {
          showToast('对应书籍已不在书架中');
          return;
        }
        Reader.openBook(bk, {
          chapterIndex: ann.chapterIndex || 0,
          blockIndex: ann.blockIndex || 0
        });
        return;
      }

      var cardBtn = e.target.closest ? e.target.closest('[data-note-card]') : null;
      if (cardBtn) {
        var ann2 = findAnnotationById(cardBtn.getAttribute('data-note-card'));
        if (!ann2) return;
        var bk2 = findBookById(ann2.bookId);
        Reader.openQuoteCard({
          quote: ann2.quote || ann2.note || '',
          bookTitle: ann2.bookTitle || (bk2 && bk2.title) || '静阅',
          author: (bk2 && bk2.author) || '',
          chapterTitle: ann2.chapterTitle || ''
        });
        return;
      }

      var delBtn = e.target.closest ? e.target.closest('[data-note-delete]') : null;
      if (delBtn) {
        var ann3 = findAnnotationById(delBtn.getAttribute('data-note-delete'));
        if (!ann3) return;
        try {
          await Store.removeAnnotation(ann3);
          await refreshAllData();
          showToast('已删除');
        } catch (err) {
          showToast(Store.friendlyError(err, '删除失败'));
        }
      }
    });

    // Stats & Settings
    function syncSheetGoalPresets(val) {
      var btns = document.querySelectorAll('#sheet-goal-presets .mini-pill');
      for (var s = 0; s < btns.length; s += 1) {
        btns[s].classList.toggle('active', parseInt(btns[s].getAttribute('data-sheet-goal'), 10) === val);
      }
    }

    function openCustomGoalSheet() {
      var current = (Store.loadPrefs().dailyGoal) || 30;
      el('custom-goal-input').value = String(current);
      syncSheetGoalPresets(current);
      Store.playHaptic('selection');
      openSheet('sheet-daily-goal');
    }

    el('daily-goal-picker').addEventListener('click', function (e) {
      var btn = e.target.closest ? e.target.closest('.mini-pill') : null;
      if (!btn) return;
      if (btn.id === 'btn-custom-goal') {
        openCustomGoalSheet();
        return;
      }
      var goal = parseInt(btn.getAttribute('data-goal'), 10) || 30;
      Store.savePrefs({ dailyGoal: goal });
      Store.playHaptic('selection');
      renderStats();
    });

    el('btn-goal-minus').addEventListener('click', function () {
      var cur = parseInt(el('custom-goal-input').value, 10) || 30;
      var next = Math.max(1, cur - 5);
      el('custom-goal-input').value = String(next);
      syncSheetGoalPresets(next);
      Store.playHaptic('selection');
    });

    el('btn-goal-plus').addEventListener('click', function () {
      var cur = parseInt(el('custom-goal-input').value, 10) || 30;
      var next = Math.min(600, cur + 5);
      el('custom-goal-input').value = String(next);
      syncSheetGoalPresets(next);
      Store.playHaptic('selection');
    });

    el('custom-goal-input').addEventListener('input', function () {
      var val = parseInt(this.value, 10);
      syncSheetGoalPresets(isNaN(val) ? -1 : val);
    });

    el('sheet-goal-presets').addEventListener('click', function (e) {
      var btn = e.target.closest ? e.target.closest('.mini-pill') : null;
      if (!btn) return;
      var val = parseInt(btn.getAttribute('data-sheet-goal'), 10) || 30;
      el('custom-goal-input').value = String(val);
      syncSheetGoalPresets(val);
      Store.playHaptic('selection');
    });

    el('btn-save-custom-goal').addEventListener('click', function () {
      var raw = parseInt(el('custom-goal-input').value, 10);
      if (isNaN(raw) || raw < 1 || raw > 600) {
        showToast('请输入 1–600 之间的分钟数');
        return;
      }
      Store.savePrefs({ dailyGoal: raw });
      closeAllSheets();
      renderStats();
      Store.playHaptic('success');
      showToast('每日目标已设为 ' + raw + ' 分钟');
    });
    el('global-theme-picker').addEventListener('click', function (e) {
      var dot = e.target.closest ? e.target.closest('.theme-dot') : null;
      if (!dot) return;
      var next = Store.savePrefs({ theme: dot.getAttribute('data-theme') });
      Reader.applyTypographyPrefs(next);
      Store.playHaptic('selection');
      renderStats();
    });
    el('global-mode-picker').addEventListener('click', function (e) {
      var btn = e.target.closest ? e.target.closest('.ios-seg-item') : null;
      if (!btn) return;
      var next = Store.savePrefs({ mode: btn.getAttribute('data-mode') });
      Reader.applyTypographyPrefs(next);
      Store.playHaptic('selection');
      renderStats();
    });
    el('global-keepawake-toggle').addEventListener('click', function () {
      var p = Store.loadPrefs();
      var next = Store.savePrefs({ keepAwake: !p.keepAwake });
      Reader.applyTypographyPrefs(next);
      Store.playHaptic('selection');
      renderStats();
    });
    el('global-translate-lang').addEventListener('change', function (e) {
      var next = Store.savePrefs({ translateTarget: e.target.value });
      Reader.applyTypographyPrefs(next);
    });

    el('btn-backup-markdown').addEventListener('click', function () {
      var md = buildNotesMarkdown();
      if (!md) {
        showToast('暂无可导出的笔记');
        return;
      }
      exportTextFile('静阅读书笔记-' + Store.formatDateKey(new Date()) + '.md', md);
    });

    el('btn-backup-json').addEventListener('click', function () {
      var payload = {
        app: '静阅',
        exportedAt: new Date().toISOString(),
        books: appState.books,
        annotations: appState.annotations,
        readingLogs: appState.readingLogs
      };
      exportTextFile('静阅备份-' + Store.formatDateKey(new Date()) + '.json', JSON.stringify(payload, null, 2));
    });

    el('btn-restore-samples').addEventListener('click', async function () {
      try {
        var existingKeys = {};
        for (var k = 0; k < appState.books.length; k += 1) {
          if (appState.books[k].sampleKey) existingKeys[appState.books[k].sampleKey] = true;
        }
        var keys = global.JingYueSamples ? global.JingYueSamples.keys : [];
        var added = 0;
        for (var idx = 0; idx < keys.length; idx += 1) {
          if (existingKeys[keys[idx]]) continue;
          var sample = global.JingYueSamples.get(keys[idx]);
          if (!sample) continue;
          await Store.createBook({
            title: sample.title,
            author: sample.author,
            format: 'builtin',
            sampleKey: keys[idx],
            fileMediaId: null,
            coverMediaId: null,
            coverTheme: sample.coverTheme || 'cinnabar',
            totalChars: sample.totalChars,
            chapterCount: sample.chapters.length,
            currentChapter: 0,
            currentBlock: 0,
            progress: 0,
            status: 'unread',
            favorite: false,
            lastReadAt: Date.now() - idx * 1000,
            tags: sample.tags || []
          });
          added += 1;
        }
        if (added > 0) {
          await refreshAllData();
          showToast('已恢复 ' + added + ' 本示例书');
        } else {
          showToast('示例书均已在书架中');
        }
      } catch (err) {
        showToast(Store.friendlyError(err, '恢复示例书失败'));
      }
    });
  }

  /* =========================================================
   * Bootstrap
   * ========================================================= */
  async function bootstrap() {
    Reader.applyTypographyPrefs(Store.loadPrefs());
    Reader.init({
      onClose: function () {
        refreshAllData();
      },
      onDataChanged: function (kind) {
        if (kind === 'prefs') {
          renderStats();
        } else {
          refreshAllData();
        }
      },
      onShowToast: showToast,
      onOpenSheet: openSheet,
      onCloseSheets: closeAllSheets
    });

    bindEvents();
    appState.capabilities = await Store.getCapabilities();
    await Store.seedSamplesIfEmpty();
    await refreshAllData();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', bootstrap);
  } else {
    bootstrap();
  }
})(window);
