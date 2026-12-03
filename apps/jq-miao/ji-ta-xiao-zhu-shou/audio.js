/* 纯 Web Audio 合成：拨弦音色（Karplus-Strong）、参考音、节拍器咔哒 */
window.GuitarAudio = (function () {
  var ctx = null, master = null, bufCache = {};
  var OPEN = [82.407, 110.000, 146.832, 195.998, 246.942, 329.628];

  function ac() {
    if (!ctx) {
      var AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      ctx = new AC();
      var comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -16;
      comp.knee.value = 22;
      comp.ratio.value = 6;
      comp.attack.value = 0.004;
      comp.release.value = 0.25;
      master = ctx.createGain();
      master.gain.value = 0.9;
      master.connect(comp);
      comp.connect(ctx.destination);
    }
    if (ctx.state === 'suspended') { try { ctx.resume(); } catch (e) {} }
    return ctx;
  }

  function fretFreq(stringIndex, fret) {
    return OPEN[stringIndex] * Math.pow(2, fret / 12);
  }

  function pluckBuffer(freq, dur) {
    var c = ac();
    if (!c) return null;
    var sr = c.sampleRate;
    var len = Math.floor(sr * dur);
    var buf = c.createBuffer(1, len, sr);
    var out = buf.getChannelData(0);
    var N = Math.max(3, Math.round(sr / freq));
    var ring = new Float32Array(N);
    var prev = 0;
    for (var i = 0; i < N; i++) {
      var n = Math.random() * 2 - 1;
      prev = prev * 0.55 + n * 0.45;
      ring[i] = prev;
    }
    var decay = Math.pow(0.16, 1 / (dur * freq));
    if (decay > 0.99985) decay = 0.99985;
    var idx = 0;
    for (var s = 0; s < len; s++) {
      var cur = ring[idx];
      var nxt = ring[(idx + 1) % N];
      ring[idx] = (cur + nxt) * 0.5 * decay;
      out[s] = cur;
      idx = (idx + 1) % N;
    }
    var fade = Math.floor(sr * 0.14);
    for (var f = 0; f < fade && f < len; f++) {
      var g = 1 - f / fade;
      out[len - 1 - f] *= g * g;
    }
    return buf;
  }

  function playNote(freq, when, gain) {
    var c = ac();
    if (!c) return null;
    var key = freq.toFixed(2);
    var buf = bufCache[key];
    if (!buf) { buf = pluckBuffer(freq, 2.6); if (!buf) return null; bufCache[key] = buf; }
    var src = c.createBufferSource();
    src.buffer = buf;
    var g = c.createGain();
    g.gain.value = (gain == null ? 0.45 : gain);
    src.connect(g);
    g.connect(master);
    src.start(when);
    return src;
  }

  function strum(frets, down) {
    var c = ac();
    if (!c) return;
    var t = c.currentTime + 0.04;
    var order = down === false ? [5, 4, 3, 2, 1, 0] : [0, 1, 2, 3, 4, 5];
    var k = 0;
    order.forEach(function (si) {
      var f = frets[si];
      if (f < 0) return;
      playNote(fretFreq(si, f), t + k * 0.042 + Math.random() * 0.006, 0.42);
      k++;
    });
  }

  function tone(freq, dur) {
    var c = ac();
    if (!c) return function () {};
    var d = dur || 5;
    var t = c.currentTime + 0.04;
    var g = c.createGain();
    g.connect(master);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.3, t + 0.05);
    g.gain.setValueAtTime(0.3, t + d * 0.82);
    g.gain.exponentialRampToValueAtTime(0.0001, t + d);

    var o1 = c.createOscillator();
    o1.type = 'triangle';
    o1.frequency.value = freq;
    var o2 = c.createOscillator();
    o2.type = 'sine';
    o2.frequency.value = freq * 2;
    var g2 = c.createGain();
    g2.gain.value = 0.16;
    o1.connect(g);
    o2.connect(g2);
    g2.connect(g);
    o1.start(t);
    o2.start(t);
    o1.stop(t + d + 0.1);
    o2.stop(t + d + 0.1);

    return function stop() {
      var now = c.currentTime;
      try {
        g.gain.cancelScheduledValues(now);
        g.gain.setValueAtTime(0.3, now);
        g.gain.exponentialRampToValueAtTime(0.0001, now + 0.18);
        o1.stop(now + 0.25);
        o2.stop(now + 0.25);
      } catch (e) {}
    };
  }

  function click(when, accent, scale) {
    var c = ac();
    if (!c) return;
    var t = Math.max(when, c.currentTime + 0.002);
    var osc = c.createOscillator();
    osc.type = 'triangle';
    osc.frequency.value = accent ? 1760 : 1180;
    var g = c.createGain();
    var peak = (accent ? 0.5 : 0.26) * (scale == null ? 1 : scale);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(peak, t + 0.005);
    g.gain.exponentialRampToValueAtTime(0.0001, t + (accent ? 0.1 : 0.06));
    osc.connect(g);
    g.connect(master);
    osc.start(t);
    osc.stop(t + 0.14);
  }

  return {
    ctx: ac,
    strum: strum,
    tone: tone,
    click: click,
    fretFreq: fretFreq,
    openStrings: OPEN
  };
})();
