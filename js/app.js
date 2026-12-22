(function () {
  'use strict';
  function $(id) { return document.getElementById(id); }
  var app = document.querySelector('.app'), list = $('list'), inp = $('inp'), sendBtn = $('send');
  var urlEl = $('url'), urlBox = $('urlBox');
  var sheet = $('sheet'), keyEl = $('key'), modelEl = $('model'), hintEl = $('hint'), provsEl = $('provs');
  var side = $('side'), chl = $('chl'), pendEl = $('pend'), noteEl = $('note'), fileEl = $('file');

  var PROV = {
    groq: { name: 'Groq', url: 'https://api.groq.com/openai/v1/chat/completions', model: 'llama-3.3-70b-versatile', hint: 'Ключ: console.groq.com/keys', vis: 'Фото: нужна модель с поддержкой зрения, у модели по умолчанию её нет.' },
    gemini: { name: 'Gemini', url: 'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions', model: 'gemini-2.5-flash', hint: 'Ключ: aistudio.google.com/apikey', vis: 'Фото: поддерживаются.' },
    openrouter: { name: 'OpenRouter', url: 'https://openrouter.ai/api/v1/chat/completions', model: 'openrouter/free', hint: 'Ключ: openrouter.ai/keys', vis: 'Фото: зависит от выбранной модели.' }
  };
  PROV.mistral = { name: 'Mistral', url: 'https://api.mistral.ai/v1/chat/completions', model: 'mistral-small-latest', hint: 'Ключ: console.mistral.ai', vis: 'Фото: поддерживаются.' };
  PROV.custom = { name: 'Свой', url: '', model: '', hint: 'Любой сервис с OpenAI-совместимым API', vis: 'Фото: зависит от сервиса.' };
  var ORDER = ['mistral', 'custom', 'groq', 'gemini', 'openrouter'];

  var TEXT_EXT = ['txt', 'md', 'markdown', 'json', 'csv', 'tsv', 'log', 'xml', 'html', 'htm', 'css', 'js', 'ts', 'jsx', 'py', 'java', 'c', 'h', 'cpp', 'cs', 'go', 'rs', 'rb', 'php', 'sh', 'sql', 'yml', 'yaml', 'ini', 'conf', 'swift', 'kt'];
  var MAX_ATT = 4, MAX_TEXT = 40000, MAX_CHATS = 60, MAX_MSGS = 200;

  function load(k, d) { try { var v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch (e) { return d; } }
  function save(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { return false; } }
  function uid() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 6); }
  function esc(s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
  function trim(s) { return s.replace(/^\s+|\s+$/g, ''); }

  var cfg = load('cfg', { p: 'mistral', keys: {}, models: {} });
  cfg.urls = cfg.urls || {};

  /* ---------- память чатов ---------- */
  var chats = load('chats', null);
  if (!chats) {
    chats = [];
    var old = load('hist', []);   /* перенос единственного чата из старой версии */
    if (old.length) {
      var om = [];
      for (var oi = 0; oi < old.length; oi++) om.push({ role: old[oi].role, content: old[oi].content });
      chats.push({ id: uid(), title: titleFrom(old[0].content, ''), ts: Date.now(), msgs: om });
    }
  }
  var chat = null, curId = load('cur', null);
  for (var ci = 0; ci < chats.length; ci++) if (chats[ci].id === curId) chat = chats[ci];

  var run = 0, cancel = null, busy = false, editP = cfg.p, pend = [], inflight = 0, armed = null, renaming = null, noteT = 0;

  function titleFrom(text, fallback) {
    var t = trim(String(text || '').replace(/\s+/g, ' '));
    if (!t) t = fallback || 'Фото';
    return t.length > 40 ? t.slice(0, 40) + '…' : t;
  }
  function pruneImg() {            /* при нехватке места убираем самые старые фото */
    for (var c = chats.length - 1; c >= 0; c--) {
      var ms = chats[c].msgs;
      for (var m = 0; m < ms.length; m++) {
        if (ms[m].imgs && ms[m].imgs.length) { ms[m].gone = (ms[m].gone || 0) + ms[m].imgs.length; delete ms[m].imgs; return true; }
      }
    }
    return false;
  }
  function persist() {
    if (chats.length > MAX_CHATS) chats.length = MAX_CHATS;
    var ok = save('chats', chats), guard = 0;
    while (!ok && guard++ < 500) { if (!pruneImg()) break; ok = save('chats', chats); }
    save('cur', chat ? chat.id : null);
  }
  function touch(c) {
    c.ts = Date.now();
    var i = chats.indexOf(c); if (i > 0) { chats.splice(i, 1); chats.unshift(c); }
  }

  /* ---------- сообщения ---------- */
  function addMsg(role, text, cls, ex) {
    var d = document.createElement('div');
    d.className = 'msg ' + role + (cls ? ' ' + cls : '');
    ex = ex || {};
    var n = (ex.imgs ? ex.imgs.length : 0) + (ex.files ? ex.files.length : 0) + (ex.gone || 0), i;
    if (n) {
      var w = document.createElement('div'); w.className = 'atts';
      for (i = 0; ex.imgs && i < ex.imgs.length; i++) {
        var im = document.createElement('img'); im.className = 'pic'; im.onload = toBottom; im.src = ex.imgs[i]; w.appendChild(im);
      }
      for (i = 0; ex.files && i < ex.files.length; i++) {
        var f = document.createElement('span'); f.className = 'fc'; f.textContent = ex.files[i].name; w.appendChild(f);
      }
      if (ex.gone) { var g = document.createElement('span'); g.className = 'fc'; g.textContent = ex.gone > 1 ? 'Фото удалены из памяти' : 'Фото удалено из памяти'; w.appendChild(g); }
      d.appendChild(w);
    }
    if (text) { var t = document.createElement('div'); if (role === 'a' && !cls) t.innerHTML = md(text); else t.textContent = text; d.appendChild(t); }
    if (role === 'a' && !cls) { d.raw = text; d.insertAdjacentHTML('beforeend', '<div class="tools">' + button('cp', 'Копировать') + button('tts', 'Озвучить') + '</div>'); }
    list.appendChild(d); toBottom(); return d;
  }
  function toBottom() { list.scrollTop = list.scrollHeight; }
  function sync() { app.className = 'app' + (list.querySelectorAll('.msg').length ? ' has' : ''); }
  function typing() {
    var d = document.createElement('div'); d.className = 'msg a typing'; d.innerHTML = '<i></i><i></i><i></i>';
    list.appendChild(d); toBottom(); return d;
  }
  function clearMsgs() {
    for (var j = list.children.length - 1; j >= 0; j--) if ((' ' + list.children[j].className + ' ').indexOf(' msg ') > -1) list.removeChild(list.children[j]);
  }
  function showChat() {
    clearMsgs();
    if (chat) for (var i = 0; i < chat.msgs.length; i++) {
      var m = chat.msgs[i];
      addMsg(m.role === 'user' ? 'u' : 'a', m.content, '', { imgs: m.imgs, files: m.files, gone: m.gone });
    }
    markLast(); sync();
  }
  function note(t) {
    noteEl.textContent = t; noteEl.className = 'note on';
    clearTimeout(noteT); noteT = setTimeout(function () { noteEl.className = 'note'; }, 4000);
  }

  /* ---------- сеть: нативный мост (без CORS), fetch для проверки в браузере ---------- */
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

  function apiMessages(target) {
    var sl = target.msgs.slice(-20), out = [{ role: 'system', content: 'Отвечай на языке пользователя, понятно и по делу.' + (cfg.persona ? '\n' + cfg.persona : '') }];
    for (var i = 0; i < sl.length; i++) {
      var m = sl[i];
      if (m.role !== 'user') { out.push({ role: 'assistant', content: m.content }); continue; }
      var txt = m.content || '', k;
      for (k = 0; m.files && k < m.files.length; k++) txt += '\n\n[Файл: ' + m.files[k].name + ']\n' + m.files[k].text;
      if (m.gone) txt += '\n\n[К сообщению были приложены фото, они больше недоступны]';
      if (m.imgs && m.imgs.length && i >= sl.length - 6) {
        var parts = [{ type: 'text', text: trim(txt) || 'Опиши изображение.' }];
        for (k = 0; k < m.imgs.length; k++) parts.push({ type: 'image_url', image_url: { url: m.imgs[k] } });
        out.push({ role: 'user', content: parts });
      } else {
        if (m.imgs && m.imgs.length) txt += '\n\n[Ранее было приложено фото]';
        out.push({ role: 'user', content: trim(txt) });
      }
    }
    return out;
  }

  function send() {
    var text = trim(inp.value);
    if ((!text && !pend.length) || busy || inflight) return;
    if (!ready()) return;
    var kept = pend;
    var imgs = [], files = [], i;
    for (i = 0; i < pend.length; i++) { if (pend[i].t === 'img') imgs.push(pend[i].data); else files.push({ name: pend[i].name, text: pend[i].text }); }
    if (!chat) {
      chat = { id: uid(), title: titleFrom(text, files.length ? files[0].name : 'Фото'), ts: Date.now(), msgs: [] };
      chats.unshift(chat);
    }
    var target = chat, um = { role: 'user', content: text };
    if (imgs.length) um.imgs = imgs;
    if (files.length) um.files = files;
    target.msgs.push(um); touch(target);
    inp.value = ''; grow(); pend = []; renderPend();
    addMsg('u', text, '', { imgs: imgs, files: files }); sync(); persist();
    request(target, function (stopped) {
      target.msgs.pop();
      if (!target.msgs.length) { var ix = chats.indexOf(target); if (ix > -1) chats.splice(ix, 1); if (chat === target) chat = null; }
      persist();
      if (stopped) { showChat(); inp.value = text; pend = kept; renderPend(); grow(); }
    });
  }
  function ready() {
    var url = cfg.p === 'custom' ? cfg.urls.custom : PROV[cfg.p].url;
    if (cfg.keys[cfg.p] && url) return url;
    openSheet(); return null;
  }
  function done() { busy = false; cancel = null; sendBtn.className = 'send'; }
  function request(target, undo) {
    var t = typing(), my = ++run, um = target.msgs[target.msgs.length - 1];
    function drop() { if (t.parentNode) t.parentNode.removeChild(t); done(); }
    busy = true; sendBtn.className = 'send stop';
    cancel = function () { run++; drop(); undo(true); sync(); };
    post(ready(), cfg.keys[cfg.p], JSON.stringify({ model: cfg.models[cfg.p] || PROV[cfg.p].model, messages: apiMessages(target), temperature: 0.7 }), function (status, body) {
      if (my !== run) return;
      drop();
      var out = null, err = body;
      try {
        var j = JSON.parse(body);
        if (j.choices && j.choices[0] && j.choices[0].message) out = j.choices[0].message.content;
        else err = (j.error && (j.error.message || j.error)) || body;
      } catch (e) {}
      if (out !== null) {
        target.msgs.push({ role: 'assistant', content: out });
        if (target.msgs.length > MAX_MSGS) target.msgs.splice(0, target.msgs.length - MAX_MSGS);
        touch(target); persist();
        if (chat === target) { addMsg('a', out); markLast(); }
      } else {
        var hint = status === 401 || status === 403 ? ' Проверьте ключ в настройках.' : status === 429 ? ' Лимит запросов, подождите немного.' : '';
        if ((status === 400 || status === 422) && um.imgs) hint += ' Возможно, модель не принимает фото.';
        undo(false);
        if (chat === target || !chat) addMsg('a', 'Ошибка ' + status + ': ' + String(err).slice(0, 220) + hint, 'err');
      }
      sync();
    });
  }
  function regen() {
    var target = chat;
    if (busy || !target || !target.msgs.length || !ready()) return;
    var old = target.msgs.pop(); showChat();
    request(target, function () { target.msgs.push(old); persist(); if (chat === target) showChat(); });
  }
  function button(a, label) { return '<button class="tb" data-a="' + a + '">' + label + '</button>'; }
  function markLast() {
    var r = list.querySelector('[data-a=rg]'); if (r) r.parentNode.removeChild(r);
    var all = list.querySelectorAll('.tools');
    if (all.length && chat && chat.msgs.length && chat.msgs[chat.msgs.length - 1].role === 'assistant') all[all.length - 1].insertAdjacentHTML('beforeend', button('rg', 'Заново'));
  }
  function md(s) {
    var parts = String(s).split('```'), h = '';
    for (var i = 0; i < parts.length; i++) {
      if (i % 2) h += '<pre>' + esc(parts[i].replace(/^[\w+#-]*\n/, '').replace(/\n$/, '')) + '</pre>';
      else h += esc(parts[i].replace(/^\n+|\n+$/g, ''))
        .replace(/`([^`\n]+)`/g, '<code>$1</code>')
        .replace(/\*\*([^\n]+?)\*\*/g, '<b>$1</b>')
        .replace(/^#{1,6} +(.*)$/gm, '<b>$1</b>')
        .replace(/^(\s*)[*-] +/gm, '$1• ');
    }
    return h;
  }
  function copy(s) {
    var a = document.createElement('textarea'); a.value = s; a.setAttribute('readonly', ''); a.style.position = 'fixed'; a.style.opacity = 0;
    document.body.appendChild(a); a.select(); a.setSelectionRange(0, s.length);
    var ok = document.execCommand('copy'); document.body.removeChild(a);
    note(ok ? 'Скопировано' : 'Не получилось скопировать');
  }
  function speak(s) {
    var y = window.speechSynthesis;
    if (!y) { note('Озвучка недоступна'); return; }
    if (y.speaking) { y.cancel(); return; }
    var u = new SpeechSynthesisUtterance(s.replace(/[*#`]/g, '')); u.lang = /[а-яё]/i.test(s) ? 'ru-RU' : 'en-US'; y.speak(u);
  }
  list.addEventListener('click', function (e) {
    var a = e.target.getAttribute('data-a'); if (!a) return;
    if (a === 'rg') { regen(); return; }
    var raw = e.target.parentNode.parentNode.raw;
    if (a === 'cp') copy(raw); else speak(raw);
  }, false);

  function grow() { inp.style.height = 'auto'; inp.style.height = Math.min(inp.scrollHeight, 130) + 'px'; setTimeout(toBottom, 0); }
  inp.addEventListener('input', grow, false);
  inp.addEventListener('focus', function () { setTimeout(toBottom, 350); }, false);
  sendBtn.addEventListener('click', function () { if (busy) cancel(); else send(); }, false);

  /* ---------- вложения ---------- */
  function renderPend() {
    pendEl.innerHTML = '';
    for (var i = 0; i < pend.length; i++) {
      var d = document.createElement('div');
      if (pend[i].t === 'img') { d.className = 'pi'; var th = document.createElement('div'); th.className = 'th'; th.style.backgroundImage = 'url("' + pend[i].data + '")'; d.appendChild(th); }
      else { d.className = 'pi fl'; d.textContent = pend[i].name; }
      var x = document.createElement('button'); x.className = 'px'; x.setAttribute('data-i', i); x.setAttribute('aria-label', 'Убрать'); d.appendChild(x);
      pendEl.appendChild(d);
    }
    pendEl.className = 'pend' + (pend.length ? ' on' : '');
  }
  pendEl.addEventListener('click', function (e) {
    var i = e.target.getAttribute && e.target.getAttribute('data-i');
    if (i === null || i === undefined) return;
    pend.splice(parseInt(i, 10), 1); renderPend();
  }, false);

  function readImage(f) {
    var U = window.URL || window.webkitURL, u = U.createObjectURL(f), im = new Image();
    inflight++;
    im.onload = function () {
      var w = im.naturalWidth, h = im.naturalHeight, s = Math.min(1, 1024 / Math.max(w, h));
      var c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w * s)); c.height = Math.max(1, Math.round(h * s));
      var x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(im, 0, 0, c.width, c.height);
      var data = '';
      try { data = c.toDataURL('image/jpeg', 0.72); } catch (e) {}
      U.revokeObjectURL(u); inflight--;
      if (data.length < 100) { note('Не удалось обработать фото'); return; }
      pend.push({ t: 'img', data: data }); renderPend();
    };
    im.onerror = function () { U.revokeObjectURL(u); inflight--; note('Не удалось открыть фото'); };
    im.src = u;
  }
  function readText(f, name) {
    var r = new FileReader(); inflight++;
    r.onload = function () {
      inflight--;
      var t = String(r.result || '');
      if (/\u0000/.test(t.slice(0, 2000))) { note('Файл «' + name + '» не текстовый'); return; }
      if (t.length > MAX_TEXT) { t = t.slice(0, MAX_TEXT); note('Файл длинный: взяты первые ' + MAX_TEXT + ' символов'); }
      pend.push({ t: 'file', name: name, text: t }); renderPend();
    };
    r.onerror = function () { inflight--; note('Не удалось прочитать файл'); };
    r.readAsText(f);
  }
  function handleFile(f) {
    if (pend.length + inflight >= MAX_ATT) { note('Можно прикрепить не больше ' + MAX_ATT + ' файлов'); return; }
    var name = f.name || 'файл', ext = (name.indexOf('.') > -1 ? name.split('.').pop() : '').toLowerCase();
    if (/^image\//.test(f.type) || /^(jpg|jpeg|png|gif|webp|heic|heif|bmp)$/.test(ext)) readImage(f);
    else if (/^text\//.test(f.type) || TEXT_EXT.indexOf(ext) > -1) readText(f, name);
    else note('Этот формат пока не читается. Подходят фото и текстовые файлы.');
  }
  $('attBtn').addEventListener('click', function () { fileEl.click(); }, false);
  fileEl.addEventListener('change', function () {
    var fs = [], i; for (i = 0; i < fileEl.files.length; i++) fs.push(fileEl.files[i]);
    for (i = 0; i < fs.length; i++) handleFile(fs[i]);
    try { fileEl.value = ''; } catch (e) {}
  }, false);

  /* ---------- боковая панель ---------- */
  function renderSide() {
    var h = '';
    for (var i = 0; i < chats.length; i++) {
      var c = chats[i], on = chat && chat.id === c.id, q = $('q').value.toLowerCase();
      if (q && (c.title + ' ' + c.msgs.map(function (m) { return m.content; }).join(' ')).toLowerCase().indexOf(q) < 0) continue;
      h += '<div class="row' + (on ? ' on' : '') + '" data-id="' + c.id + '">';
      if (renaming === c.id) {
        h += '<input class="ri" type="text" value="' + esc(c.title) + '" autocomplete="off" autocorrect="off" maxlength="60">';
        h += '<button class="rb ok" data-a="ok">Готово</button>';
      } else {
        h += '<div class="rt">' + esc(c.title) + '</div>';
        h += '<button class="rb" data-a="ed" aria-label="Переименовать"><svg viewBox="0 0 24 24" width="18" height="18"><path d="M4 20h4L19 9l-4-4L4 16z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/></svg></button>';
        if (armed === c.id) h += '<button class="rb ok" data-a="dl">Удалить?</button>';
        else h += '<button class="rb" data-a="dl" aria-label="Удалить"><svg viewBox="0 0 24 24" width="18" height="18"><path d="M6 6l12 12M18 6L6 18" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/></svg></button>';
      }
      h += '</div>';
    }
    chl.innerHTML = h || '<div class="emp">' + (chats.length ? 'Ничего не найдено' : 'Пока нет чатов') + '</div>';
  }
  function openSide() { inp.blur(); armed = null; renaming = null; $('q').value = ''; renderSide(); side.className = 'side open'; }
  function closeSide() { side.className = 'side'; armed = null; renaming = null; }
  function findChat(id) { for (var i = 0; i < chats.length; i++) if (chats[i].id === id) return chats[i]; return null; }
  function commitRename() {
    if (renaming === null) return;
    var c = findChat(renaming), el = chl.querySelector('.ri'); renaming = null;
    if (c && el) { var v = trim(el.value); if (v) { c.title = v; persist(); } }
    renderSide();
  }
  function newChat(animate) {
    if (busy && chat) { /* ответ ещё идёт: просто уходим в пустой чат, ответ допишется в прежний */ }
    chat = null; pend = []; renderPend(); persist();
    if (!animate) { showChat(); return; }
    var m = list.querySelectorAll('.msg');
    for (var i = 0; i < m.length; i++) { m[i].style.transition = 'transform .35s,opacity .35s'; m[i].style.transform = 'scale(.3)'; m[i].style.opacity = 0; }
    setTimeout(function () { if (!chat) { clearMsgs(); sync(); } }, 360);
  }
  chl.addEventListener('click', function (e) {
    var el = e.target, a = null, id = null;
    if (el.tagName === 'INPUT') return;
    while (el && el !== chl) {
      if (el.getAttribute) {
        if (!a && el.getAttribute('data-a')) a = el.getAttribute('data-a');
        if (el.getAttribute('data-id')) { id = el.getAttribute('data-id'); break; }
      }
      el = el.parentNode;
    }
    if (!id) return;
    if (a === 'ok') { commitRename(); return; }
    if (renaming !== null) { commitRename(); return; }
    if (a === 'ed') {
      renaming = id; armed = null; renderSide();
      var r = chl.querySelector('.ri'); if (r) { r.focus(); try { r.select(); } catch (x) {} }
    } else if (a === 'dl') {
      if (armed === id) {
        var ix = chats.indexOf(findChat(id)); if (ix > -1) chats.splice(ix, 1);
        armed = null;
        if (chat && chat.id === id) { chat = null; showChat(); }
        persist(); renderSide();
      } else {
        armed = id; renderSide();
        setTimeout(function () { if (armed === id) { armed = null; renderSide(); } }, 3000);
      }
    } else {
      var c = findChat(id); if (c) { chat = c; pend = []; renderPend(); showChat(); persist(); closeSide(); }
    }
  }, false);
  chl.addEventListener('keydown', function (e) { if (e.keyCode === 13) { e.preventDefault(); commitRename(); } }, false);
  chl.addEventListener('blur', function (e) { if (e.target && e.target.tagName === 'INPUT') setTimeout(commitRename, 120); }, true);
  $('menuBtn').addEventListener('click', openSide, false);
  $('sshade').addEventListener('click', closeSide, false);
  $('newc').addEventListener('click', function () { var had = !!chat; closeSide(); if (had) newChat(false); }, false);
  $('newBtn').addEventListener('click', function () { if (chat) newChat(true); }, false);

  /* ---------- настройки ---------- */
  function fillSheet() {
    var h = '';
    for (var i = 0; i < ORDER.length; i++) h += '<button class="pv' + (ORDER[i] === editP ? ' on' : '') + '" data-p="' + ORDER[i] + '">' + PROV[ORDER[i]].name + '</button>';
    provsEl.innerHTML = h;
    urlBox.style.display = editP === 'custom' ? 'block' : 'none'; urlEl.value = cfg.urls[editP] || '';
    keyEl.value = cfg.keys[editP] || ''; modelEl.value = cfg.models[editP] || PROV[editP].model; hintEl.textContent = PROV[editP].hint + '\n' + PROV[editP].vis;
  }
  var THEMES = [['dark', 'Тёмная'], ['light', 'Светлая'], ['blue', 'Синяя']];
  function theme() {
    var cur = cfg.theme || 'dark', h = '';
    document.body.className = cur === 'dark' ? '' : 't ' + cur;
    for (var i = 0; i < THEMES.length; i++) h += '<button class="pv' + (THEMES[i][0] === cur ? ' on' : '') + '" data-t="' + THEMES[i][0] + '">' + THEMES[i][1] + '</button>';
    $('themes').innerHTML = h;
  }
  $('themes').addEventListener('click', function (e) { var t = e.target.getAttribute('data-t'); if (t) { cfg.theme = t; save('cfg', cfg); theme(); } }, false);
  $('q').addEventListener('input', renderSide, false);
  function openSheet() { editP = cfg.p; $('persona').value = cfg.persona || ''; fillSheet(); sheet.className = 'sheet open'; }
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
    cfg.p = editP; cfg.persona = trim($('persona').value); save('cfg', cfg); closeSheet();
  }, false);

  /* ---------- старт ---------- */
  theme();
  showChat();
  if (!cfg.keys[cfg.p] || (cfg.p === 'custom' && !cfg.urls.custom)) setTimeout(openSheet, 900);
})();
