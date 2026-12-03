(function () {
  'use strict';

  var LS_KEY = 'counter.state.v1';
  var state = { value: 0, step: 1 };
  var items = [];
  var saving = false;
  var toastTimer = null;
  var dataSupported = !!(window.Pocket && window.Pocket.data);

  var valueEl = document.getElementById('value');
  var stepPill = document.getElementById('stepPill');
  var stepsEl = document.getElementById('steps');
  var listEl = document.getElementById('list');
  var emptyEl = document.getElementById('empty');
  var countEl = document.getElementById('count');
  var toastEl = document.getElementById('toast');
  var incBtn = document.getElementById('inc');
  var decBtn = document.getElementById('dec');
  var resetBtn = document.getElementById('reset');
  var saveBtn = document.getElementById('save');

  /* ---------------- helpers ---------------- */

  function pad2(n) {
    return n < 10 ? '0' + n : '' + n;
  }

  function fmt(n) {
    try {
      return Number(n).toLocaleString('zh-CN');
    } catch (e) {
      return String(n);
    }
  }

  function haptic(kind) {
    try {
      if (window.Pocket && window.Pocket.haptics) {
        var p = window.Pocket.haptics.play(kind);
        if (p && typeof p.catch === 'function') p.catch(function () {});
      }
    } catch (e) { /* ignore */ }
  }

  function toast(msg) {
    toastEl.textContent = msg;
    toastEl.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () {
      toastEl.classList.remove('show');
    }, 1800);
  }

  function persist() {
    try {
      localStorage.setItem(LS_KEY, JSON.stringify(state));
    } catch (e) { /* ignore */ }
  }

  function loadState() {
    try {
      var raw = localStorage.getItem(LS_KEY);
      if (!raw) return;
      var parsed = JSON.parse(raw);
      if (parsed && typeof parsed.value === 'number' && isFinite(parsed.value)) {
        state.value = Math.round(parsed.value);
      }
      if (parsed && typeof parsed.step === 'number' && parsed.step > 0) {
        state.step = Math.round(parsed.step);
      }
    } catch (e) { /* ignore */ }
  }

  /* ---------------- rendering ---------------- */

  function fitValue() {
    var text = valueEl.textContent || '0';
    var w = Math.min(window.innerWidth || 360, 560) - 40;
    var len = Math.max(text.length, 1);
    var size = Math.min(132, w * 0.44);
    var byWidth = w / (len * 0.58);
    if (byWidth < size) size = byWidth;
    size = Math.max(size, 34);
    valueEl.style.fontSize = size.toFixed(1) + 'px';
  }

  function render(animate) {
    valueEl.textContent = fmt(state.value);
    valueEl.classList.toggle('neg', state.value < 0);
    stepPill.textContent = String(state.step);

    var chips = stepsEl.querySelectorAll('.chip');
    for (var i = 0; i < chips.length; i++) {
      chips[i].classList.toggle('is-on', Number(chips[i].getAttribute('data-step')) === state.step);
    }

    fitValue();

    if (animate) {
      valueEl.classList.remove('bump');
      void valueEl.offsetWidth;
      valueEl.classList.add('bump');
    }

    persist();
  }

  function when(iso) {
    var d = new Date(iso);
    if (isNaN(d.getTime())) return '';
    var now = new Date();
    var hm = pad2(d.getHours()) + ':' + pad2(d.getMinutes());
    if (d.toDateString() === now.toDateString()) return hm;
    return d.getMonth() + 1 + '月' + d.getDate() + '日 ' + hm;
  }

  function renderHistory() {
    countEl.textContent = String(items.length);
    emptyEl.style.display = items.length ? 'none' : 'block';

    while (listEl.firstChild) listEl.removeChild(listEl.firstChild);

    items.forEach(function (item) {
      var li = document.createElement('li');
      li.className = 'row';

      var main = document.createElement('button');
      main.className = 'row-main';
      main.type = 'button';
      main.setAttribute('aria-label', '恢复为 ' + fmt(item.value));

      var val = document.createElement('span');
      val.className = 'row-val' + (item.value < 0 ? ' neg' : '');
      val.textContent = fmt(item.value);

      var time = document.createElement('span');
      time.className = 'row-time';
      time.textContent = when(item.createdAt);

      main.appendChild(val);
      main.appendChild(time);
      main.addEventListener('click', function () { restore(item); });

      var del = document.createElement('button');
      del.className = 'row-del';
      del.type = 'button';
      del.setAttribute('aria-label', '删除这条快照');
      var img = document.createElement('img');
      img.src = 'assets/lucide/trash-2.svg';
      img.alt = '';
      del.appendChild(img);
      del.addEventListener('click', function (ev) {
        ev.stopPropagation();
        removeItem(item);
      });

      li.appendChild(main);
      li.appendChild(del);
      listEl.appendChild(li);
    });
  }

  /* ---------------- actions ---------------- */

  function step(dir, silent) {
    state.value += dir * state.step;
    render(true);
    if (!silent) haptic('light');
  }

  function restore(item) {
    state.value = Math.round(Number(item.value) || 0);
    render(true);
    haptic('medium');
    toast('已恢复为 ' + fmt(state.value));
  }

  function setStep(next) {
    state.step = next;
    render(false);
    haptic('selection');
  }

  function reset() {
    if (state.value === 0) {
      haptic('light');
      toast('已经是 0 了');
      return;
    }
    state.value = 0;
    render(true);
    haptic('medium');
    toast('已归零');
  }

  async function saveSnapshot() {
    if (saving) return;
    if (!dataSupported) {
      toast('当前环境不支持保存');
      return;
    }
    saving = true;
    saveBtn.disabled = true;
    try {
      var rec = await window.Pocket.data.create('Snapshot', {
        value: state.value,
        step: state.step
      });
      items.unshift(rec);
      if (items.length > 40) items = items.slice(0, 40);
      renderHistory();
      haptic('success');
      toast('已保存 ' + fmt(state.value));
    } catch (err) {
      var code = err && err.code;
      haptic('error');
      if (code === 'quotaExceeded') toast('存储空间不足，请删除旧快照');
      else if (code === 'invalidPayload') toast('数值无效，无法保存');
      else toast('保存失败，请稍后再试');
    } finally {
      saving = false;
      saveBtn.disabled = false;
    }
  }

  async function removeItem(item) {
    try {
      await window.Pocket.data.remove('Snapshot', item.id, {
        expectedRevision: item.revision
      });
      items = items.filter(function (x) { return x.id !== item.id; });
      renderHistory();
      haptic('light');
      toast('已删除');
    } catch (err) {
      toast('删除失败，请重试');
      haptic('error');
    }
  }

  async function loadHistory() {
    if (!dataSupported) {
      emptyEl.textContent = '当前环境无法保存快照，但计数器仍可正常使用。';
      return;
    }
    try {
      var res = await window.Pocket.data.query('Snapshot', {
        orderBy: { field: 'createdAt', direction: 'desc' },
        limit: 40
      });
      items = (res && res.items) || [];
      renderHistory();
    } catch (err) {
      emptyEl.textContent = '历史快照加载失败，可重新打开应用再试。';
    }
  }

  /* ---------------- input wiring ---------------- */

  function bindRepeat(btn, fn) {
    var delayTimer = null;
    var repeatTimer = null;

    function stop() {
      clearTimeout(delayTimer);
      clearInterval(repeatTimer);
      delayTimer = null;
      repeatTimer = null;
    }

    btn.addEventListener('pointerdown', function (ev) {
      if (ev.button !== undefined && ev.button > 0) return;
      ev.preventDefault();
      fn(false);
      stop();
      delayTimer = setTimeout(function () {
        repeatTimer = setInterval(function () { fn(true); }, 85);
      }, 420);
    });

    btn.addEventListener('pointerup', stop);
    btn.addEventListener('pointercancel', stop);
    btn.addEventListener('pointerleave', stop);
    btn.addEventListener('contextmenu', function (ev) { ev.preventDefault(); });

    // 键盘操作（空格 / 回车）时指针事件不触发
    btn.addEventListener('click', function (ev) {
      if (ev.detail === 0) fn(false);
    });
  }

  bindRepeat(incBtn, function (silent) { step(1, silent); });
  bindRepeat(decBtn, function (silent) { step(-1, silent); });

  stepsEl.addEventListener('click', function (ev) {
    var chip = ev.target.closest ? ev.target.closest('.chip') : null;
    if (!chip) return;
    var next = Number(chip.getAttribute('data-step'));
    if (!next || next === state.step) return;
    setStep(next);
  });

  resetBtn.addEventListener('click', reset);
  saveBtn.addEventListener('click', saveSnapshot);

  window.addEventListener('resize', fitValue);

  /* ---------------- boot ---------------- */

  loadState();
  render(false);
  loadHistory();
})();
