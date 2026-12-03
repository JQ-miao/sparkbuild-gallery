(function () {
  'use strict';

  /* ======================= 数据 ======================= */

  var NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];

  // row 0 = 1弦(高音 e)，row 5 = 6弦(低音 E)
  var STRINGS = [
    { label: 'e', midi: 64 },
    { label: 'B', midi: 59 },
    { label: 'G', midi: 55 },
    { label: 'D', midi: 50 },
    { label: 'A', midi: 45 },
    { label: 'E', midi: 40 }
  ];

  var GAUGE = [1, 1.4, 1.8, 2.3, 2.9, 3.6]; // 视觉弦粗
  var FRETS = 12;
  var MARKERS = [3, 5, 7, 9, 12];
  var STRUM_GAP_DOWN = 26;
  var STRUM_GAP_UP = 22;

  // frets 数组顺序：6弦 → 1弦，-1 表示不弹
  var CHORDS = [
    { name: 'C', frets: [-1, 3, 2, 0, 1, 0] },
    { name: 'G', frets: [3, 2, 0, 0, 0, 3] },
    { name: 'Am', frets: [-1, 0, 2, 2, 1, 0] },
    { name: 'F', frets: [1, 3, 3, 2, 1, 1] },
    { name: 'Em', frets: [0, 2, 2, 0, 0, 0] },
    { name: 'D', frets: [-1, -1, 0, 2, 3, 2] },
    { name: 'Dm', frets: [-1, -1, 0, 2, 3, 1] },
    { name: 'A', frets: [-1, 0, 2, 2, 2, 0] },
    { name: 'E', frets: [0, 2, 2, 1, 0, 0] },
    { name: 'B7', frets: [-1, 2, 1, 2, 0, 2] },
    { name: 'Cmaj7', frets: [-1, 3, 2, 0, 0, 0] },
    { name: 'Am7', frets: [-1, 0, 2, 0, 1, 0] },
    { name: 'G7', frets: [3, 2, 0, 0, 0, 1] },
    { name: 'Em7', frets: [0, 2, 0, 0, 0, 0] },
    { name: 'D7', frets: [-1, -1, 0, 2, 1, 2] },
    { name: 'Bm', frets: [-1, 2, 4, 4, 3, 2] }
  ];

  function noteName(midi) {
    return NOTE_NAMES[((midi % 12) + 12) % 12] + (Math.floor(midi / 12) - 1);
  }

  function midiToFreq(midi) {
    return 440 * Math.pow(2, (midi - 69) / 12);
  }

  /* ======================= 音频引擎 ======================= */

  var audioCtx = null;
  var masterGain = null;
  var bufferCache = new Map();
  var liveSources = [];

  function initAudio() {
    if (audioCtx) {
      if (audioCtx.state === 'suspended') {
        audioCtx.resume().catch(function () {});
      }
      return audioCtx;
    }
    var AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    try {
      audioCtx = new AC();
    } catch (err) {
      return null;
    }
    var comp = audioCtx.createDynamicsCompressor();
    comp.threshold.value = -16;
    comp.knee.value = 24;
    comp.ratio.value = 3.5;
    comp.attack.value = 0.004;
    comp.release.value = 0.22;

    masterGain = audioCtx.createGain();
    masterGain.gain.value = 0.85;
    masterGain.connect(comp);
    comp.connect(audioCtx.destination);
    return audioCtx;
  }

  // Karplus-Strong 拨弦合成：噪声激励 + 延迟线反馈
  function makePluckBuffer(midi) {
    var sr = Math.min(audioCtx.sampleRate, 24000);
    var freq = midiToFreq(midi);
    var dur = 1.9;
    var len = Math.floor(sr * dur);
    var buf = audioCtx.createBuffer(1, len, sr);
    var data = buf.getChannelData(0);

    // 平均滤波器带来半个采样的延迟，做补偿
    var period = Math.max(3, Math.round(sr / freq - 0.5));
    var ring = new Float32Array(period);

    var i;
    for (i = 0; i < period; i++) {
      ring[i] = Math.random() * 2 - 1;
    }
    // 激励低通，拨片感更柔和
    var lp = 0;
    for (i = 0; i < period; i++) {
      lp = lp + 0.55 * (ring[i] - lp);
      ring[i] = lp;
    }
    // 去直流
    var mean = 0;
    for (i = 0; i < period; i++) mean += ring[i];
    mean /= period;
    for (i = 0; i < period; i++) ring[i] -= mean;

    // 每个周期衰减一次，让不同音高有接近一致的余音时长
    var tau = 2.3;
    var decay = Math.exp(-1 / (freq * tau));
    if (decay > 0.99995) decay = 0.99995;

    var idx = 0;
    for (i = 0; i < len; i++) {
      var out = ring[idx];
      data[i] = out;
      var nxt = ring[(idx + 1) % period];
      ring[idx] = decay * 0.5 * (out + nxt);
      idx++;
      if (idx === period) idx = 0;
    }

    // 起音与收尾平滑
    var atk = Math.floor(sr * 0.005);
    for (i = 0; i < atk; i++) data[i] *= i / atk;
    var fo = Math.floor(len * 0.7);
    for (i = fo; i < len; i++) {
      var t = (i - fo) / (len - fo);
      data[i] *= Math.pow(1 - t, 1.4);
    }
    return buf;
  }

  function getBuffer(midi) {
    if (bufferCache.has(midi)) {
      var cached = bufferCache.get(midi);
      bufferCache.delete(midi);
      bufferCache.set(midi, cached);
      return cached;
    }
    var b = makePluckBuffer(midi);
    bufferCache.set(midi, b);
    if (bufferCache.size > 48) {
      var oldest = bufferCache.keys().next();
      if (!oldest.done) bufferCache.delete(oldest.value);
    }
    return b;
  }

  function playNote(midi, velocity) {
    if (!initAudio() || !masterGain) return;
    var vel = velocity == null ? 0.85 : velocity;
    var src = audioCtx.createBufferSource();
    src.buffer = getBuffer(midi);
    src.detune.value = (Math.random() - 0.5) * 7;

    var gain = audioCtx.createGain();
    gain.gain.value = 0.13 + 0.1 * vel;

    var tone = audioCtx.createBiquadFilter();
    tone.type = 'lowpass';
    tone.frequency.value = Math.min(11000, 1800 + midi * 55);
    tone.Q.value = 0.4;

    src.connect(gain);
    gain.connect(tone);
    tone.connect(masterGain);

    var t = audioCtx.currentTime + 0.002;
    src.start(t);
    src.stop(t + src.buffer.duration);

    var entry = { src: src, gain: gain, tone: tone };
    liveSources.push(entry);

    src.onended = function () {
      try {
        src.disconnect();
        gain.disconnect();
        tone.disconnect();
      } catch (e) {}
      var k = liveSources.indexOf(entry);
      if (k >= 0) liveSources.splice(k, 1);
    };
  }

  function stopAll() {
    var now = audioCtx ? audioCtx.currentTime : 0;
    liveSources.slice().forEach(function (s) {
      try {
        s.gain.gain.cancelScheduledValues(now);
        s.gain.gain.setTargetAtTime(0.0001, now, 0.03);
        s.src.stop(now + 0.16);
      } catch (e) {}
    });
    liveSources.length = 0;
  }

  /* ======================= 界面 ======================= */

  var boardEl = document.getElementById('board');
  var numbersEl = document.getElementById('numbers');
  var labelsEl = document.getElementById('labels');
  var chipsEl = document.getElementById('chords');
  var readoutEl = document.getElementById('readout');
  var notesToggle = document.getElementById('notesToggle');
  var strumDownBtn = document.getElementById('strumDown');
  var strumUpBtn = document.getElementById('strumUp');
  var stopBtn = document.getElementById('stopBtn');

  var cellMap = {};
  var flashTimers = {};
  var currentChord = null;

  function cellKey(row, fret) {
    return row + '-' + fret;
  }

  function buildLabels() {
    var head = document.createElement('div');
    head.className = 'lab-head';
    labelsEl.appendChild(head);

    STRINGS.forEach(function (s, row) {
      var el = document.createElement('div');
      el.className = 'lab';
      el.textContent = s.label;
      el.dataset.row = String(row);
      labelsEl.appendChild(el);
    });
  }

  function buildNumbers() {
    for (var f = 0; f <= FRETS; f++) {
      var el = document.createElement('div');
      el.textContent = f === 0 ? '' : String(f);
      if (MARKERS.indexOf(f) >= 0) el.className = 'mark';
      numbersEl.appendChild(el);
    }
  }

  function buildBoard() {
    var frag = document.createDocumentFragment();
    for (var row = 0; row < 6; row++) {
      for (var fret = 0; fret <= FRETS; fret++) {
        var cell = document.createElement('div');
        cell.className = 'cell';
        cell.dataset.row = String(row);
        cell.dataset.fret = String(fret);
        if (MARKERS.indexOf(fret) >= 0) cell.classList.add('marker');

        var line = document.createElement('i');
        line.className = 'string-line';
        line.style.height = GAUGE[row].toFixed(1) + 'px';
        line.style.opacity = (0.55 + row * 0.07).toFixed(2);
        cell.appendChild(line);

        var dot = document.createElement('i');
        dot.className = 'dot';
        cell.appendChild(dot);

        var nm = document.createElement('span');
        nm.className = 'nm';
        nm.textContent = NOTE_NAMES[(STRINGS[row].midi + fret) % 12];
        cell.appendChild(nm);

        cellMap[cellKey(row, fret)] = cell;
        frag.appendChild(cell);
      }
    }
    boardEl.appendChild(frag);
  }

  function flashCell(row, fret) {
    var cell = cellMap[cellKey(row, fret)];
    if (!cell) return;
    var key = cellKey(row, fret);
    cell.classList.add('pressed');
    clearTimeout(flashTimers[key]);
    flashTimers[key] = setTimeout(function () {
      cell.classList.remove('pressed');
    }, 150);
  }

  function setReadout(mainText, subText) {
    readoutEl.innerHTML = '';
    var b = document.createElement('b');
    b.textContent = mainText;
    readoutEl.appendChild(b);
    if (subText) {
      var sep = document.createElement('span');
      sep.className = 'sep';
      sep.textContent = '·';
      readoutEl.appendChild(sep);
      var s = document.createElement('span');
      s.textContent = subText;
      readoutEl.appendChild(s);
    }
  }

  /* ======================= 和弦 ======================= */

  function chordHighlight(chord) {
    var shape = {};
    var tones = {};
    chord.frets.forEach(function (f, i) {
      if (f < 0) return;
      var row = 5 - i;
      shape[cellKey(row, f)] = true;
      tones[(STRINGS[row].midi + f) % 12] = true;
    });

    for (var row = 0; row < 6; row++) {
      for (var fret = 0; fret <= FRETS; fret++) {
        var cell = cellMap[cellKey(row, fret)];
        if (!cell) continue;
        var k = cellKey(row, fret);
        var pc = (STRINGS[row].midi + fret) % 12;
        cell.classList.toggle('shape', !!shape[k]);
        cell.classList.toggle('tone', !shape[k] && !!tones[pc]);
      }
    }
  }

  function clearHighlight() {
    for (var row = 0; row < 6; row++) {
      for (var fret = 0; fret <= FRETS; fret++) {
        var cell = cellMap[cellKey(row, fret)];
        if (cell) cell.classList.remove('shape', 'tone');
      }
    }
  }

  function chordByName(name) {
    for (var i = 0; i < CHORDS.length; i++) {
      if (CHORDS[i].name === name) return CHORDS[i];
    }
    return null;
  }

  function strumChord(chord, dir) {
    if (!chord) return;
    initAudio();
    var lowToHighRows = [5, 4, 3, 2, 1, 0];
    var seq = lowToHighRows.filter(function (row) {
      return chord.frets[5 - row] > -1;
    });
    if (dir === 'up') seq = seq.slice().reverse();

    var gap = dir === 'up' ? STRUM_GAP_UP : STRUM_GAP_DOWN;
    seq.forEach(function (row, i) {
      var fret = chord.frets[5 - row];
      setTimeout(function () {
        playNote(STRINGS[row].midi + fret, 0.72);
        flashCell(row, fret);
      }, i * gap);
    });

    // 显示第一个按下的品，帮用户定位
    var firstFret = null;
    chord.frets.forEach(function (f) {
      if (f > 0 && (firstFret === null || f < firstFret)) firstFret = f;
    });
    setReadout(chord.name, (dir === 'up' ? '上扫' : '下扫') + (firstFret ? ' · 最低 ' + firstFret + ' 品' : ' · 空弦'));
    haptic('medium');
  }

  function selectChord(name, doStrum) {
    var chord = chordByName(name);
    if (!chord) return;
    currentChord = chord;
    Array.prototype.forEach.call(chipsEl.children, function (chip) {
      chip.classList.toggle('active', chip.dataset.name === name);
    });
    chordHighlight(chord);
    try {
      localStorage.setItem('guitar.chord', name);
    } catch (e) {}
    if (doStrum !== false) strumChord(chord, 'down');
  }

  function buildChips() {
    var frag = document.createDocumentFragment();
    CHORDS.forEach(function (chord) {
      var chip = document.createElement('button');
      chip.type = 'button';
      chip.className = 'chip';
      chip.dataset.name = chord.name;
      chip.textContent = chord.name;
      chip.addEventListener('click', function () {
        initAudio();
        selectChord(chord.name, true);
      });
      frag.appendChild(chip);
    });
    chipsEl.appendChild(frag);
  }

  /* ======================= 触感 ======================= */

  var lastHaptic = 0;
  function haptic(kind) {
    if (!window.Pocket || !window.Pocket.haptics) return;
    var now = Date.now();
    if (now - lastHaptic < 90) return;
    lastHaptic = now;
    try {
      var p = window.Pocket.haptics.play(kind || 'light');
      if (p && typeof p.catch === 'function') p.catch(function () {});
    } catch (e) {}
  }

  /* ======================= 交互 ======================= */

  function pluckCell(row, fret, vel) {
    var midi = STRINGS[row].midi + fret;
    playNote(midi, vel);
    flashCell(row, fret);
    setReadout(noteName(midi), (row + 1) + '弦 · ' + (fret === 0 ? '空弦' : fret + ' 品'));
    haptic('light');
  }

  var dragging = false;
  var lastRow = null;

  function cellFromPoint(x, y) {
    var el = document.elementFromPoint(x, y);
    if (!el) return null;
    var cell = el.closest ? el.closest('.cell') : null;
    return cell;
  }

  boardEl.addEventListener('pointerdown', function (e) {
    initAudio();
    var cell = e.target.closest ? e.target.closest('.cell') : null;
    if (!cell) return;
    dragging = true;
    lastRow = Number(cell.dataset.row);
    pluckCell(lastRow, Number(cell.dataset.fret), 0.95);
    try {
      boardEl.setPointerCapture(e.pointerId);
    } catch (err) {}
  });

  boardEl.addEventListener('pointermove', function (e) {
    if (!dragging) return;
    var cell = cellFromPoint(e.clientX, e.clientY);
    if (!cell || !cell.dataset) return;
    var row = Number(cell.dataset.row);
    if (row === lastRow) return;
    lastRow = row;
    pluckCell(row, Number(cell.dataset.fret), 0.8);
  });

  function endDrag() {
    dragging = false;
    lastRow = null;
  }

  boardEl.addEventListener('pointerup', endDrag);
  boardEl.addEventListener('pointercancel', endDrag);
  window.addEventListener('blur', endDrag);

  labelsEl.addEventListener('pointerdown', function (e) {
    var lab = e.target.closest ? e.target.closest('.lab') : null;
    if (!lab) return;
    initAudio();
    pluckCell(Number(lab.dataset.row), 0, 0.9);
  });

  strumDownBtn.addEventListener('click', function () {
    initAudio();
    if (currentChord) strumChord(currentChord, 'down');
    else strumOpenAll('down');
  });

  strumUpBtn.addEventListener('click', function () {
    initAudio();
    if (currentChord) strumChord(currentChord, 'up');
    else strumOpenAll('up');
  });

  stopBtn.addEventListener('click', function () {
    stopAll();
    setReadout('已静音', '点按品格继续弹奏');
  });

  function strumOpenAll(dir) {
    var rows = [5, 4, 3, 2, 1, 0];
    if (dir === 'up') rows.reverse();
    rows.forEach(function (row, i) {
      setTimeout(function () {
        playNote(STRINGS[row].midi, 0.7);
        flashCell(row, 0);
      }, i * 24);
    });
    setReadout('空弦', dir === 'up' ? '上扫' : '下扫');
  }

  var showNotes = false;
  function applyNotesToggle(on) {
    showNotes = on;
    boardEl.classList.toggle('show-notes', on);
    notesToggle.setAttribute('aria-pressed', on ? 'true' : 'false');
    try {
      localStorage.setItem('guitar.notes', on ? '1' : '0');
    } catch (e) {}
  }

  notesToggle.addEventListener('click', function () {
    applyNotesToggle(!showNotes);
    haptic('light');
  });

  /* ======================= 启动 ======================= */

  function boot() {
    buildLabels();
    buildNumbers();
    buildBoard();
    buildChips();

    var savedNotes = null;
    var savedChord = null;
    try {
      savedNotes = localStorage.getItem('guitar.notes');
      savedChord = localStorage.getItem('guitar.chord');
    } catch (e) {}

    applyNotesToggle(savedNotes === '1');

    var chord = savedChord ? chordByName(savedChord) : null;
    if (!chord) chord = CHORDS[0];
    currentChord = chord;
    Array.prototype.forEach.call(chipsEl.children, function (chip) {
      chip.classList.toggle('active', chip.dataset.name === chord.name);
    });
    chordHighlight(chord);
    if (savedChord) {
      var active = chipsEl.querySelector('.chip.active');
      if (active && active.scrollIntoView) {
        try {
          active.scrollIntoView({ inline: 'center', block: 'nearest' });
        } catch (e) {}
      }
    }

    // 首次触摸后预热常用音色，避免第一下延迟
    var warm = function () {
      if (!initAudio()) return;
      window.removeEventListener('pointerdown', warm, true);
      [64, 59, 55, 50, 45, 40].forEach(function (m) {
        setTimeout(function () {
          try {
            getBuffer(m);
          } catch (e) {}
        }, 0);
      });
    };
    window.addEventListener('pointerdown', warm, true);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();
