(function () {
  'use strict';

  var WHITE = [0, 2, 4, 5, 7, 9, 11];
  var NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
  var BLACK_AFTER = { 0: true, 1: true, 3: true, 4: true, 5: true };
  var PREFS_KEY = 'piano.prefs.v1';
  var MIN_OCTAVE = 1;
  var MAX_OCTAVE = 6;

  var state = {
    startOctave: 3,
    whiteCount: 14,
    timbre: 'grand',
    sustain: false,
    volume: 0.8,
    recording: false,
    recStart: 0,
    recNotes: [],
    recActive: new Map(),
    take: null,
    playing: false,
    playTimers: []
  };

  var audio = { ctx: null, master: null, send: null };
  var pointerKeys = new Map();   // pointerKey -> midi
  var activeCount = new Map();   // midi -> {count, el}
  var voicesByMidi = new Map();  // midi -> [voice]
  var sustained = [];
  var keyEls = new Map();        // midi -> element

  var kbEl = document.getElementById('keyboard');
  var notesEl = document.getElementById('notes');
  var statusEl = document.getElementById('status');
  var rangeEl = document.getElementById('rangeLabel');
  var volumeEl = document.getElementById('volume');
  var sustainBtn = document.getElementById('sustainBtn');
  var recordBtn = document.getElementById('recordBtn');
  var recordLabel = document.getElementById('recordLabel');
  var playBtn = document.getElementById('playBtn');
  var playLabel = document.getElementById('playLabel');
  var playIcon = document.getElementById('playIcon');
  var octDown = document.getElementById('octDown');
  var octUp = document.getElementById('octUp');
  var segBtns = Array.prototype.slice.call(document.querySelectorAll('.seg-btn'));

  /* ------------------------------------------------------------------ audio */

  function makeImpulse(ctx, seconds, decay) {
    var rate = ctx.sampleRate;
    var len = Math.max(1, Math.floor(rate * seconds));
    var buf = ctx.createBuffer(2, len, rate);
    for (var ch = 0; ch < 2; ch++) {
      var data = buf.getChannelData(ch);
      for (var i = 0; i < len; i++) {
        data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, decay) * 0.6;
      }
    }
    return buf;
  }

  function ensureAudio() {
    if (audio.ctx) {
      if (audio.ctx.state === 'suspended') audio.ctx.resume();
      return audio.ctx;
    }
    var Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return null;
    try {
      var ctx = new Ctx();
      var master = ctx.createGain();
      master.gain.value = state.volume;
      var comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -16;
      comp.knee.value = 24;
      comp.ratio.value = 4;
      comp.attack.value = 0.004;
      comp.release.value = 0.25;
      master.connect(comp);
      comp.connect(ctx.destination);

      var conv = ctx.createConvolver();
      conv.buffer = makeImpulse(ctx, 1.9, 2.8);
      var wet = ctx.createGain();
      wet.gain.value = 0.7;
      conv.connect(wet);
      wet.connect(master);
      var send = ctx.createGain();
      send.gain.value = 1;
      send.connect(conv);

      audio.ctx = ctx;
      audio.master = master;
      audio.send = send;
      return ctx;
    } catch (err) {
      return null;
    }
  }

  function midiToFreq(midi) {
    return 440 * Math.pow(2, (midi - 69) / 12);
  }

  function noteName(midi) {
    return NAMES[((midi % 12) + 12) % 12] + (Math.floor(midi / 12) - 1);
  }

  function addPartials(ctx, list, freq, t0, dest, baseType) {
    var oscs = [];
    list.forEach(function (p, i) {
      var o = ctx.createOscillator();
      o.type = i === 0 && baseType ? baseType : 'sine';
      o.frequency.value = freq * p[0];
      o.detune.value = (Math.random() * 5 - 2.5) + i * 1.2;
      var g = ctx.createGain();
      g.gain.value = p[1] * 0.5;
      o.connect(g);
      g.connect(dest);
      o.start(t0);
      oscs.push(o);
    });
    return oscs;
  }

  function startVoice(midi, timbre) {
    var ctx = ensureAudio();
    if (!ctx) return null;
    var t0 = ctx.currentTime + 0.002;
    var freq = midiToFreq(midi);
    var out = ctx.createGain();
    out.gain.setValueAtTime(0.0002, t0);
    out.connect(audio.master);
    var send = ctx.createGain();
    send.gain.value = timbre === 'organ' ? 0.14 : 0.2;
    out.connect(send);
    send.connect(audio.send);

    var oscs = [];
    var peak = 0.5;
    var releaseTime = 0.3;

    if (timbre === 'epiano') {
      var car = ctx.createOscillator();
      car.type = 'sine';
      car.frequency.value = freq;
      var mod = ctx.createOscillator();
      mod.type = 'sine';
      mod.frequency.value = freq * 2;
      var modGain = ctx.createGain();
      modGain.gain.setValueAtTime(freq * 1.8, t0);
      modGain.gain.exponentialRampToValueAtTime(Math.max(freq * 0.06, 1), t0 + 1.4);
      mod.connect(modGain);
      modGain.connect(car.frequency);
      var car2 = ctx.createOscillator();
      car2.type = 'sine';
      car2.frequency.value = freq * 2;
      car2.detune.value = 7;
      var g2 = ctx.createGain();
      g2.gain.value = 0.16;
      car2.connect(g2);
      g2.connect(out);
      car.connect(out);
      car.start(t0);
      car2.start(t0);
      mod.start(t0);
      oscs.push(car, car2, mod);

      peak = 0.52 * Math.min(1, Math.pow(220 / Math.max(freq, 55), 0.22));
      releaseTime = 0.3;
      out.gain.linearRampToValueAtTime(peak, t0 + 0.006);
      out.gain.exponentialRampToValueAtTime(peak * 0.4, t0 + 0.4);
      out.gain.exponentialRampToValueAtTime(peak * 0.16, t0 + 3.2);
      out.gain.exponentialRampToValueAtTime(0.0002, t0 + 7);
    } else if (timbre === 'organ') {
      var ofilt = ctx.createBiquadFilter();
      ofilt.type = 'lowpass';
      ofilt.frequency.value = 6000;
      ofilt.Q.value = 0.4;
      ofilt.connect(out);
      oscs = addPartials(ctx, [[1, 0.9], [2, 0.5], [3, 0.32], [4, 0.18], [6, 0.1], [8, 0.06]], freq, t0, ofilt, 'sine');

      peak = 0.36;
      releaseTime = 0.13;
      out.gain.linearRampToValueAtTime(peak, t0 + 0.035);
      out.gain.exponentialRampToValueAtTime(peak * 0.9, t0 + 1.4);
      out.gain.exponentialRampToValueAtTime(0.0002, t0 + 12);
    } else {
      var filt = ctx.createBiquadFilter();
      filt.type = 'lowpass';
      filt.frequency.setValueAtTime(Math.min(11000, Math.max(2400, freq * 11)), t0);
      filt.frequency.exponentialRampToValueAtTime(Math.max(620, freq * 2.4), t0 + 1.1);
      filt.Q.value = 0.5;
      filt.connect(out);
      oscs = addPartials(ctx, [[1, 1], [2, 0.45], [3, 0.18], [4, 0.1], [5, 0.05], [7, 0.025]], freq, t0, filt, 'triangle');

      peak = 0.62 * Math.min(1, Math.pow(200 / Math.max(freq, 55), 0.26));
      releaseTime = 0.34;
      out.gain.linearRampToValueAtTime(peak, t0 + 0.008);
      out.gain.exponentialRampToValueAtTime(peak * 0.3, t0 + 0.55);
      out.gain.exponentialRampToValueAtTime(peak * 0.06, t0 + 3.6);
      out.gain.exponentialRampToValueAtTime(0.0002, t0 + 8.5);
    }

    var voice = { midi: midi, released: false };

    voice.release = function (when) {
      if (voice.released) return;
      voice.released = true;
      var now = ctx.currentTime;
      var at = Math.max(when || now, now);
      var cur = Math.max(out.gain.value, 0.0002);
      try {
        out.gain.cancelScheduledValues(at);
        out.gain.setValueAtTime(cur, at);
        out.gain.exponentialRampToValueAtTime(0.0002, at + releaseTime);
      } catch (err) {}
      var stopAt = at + releaseTime + 0.05;
      oscs.forEach(function (o) {
        try { o.stop(stopAt); } catch (err) {}
      });
      window.setTimeout(function () {
        try {
          out.disconnect();
          send.disconnect();
        } catch (err) {}
      }, Math.max(80, (stopAt - ctx.currentTime) * 1000 + 100));
    };

    window.setTimeout(function () { voice.release(); }, 14000);
    return voice;
  }

  /* -------------------------------------------------------------- note flow */

  function noteOn(midi) {
    var voice = startVoice(midi, state.timbre);
    if (!voice) return;
    var list = voicesByMidi.get(midi);
    if (!list) {
      list = [];
      voicesByMidi.set(midi, list);
    }
    list.push(voice);
    if (state.recording && !state.playing) {
      state.recActive.set(midi, performance.now());
    }
  }

  function noteOff(midi) {
    var list = voicesByMidi.get(midi);
    var voice = list && list.pop();
    if (list && !list.length) voicesByMidi.delete(midi);
    if (voice) {
      if (state.sustain) sustained.push(voice);
      else voice.release();
    }
    if (state.recording && !state.playing && state.recActive.has(midi)) {
      var start = state.recActive.get(midi);
      state.recActive.delete(midi);
      state.recNotes.push({
        midi: midi,
        start: Math.max(0, (start - state.recStart) / 1000),
        dur: Math.max(0.12, (performance.now() - start) / 1000)
      });
    }
  }

  function pressKey(pk, midi) {
    if (pointerKeys.has(pk)) return;
    var entry = activeCount.get(midi);
    if (!entry) {
      var el = keyEls.get(midi);
      entry = { count: 0, el: el };
      activeCount.set(midi, entry);
      if (el) el.classList.add('is-active');
      noteOn(midi);
    }
    entry.count++;
    pointerKeys.set(pk, midi);
    renderNotes();
  }

  function releaseKey(pk) {
    if (!pointerKeys.has(pk)) return;
    var midi = pointerKeys.get(pk);
    pointerKeys.delete(pk);
    var entry = activeCount.get(midi);
    if (entry) {
      entry.count--;
      if (entry.count <= 0) {
        activeCount.delete(midi);
        if (entry.el) entry.el.classList.remove('is-active');
        noteOff(midi);
      }
    }
    renderNotes();
  }

  function releaseEverything() {
    Array.from(pointerKeys.keys()).forEach(function (pk) { releaseKey(pk); });
    activeCount.forEach(function (entry) {
      if (entry.el) entry.el.classList.remove('is-active');
    });
    activeCount.clear();
    voicesByMidi.forEach(function (list) {
      list.forEach(function (v) { v.release(); });
    });
    voicesByMidi.clear();
    sustained.forEach(function (v) { v.release(); });
    sustained = [];
  }

  function renderNotes() {
    var midis = Array.from(activeCount.keys()).sort(function (a, b) { return a - b; });
    if (!midis.length) {
      notesEl.textContent = '';
      notesEl.classList.add('is-idle');
      return;
    }
    var shown = midis.slice(0, 4).map(noteName);
    var extra = midis.length - shown.length;
    notesEl.textContent = shown.join(' ') + (extra > 0 ? ' +' + extra : '');
    notesEl.classList.remove('is-idle');
  }

  /* --------------------------------------------------------------- keyboard */

  function whiteCountForWidth(w) {
    if (w >= 820) return 28;
    if (w >= 560) return 21;
    return 14;
  }

  function buildKeyboard() {
    releaseEverything();
    pointerKeys.clear();
    var width = kbEl.clientWidth || window.innerWidth;
    var n = whiteCountForWidth(width);
    state.whiteCount = n;
    kbEl.innerHTML = '';
    keyEls.clear();

    var base = 12 * (state.startOctave + 1);
    var whites = [];
    for (var i = 0; i < n; i++) {
      whites.push(base + 12 * Math.floor(i / 7) + WHITE[i % 7]);
    }

    whites.forEach(function (midi) {
      var el = document.createElement('div');
      el.className = 'key white';
      el.dataset.midi = String(midi);
      var letter = NAMES[midi % 12];
      var oct = Math.floor(midi / 12) - 1;
      var lab = document.createElement('span');
      lab.className = 'label';
      lab.textContent = letter === 'C' ? 'C' + oct : letter;
      el.appendChild(lab);
      keyEls.set(midi, el);
      kbEl.appendChild(el);
    });

    var blackPct = (100 / n) * 0.62;
    for (var j = 0; j < n - 1; j++) {
      if (!BLACK_AFTER[j % 7]) continue;
      var bmidi = whites[j] + 1;
      var bel = document.createElement('div');
      bel.className = 'key black';
      bel.dataset.midi = String(bmidi);
      bel.style.width = blackPct + '%';
      bel.style.left = ((j + 0.69) * 100 / n) + '%';
      keyEls.set(bmidi, bel);
      kbEl.appendChild(bel);
    }

    updateRangeLabel();
    updateOctaveButtons();
  }

  function updateRangeLabel() {
    var octs = Math.max(1, Math.round(state.whiteCount / 7));
    var top = state.startOctave + octs - 1;
    rangeEl.textContent = 'C' + state.startOctave + '–B' + top;
  }

  function updateOctaveButtons() {
    octDown.disabled = state.startOctave <= MIN_OCTAVE;
    octUp.disabled = state.startOctave >= MAX_OCTAVE;
  }

  function hitKey(x, y) {
    var el = document.elementFromPoint(x, y);
    if (!el || !el.closest) return null;
    var key = el.closest('.key');
    return key && kbEl.contains(key) ? key : null;
  }

  kbEl.addEventListener('pointerdown', function (e) {
    var key = hitKey(e.clientX, e.clientY);
    if (!key) return;
    e.preventDefault();
    ensureAudio();
    try { kbEl.setPointerCapture(e.pointerId); } catch (err) {}
    pressKey('p' + e.pointerId, Number(key.dataset.midi));
  }, { passive: false });

  kbEl.addEventListener('pointermove', function (e) {
    var pk = 'p' + e.pointerId;
    if (!pointerKeys.has(pk)) return;
    var key = hitKey(e.clientX, e.clientY);
    var midi = key ? Number(key.dataset.midi) : null;
    if (midi === pointerKeys.get(pk)) return;
    releaseKey(pk);
    if (midi !== null) pressKey(pk, midi);
  });

  window.addEventListener('pointerup', function (e) { releaseKey('p' + e.pointerId); });
  window.addEventListener('pointercancel', function (e) { releaseKey('p' + e.pointerId); });
  window.addEventListener('blur', function () {
    stopPlayback();
    releaseEverything();
  });
  document.addEventListener('visibilitychange', function () {
    if (document.hidden) {
      if (state.recording) stopRecording();
      stopPlayback();
      releaseEverything();
    }
  });
  kbEl.addEventListener('contextmenu', function (e) { e.preventDefault(); });

  /* --------------------------------------------------------------- controls */

  segBtns.forEach(function (btn) {
    btn.addEventListener('click', function () {
      state.timbre = btn.dataset.timbre;
      savePrefs();
      updateUI();
    });
  });

  sustainBtn.addEventListener('click', function () {
    state.sustain = !state.sustain;
    if (!state.sustain) {
      sustained.forEach(function (v) { v.release(); });
      sustained = [];
    }
    updateUI();
  });

  octDown.addEventListener('click', function () {
    if (state.startOctave <= MIN_OCTAVE) return;
    state.startOctave--;
    buildKeyboard();
  });

  octUp.addEventListener('click', function () {
    if (state.startOctave >= MAX_OCTAVE) return;
    state.startOctave++;
    buildKeyboard();
  });

  volumeEl.addEventListener('input', function () {
    state.volume = Number(volumeEl.value) / 100;
    volumeEl.style.setProperty('--p', volumeEl.value + '%');
    if (audio.master && audio.ctx) {
      audio.master.gain.setTargetAtTime(state.volume, audio.ctx.currentTime, 0.02);
    }
    savePrefs();
  });

  /* -------------------------------------------------------------- recording */

  var recTicker = null;

  function fmtTime(sec) {
    var s = Math.max(0, Math.floor(sec));
    return Math.floor(s / 60) + ':' + ('0' + (s % 60)).slice(-2);
  }

  function startRecording() {
    ensureAudio();
    stopPlayback();
    state.recNotes = [];
    state.recActive.clear();
    state.recStart = performance.now();
    state.recording = true;
    if (recTicker) window.clearInterval(recTicker);
    recTicker = window.setInterval(updateStatus, 200);
    updateUI();
  }

  function stopRecording() {
    if (!state.recording) return;
    state.recording = false;
    if (recTicker) {
      window.clearInterval(recTicker);
      recTicker = null;
    }
    var now = performance.now();
    state.recActive.forEach(function (start, midi) {
      state.recNotes.push({
        midi: midi,
        start: Math.max(0, (start - state.recStart) / 1000),
        dur: Math.max(0.12, (now - start) / 1000)
      });
    });
    state.recActive.clear();
    state.recNotes.sort(function (a, b) { return a.start - b.start; });
    state.take = state.recNotes.length
      ? { notes: state.recNotes.slice(), duration: (now - state.recStart) / 1000 }
      : null;
    updateUI();
  }

  recordBtn.addEventListener('click', function () {
    if (state.playing) return;
    if (state.recording) stopRecording();
    else startRecording();
  });

  playBtn.addEventListener('click', function () {
    if (state.playing) stopPlayback();
    else startPlayback();
  });

  function startPlayback() {
    if (!state.take || !state.take.notes.length || state.playing) return;
    ensureAudio();
    if (state.recording) stopRecording();
    releaseEverything();
    state.playing = true;
    state.playTimers = [];
    var last = 0;
    state.take.notes.forEach(function (n, i) {
      var pk = 'pb' + i;
      state.playTimers.push(window.setTimeout(function () { pressKey(pk, n.midi); }, Math.max(0, n.start * 1000)));
      state.playTimers.push(window.setTimeout(function () { releaseKey(pk); }, Math.max(60, (n.start + n.dur) * 1000)));
      last = Math.max(last, n.start + n.dur);
    });
    state.playTimers.push(window.setTimeout(stopPlayback, last * 1000 + 500));
    updateUI();
  }

  function stopPlayback() {
    if (!state.playing) return;
    state.playing = false;
    state.playTimers.forEach(function (t) { window.clearTimeout(t); });
    state.playTimers = [];
    Array.from(pointerKeys.keys()).forEach(function (pk) {
      if (pk.indexOf('pb') === 0) releaseKey(pk);
    });
    releaseEverything();
    updateUI();
  }

  /* -------------------------------------------------------------------- UI */

  function updateStatus() {
    if (state.recording) {
      statusEl.textContent = '录制中 ' + fmtTime((performance.now() - state.recStart) / 1000);
    } else if (state.playing) {
      statusEl.textContent = '正在回放…';
    } else if (state.take) {
      statusEl.textContent = '已录制 ' + state.take.notes.length + ' 个音符 · ' + state.take.duration.toFixed(1) + ' 秒';
    } else {
      statusEl.textContent = '轻触琴键开始演奏';
    }
  }

  function updateUI() {
    segBtns.forEach(function (b) {
      b.classList.toggle('is-active', b.dataset.timbre === state.timbre);
    });
    sustainBtn.classList.toggle('is-active', state.sustain);
    sustainBtn.setAttribute('aria-pressed', state.sustain ? 'true' : 'false');

    recordBtn.classList.toggle('is-active', state.recording);
    recordBtn.disabled = state.playing;
    recordLabel.textContent = state.recording ? '停止' : '录制';

    playBtn.disabled = !state.playing && !state.take;
    playLabel.textContent = state.playing ? '停止' : '回放';
    playIcon.className = 'ico ' + (state.playing ? 'ico-stop' : 'ico-play');

    updateStatus();
  }

  /* ----------------------------------------------------------------- prefs */

  function savePrefs() {
    try {
      localStorage.setItem(PREFS_KEY, JSON.stringify({ volume: state.volume, timbre: state.timbre }));
    } catch (err) {}
  }

  function loadPrefs() {
    try {
      var raw = localStorage.getItem(PREFS_KEY);
      if (!raw) return;
      var p = JSON.parse(raw);
      if (p && typeof p.volume === 'number') {
        state.volume = Math.min(1, Math.max(0, p.volume));
      }
      if (p && (p.timbre === 'grand' || p.timbre === 'epiano' || p.timbre === 'organ')) {
        state.timbre = p.timbre;
      }
    } catch (err) {}
  }

  /* ------------------------------------------------------------------ init */

  var resizeTimer = null;
  window.addEventListener('resize', function () {
    if (resizeTimer) window.clearTimeout(resizeTimer);
    resizeTimer = window.setTimeout(function () {
      var n = whiteCountForWidth(kbEl.clientWidth || window.innerWidth);
      if (n !== state.whiteCount) buildKeyboard();
    }, 160);
  });

  loadPrefs();
  volumeEl.value = String(Math.round(state.volume * 100));
  volumeEl.style.setProperty('--p', volumeEl.value + '%');
  buildKeyboard();
  renderNotes();
  updateUI();
})();
