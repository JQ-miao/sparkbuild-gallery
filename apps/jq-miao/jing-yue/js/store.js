(function (global) {
  'use strict';

  var PREFS_KEY = 'jingyue_reader_prefs_v1';
  var SEEDED_KEY = 'jingyue_seeded_samples_v1';

  var DEFAULT_PREFS = {
    theme: 'paper',          // paper | ivory | sage | night
    mode: 'scroll',          // scroll | paged
    fontSize: 18,            // 14 - 28
    lineHeight: 1.85,        // 1.4 - 2.2
    margin: 'standard',      // compact | standard | wide
    fontFamily: 'serif',     // serif | sans | kai
    keepAwake: true,
    shelfView: 'grid',       // grid | list
    translateTarget: 'zh-Hans',
    dailyGoal: 30            // minutes
  };

  var mediaUrlCache = {};
  var capabilityCache = null;

  function hasPocket() {
    return typeof global.Pocket !== 'undefined' && global.Pocket !== null;
  }

  function hasPocketData() {
    return hasPocket() && global.Pocket.data && typeof global.Pocket.data.query === 'function';
  }

  function loadPrefs() {
    try {
      var raw = global.localStorage.getItem(PREFS_KEY);
      if (!raw) return Object.assign({}, DEFAULT_PREFS);
      var parsed = JSON.parse(raw);
      return Object.assign({}, DEFAULT_PREFS, parsed || {});
    } catch (e) {
      return Object.assign({}, DEFAULT_PREFS);
    }
  }

  function savePrefs(patch) {
    var next = Object.assign({}, loadPrefs(), patch || {});
    try {
      global.localStorage.setItem(PREFS_KEY, JSON.stringify(next));
    } catch (e) {
      // ignore storage quota errors for lightweight UI prefs
    }
    return next;
  }

  function formatDateKey(date) {
    var d = date || new Date();
    var y = d.getFullYear();
    var m = String(d.getMonth() + 1);
    var day = String(d.getDate());
    if (m.length < 2) m = '0' + m;
    if (day.length < 2) day = '0' + day;
    return y + '-' + m + '-' + day;
  }

  function friendlyError(err, fallback) {
    if (!err) return fallback || '操作未完成，请稍后重试。';
    var code = err.code || '';
    if (code === 'cancelled') return '';
    if (code === 'denied') return '未获得授权，已保留当前内容。你可以随时重新尝试。';
    if (code === 'unavailable') return '当前环境暂不支持此原生能力，请在 SparkBuild 客户端中体验。';
    if (code === 'quotaExceeded') return '当前请求频率或存储空间受限，请稍后再试。';
    if (code === 'tooLarge') return '内容体积超出单次限制，请尝试选择更精简的片段。';
    if (code === 'conflict') return '数据刚刚已更新，正在重新同步最新状态。';
    if (code === 'validationFailed' || code === 'invalid') return '数据格式校验未通过，请检查后重试。';
    return err.message || fallback || '操作失败，请稍后重试。';
  }

  async function getCapabilities() {
    if (capabilityCache) return capabilityCache;
    var base = {
      haptics: false,
      keepAwake: false,
      share: false,
      translate: false,
      files: !!(hasPocket() && global.Pocket.files),
      photos: !!(hasPocket() && global.Pocket.photos),
      ai: !!(hasPocket() && global.Pocket.ai && typeof global.Pocket.ai.chat === 'function')
    };
    if (hasPocket() && typeof global.Pocket.capabilities === 'function') {
      try {
        var res = await global.Pocket.capabilities();
        capabilityCache = Object.assign(base, res || {});
        return capabilityCache;
      } catch (e) {
        capabilityCache = base;
        return capabilityCache;
      }
    }
    capabilityCache = base;
    return capabilityCache;
  }

  async function queryAll(entity, options) {
    if (!hasPocketData()) return [];
    var items = [];
    var cursor = undefined;
    var guard = 0;
    while (guard < 40) {
      guard += 1;
      var q = Object.assign({ limit: 100 }, options || {});
      if (cursor) q.cursor = cursor;
      var page = await global.Pocket.data.query(entity, q);
      var list = (page && page.items) || [];
      for (var i = 0; i < list.length; i += 1) {
        items.push(list[i]);
      }
      if (!page || !page.nextCursor || list.length === 0) break;
      cursor = page.nextCursor;
    }
    return items;
  }

  async function getBooks() {
    return queryAll('Book', {
      orderBy: { field: 'lastReadAt', direction: 'desc' }
    });
  }

  async function getBook(id) {
    if (!hasPocketData()) return null;
    return global.Pocket.data.get('Book', id);
  }

  async function createBook(values) {
    if (!hasPocketData()) throw new Error('数据存储不可用');
    return global.Pocket.data.create('Book', values);
  }

  async function updateBook(id, patch, expectedRevision) {
    if (!hasPocketData()) throw new Error('数据存储不可用');
    try {
      return await global.Pocket.data.update('Book', id, patch, {
        expectedRevision: expectedRevision
      });
    } catch (err) {
      if (err && err.code === 'conflict') {
        var fresh = await global.Pocket.data.get('Book', id);
        return { _conflict: true, latest: fresh };
      }
      throw err;
    }
  }

  async function deleteBookCascade(book) {
    if (!hasPocketData()) throw new Error('数据存储不可用');
    var anns = await queryAll('Annotation', {
      where: { bookId: book.id }
    });
    var aiNotes = await queryAll('AiNote', {
      where: { bookId: book.id }
    });

    var ops = [];
    for (var i = 0; i < anns.length; i += 1) {
      ops.push({
        type: 'remove',
        entity: 'Annotation',
        id: anns[i].id,
        expectedRevision: anns[i].revision
      });
    }
    for (var j = 0; j < aiNotes.length; j += 1) {
      ops.push({
        type: 'remove',
        entity: 'AiNote',
        id: aiNotes[j].id,
        expectedRevision: aiNotes[j].revision
      });
    }
    ops.push({
      type: 'remove',
      entity: 'Book',
      id: book.id,
      expectedRevision: book.revision
    });

    await global.Pocket.data.batch(ops);

    if (hasPocket() && global.Pocket.media && typeof global.Pocket.media.remove === 'function') {
      if (book.fileMediaId) {
        try {
          await global.Pocket.media.remove(book.fileMediaId);
          delete mediaUrlCache[book.fileMediaId];
        } catch (e) {
          // ignore media cleanup error after record deletion
        }
      }
      if (book.coverMediaId) {
        try {
          await global.Pocket.media.remove(book.coverMediaId);
          delete mediaUrlCache[book.coverMediaId];
        } catch (e) {
          // ignore media cleanup error
        }
      }
    }
  }

  async function seedSamplesIfEmpty() {
    if (!hasPocketData() || !global.JingYueSamples) return false;
    try {
      if (global.localStorage.getItem(SEEDED_KEY) === '1') return false;
    } catch (e) {
      // continue checking database
    }
    var existing = await getBooks();
    if (existing.length > 0) {
      try {
        global.localStorage.setItem(SEEDED_KEY, '1');
      } catch (e) {}
      return false;
    }
    var keys = global.JingYueSamples.keys;
    var now = Date.now();
    var ops = [];
    for (var i = 0; i < keys.length; i += 1) {
      var sample = global.JingYueSamples.get(keys[i]);
      if (!sample) continue;
      ops.push({
        type: 'create',
        entity: 'Book',
        values: {
          title: sample.title,
          author: sample.author,
          format: 'builtin',
          sampleKey: keys[i],
          fileMediaId: null,
          coverMediaId: null,
          coverTheme: sample.coverTheme || 'cinnabar',
          totalChars: sample.totalChars,
          chapterCount: sample.chapters.length,
          currentChapter: 0,
          currentBlock: 0,
          progress: 0,
          status: 'unread',
          favorite: i === 0,
          lastReadAt: now - i * 1000,
          tags: sample.tags || []
        }
      });
    }
    if (ops.length > 0) {
      await global.Pocket.data.batch(ops);
      try {
        global.localStorage.setItem(SEEDED_KEY, '1');
      } catch (e) {}
      return true;
    }
    return false;
  }

  async function getAnnotations(bookId) {
    var opts = {
      orderBy: { field: 'createdAt', direction: 'desc' }
    };
    if (bookId) {
      opts.where = { bookId: bookId };
    }
    return queryAll('Annotation', opts);
  }

  async function createAnnotation(values) {
    if (!hasPocketData()) throw new Error('数据存储不可用');
    return global.Pocket.data.create('Annotation', values);
  }

  async function updateAnnotation(id, patch, expectedRevision) {
    if (!hasPocketData()) throw new Error('数据存储不可用');
    return global.Pocket.data.update('Annotation', id, patch, {
      expectedRevision: expectedRevision
    });
  }

  async function removeAnnotation(ann) {
    if (!hasPocketData()) throw new Error('数据存储不可用');
    return global.Pocket.data.remove('Annotation', ann.id, {
      expectedRevision: ann.revision
    });
  }

  async function getReadingLogs() {
    return queryAll('ReadingLog', {
      orderBy: { field: 'dateKey', direction: 'desc' }
    });
  }

  async function addReadingMinutes(bookId, minutes) {
    if (!hasPocketData() || !minutes || minutes <= 0) return null;
    var todayKey = formatDateKey(new Date());
    var existing = await queryAll('ReadingLog', {
      where: { dateKey: todayKey }
    });
    var match = null;
    for (var i = 0; i < existing.length; i += 1) {
      if (existing[i].bookId === (bookId || '')) {
        match = existing[i];
        break;
      }
    }
    if (match) {
      return global.Pocket.data.update(
        'ReadingLog',
        match.id,
        { minutes: (match.minutes || 0) + minutes },
        { expectedRevision: match.revision }
      );
    }
    return global.Pocket.data.create('ReadingLog', {
      dateKey: todayKey,
      bookId: bookId || '',
      minutes: minutes
    });
  }

  async function getAiNotes(bookId, chapterIndex) {
    if (!hasPocketData()) return [];
    return queryAll('AiNote', {
      where: { bookId: bookId, chapterIndex: chapterIndex }
    });
  }

  async function saveAiNote(values) {
    if (!hasPocketData()) return null;
    return global.Pocket.data.create('AiNote', values);
  }

  async function getMediaUrl(mediaId) {
    if (!mediaId) return '';
    if (mediaUrlCache[mediaId]) return mediaUrlCache[mediaId];
    if (!hasPocket() || !global.Pocket.media || typeof global.Pocket.media.get !== 'function') {
      return '';
    }
    try {
      var item = await global.Pocket.media.get(mediaId);
      var url = (item && (item.url || item.blobURL || item.dataUrl)) || '';
      if (url) mediaUrlCache[mediaId] = url;
      return url;
    } catch (e) {
      return '';
    }
  }

  async function getMediaMeta(mediaId) {
    if (!mediaId || !hasPocket() || !global.Pocket.media) return null;
    return global.Pocket.media.get(mediaId);
  }

  async function listMedia() {
    if (!hasPocket() || !global.Pocket.media || typeof global.Pocket.media.list !== 'function') {
      return [];
    }
    try {
      var res = await global.Pocket.media.list();
      return (res && res.items) || [];
    } catch (e) {
      return [];
    }
  }

  async function playHaptic(style) {
    if (!hasPocket() || !global.Pocket.haptics || typeof global.Pocket.haptics.play !== 'function') {
      return;
    }
    try {
      await global.Pocket.haptics.play(style || 'selection');
    } catch (e) {
      // ignore unsupported hardware
    }
  }

  async function setKeepAwake(enabled) {
    if (!hasPocket() || !global.Pocket.screen || typeof global.Pocket.screen.keepAwake !== 'function') {
      return false;
    }
    try {
      var res = await global.Pocket.screen.keepAwake(!!enabled);
      return !!(res && res.keepAwake);
    } catch (e) {
      return false;
    }
  }

  global.JingYueStore = {
    DEFAULT_PREFS: DEFAULT_PREFS,
    hasPocket: hasPocket,
    loadPrefs: loadPrefs,
    savePrefs: savePrefs,
    formatDateKey: formatDateKey,
    friendlyError: friendlyError,
    getCapabilities: getCapabilities,
    getBooks: getBooks,
    getBook: getBook,
    createBook: createBook,
    updateBook: updateBook,
    deleteBookCascade: deleteBookCascade,
    seedSamplesIfEmpty: seedSamplesIfEmpty,
    getAnnotations: getAnnotations,
    createAnnotation: createAnnotation,
    updateAnnotation: updateAnnotation,
    removeAnnotation: removeAnnotation,
    getReadingLogs: getReadingLogs,
    addReadingMinutes: addReadingMinutes,
    getAiNotes: getAiNotes,
    saveAiNote: saveAiNote,
    getMediaUrl: getMediaUrl,
    getMediaMeta: getMediaMeta,
    listMedia: listMedia,
    playHaptic: playHaptic,
    setKeepAwake: setKeepAwake
  };
})(window);
