window.__pocketExport={"id":"bf3d79c1-e6e8-4366-9159-0bb79e15cf2f","resources":{"data/schema.json":"{\n  \"version\": 1,\n  \"entities\": {\n    \"Favorite\": {\n      \"label\": \"收藏的和弦\",\n      \"fields\": {\n        \"chordId\": { \"type\": \"string\", \"required\": true, \"label\": \"和弦 ID\" },\n        \"chordName\": { \"type\": \"string\", \"label\": \"和弦名称\" }\n      }\n    }\n  }\n}\n","pocket.json":"{\n    \"format\": \"pocket.app\",\n    \"formatVersion\": 2,\n    \"app\": {\n        \"name\": \"吉他小助手\",\n        \"description\": \"吉他练习工具箱：30 个常用和弦指法图与试听、六种调弦的标准音参考、带重音与细分的节拍器。\"\n    },\n    \"runtime\": {\n        \"entry\": \"index.html\",\n        \"sdkVersion\": 2,\n        \"allowsPageZoom\": false\n    },\n    \"data\": {\n        \"schema\": \"data/schema.json\",\n        \"version\": 1\n    },\n    \"capabilities\": {\n        \"required\": [],\n        \"optional\": []\n    }\n}"},"nativeCapabilities":[]};
if(document.currentScript&&document.currentScript.src)window.__pocketExport.root=new URL('../',document.currentScript.src).href;
window.__pocketDocument={manifest:window.__pocketExport.resources['pocket.json']?JSON.parse(window.__pocketExport.resources['pocket.json']):null,schema:JSON.parse(window.__pocketExport.resources["data/schema.json"])};

(function () {
  var isNativeIOS = !!(window.webkit && window.webkit.messageHandlers && window.webkit.messageHandlers.pocket);
  var isNativeAndroid = !!(window.__pocketBridge && typeof window.__pocketBridge.postMessage === 'function');
  if (isNativeIOS || isNativeAndroid || window.Pocket) return;

  function PocketError(code, message) {
    this.name = 'PocketError';
    this.code = code || 'unavailable';
    this.message = message || 'Capability unavailable in plain browser';
  }
  PocketError.prototype = Object.create(Error.prototype);
  PocketError.prototype.constructor = PocketError;
  window.PocketError = PocketError;

  var exportInfo = window.__pocketExport || { id: 'local', resources: {} };
  var docInfo = window.__pocketDocument || {};
  var storageKey = 'pocket-project-' + (exportInfo.id || 'local');

  if (location.protocol === 'file:' && exportInfo.resources) {
    var origFetch = window.fetch;
    window.fetch = function (input, opts) {
      try {
        var url = new URL(typeof input === 'string' || input instanceof URL ? String(input) : input.url, location.href);
        var root = exportInfo.root || new URL('.', location.href).href;
        var method = (opts && opts.method) || (input && input.method) || 'GET';
        if (method.toUpperCase() === 'GET' && url.href.indexOf(root) === 0) {
          var path = decodeURIComponent(url.pathname.slice(new URL(root).pathname.length));
          if (Object.prototype.hasOwnProperty.call(exportInfo.resources, path)) {
            return Promise.resolve(new Response(exportInfo.resources[path], {
              headers: { 'Content-Type': path.endsWith('.json') ? 'application/json' : 'text/plain; charset=utf-8' }
            }));
          }
        }
      } catch (_) {}
      return origFetch.apply(window, arguments);
    };
  }

  function uuid() {
    if (crypto && crypto.randomUUID) return crypto.randomUUID();
    return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function (c) {
      var r = Math.random() * 16 | 0;
      return (c === 'x' ? r : (r & 3 | 8)).toString(16);
    });
  }

  function loadState() {
    try {
      var raw = localStorage.getItem(storageKey);
      return raw ? JSON.parse(raw) : { generation: 0, entities: {} };
    } catch (_) {
      return { generation: 0, entities: {} };
    }
  }

  function saveState(state) {
    try { localStorage.setItem(storageKey, JSON.stringify(state)); } catch (_) {}
  }

  function dataCall(method, args) {
    return new Promise(function (resolve, reject) {
      try {
        var state = loadState();
        var ops = method === 'data.batch' ? (args.operations || []) : null;
        if (ops || method === 'data.create' || method === 'data.update' || method === 'data.remove') {
          var list = ops || [Object.assign({}, args, { type: method.slice(5) })];
          var results = list.map(function (op) {
            var rows = state.entities[op.entity] || (state.entities[op.entity] = []);
            if (op.type === 'create') {
              var now = new Date().toISOString();
              var row = Object.assign({}, op.values || {}, { id: uuid(), createdAt: now, updatedAt: now, revision: 1 });
              rows.push(row);
              return JSON.parse(JSON.stringify(row));
            }
            var idx = rows.findIndex(function (r) { return r.id === op.id; });
            if (idx < 0) throw new PocketError('invalid', 'Record not found');
            if (op.expectedRevision != null && rows[idx].revision !== op.expectedRevision) {
              throw new PocketError('conflict', 'Revision conflict');
            }
            if (op.type === 'remove') {
              var removedId = rows[idx].id;
              rows.splice(idx, 1);
              return { id: removedId, removed: true };
            }
            rows[idx] = Object.assign({}, rows[idx], op.values || {}, {
              revision: rows[idx].revision + 1,
              updatedAt: new Date().toISOString()
            });
            return JSON.parse(JSON.stringify(rows[idx]));
          });
          state.generation++;
          saveState(state);
          resolve(ops ? { items: results } : results[0]);
          return;
        }
        var rows = state.entities[args.entity] || [];
        if (method === 'data.get') {
          var found = rows.find(function (r) { return r.id === args.id; });
          if (!found) { reject(new PocketError('invalid', 'Record not found')); return; }
          resolve(JSON.parse(JSON.stringify(found)));
          return;
        }
        var where = args.where || {};
        var order = args.orderBy || {};
        var field = order.field || 'createdAt';
        var dir = order.direction || 'desc';
        var limit = args.limit || 50;
        var offset = parseInt(args.cursor || '0', 10) || 0;
        var filtered = rows.filter(function (row) {
          return Object.keys(where).every(function (k) { return JSON.stringify(row[k]) === JSON.stringify(where[k]); });
        });
        filtered.sort(function (a, b) {
          var x = a[field], y = b[field];
          var cmp = x === y ? 0 : x == null ? -1 : y == null ? 1 : x < y ? -1 : 1;
          return (dir === 'desc' ? -cmp : cmp) || String(a.id).localeCompare(String(b.id));
        });
        var slice = filtered.slice(offset, offset + limit);
        var res = { items: JSON.parse(JSON.stringify(slice)) };
        if (offset + slice.length < filtered.length) res.nextCursor = String(offset + slice.length);
        resolve(res);
      } catch (e) {
        reject(e instanceof PocketError ? e : new PocketError('unavailable', e.message));
      }
    });
  }

  var wakeLock = null;
  function invoke(method, args) {
    args = args || {};
    if (method.indexOf('data.') === 0) return dataCall(method, args);
    if (method === 'capabilities') {
      return Promise.resolve({
        platform: 'browser', sdkVersion: 2, data: true, open: true, print: true,
        share: !!(navigator.share || navigator.clipboard), keepAwake: !!navigator.wakeLock,
        camera: false, audio: false, photos: false, files: false, notify: false,
        calendar: false, reminders: false, biometrics: false, contacts: false,
        scanCode: false, scanText: false, ocr: false, vision: false, speech: false,
        translate: false, alarms: false, widgets: false, liveActivities: false,
        haptics: false, media: false, ai: false
      });
    }
    if (method === 'open') { window.open(args.url, '_blank', 'noopener'); return Promise.resolve({ opened: true }); }
    if (method === 'print') { window.print(); return Promise.resolve({ printed: true }); }
    if (method === 'share') {
      if (navigator.share) return navigator.share({ title: args.title, text: args.text, url: args.url }).then(function () { return { completed: true }; });
      var copy = [args.text, args.url].filter(Boolean).join('\n');
      if (navigator.clipboard) return navigator.clipboard.writeText(copy).then(function () { return { completed: true, copied: true }; });
    }
    if (method === 'screen.keepAwake' && navigator.wakeLock) {
      if (args.enabled === false) { var h = wakeLock; wakeLock = null; return (h ? h.release() : Promise.resolve()).then(function () { return { keepAwake: false }; }); }
      return navigator.wakeLock.request('screen').then(function (l) { wakeLock = l; return { keepAwake: true }; }, function () { return { keepAwake: false }; });
    }
    return Promise.reject(new PocketError('unavailable', 'Open this ZIP in SparkBuild to use ' + method));
  }

  window.Pocket = {
    __installed: true, sdkVersion: 2, platform: 'browser', invoke: invoke,
    capabilities: function () { return invoke('capabilities', {}); },
    open: function (url) { return invoke('open', { url: String(url || '') }); },
    print: function () { return invoke('print', {}); },
    share: function (opts) { return invoke('share', typeof opts === 'string' ? { text: opts } : (opts || {})); },
    screen: { keepAwake: function (enabled) { return invoke('screen.keepAwake', { enabled: enabled !== false }); } },
    haptics: { play: function () { return Promise.resolve({ played: false }); } },
    data: {
      create: function (entity, values) { return invoke('data.create', { entity: entity, values: values }); },
      get: function (entity, id) { return invoke('data.get', { entity: entity, id: id }); },
      query: function (entity, opts) { var a = Object.assign({}, opts || {}); a.entity = entity; return invoke('data.query', a); },
      update: function (entity, id, values, opts) { return invoke('data.update', { entity: entity, id: id, values: values, expectedRevision: opts && opts.expectedRevision }); },
      remove: function (entity, id, opts) { return invoke('data.remove', { entity: entity, id: id, expectedRevision: opts && opts.expectedRevision }); },
      batch: function (operations) { return invoke('data.batch', { operations: operations }); }
    }
  };
})();
