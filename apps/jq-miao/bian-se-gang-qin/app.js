(function () {
  'use strict';

  /* ---------- 数据 ---------- */
  var NOTES = [
    { label: 'do', freq: 261.63 },
    { label: 're', freq: 293.66 },
    { label: 'mi', freq: 329.63 },
    { label: 'fa', freq: 349.23 },
    { label: 'sol', freq: 392.00 },
    { label: 'la', freq: 440.00 },
    { label: 'si', freq: 493.88 },
    { label: 'do', freq: 523.25 }
  ];
  var SHAPES = ['circle', 'triangle', 'square', 'rect'];
  var SHAPE_LABEL = { random: '随机', circle: '圆形', triangle: '三角形', square: '正方形', rect: '长方形' };
  var ICON_PATHS = {
    random: 'assets/lucide/shuffle.svg',
    circle: 'assets/lucide/circle.svg',
    triangle: 'assets/lucide/triangle.svg',
    square: 'assets/lucide/square.svg',
    rect: 'assets/lucide/rectangle-horizontal.svg'
  };
  var SOUND_ON = 'assets/lucide/volume-2.svg';
  var SOUND_OFF = 'assets/lucide/volume-x.svg';

  /* 乐曲：数字为音高（0=do … 7=高音do），[数字, 拍数] 表示长音 */
  var SONGS = [
    {
      id: 'twinkle', name: '小星星', bpm: 100,
      seq: [
        0, 0, 4, 4, 5, 5, [4, 2],
        3, 3, 2, 2, 1, 1, [0, 2],
        4, 4, 3, 3, 2, 2, [1, 2],
        4, 4, 3, 3, 2, 2, [1, 2],
        0, 0, 4, 4, 5, 5, [4, 2],
        3, 3, 2, 2, 1, 1, [0, 2]
      ]
    },
    {
      id: 'tiger', name: '两只老虎', bpm: 108,
      seq: [
        0, 1, 2, 0, 0, 1, 2, 0,
        2, 3, [4, 2], 2, 3, [4, 2],
        4, 5, 4, 3, 2, 0, 4, 5, 4, 3, 2, 0,
        0, 4, [0, 2], 0, 4, [0, 2]
      ]
    },
    {
      id: 'joy', name: '欢乐颂', bpm: 112,
      seq: [
        2, 2, 3, 4, 4, 3, 2, 1, 0, 0, 1, 2, 2, [1, 2],
        2, 2, 3, 4, 4, 3, 2, 1, 0, 0, 1, 2, 1, [0, 2]
      ]
    },
    {
      id: 'bee', name: '小蜜蜂', bpm: 104,
      seq: [
        4, 2, 2, 3, 1, 1, 0, 1, 2, 3, 4, 4, [4, 2],
        4, 2, 2, 3, 1, 1, 0, 2, 4, 4, [7, 2]
      ]
    },
    {
      id: 'mary', name: '玛丽小羊羔', bpm: 104,
      seq: [
        2, 1, 0, 1, 2, 2, [2, 2],
        1, 1, [1, 2],
        2, 4, [4, 2],
        2, 1, 0, 1, 2, 2, [2, 2],
        1, 1, 2, 1, [0, 2]
      ]
    },
    {
      id: 'row', name: '划小船', bpm: 100,
      seq: [
        0, 0, 0, 1, 2,
        2, 1, 2, 3, 4,
        [7, 0.5], [7, 0.5], [7, 0.5], [4, 0.5], [4, 0.5], [4, 0.5],
        [2, 0.5], [2, 0.5], [2, 0.5], [0, 0.5], [0, 0.5], [0, 0.5],
        4, 3, 2, 1, [0, 2]
      ]
    },
    {
      id: 'bridge', name: '伦敦铁桥', bpm: 112,
      seq: [
        4, 5, 4, 3, 2, 3, [4, 1],
        1, 2, [3, 1],
        2, 3, [4, 1],
        4, 5, 4, 3, 2, 3, [4, 1],
        1, 4, 2, [0, 2]
      ]
    },
    {
      id: 'jingle', name: '铃儿响叮当', bpm: 124,
      seq: [
        1, 1, 1, 1, 1, 1, 1, 3, 6, 7, [1, 1],
        2, 2, 2, 2, 2, 1, 1, 1, 1, 7, 7, 1, 7, [3, 2],
        1, 1, 1, 1, 1, 1, 1, 3, 6, 7, [1, 1],
        2, 2, 2, 2, 2, 1, 1, 1, 1, 7, 7, 1, 7, [3, 2]
      ]
    },
    {
      id: 'yankee', name: '扬基歌', bpm: 116,
      seq: [
        0, 0, 1, 2, 0, 2, [1, 2],
        0, 0, 1, 2, [0, 2],
        0, 0, 1, 2, 3, 2, 1, [0, 2],
        3, 2, 3, 4, [2, 2],
        0, 0, 1, 2, 3, 2, 1, [7, 2],
        6, 4, 5, 6, [7, 2]
      ]
    },
    {
      id: 'ode2', name: '摇篮曲', bpm: 88,
      seq: [
        2, 2, [4, 2], 2, 2, [4, 2],
        2, 4, [7, 2], [6, 2],
        5, 5, [3, 2],
        1, 1, [3, 2],
        1, 3, [6, 2], [5, 2],
        4, 4, [2, 2],
        0, 2, [4, 2], [2, 2], [0, 4]
      ]
    },
    {
      id: 'doremi', name: '哆来咪', bpm: 112,
      seq: [
        0, 1, 2, 0, 2, 0, 2,
        1, 2, 3, 1, 3, 1, 3,
        2, 3, 4, 2, 4, 2, 4,
        3, 4, 5, 3, 5, 3, 5,
        4, 5, 6, 4, 6, 4, 6,
        5, 6, 7, 5, 7, 5, 7,
        6, 7, 0, 7, 6, 4, 5, 6, [0, 3]
      ]
    },
    {
      id: 'friend', name: '找朋友', bpm: 120,
      seq: [
        4, 4, 4, 2, 4, 5, [4, 2],
        2, 2, 2, 0, 2, 3, [2, 2],
        0, 2, 4, 4, 5, 5, [4, 2],
        4, 4, 5, 4, 2, 3, [0, 2]
      ]
    },
    {
      id: 'duck', name: '数鸭子', bpm: 116,
      seq: [
        4, 4, 2, 4, 5, 5, [4, 2],
        4, 4, 2, 4, 5, 5, [4, 2],
        2, 4, 5, 5, 4, 2, [1, 2],
        2, 2, 4, 4, 5, 4, [2, 2]
      ]
    },
    {
      id: 'painter', name: '粉刷匠', bpm: 120,
      seq: [
        4, 4, 5, 4, 2, [4, 2],
        4, 4, 5, 4, 2, [4, 2],
        5, 5, 4, 3, 2, 1, [2, 2],
        4, 4, 5, 4, 2, 3, [0, 2]
      ]
    },
    {
      id: 'swallow', name: '小燕子', bpm: 100,
      seq: [
        4, 5, 5, 4, 3, [5, 2],
        3, 4, 5, 5, 6, [5, 2],
        4, 5, 6, 5, 4, 3, [2, 2],
        2, 3, 4, 4, 5, 4, [0, 2]
      ]
    },
    {
      id: 'spring', name: '春天在哪里', bpm: 120,
      seq: [
        3, 3, 3, 2, 3, 5, [3, 2],
        3, 3, 3, 2, 3, 5, [3, 2],
        5, 5, 4, 3, 2, 1, [2, 2],
        3, 4, 5, 5, 6, 5, [3, 2]
      ]
    }
  ];

  var HIT_WINDOW = 300;
  var PERFECT_MS = 100;
  var GOOD_MS = 190;
  var MISS_MS = 300;
  var PREF_KEY = 'piano.song';

  /* ---------- DOM ---------- */
  var stage = document.getElementById('stage');
  var lane = document.getElementById('lane');
  var judgeLine = document.getElementById('judgeLine');
  var fxLayer = document.getElementById('fxLayer');
  var piano = document.getElementById('piano');
  var hint = document.getElementById('hint');
  var hud = document.getElementById('hud');
  var hudScore = document.getElementById('hudScore');
  var hudCombo = document.getElementById('hudCombo');
  var soundBtn = document.getElementById('soundBtn');
  var soundIcon = document.getElementById('soundIcon');
  var bubbleToggle = document.getElementById('bubbleToggle');
  var flowerToggle = document.getElementById('flowerToggle');
  var shapeRow = document.getElementById('shapeRow');
  var songBtn = document.getElementById('songBtn');
  var songNameEl = document.getElementById('songName');
  var songSubEl = document.getElementById('songSub');
  var startBtn = document.getElementById('startBtn');
  var startLabel = document.getElementById('startLabel');
  var startGlyph = document.getElementById('startGlyph');
  var result = document.getElementById('result');
  var resultScore = document.getElementById('resultScore');
  var resultDetail = document.getElementById('resultDetail');
  var resultCombo = document.getElementById('resultCombo');
  var againBtn = document.getElementById('againBtn');
  var pickBtn = document.getElementById('pickBtn');
  var sheetBackdrop = document.getElementById('sheetBackdrop');
  var sheetClose = document.getElementById('sheetClose');
  var songList = document.getElementById('songList');
  var autoBtn = document.getElementById('autoBtn');

  var state = { sound: true, bubbles: true, flowers: true, shape: 'random', started: false, auto: false, songId: SONGS[0].id };

  /* ---------- 工具 ---------- */
  function rand(min, max) {
    return min + Math.random() * (max - min);
  }
  function randInt(min, max) {
    return Math.floor(rand(min, max + 1));
  }
  function keyHue(i) {
    return Math.round((360 / NOTES.length) * i) + 6;
  }

  /* ---------- 声音 ---------- */
  var audioCtx = null;
  function getCtx() {
    if (!audioCtx) {
      var AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      try { audioCtx = new AC(); } catch (e) { return null; }
    }
    if (audioCtx.state === 'suspended') { audioCtx.resume(); }
    return audioCtx;
  }
  function playNote(freq) {
    if (!state.sound) return;
    var ctx = getCtx();
    if (!ctx) return;
    var t = ctx.currentTime;
    var master = ctx.createGain();
    master.gain.value = 0.9;
    master.connect(ctx.destination);

    var osc = ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freq, t);
    var g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.28, t + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 1.0);
    osc.connect(g);
    g.connect(master);
    osc.start(t);
    osc.stop(t + 1.05);

    var osc2 = ctx.createOscillator();
    osc2.type = 'sine';
    osc2.frequency.setValueAtTime(freq * 2, t);
    var g2 = ctx.createGain();
    g2.gain.setValueAtTime(0.0001, t);
    g2.gain.exponentialRampToValueAtTime(0.07, t + 0.02);
    g2.gain.exponentialRampToValueAtTime(0.0001, t + 0.5);
    osc2.connect(g2);
    g2.connect(master);
    osc2.start(t);
    osc2.stop(t + 0.55);
  }

  /* ---------- 特效层 ---------- */
  function addFx(el, fallbackMs) {
    fxLayer.appendChild(el);
    while (fxLayer.childElementCount > 80) {
      if (fxLayer.firstElementChild) fxLayer.firstElementChild.remove();
      else break;
    }
    el.addEventListener('animationend', function () { el.remove(); }, { once: true });
    window.setTimeout(function () { el.remove(); }, fallbackMs || 4000);
  }

  function spawnBubble(x, y, hue) {
    var shape = state.shape === 'random' ? SHAPES[randInt(0, SHAPES.length - 1)] : state.shape;
    var el = document.createElement('div');
    var dur = Math.round(rand(1400, 2300));
    el.className = 'bubble ' + shape;
    el.style.setProperty('--s', rand(26, 54).toFixed(1) + 'px');
    el.style.setProperty('--h', String(Math.round(hue + rand(-18, 18))));
    el.style.setProperty('--dx', Math.round(rand(-72, 72)) + 'px');
    el.style.setProperty('--rise', Math.round(rand(200, 360)) + 'px');
    el.style.setProperty('--spin', Math.round(rand(-150, 150)) + 'deg');
    el.style.setProperty('--dur', dur + 'ms');
    el.style.left = x + 'px';
    el.style.top = y + 'px';
    addFx(el, dur + 900);
  }

  function flowerMarkup(hue) {
    var petals = '';
    var n = 6;
    for (var i = 0; i < n; i++) {
      var angle = (360 / n) * i;
      var ph = ((hue + i * 14) % 360 + 360) % 360;
      petals += '<ellipse cx="50" cy="25" rx="15" ry="22" fill="hsl(' + ph +
        ' 92% 72%)" transform="rotate(' + angle + ' 50 50)"/>';
    }
    var center = ((hue + 55) % 360 + 360) % 360;
    return '<svg viewBox="0 0 100 100" aria-hidden="true" focusable="false">' + petals +
      '<circle cx="50" cy="50" r="13" fill="hsl(' + center + ' 96% 80%)"/></svg>';
  }

  function spawnFlower(x, y, hue) {
    var el = document.createElement('div');
    var dur = Math.round(rand(1900, 2900));
    el.className = 'flower';
    el.style.setProperty('--s', rand(42, 66).toFixed(1) + 'px');
    el.style.setProperty('--h', String(Math.round(hue)));
    el.style.setProperty('--dx', Math.round(rand(-60, 60)) + 'px');
    el.style.setProperty('--rise', Math.round(rand(160, 280)) + 'px');
    el.style.setProperty('--spin', Math.round(rand(-90, 90)) + 'deg');
    el.style.setProperty('--dur', dur + 'ms');
    el.style.left = x + 'px';
    el.style.top = y + 'px';
    el.innerHTML = flowerMarkup(Math.round(hue));
    addFx(el, dur + 900);
  }

  function spawnFromKey(key) {
    var kr = key.getBoundingClientRect();
    var sr = stage.getBoundingClientRect();
    if (sr.height < 40) return;
    var x = kr.left - sr.left + kr.width / 2;
    var y = sr.height - 6;
    var hue = Math.round(rand(0, 360));

    if (state.bubbles) {
      var bn = randInt(2, 4);
      for (var i = 0; i < bn; i++) {
        (function (index) {
          window.setTimeout(function () {
            if (state.bubbles) spawnBubble(x + rand(-14, 14), y, hue);
          }, index * 70);
        })(i);
      }
    }
    if (state.flowers) {
      var fn = randInt(1, 2);
      for (var j = 0; j < fn; j++) {
        (function (index) {
          window.setTimeout(function () {
            if (state.flowers) spawnFlower(x + rand(-22, 22), y - 14, hue + rand(-20, 20));
          }, 60 + index * 110);
        })(j);
      }
    }
  }

  /* ---------- 琴键 ---------- */
  var keys = [];
  function buildKeys() {
    NOTES.forEach(function (note, i) {
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'key';
      btn.dataset.freq = String(note.freq);
      btn.setAttribute('aria-label', note.label);
      btn.style.setProperty('--h', String(keyHue(i)));
      btn.innerHTML = '<span class="key-label">' + note.label + '</span>';
      btn.addEventListener('pointerdown', function (e) {
        e.preventDefault();
        hit(btn, i);
      });
      btn.addEventListener('keydown', function (e) {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          hit(btn, i);
        }
      });
      piano.appendChild(btn);
      keys.push(btn);
    });

    var release = function () {
      keys.forEach(function (k) { k.classList.remove('pressed'); });
    };
    piano.addEventListener('pointerup', release);
    piano.addEventListener('pointercancel', release);
    piano.addEventListener('pointerleave', release);
  }

  function hit(key, index) {
    playNote(Number(key.dataset.freq));
    key.classList.add('pressed');
    key.style.setProperty('--h', String(randInt(0, 359)));
    spawnFromKey(key);
    window.setTimeout(function () { key.classList.remove('pressed'); }, 150);
    if (!state.started) {
      state.started = true;
      if (!game.playing) hint.classList.add('hide');
    }
    judgeTap(index);
  }

  /* ---------- 下落音符 ---------- */
  var game = {
    playing: false,
    notes: [],
    raf: 0,
    travelMs: 1500,
    endAt: 0,
    score: 0,
    combo: 0,
    maxCombo: 0,
    perfect: 0,
    good: 0,
    miss: 0
  };
  var laneGeom = [];
  var laneH = 0;
  var judgeY = 0;

  function measureLane() {
    var sr = stage.getBoundingClientRect();
    if (sr.height < 80 || !keys.length) return;
    laneH = sr.height;
    judgeY = Math.round(laneH * 0.58);
    judgeLine.style.top = judgeY + 'px';
    laneGeom = keys.map(function (k) {
      var r = k.getBoundingClientRect();
      return { x: r.left - sr.left + r.width / 2, w: r.width };
    });
    game.travelMs = Math.max(1250, Math.min(2100, Math.round((judgeY - 4) * 8.5)));
  }

  function relayout() {
    measureLane();
    game.notes.forEach(function (n) {
      if (n.el) applyNoteGeom(n);
    });
  }

  function applyNoteGeom(n) {
    var g = laneGeom[n.col] || { x: (laneH ? stage.clientWidth / 2 : 0), w: 40 };
    n.el.style.width = Math.max(22, Math.round(g.w * 0.84)) + 'px';
    n.el.style.left = g.x + 'px';
  }

  function makeNoteEl(n) {
    var el = document.createElement('div');
    el.className = 'note';
    el.style.setProperty('--h', String(keyHue(n.col)));
    el.innerHTML = '<span>' + NOTES[n.col].label + '</span>';
    lane.appendChild(el);
    n.el = el;
    applyNoteGeom(n);
    el.style.transform = 'translate3d(-50%, 6px, 0)';
  }

  function normalizeSeq(seq) {
    return seq.map(function (item) {
      return Array.isArray(item) ? [item[0], item[1]] : [item, 1];
    });
  }

  function countNotes(song) {
    return normalizeSeq(song.seq).filter(function (it) { return it[0] !== null && it[0] >= 0; }).length;
  }

  function getSong() {
    for (var i = 0; i < SONGS.length; i++) {
      if (SONGS[i].id === state.songId) return SONGS[i];
    }
    return SONGS[0];
  }

  function updateHud() {
    hudScore.textContent = String(game.score);
    hudCombo.textContent = game.combo > 1 ? '连击 ×' + game.combo : '';
  }

  function showGrade(text, cls, col) {
    var g = laneGeom[col] || { x: laneH ? stage.clientWidth / 2 : 0 };
    var el = document.createElement('div');
    el.className = 'grade ' + cls;
    el.textContent = text;
    el.style.left = g.x + 'px';
    el.style.top = (judgeY - 30) + 'px';
    fxLayer.appendChild(el);
    window.setTimeout(function () { el.remove(); }, 720);
    while (fxLayer.childElementCount > 80) {
      if (fxLayer.firstElementChild) fxLayer.firstElementChild.remove();
      else break;
    }
  }

  function tailRemove(el, ms) {
    if (!el) return;
    window.setTimeout(function () { el.remove(); }, ms);
  }

  function missNote(n) {
    if (n.done) return;
    n.done = true;
    game.miss += 1;
    game.combo = 0;
    if (n.el) {
      n.el.classList.add('missed');
      tailRemove(n.el, 260);
    }
    showGrade('漏掉', 'miss', n.col);
    updateHud();
  }

  function judgeTap(col, targetNote) {
    if (!game.playing) return;
    var now = performance.now();
    var best = null;
    var bestDt = Infinity;
    if (targetNote && !targetNote.done && !targetNote.hit && targetNote.col === col) {
      best = targetNote;
      bestDt = Math.abs(now - targetNote.hitTime);
    }
    for (var i = 0; !best && i < game.notes.length; i++) {
      var n = game.notes[i];
      if (n.done || n.hit || n.col !== col) continue;
      var dt = Math.abs(now - n.hitTime);
      if (dt < bestDt) { bestDt = dt; best = n; }
    }
    if (!best || bestDt > HIT_WINDOW) return;

    best.done = true;
    best.hit = true;
    game.combo += 1;
    if (game.combo > game.maxCombo) game.maxCombo = game.combo;

    var gain, label, cls;
    if (bestDt <= PERFECT_MS) {
      game.perfect += 1;
      gain = 100;
      label = '完美';
      cls = 'perfect';
    } else if (bestDt <= GOOD_MS) {
      game.good += 1;
      gain = 60;
      label = '不错';
      cls = 'good';
    } else {
      gain = 30;
      label = '还行';
      cls = 'ok';
    }
    game.score += gain + Math.min(30, (game.combo - 1) * 2);

    if (best.el) {
      best.el.classList.add('hit');
      tailRemove(best.el, 280);
    }
    showGrade(label, cls, col);
    updateHud();
  }

  function autoPlayTick(now) {
    for (var i = 0; i < game.notes.length; i++) {
      var n = game.notes[i];
      if (n.done || n.hit) continue;
      if (now < n.hitTime) continue;
      autoPressNote(n);
    }
  }

  function autoPressNote(n) {
    var key = keys[n.col];
    if (key) {
      playNote(Number(key.dataset.freq));
      key.classList.add('pressed');
      key.style.setProperty('--h', String(randInt(0, 359)));
      spawnFromKey(key);
      window.setTimeout(function () { key.classList.remove('pressed'); }, 150);
    }
    judgeTap(n.col, n);
  }

  function tick() {
    if (!game.playing) return;
    var now = performance.now();
    var travel = game.travelMs;
    for (var i = 0; i < game.notes.length; i++) {
      var n = game.notes[i];
      if (n.done) continue;
      var appear = n.hitTime - travel;
      if (now < appear) continue;
      if (!n.el) makeNoteEl(n);
      var p = (now - appear) / travel;
      var y = 6 + p * (judgeY - 6);
      n.el.style.transform = 'translate3d(-50%,' + y.toFixed(1) + 'px,0)';
      if (!n.hit && now - n.hitTime > MISS_MS) missNote(n);
    }
    if (state.auto) { autoPlayTick(now); }
    if (now > game.endAt) {
      finishSong();
      return;
    }
    game.raf = window.requestAnimationFrame(tick);
  }

  function startSong() {
    var song = getSong();
    stopSong();
    measureLane();
    if (laneH < 80) {
      hint.classList.remove('hide');
      hint.textContent = '屏幕太小了，竖着拿手机再试';
      return;
    }
    lane.innerHTML = '';
    result.hidden = true;
    game.playing = true;
    game.score = 0;
    game.combo = 0;
    game.maxCombo = 0;
    game.perfect = 0;
    game.good = 0;
    game.miss = 0;
    game.notes = [];

    var beatMs = 60000 / song.bpm;
    var start = performance.now() + 700 + game.travelMs;
    var time = 0;
    normalizeSeq(song.seq).forEach(function (item) {
      var col = item[0];
      var beats = item[1];
      if (col !== null && col >= 0) {
        game.notes.push({ col: col, hitTime: start + time * beatMs, done: false, hit: false, el: null });
      }
      time += beats;
    });
    var last = game.notes[game.notes.length - 1];
    game.endAt = (last ? last.hitTime : start) + MISS_MS + 600;

    updateHud();
    hud.classList.remove('hide');
    startBtn.classList.add('playing');
    startLabel.textContent = '停止';
    startGlyph.textContent = '■';
    hint.classList.add('hide');
    game.raf = window.requestAnimationFrame(tick);
  }

  function stopSong() {
    game.playing = false;
    if (game.raf) window.cancelAnimationFrame(game.raf);
    game.raf = 0;
    game.notes.forEach(function (n) { if (n.el) n.el.remove(); });
    game.notes = [];
    lane.innerHTML = '';
    hud.classList.add('hide');
    startBtn.classList.remove('playing');
    startLabel.textContent = '开始';
    startGlyph.textContent = '▶';
    result.hidden = true;
  }

  function finishSong() {
    var score = game.score;
    var detail = '完美 ' + game.perfect + ' · 不错 ' + game.good + ' · 漏掉 ' + game.miss;
    var combo = game.maxCombo;
    stopSong();
    resultScore.textContent = String(score);
    resultDetail.textContent = detail;
    resultCombo.textContent = combo > 1 ? '最高连击 ×' + combo : '';
    result.hidden = false;
    hint.classList.remove('hide');
    hint.textContent = '弹完啦，再来一次？';
  }

  /* ---------- 控件 ---------- */
  function buildShapeChips() {
    var order = ['random'].concat(SHAPES);
    order.forEach(function (key) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'chip';
      b.dataset.shape = key;
      b.setAttribute('aria-pressed', key === state.shape ? 'true' : 'false');
      b.innerHTML = '<img src="' + ICON_PATHS[key] + '" alt=""><span>' + SHAPE_LABEL[key] + '</span>';
      b.addEventListener('click', function () {
        state.shape = key;
        Array.prototype.forEach.call(shapeRow.children, function (c) {
          c.setAttribute('aria-pressed', c.dataset.shape === key ? 'true' : 'false');
        });
      });
      shapeRow.appendChild(b);
    });
  }

  function buildSongList() {
    SONGS.forEach(function (song) {
      var li = document.createElement('li');
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'song-row';
      b.dataset.song = song.id;
      b.setAttribute('aria-pressed', song.id === state.songId ? 'true' : 'false');
      b.innerHTML = '<span class="r-name">' + song.name + '</span>' +
        '<span class="r-meta">' + song.bpm + ' BPM · ' + countNotes(song) + ' 音符</span>';
      b.addEventListener('click', function () {
        setSong(song.id);
        closeSheet();
        startSong();
      });
      li.appendChild(b);
      songList.appendChild(li);
    });
    var countEl = document.getElementById('songCount');
    if (countEl) countEl.textContent = '· ' + SONGS.length + ' 首';
  }

  function syncSongRows() {
    Array.prototype.forEach.call(songList.querySelectorAll('.song-row'), function (row) {
      row.setAttribute('aria-pressed', row.dataset.song === state.songId ? 'true' : 'false');
    });
  }

  function setSong(id) {
    state.songId = id;
    var song = getSong();
    songNameEl.textContent = song.name;
    songSubEl.textContent = song.bpm + ' BPM · ' + countNotes(song) + ' 音符';
    try { window.localStorage.setItem(PREF_KEY, song.id); } catch (e) { /* 忽略 */ }
    syncSongRows();
  }

  function openSheet() {
    sheetBackdrop.hidden = false;
  }
  function closeSheet() {
    sheetBackdrop.hidden = true;
  }

  function bindToggles() {
    bubbleToggle.addEventListener('click', function () {
      state.bubbles = !state.bubbles;
      bubbleToggle.setAttribute('aria-pressed', state.bubbles ? 'true' : 'false');
    });
    flowerToggle.addEventListener('click', function () {
      state.flowers = !state.flowers;
      flowerToggle.setAttribute('aria-pressed', state.flowers ? 'true' : 'false');
    });
    soundBtn.addEventListener('click', function () {
      state.sound = !state.sound;
      soundBtn.setAttribute('aria-pressed', state.sound ? 'true' : 'false');
      soundBtn.setAttribute('aria-label', state.sound ? '关闭声音' : '打开声音');
      soundIcon.src = state.sound ? SOUND_ON : SOUND_OFF;
      if (state.sound) playNote(523.25);
    });
  }

  function setAuto(on) {
    state.auto = on;
    autoBtn.setAttribute('aria-pressed', on ? 'true' : 'false');
    autoBtn.setAttribute('aria-label', on ? '关闭自动弹奏' : '自动弹奏');
  }

  function bindGame() {
    songBtn.addEventListener('click', openSheet);
    sheetClose.addEventListener('click', closeSheet);
    sheetBackdrop.addEventListener('click', function (e) {
      if (e.target === sheetBackdrop) closeSheet();
    });
    startBtn.addEventListener('click', function () {
      if (game.playing) {
        stopSong();
        setAuto(false);
        hint.classList.remove('hide');
        hint.textContent = '想继续时，点「开始」再来一次';
      } else {
        startSong();
      }
    });
    autoBtn.addEventListener('click', function () {
      var next = !state.auto;
      setAuto(next);
      if (next && !game.playing) startSong();
    });
    againBtn.addEventListener('click', startSong);
    pickBtn.addEventListener('click', function () {
      result.hidden = true;
      openSheet();
    });
    window.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') {
        if (!sheetBackdrop.hidden) closeSheet();
        else if (game.playing) stopSong();
      }
    });
  }

  /* ---------- 启动 ---------- */
  buildKeys();
  buildShapeChips();
  buildSongList();
  bindToggles();
  bindGame();

  var saved = null;
  try { saved = window.localStorage.getItem(PREF_KEY); } catch (e) { saved = null; }
  if (saved && SONGS.some(function (s) { return s.id === saved; })) {
    setSong(saved);
  } else {
    setSong(SONGS[0].id);
  }

  window.requestAnimationFrame(function () {
    measureLane();
    window.setTimeout(measureLane, 260);
  });
  window.addEventListener('resize', relayout);
  window.addEventListener('orientationchange', function () {
    window.setTimeout(relayout, 300);
  });
  if (window.ResizeObserver) {
    new window.ResizeObserver(function () { relayout(); }).observe(stage);
  }
})();
