(function () {
  'use strict';
  function $(id) { return document.getElementById(id); }
  var app = document.querySelector('.app'), list = $('list'), inp = $('inp'), sendBtn = $('send');
  var urlEl = $('url'), urlBox = $('urlBox');
  var sheet = $('sheet'), keyEl = $('key'), modelEl = $('model'), hintEl = $('hint'), provsEl = $('provs');

  var PROV = {
    groq: { name: 'Groq', url: 'https://api.groq.com/openai/v1/chat/completions', model: 'llama-3.3-70b-versatile', hint: 'Ключ: console.groq.com/keys' },
    gemini: { name: 'Gemini', url: 'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions', model: 'gemini-2.5-flash', hint: 'Ключ: aistudio.google.com/apikey' },
    openrouter: { name: 'OpenRouter', url: 'https://openrouter.ai/api/v1/chat/completions', model: 'openrouter/free', hint: 'Ключ: openrouter.ai/keys' }
  };
  PROV.mistral = { name: 'Mistral', url: 'https://api.mistral.ai/v1/chat/completions', model: 'mistral-small-latest', hint: 'Ключ: console.mistral.ai' };
  PROV.custom = { name: 'Свой', url: '', model: '', hint: 'Любой сервис с OpenAI-совместимым API' };
  var ORDER = ['mistral', 'custom', 'groq', 'gemini', 'openrouter'];

  function load(k, d) { try { var v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch (e) { return d; } }
  function save(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }

  var cfg = load('cfg', { p: 'mistral', keys: {}, models: {} });
  cfg.urls = cfg.urls || {};
  var hist = load('hist', []);
  var busy = false, editP = cfg.p;

  /* ---------- chat ---------- */
  function addMsg(role, text, cls) {
    var d = document.createElement('div');
    d.className = 'msg ' + role + (cls ? ' ' + cls : '');
    d.textContent = text; list.appendChild(d); toBottom(); return d;
  }
  function toBottom() { list.scrollTop = list.scrollHeight; }
  function sync() { app.className = 'app' + (list.querySelectorAll('.msg').length ? ' has' : ''); }
  function typing() {
    var d = document.createElement('div'); d.className = 'msg a typing'; d.innerHTML = '<i></i><i></i><i></i>';
    list.appendChild(d); toBottom(); return d;
  }

  /* network: native bridge (no CORS), fetch fallback for browser tests */
  var pending = {}, nid = 0;
  window.__netResp = function (r) { var f = pending[r.id]; if (f) { delete pending[r.id]; f(r.status, r.body); } };
  function post(url, key, payload, cb) {
    if (window.webkit && window.webkit.messageHandlers && window.webkit.messageHandlers.net) {
      var id = ++nid; pending[id] = cb;
      window.webkit.messageHandlers.net.postMessage({ id: id, url: url, key: key, payload: payload });
    } else {
      fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + key }, body: payload })
        .then(function (r) { return r.text().then(function (t) { cb(r.status, t); }); })
        .catch(function (e) { cb(0, String(e)); });
    }
  }

  function send() {
    var text = inp.value.replace(/^\s+|\s+$/g, '');
    if (!text || busy) return;
    var p = PROV[cfg.p], key = cfg.keys[cfg.p];
    var url = cfg.p === 'custom' ? (cfg.urls.custom || '') : p.url;
    if (!key || !url) { openSheet(); return; }
    inp.value = ''; grow();
    addMsg('u', text); hist.push({ role: 'user', content: text }); sync();
    sendBtn.className = 'send fly off'; busy = true;
    var t = typing();
    var msgs = [{ role: 'system', content: 'Отвечай на языке пользователя, понятно и по делу.' }].concat(hist.slice(-20));
    post(url, key, JSON.stringify({ model: cfg.models[cfg.p] || p.model, messages: msgs, temperature: 0.7 }), function (status, body) {
      list.removeChild(t); busy = false; sendBtn.className = 'send';
      var out = null, err = null;
      try {
        var j = JSON.parse(body);
        if (j.choices && j.choices[0] && j.choices[0].message) out = j.choices[0].message.content;
        else err = (j.error && (j.error.message || j.error)) || body;
      } catch (e) { err = body; }
      if (out !== null) { hist.push({ role: 'assistant', content: out }); save('hist', hist.slice(-60)); addMsg('a', out); }
      else {
        var hint = status === 401 || status === 403 ? ' Проверьте ключ в настройках.' : status === 429 ? ' Лимит запросов, подождите немного.' : '';
        addMsg('a', 'Ошибка ' + status + ': ' + String(err).slice(0, 220) + hint, 'err'); hist.pop(); save('hist', hist.slice(-60));
      }
    });
    save('hist', hist.slice(-60));
  }

  function grow() { inp.style.height = 'auto'; inp.style.height = Math.min(inp.scrollHeight, 130) + 'px'; setTimeout(toBottom, 0); }
  inp.addEventListener('input', grow, false);
  inp.addEventListener('focus', function () { setTimeout(toBottom, 350); }, false);
  sendBtn.addEventListener('click', send, false);
  $('newBtn').addEventListener('click', function () {
    hist = []; save('hist', hist);
    var m = list.querySelectorAll('.msg');
    for (var i = 0; i < m.length; i++) { m[i].style.transition = 'transform .35s,opacity .35s'; m[i].style.transform = 'scale(.3)'; m[i].style.opacity = 0; }
    setTimeout(function () { for (var j = list.children.length - 1; j >= 0; j--) if (list.children[j].className.indexOf('msg') > -1) list.removeChild(list.children[j]); sync(); }, 360);
  }, false);

  /* ---------- settings sheet ---------- */
  function fillSheet() {
    var h = '';
    for (var i = 0; i < ORDER.length; i++) h += '<button class="pv' + (ORDER[i] === editP ? ' on' : '') + '" data-p="' + ORDER[i] + '">' + PROV[ORDER[i]].name + '</button>';
    provsEl.innerHTML = h;
    urlBox.style.display = editP === 'custom' ? 'block' : 'none'; urlEl.value = cfg.urls[editP] || '';
    keyEl.value = cfg.keys[editP] || ''; modelEl.value = cfg.models[editP] || PROV[editP].model; hintEl.textContent = PROV[editP].hint;
  }
  function openSheet() { editP = cfg.p; fillSheet(); sheet.className = 'sheet open'; }
  function closeSheet() { sheet.className = 'sheet'; inp.blur(); keyEl.blur(); modelEl.blur(); }
  $('setBtn').addEventListener('click', openSheet, false);
  $('shade').addEventListener('click', closeSheet, false);
  provsEl.addEventListener('click', function (e) {
    var p = e.target.getAttribute && e.target.getAttribute('data-p'); if (!p) return;
    cfg.keys[editP] = keyEl.value.replace(/\s/g, ''); cfg.models[editP] = modelEl.value.replace(/\s/g, ''); cfg.urls[editP] = urlEl.value.replace(/\s/g, '');
    editP = p; fillSheet();
  }, false);
  $('save').addEventListener('click', function () {
    cfg.keys[editP] = keyEl.value.replace(/\s/g, ''); cfg.models[editP] = modelEl.value.replace(/\s/g, '') || PROV[editP].model; cfg.urls[editP] = urlEl.value.replace(/\s/g, '');
    cfg.p = editP; save('cfg', cfg); closeSheet();
  }, false);

  /* ---------- start ---------- */
  for (var i = 0; i < hist.length; i++) addMsg(hist[i].role === 'user' ? 'u' : 'a', hist[i].content);
  sync();
  if (!cfg.keys[cfg.p] || (cfg.p === 'custom' && !cfg.urls.custom)) setTimeout(openSheet, 900);
})();
