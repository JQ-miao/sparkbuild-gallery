/* 吉他小助手 · 交互逻辑 */
(function () {
  'use strict';

  var $ = function (s) { return document.querySelector(s); };
  var $$ = function (s) { return Array.prototype.slice.call(document.querySelectorAll(s)); };
  var CHORDS = window.CHORDS || [];
  var CATS = window.CHORD_CATS || [];

  var favMap = new Map();          /* chordId -> 数据记录 id */
  var state = { cat: 'all', q: '', openId: null };

  /* ---------------- 小工具 ---------------- */
  function haptic(style) {
    try {
      if (window.Pocket && window.Pocket.haptics && window.Pocket.haptics.play) {
        var p = window.Pocket.haptics.play(style || 'light');
        if (p && p.catch) p.catch(function () {});
      }
    } catch (e) {}
  }

  var toastTimer = null;
  function toast(msg) {
    var el = $('#toast');
    if (!el) return;
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.classList.remove('show'); }, 1800);
  }

  function dataApi() {
    return (window.Pocket && window.Pocket.data) ? window.Pocket.data : null;
  }

  function chordById(id) {
    for (var i = 0; i < CHORDS.length; i++) if (CHORDS[i].id === id) return CHORDS[i];
    return null;
  }

  function catLabel(id) {
    for (var i = 0; i < CATS.length; i++) if (CATS[i].id === id) return CATS[i].label;
    return '';
  }

  /* ---------------- 标签页 ---------------- */
  var SUBTITLES = {
    chords: '和弦库 · 指法速查',
    tuner: '标准音 · 耳朵调弦',
    metro: '节拍器 · 稳住节奏'
  };

  function setTab(tab) {
    $$('.tab').forEach(function (b) { b.classList.toggle('active', b.dataset.tab === tab); });
    $$('.view').forEach(function (v) { v.classList.toggle('active', v.id === 'view-' + tab); });
    var sub = $('#headerSub');
    if (sub) sub.textContent = SUBTITLES[tab] || '';
    if (tab !== 'tuner') stopTone();
    try { window.scrollTo({ top: 0, behavior: 'auto' }); } catch (e) { window.scrollTo(0, 0); }
  }

  /* ---------------- 和弦列表 ---------------- */
  function renderCats() {
    var box = $('#catChips');
    if (!box) return;
    box.innerHTML = CATS.map(function (c) {
      return '<button class="chip' + (state.cat === c.id ? ' on' : '') + '" data-cat="' + c.id + '">' + c.label + '</button>';
    }).join('');
  }

  function filtered() {
    var q = state.q.trim().toLowerCase();
    return CHORDS.filter(function (c) {
      if (state.cat === 'fav' && !favMap.has(c.id)) return false;
      if (state.cat !== 'all' && state.cat !== 'fav' && c.cat !== state.cat) return false;
      if (!q) return true;
      return c.name.toLowerCase().indexOf(q) >= 0;
    });
  }

  function cardHTML(c) {
    var fav = favMap.has(c.id) ? ' on' : '';
    return '<div class="chord-card" data-id="' + c.id + '">' +
      '<button class="card-body" data-act="open" aria-label="' + c.name + ' 指法详情">' +
        '<span class="chord-name">' + c.name + '</span>' +
        '<span class="diagram">' + window.chordSVG(c) + '</span>' +
      '</button>' +
      '<button class="card-fav' + fav + '" data-act="fav" aria-label="收藏 ' + c.name + '">' +
        '<span class="icon icon-star"></span>' +
      '</button>' +
      '<button class="card-play" data-act="play" aria-label="试听 ' + c.name + '">' +
        '<span class="icon icon-play"></span><span>试听</span>' +
      '</button>' +
    '</div>';
  }

  function renderGrid() {
    var grid = $('#chordGrid');
    if (!grid) return;
    var list = filtered();
    grid.innerHTML = list.map(cardHTML).join('');
    var empty = $('#chordEmpty');
    if (empty) empty.hidden = list.length > 0;
  }

  /* ---------------- 指法弹窗 ---------------- */
  function openSheet(id) {
    var c = chordById(id);
    if (!c) return;
    state.openId = id;
    var fav = favMap.has(c.id);
    var body = $('#sheetBody');
    body.innerHTML =
      '<h2 class="sheet-title" id="sheetTitle">' + c.name + '</h2>' +
      '<p class="sheet-sub">' + catLabel(c.cat) +
        (c.baseFret && c.baseFret > 1 ? ' · 第 ' + c.baseFret + ' 品把位' : ' · 低把位') +
        (c.barre ? ' · 含横按' : '') + '</p>' +
      '<div class="sheet-diagram">' + window.chordSVG(c) + '</div>' +
      '<p class="sheet-tip">' + c.tip + '</p>' +
      '<div class="sheet-actions">' +
        '<button class="btn primary" data-act="sheet-play" id="sheetPlay">' +
          '<span class="icon icon-play"></span>播放</button>' +
        '<button class="btn ghost' + (fav ? ' on' : '') + '" data-act="sheet-fav" id="sheetFav">' +
          '<span class="icon icon-star"></span><span id="sheetFavLabel">' + (fav ? '已收藏' : '收藏') + '</span></button>' +
      '</div>';
    var bd = $('#sheetBackdrop');
    bd.hidden = false;
    requestAnimationFrame(function () { bd.classList.add('show'); });
  }

  function closeSheet() {
    var bd = $('#sheetBackdrop');
    if (!bd || bd.hidden) return;
    bd.classList.remove('show');
    state.openId = null;
    setTimeout(function () { bd.hidden = true; }, 220);
  }

  function syncSheetFav() {
    var id = state.openId;
    if (!id) return;
    var btn = $('#sheetFav');
    var label = $('#sheetFavLabel');
    if (!btn || !label) return;
    var on = favMap.has(id);
    btn.classList.toggle('on', on);
    label.textContent = on ? '已收藏' : '收藏';
  }

  /* ---------------- 收藏（结构化存储） ---------------- */
  async function loadFavorites() {
    var api = dataApi();
    if (!api) return;
    try {
      var res = await api.query('Favorite', { limit: 200 });
      (res && res.items ? res.items : []).forEach(function (it) {
        if (it && it.chordId) favMap.set(it.chordId, it.id);
      });
    } catch (e) { /* 静默降级为本次会话内存收藏 */ }
  }

  async function toggleFavorite(id) {
    var chord = chordById(id);
    if (!chord) return;
    var api = dataApi();
    var recId = favMap.get(id);
    try {
      if (recId) {
        if (api) await api.remove('Favorite', recId);
        favMap.delete(id);
        toast('已取消收藏');
      } else {
        if (api) {
          var rec = await api.create('Favorite', { chordId: id, chordName: chord.name });
          favMap.set(id, rec.id);
        } else {
          favMap.set(id, 'local-' + id);
        }
        toast('已收藏 ' + chord.name);
      }
      haptic('light');
    } catch (e) {
      toast('操作失败，请再试一次');
      return;
    }
    renderGrid();
    syncSheetFav();
  }

  /* ---------------- 调音参考音 ---------------- */
  var TUNINGS = [
    { id: 'standard', name: '标准 EADGBE', notes: ['E2', 'A2', 'D3', 'G3', 'B3', 'E4'], freqs: [82.41, 110.00, 146.83, 196.00, 246.94, 329.63] },
    { id: 'dropd', name: 'Drop D', notes: ['D2', 'A2', 'D3', 'G3', 'B3', 'E4'], freqs: [73.42, 110.00, 146.83, 196.00, 246.94, 329.63] },
    { id: 'eb', name: '降半音', notes: ['Eb2', 'Ab2', 'Db3', 'Gb3', 'Bb3', 'Eb4'], freqs: [77.78, 103.83, 138.59, 185.00, 233.08, 311.13] },
    { id: 'openg', name: '开放 G', notes: ['D2', 'G2', 'D3', 'G3', 'B3', 'D4'], freqs: [73.42, 98.00, 146.83, 196.00, 246.94, 293.66] },
    { id: 'opend', name: '开放 D', notes: ['D2', 'A2', 'D3', 'F#3', 'A3', 'D4'], freqs: [73.42, 110.00, 146.83, 185.00, 220.00, 293.66] },
    { id: 'dadgad', name: 'DADGAD', notes: ['D2', 'A2', 'D3', 'G3', 'A3', 'D4'], freqs: [73.42, 110.00, 146.83, 196.00, 220.00, 293.66] }
  ];

  var tuner = { preset: TUNINGS[0], playing: -1, stopFn: null, timer: null };

  function renderTunings() {
    var box = $('#tuningChips');
    if (!box) return;
    box.innerHTML = TUNINGS.map(function (t) {
      return '<button class="chip' + (t.id === tuner.preset.id ? ' on' : '') + '" data-tuning="' + t.id + '">' + t.name + '</button>';
    }).join('');
  }

  function renderStrings() {
    var box = $('#stringList');
    if (!box) return;
    box.innerHTML = tuner.preset.notes.map(function (note, i) {
      return '<button class="string-row" data-i="' + i + '" aria-label="第 ' + (6 - i) + ' 弦 ' + note + '">' +
        '<span class="string-no">' + (6 - i) + '弦</span>' +
        '<span class="string-note">' + note + '</span>' +
        '<span class="string-freq">' + tuner.preset.freqs[i].toFixed(1) + ' Hz</span>' +
        '<span class="icon icon-volume"></span>' +
      '</button>';
    }).join('');
  }

  function stopTone() {
    if (tuner.stopFn) {
      try { tuner.stopFn(); } catch (e) {}
      tuner.stopFn = null;
    }
    clearTimeout(tuner.timer);
    tuner.playing = -1;
    $$('.string-row').forEach(function (r) { r.classList.remove('playing'); });
  }

  function playString(i) {
    if (tuner.playing === i) { stopTone(); return; }
    stopTone();
    tuner.playing = i;
    var row = document.querySelector('.string-row[data-i="' + i + '"]');
    if (row) row.classList.add('playing');
    haptic('light');
    tuner.stopFn = window.GuitarAudio.tone(tuner.preset.freqs[i], 6);
    tuner.timer = setTimeout(function () {
      if (tuner.playing === i) {
        tuner.playing = -1;
        tuner.stopFn = null;
        if (row) row.classList.remove('playing');
      }
    }, 6000);
  }

  /* ---------------- 节拍器 ---------------- */
  var metro = {
    running: false, bpm: 90, meter: 4, sub: 1, accent: true,
    nextTime: 0, beat: 0, timer: null, taps: []
  };

  function tempoName(bpm) {
    if (bpm < 60) return '慢速 Largo';
    if (bpm < 76) return '行板 Andante';
    if (bpm < 108) return '中速 Moderato';
    if (bpm < 140) return '快板 Allegro';
    return '急板 Presto';
  }

  function setBpm(value) {
    var v = Math.round(value);
    if (isNaN(v)) return;
    v = Math.min(220, Math.max(40, v));
    metro.bpm = v;
    var val = $('#bpmValue');
    if (val) val.textContent = v;
    var slider = $('#bpmSlider');
    if (slider && Number(slider.value) !== v) slider.value = v;
    var name = $('#tempoName');
    if (name) name.textContent = tempoName(v);
  }

  function renderMeterChips() {
    var meters = [2, 3, 4, 6];
    var box = $('#meterChips');
    if (box) {
      box.innerHTML = meters.map(function (m) {
        return '<button class="chip' + (metro.meter === m ? ' on' : '') + '" data-meter="' + m + '">' +
          (m === 6 ? '6/8' : m + '/4') + '</button>';
      }).join('');
    }
    var subs = [{ v: 1, l: '四分' }, { v: 2, l: '八分' }, { v: 3, l: '三连音' }];
    var sbox = $('#subChips');
    if (sbox) {
      sbox.innerHTML = subs.map(function (s) {
        return '<button class="chip' + (metro.sub === s.v ? ' on' : '') + '" data-sub="' + s.v + '">' +
          s.l + '</button>';
      }).join('');
    }
  }

  function renderDots() {
    var box = $('#beatDots');
    if (!box) return;
    var html = '';
    for (var i = 0; i < metro.meter; i++) {
      html += '<span class="beat-dot' + (i === 0 ? ' acc' : '') + '"></span>';
    }
    box.innerHTML = html;
  }

  function pulse(index) {
    var dots = $$('.beat-dot');
    dots.forEach(function (d, k) { d.classList.toggle('hit', k === index); });
    var cur = dots[index];
    if (cur) setTimeout(function () { cur.classList.remove('hit'); }, 120);
  }

  function schedule() {
    var c = window.GuitarAudio.ctx();
    if (!c) return;
    var beatDur = 60 / metro.bpm;
    while (metro.nextTime < c.currentTime + 0.2) {
      var inBar = metro.beat % metro.meter;
      var acc = metro.accent && inBar === 0;
      window.GuitarAudio.click(metro.nextTime, acc, 1);
      for (var s = 1; s < metro.sub; s++) {
        window.GuitarAudio.click(metro.nextTime + (beatDur * s) / metro.sub, false, 0.42);
      }
      var delay = Math.max(0, (metro.nextTime - c.currentTime) * 1000);
      (function (idx) {
        setTimeout(function () { if (metro.running) pulse(idx); }, delay);
      })(inBar);
      metro.nextTime += beatDur;
      metro.beat++;
    }
  }

  function startMetro() {
    var c = window.GuitarAudio.ctx();
    if (!c) { toast('当前环境不支持播放声音'); return; }
    metro.running = true;
    metro.beat = 0;
    metro.nextTime = c.currentTime + 0.12;
    schedule();
    metro.timer = setInterval(schedule, 25);
    var btn = $('#startBtn');
    if (btn) { btn.classList.add('running'); btn.setAttribute('aria-label', '停止节拍'); }
    var ic = $('#startIcon');
    if (ic) { ic.classList.remove('icon-play'); ic.classList.add('icon-square'); }
    haptic('medium');
  }

  function stopMetro() {
    metro.running = false;
    clearInterval(metro.timer);
    metro.timer = null;
    var btn = $('#startBtn');
    if (btn) { btn.classList.remove('running'); btn.setAttribute('aria-label', '开始节拍'); }
    var ic = $('#startIcon');
    if (ic) { ic.classList.remove('icon-square'); ic.classList.add('icon-play'); }
    $$('.beat-dot').forEach(function (d) { d.classList.remove('hit'); });
  }

  function tapTempo() {
    var now = performance.now();
    metro.taps = metro.taps.filter(function (t) { return now - t < 2200; });
    metro.taps.push(now);
    if (metro.taps.length >= 2) {
      var gaps = [];
      for (var i = 1; i < metro.taps.length; i++) gaps.push(metro.taps[i] - metro.taps[i - 1]);
      var recent = gaps.slice(-4);
      var avg = recent.reduce(function (a, b) { return a + b; }, 0) / recent.length;
      if (avg > 200) setBpm(60000 / avg);
    }
    haptic('light');
  }

  /* ---------------- 事件绑定 ---------------- */
  function bind() {
    $$('.tab').forEach(function (b) {
      b.addEventListener('click', function () { setTab(b.dataset.tab); haptic('light'); });
    });

    /* 和弦：分类 + 搜索 */
    var catChips = $('#catChips');
    if (catChips) {
      catChips.addEventListener('click', function (e) {
        var chip = e.target.closest('.chip');
        if (!chip) return;
        state.cat = chip.dataset.cat;
        renderCats();
        renderGrid();
        haptic('light');
      });
    }
    var search = $('#searchInput');
    if (search) {
      search.addEventListener('input', function () {
        state.q = search.value || '';
        renderGrid();
      });
    }

    /* 和弦卡片 */
    var grid = $('#chordGrid');
    if (grid) {
      grid.addEventListener('click', function (e) {
        var card = e.target.closest ? e.target.closest('.chord-card') : null;
        if (!card) return;
        var id = card.dataset.id;
        var actEl = e.target.closest ? e.target.closest('[data-act]') : null;
        var act = actEl ? actEl.dataset.act : 'open';
        var chord = chordById(id);
        if (!chord) return;
        if (act === 'play') {
          window.GuitarAudio.strum(chord.frets, true);
          haptic('light');
        } else if (act === 'fav') {
          toggleFavorite(id);
        } else {
          openSheet(id);
        }
      });
    }

    /* 弹窗 */
    var bd = $('#sheetBackdrop');
    if (bd) {
      bd.addEventListener('click', function (e) {
        if (e.target === bd) closeSheet();
      });
    }
    var closeBtn = $('#sheetClose');
    if (closeBtn) closeBtn.addEventListener('click', closeSheet);

    var body = $('#sheetBody');
    if (body) {
      body.addEventListener('click', function (e) {
        var el = e.target.closest ? e.target.closest('[data-act]') : null;
        if (!el) return;
        var act = el.dataset.act;
        var chord = chordById(state.openId);
        if (!chord) return;
        if (act === 'sheet-play') {
          window.GuitarAudio.strum(chord.frets, true);
          haptic('light');
        } else if (act === 'sheet-fav') {
          toggleFavorite(chord.id);
        }
      });
    }

    /* 调音 */
    var tuningChips = $('#tuningChips');
    if (tuningChips) {
      tuningChips.addEventListener('click', function (e) {
        var chip = e.target.closest('.chip');
        if (!chip) return;
        var found = null;
        TUNINGS.forEach(function (t) { if (t.id === chip.dataset.tuning) found = t; });
        if (!found) return;
        stopTone();
        tuner.preset = found;
        renderTunings();
        renderStrings();
        haptic('light');
      });
    }
    var list = $('#stringList');
    if (list) {
      list.addEventListener('click', function (e) {
        var row = e.target.closest('.string-row');
        if (!row) return;
        playString(Number(row.dataset.i));
      });
    }

    /* 节拍器 */
    var startBtn = $('#startBtn');
    if (startBtn) {
      startBtn.addEventListener('click', function () {
        if (metro.running) { stopMetro(); haptic('light'); }
        else startMetro();
      });
    }
    var tapBtn = $('#tapBtn');
    if (tapBtn) tapBtn.addEventListener('click', tapTempo);

    var slider = $('#bpmSlider');
    if (slider) {
      slider.addEventListener('input', function () { setBpm(Number(slider.value)); });
    }
    var down = $('#bpmDown');
    if (down) down.addEventListener('click', function () { setBpm(metro.bpm - 1); haptic('light'); });
    var up = $('#bpmUp');
    if (up) up.addEventListener('click', function () { setBpm(metro.bpm + 1); haptic('light'); });

    var meterBox = $('#meterChips');
    if (meterBox) {
      meterBox.addEventListener('click', function (e) {
        var chip = e.target.closest('.chip');
        if (!chip) return;
        metro.meter = Number(chip.dataset.meter);
        metro.beat = 0;
        renderMeterChips();
        renderDots();
        haptic('light');
      });
    }
    var subBox = $('#subChips');
    if (subBox) {
      subBox.addEventListener('click', function (e) {
        var chip = e.target.closest('.chip');
        if (!chip) return;
        metro.sub = Number(chip.dataset.sub);
        renderMeterChips();
        haptic('light');
      });
    }
    var accent = $('#accentToggle');
    if (accent) {
      accent.addEventListener('change', function () { metro.accent = accent.checked; });
    }

    document.addEventListener('visibilitychange', function () {
      if (document.hidden) { stopMetro(); stopTone(); }
    });
  }

  /* ---------------- 启动 ---------------- */
  function init() {
    renderCats();
    renderGrid();
    renderTunings();
    renderStrings();
    renderMeterChips();
    renderDots();
    setBpm(metro.bpm);
    bind();
    loadFavorites().then(function () {
      renderCats();
      renderGrid();
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
