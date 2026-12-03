/* 和弦数据 + 指法图渲染（标准调弦 EADGBE，frets 顺序：6弦 → 1弦，-1 = 不弹，0 = 空弦） */
window.CHORDS = [
  /* ---------- 基础三和弦 ---------- */
  { id: 'C', name: 'C', cat: 'basic', frets: [-1, 3, 2, 0, 1, 0], tip: '食指按 2 弦 1 品，中指按 4 弦 2 品，无名指按 5 弦 3 品，6 弦不弹。' },
  { id: 'G', name: 'G', cat: 'basic', frets: [3, 2, 0, 0, 0, 3], tip: '中指 5 弦 2 品，无名指 6 弦 3 品，小指 1 弦 3 品，其余空弦。' },
  { id: 'D', name: 'D', cat: 'basic', frets: [-1, -1, 0, 2, 3, 2], tip: '食指 3 弦 2 品，无名指 2 弦 3 品，中指 1 弦 2 品，5、6 弦不弹。' },
  { id: 'A', name: 'A', cat: 'basic', frets: [-1, 0, 2, 2, 2, 0], tip: '食指 4 弦 2 品，中指 3 弦 2 品，无名指 2 弦 2 品，6 弦不弹。' },
  { id: 'E', name: 'E', cat: 'basic', frets: [0, 2, 2, 1, 0, 0], tip: '中指 5 弦 2 品，无名指 4 弦 2 品，食指 3 弦 1 品，六根弦全弹。' },
  { id: 'F', name: 'F', cat: 'basic', frets: [1, 3, 3, 2, 1, 1], baseFret: 1, barre: { fret: 1, from: 0, to: 5 }, tip: '大横按：食指横压 1 品全部六弦，无名指 4/5 弦 3 品，中指 3 弦 2 品。' },
  { id: 'Am', name: 'Am', cat: 'basic', frets: [-1, 0, 2, 2, 1, 0], tip: '中指 4 弦 2 品，无名指 3 弦 2 品，食指 2 弦 1 品，6 弦不弹。' },
  { id: 'Em', name: 'Em', cat: 'basic', frets: [0, 2, 2, 0, 0, 0], tip: '中指 5 弦 2 品，无名指 4 弦 2 品，最容易上手的和弦。' },
  { id: 'Dm', name: 'Dm', cat: 'basic', frets: [-1, -1, 0, 2, 3, 1], tip: '食指 1 弦 1 品，中指 3 弦 2 品，无名指 2 弦 3 品。' },
  { id: 'Bm', name: 'Bm', cat: 'basic', frets: [-1, 2, 4, 4, 3, 2], baseFret: 2, barre: { fret: 2, from: 1, to: 5 }, tip: '食指横按 2 品（5 弦到 1 弦），无名指 4 弦 4 品，中指 2 弦 3 品，小指 3 弦 4 品。' },
  { id: 'B', name: 'B', cat: 'basic', frets: [-1, 2, 4, 4, 4, 2], baseFret: 2, barre: { fret: 2, from: 1, to: 5 }, tip: 'A 型横按在 2 品：食指横压 5 弦到 1 弦，三根手指按 4 品。' },
  { id: 'F#m', name: 'F#m', cat: 'basic', frets: [2, 4, 4, 2, 2, 2], baseFret: 2, barre: { fret: 2, from: 0, to: 5 }, tip: 'E 型横按在 2 品：食指横压六弦，中指 5 弦 4 品，无名指 4 弦 4 品。' },

  /* ---------- 七和弦 ---------- */
  { id: 'C7', name: 'C7', cat: 'seven', frets: [-1, 3, 2, 3, 1, 0], tip: '食指 2 弦 1 品，中指 4 弦 2 品，无名指 5 弦 3 品，小指 3 弦 3 品。' },
  { id: 'G7', name: 'G7', cat: 'seven', frets: [3, 2, 0, 0, 0, 1], tip: '中指 5 弦 2 品，无名指 6 弦 3 品，食指 1 弦 1 品。' },
  { id: 'D7', name: 'D7', cat: 'seven', frets: [-1, -1, 0, 2, 1, 2], tip: '食指 2 弦 1 品，中指 3 弦 2 品，无名指 1 弦 2 品。' },
  { id: 'A7', name: 'A7', cat: 'seven', frets: [-1, 0, 2, 0, 2, 0], tip: '食指 4 弦 2 品，无名指 2 弦 2 品，其余空弦。' },
  { id: 'E7', name: 'E7', cat: 'seven', frets: [0, 2, 0, 1, 0, 0], tip: '中指 5 弦 2 品，食指 3 弦 1 品，六弦全弹。' },
  { id: 'B7', name: 'B7', cat: 'seven', frets: [-1, 2, 1, 2, 0, 2], tip: '食指 4 弦 1 品，中指 5 弦 2 品，无名指 3 弦 2 品，小指 1 弦 2 品。' },
  { id: 'Am7', name: 'Am7', cat: 'seven', frets: [-1, 0, 2, 0, 1, 0], tip: '中指 4 弦 2 品，食指 2 弦 1 品，6 弦不弹。' },
  { id: 'Em7', name: 'Em7', cat: 'seven', frets: [0, 2, 0, 0, 0, 0], tip: '中指 5 弦 2 品，其余全部空弦。' },
  { id: 'Dm7', name: 'Dm7', cat: 'seven', frets: [-1, -1, 0, 2, 1, 1], tip: '食指横压 2、1 弦 1 品，中指 3 弦 2 品。' },

  /* ---------- 大七 / 小七扩展 ---------- */
  { id: 'Cmaj7', name: 'Cmaj7', cat: 'ext', frets: [-1, 3, 2, 0, 0, 0], tip: '无名指 5 弦 3 品，中指 4 弦 2 品，1-3 弦空弦。' },
  { id: 'Fmaj7', name: 'Fmaj7', cat: 'ext', frets: [-1, -1, 3, 2, 1, 0], tip: '食指 2 弦 1 品，中指 3 弦 2 品，无名指 4 弦 3 品。' },
  { id: 'Gmaj7', name: 'Gmaj7', cat: 'ext', frets: [3, 2, 0, 0, 0, 2], tip: '中指 5 弦 2 品，无名指 6 弦 3 品，食指 1 弦 2 品。' },
  { id: 'Amaj7', name: 'Amaj7', cat: 'ext', frets: [-1, 0, 2, 1, 2, 0], tip: '食指 3 弦 1 品，中指 4 弦 2 品，无名指 2 弦 2 品。' },
  { id: 'Dmaj7', name: 'Dmaj7', cat: 'ext', frets: [-1, -1, 0, 2, 2, 2], tip: '食指横按 4、3、2 弦 2 品，1 弦空弦，5、6 弦不弹。' },
  { id: 'Emaj7', name: 'Emaj7', cat: 'ext', frets: [0, 2, 1, 1, 0, 0], tip: '中指 5 弦 2 品，食指横压 3、4 弦 1 品。' },

  /* ---------- 挂留 / 加音 ---------- */
  { id: 'Asus2', name: 'Asus2', cat: 'sus', frets: [-1, 0, 2, 2, 0, 0], tip: '食指 4 弦 2 品，中指 3 弦 2 品。' },
  { id: 'Asus4', name: 'Asus4', cat: 'sus', frets: [-1, 0, 2, 2, 3, 0], tip: '中指 4 弦 2 品，无名指 3 弦 2 品，小指 2 弦 3 品。' },
  { id: 'Dsus4', name: 'Dsus4', cat: 'sus', frets: [-1, -1, 0, 2, 3, 3], tip: '中指 3 弦 2 品，无名指 2 弦 3 品，小指 1 弦 3 品。' },
  { id: 'Esus4', name: 'Esus4', cat: 'sus', frets: [0, 2, 2, 2, 0, 0], tip: '中指、无名指、小指分别按 5、4、3 弦 2 品。' },
  { id: 'Cadd9', name: 'Cadd9', cat: 'sus', frets: [-1, 3, 2, 0, 3, 0], tip: '无名指 5 弦 3 品，中指 4 弦 2 品，小指 2 弦 3 品。' }
];

window.CHORD_CATS = [
  { id: 'all', label: '全部' },
  { id: 'basic', label: '基础' },
  { id: 'seven', label: '七和弦' },
  { id: 'ext', label: '大七 / 小七' },
  { id: 'sus', label: '挂留 / 加音' },
  { id: 'fav', label: '★ 收藏' }
];

window.chordById = function (id) {
  for (var i = 0; i < window.CHORDS.length; i++) {
    if (window.CHORDS[i].id === id) return window.CHORDS[i];
  }
  return null;
};

window.chordSVG = function (chord) {
  var base = chord.baseFret || 1;
  var PADL = 18, PADR = 10, TOP = 28, FH = 21, SG = 15;
  var W = PADL + 5 * SG + PADR;
  var H = TOP + 5 * FH + 12;
  function x(i) { return PADL + i * SG; }
  function y(f) { return TOP + (f - base + 0.5) * FH; }

  var s = '<svg class="chord-svg" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="' + chord.name + ' 指法图">';

  if (base === 1) {
    s += '<rect class="cd-nut" x="' + (x(0) - 1.5) + '" y="' + (TOP - 2) + '" width="' + (5 * SG + 3) + '" height="4" rx="2"/>';
  } else {
    s += '<line class="cd-line" x1="' + x(0) + '" y1="' + TOP + '" x2="' + x(5) + '" y2="' + TOP + '"/>';
    s += '<text class="cd-fretnum" x="' + (PADL - 7) + '" y="' + (TOP + FH * 0.72) + '" text-anchor="end">' + base + 'fr</text>';
  }

  for (var k = 1; k <= 5; k++) {
    s += '<line class="cd-line" x1="' + x(0) + '" y1="' + (TOP + k * FH) + '" x2="' + x(5) + '" y2="' + (TOP + k * FH) + '"/>';
  }
  for (var i = 0; i < 6; i++) {
    s += '<line class="cd-line" x1="' + x(i) + '" y1="' + TOP + '" x2="' + x(i) + '" y2="' + (TOP + 5 * FH) + '"/>';
  }

  chord.frets.forEach(function (f, i) {
    if (f === -1) {
      s += '<text class="cd-mark" x="' + x(i) + '" y="' + (TOP - 10) + '" text-anchor="middle">×</text>';
    } else if (f === 0) {
      s += '<circle class="cd-open" cx="' + x(i) + '" cy="' + (TOP - 14) + '" r="3.4" fill="none"/>';
    }
  });

  if (chord.barre) {
    var bx = x(chord.barre.from) - 5.6;
    var bw = (chord.barre.to - chord.barre.from) * SG + 11.2;
    s += '<rect class="cd-barre" x="' + bx + '" y="' + (y(chord.barre.fret) - 5.6) + '" width="' + bw + '" height="11.2" rx="5.6"/>';
  }

  chord.frets.forEach(function (f, i) {
    if (f > 0) {
      s += '<circle class="cd-dot" cx="' + x(i) + '" cy="' + y(f) + '" r="5.4"/>';
    }
  });

  s += '</svg>';
  return s;
};
