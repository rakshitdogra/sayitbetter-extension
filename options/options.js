(() => {
  'use strict';
  const $ = (s) => document.querySelector(s);
  const send = (m) => new Promise((r) => chrome.runtime.sendMessage(m, (x) => r(x || { ok: false, error: 'No response from extension.' })));
  let settings = Object.assign({}, SIB.DEFAULTS);
  let hasKey = false;
  let savedTimer = 0;

  function flash(msg) {
    const el = $('#saved');
    el.textContent = msg;
    el.style.opacity = 1;
    clearTimeout(savedTimer);
    savedTimer = setTimeout(() => { el.style.opacity = 0; }, 1800);
  }

  function applyTheme() {
    if (settings.settingsTheme === 'system') document.documentElement.removeAttribute('data-theme');
    else document.documentElement.dataset.theme = settings.settingsTheme;
  }

  function setStatus(prefix, kind, text) {
    $('#' + prefix + 'Dot').className = 'dot' + (kind === 'ok' ? ' on' : kind === 'err' ? ' err' : '');
    $('#' + prefix + 'Status').textContent = text;
  }

  function showTab(name) {
    document.querySelectorAll('.panel').forEach((p) => { p.hidden = p.id !== 'tab-' + name; });
    document.querySelectorAll('#nav button').forEach((b) => {
      if (b.dataset.tab === name) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
    });
    if (name !== 'addons' && detailId) closeDetail();
    history.replaceState(null, '', '#' + name);
  }

  async function refreshKeyState() {
    const { groqApiKey, groqKeyHint } = await chrome.storage.local.get(['groqApiKey', 'groqKeyHint']);
    hasKey = !!groqApiKey;
    $('#apiKey').placeholder = hasKey ? '\u2022\u2022\u2022\u2022\u2022\u2022\u2022\u2022\u2022\u2022\u2022\u2022' + (groqKeyHint || '') + '  (saved)' : 'gsk_\u2026';
    $('#remove').disabled = !hasKey;
    if (hasKey) setStatus('g', 'ok', 'Groq API key saved \u00b7 model ' + settings.model);
    else setStatus('g', 'off', 'No API key yet \u2014 add one to start polishing.');
  }

  function fillModels(models) {
    const sel = $('#model');
    const ids = models.map((m) => m.id);
    if (!ids.includes(settings.model)) ids.unshift(settings.model);
    sel.textContent = '';
    ids.forEach((id) => {
      const o = document.createElement('option');
      o.value = id;
      o.textContent = id + (models.some((m) => m.id === id) ? '' : ' (not listed)');
      sel.appendChild(o);
    });
    sel.value = settings.model;
    chrome.storage.local.set({ modelsCache: models });
  }

  async function loadModels(key) {
    const r = await send({ type: 'models', key });
    if (r.ok) {
      fillModels(r.models);
      $('#modelNote').textContent = r.models.some((m) => m.id === settings.model)
        ? r.models.length + ' text models available from Groq.'
        : 'Your saved model isn\u2019t currently listed by Groq. Please choose another.';
    } else {
      $('#modelNote').textContent = r.error || 'Could not load models.';
    }
    return r;
  }

  async function testConnection() {
    const typed = $('#apiKey').value.trim();
    if (!typed && !hasKey) return setStatus('p', 'err', 'Enter a Groq API key first.');
    $('#test').disabled = true;
    setStatus('p', 'off', 'Testing connection\u2026');
    const r = await send({ type: 'test', key: typed || undefined, model: $('#model').value });
    $('#test').disabled = false;
    if (!r.ok) return setStatus('p', 'err', r.error || 'Connection failed.');
    fillModels(r.models);
    setStatus('p', r.modelAvailable ? 'ok' : 'err', r.modelAvailable
      ? 'Connected \u00b7 ' + r.count + ' models available'
      : 'Key works, but \u201c' + r.model + '\u201d is unavailable. Choose another model.');
  }

  async function save() {
    const typed = $('#apiKey').value.trim();
    if (typed) {
      if (!/^gsk_[A-Za-z0-9]{10,}$/.test(typed)) return setStatus('p', 'err', 'That doesn\u2019t look like a Groq key (it starts with gsk_).');
      await chrome.storage.local.set({ groqApiKey: typed, groqKeyHint: typed.slice(-4) });
      $('#apiKey').value = '';
    }
    settings.model = $('#model').value;
    await chrome.storage.sync.set({ model: settings.model });
    await refreshKeyState();
    flash('Saved');
    setStatus('p', 'off', typed ? 'Saved. Testing\u2026' : 'Saved.');
    if (typed || hasKey) await testConnection();
  }

  async function removeKey() {
    if (!confirm('Remove your saved Groq API key from this browser?')) return;
    await chrome.storage.local.remove(['groqApiKey', 'groqKeyHint']);
    $('#apiKey').value = '';
    await refreshKeyState();
    setStatus('p', 'off', 'API key removed.');
    flash('Key removed');
  }


  /* ---------- add-on marketplace ---------- */
  const STATUS_LABEL = { builtin: 'Built-in', beta: 'Beta', soon: 'Coming soon' };
  const granted = {};            // id -> Chrome has the site permission
  const busy = new Set();        // ids with a toggle in flight
  let enabled = new Set();
  let mpFilter = 'all';
  let mpQuery = '';
  let detailId = null;
  const refs = {};               // id -> { card: {input,state}, detail: {input,state,err} }

  const mk = (tag, cls, text) => {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    if (tag === 'button') n.type = 'button';
    return n;
  };
  const usable = (a) => a.status !== 'soon' && !!a.adapter;
  const isOn = (a) => usable(a) && enabled.has(a.id) && (a.builtin || granted[a.id]);

  function persistAddons() {
    settings.enabledAddons = [...enabled];
    return chrome.storage.sync.set({ enabledAddons: settings.enabledAddons });
  }

  // Drop add-ons whose site permission was revoked outside this page (e.g. chrome://extensions).
  async function reconcileAddons() {
    enabled = new Set(Array.isArray(settings.enabledAddons) ? settings.enabledAddons : []);
    for (const a of SIB.ADDONS) {
      if (a.builtin || !usable(a)) continue;
      try { granted[a.id] = await chrome.permissions.contains({ origins: SIB.originsOf(a) }); } catch (_) { granted[a.id] = false; }
    }
    let changed = false;
    SIB.ADDONS.forEach((a) => {
      if (enabled.has(a.id) && (!usable(a) || (!a.builtin && !granted[a.id]))) { enabled.delete(a.id); changed = true; }
    });
    if (changed) await persistAddons();
  }

  function switchEl(a, label) {
    const wrap = mk('span', 'switch');
    const input = document.createElement('input');
    input.type = 'checkbox';
    input.setAttribute('role', 'switch');
    input.setAttribute('aria-label', label + ' ' + a.name);
    input.addEventListener('change', () => toggleAddon(a, input.checked));
    wrap.append(input, document.createElement('i'));
    return { wrap, input };
  }

  function stateText(a) {
    if (!usable(a)) return 'Coming soon';
    if (busy.has(a.id)) return 'Working…';
    return isOn(a) ? 'On' : 'Off';
  }

  // Updates every visible control from state without rebuilding (keeps keyboard focus).
  function syncAddonUi() {
    SIB.ADDONS.forEach((a) => {
      const r = refs[a.id];
      if (!r) return;
      ['card', 'detail'].forEach((k) => {
        const c = r[k];
        if (!c) return;
        c.input.checked = isOn(a);
        c.input.disabled = !usable(a) || busy.has(a.id);
        c.state.textContent = stateText(a);
        c.state.classList.toggle('on', isOn(a));
      });
    });
    const n = SIB.ADDONS.filter(isOn).length;
    const total = SIB.ADDONS.filter(usable).length;
    $('#mpLead').textContent = n + ' of ' + total + ' add-ons enabled. Use SayItBetter on more mail websites.';
  }

  async function toggleAddon(a, on) {
    if (busy.has(a.id) || !usable(a)) return;
    busy.add(a.id);
    syncAddonUi();
    const origins = a.builtin ? [] : SIB.originsOf(a);
    let msg = '';
    try {
      if (on) {
        // chrome.permissions.request must be the first await here so it still counts as a user gesture.
        let ok = true;
        if (!a.builtin) {
          ok = await chrome.permissions.request({ origins });
          granted[a.id] = ok;
          if (!ok) msg = 'Permission was not granted, so ' + a.name + ' stays off.';
        }
        if (ok) {
          enabled.add(a.id);
          await persistAddons();
          if (!a.builtin) {
            const r = await send({ type: 'syncAddons', inject: [a.id] });
            if (!r.ok) {
              enabled.delete(a.id);
              await persistAddons();
              msg = r.error || 'Could not start the add-on.';
            }
          }
        }
      } else {
        enabled.delete(a.id);
        await persistAddons();
        if (!a.builtin) {
          await send({ type: 'syncAddons' });
          try { await chrome.permissions.remove({ origins }); granted[a.id] = false; } catch (_) {}
        }
      }
    } catch (e) {
      msg = 'Something went wrong. Please try again.';
    }
    busy.delete(a.id);
    syncAddonUi();
    const r = refs[a.id];
    if (r && r.detail) r.detail.err.textContent = msg;
    flash(msg ? msg : a.name + (isOn(a) ? ' enabled' : ' turned off'));
  }

  function matchesFilter(a) {
    if (mpFilter === 'on' && !isOn(a)) return false;
    if (mpFilter === 'off' && isOn(a)) return false;
    const q = mpQuery.trim().toLowerCase();
    if (!q) return true;
    return (a.name + ' ' + a.tagline + ' ' + a.hosts.join(' ')).toLowerCase().includes(q);
  }

  function buildGrid() {
    const grid = $('#mpGrid');
    grid.textContent = '';
    SIB.ADDONS.forEach((a) => { if (refs[a.id]) refs[a.id].card = null; });
    const list = SIB.ADDONS.filter(matchesFilter);
    list.forEach((a) => {
      const card = mk('article', 'card');
      const open = mk('button', 'card-open');
      open.setAttribute('aria-label', a.name + ': view details');
      open.dataset.id = a.id;
      const top = mk('div', 'card-top');
      const names = mk('div', 'card-name');
      names.append(mk('h3', '', a.name), mk('span', 'badge ' + a.status, STATUS_LABEL[a.status]));
      top.append(mk('span', 'tile', a.mono), names);
      open.append(top, mk('p', '', a.tagline), mk('span', 'host mono', a.hosts[0] + (a.hosts.length > 1 ? ' +' + (a.hosts.length - 1) : '')));
      open.addEventListener('click', () => showDetail(a.id));
      const foot = mk('div', 'card-foot');
      const state = mk('span', 'state');
      const sw = switchEl(a, 'Enable');
      foot.append(state, sw.wrap);
      card.append(open, foot);
      grid.append(card);
      (refs[a.id] = refs[a.id] || {}).card = { input: sw.input, state };
    });
    $('#mpEmpty').hidden = list.length > 0;
    syncAddonUi();
  }

  function showDetail(id) {
    const a = SIB.ADDONS.find((x) => x.id === id);
    if (!a) return;
    detailId = id;
    $('#mpList').hidden = true;
    const d = $('#mpDetail');
    d.hidden = false;
    d.textContent = '';

    const back = mk('button', 'back', '\u2190 All add-ons');
    back.addEventListener('click', closeDetail);

    const head = mk('div', 'd-head');
    const title = mk('div', 'grow');
    const h1 = mk('h1', '', a.name);
    h1.append(mk('span', 'badge ' + a.status, STATUS_LABEL[a.status]));
    title.append(h1, mk('p', 'sub', a.tagline));
    const tg = mk('div', 'd-toggle');
    const state = mk('span', 'state');
    const sw = switchEl(a, 'Enable');
    tg.append(state, sw.wrap);
    head.append(mk('span', 'tile lg', a.mono), title, tg);
    const err = mk('div', 'd-err');
    err.setAttribute('role', 'alert');

    const about = mk('div', 'd-sec');
    about.append(mk('h2', '', 'About'), mk('p', '', a.description));

    const feat = mk('div', 'd-sec');
    const ul = mk('ul', 'ticks');
    a.features.forEach((f) => ul.append(mk('li', '', f)));
    feat.append(mk('h2', '', 'What you get'), ul);

    const info = mk('div', 'd-sec');
    const kv = mk('dl', 'kv');
    const site = mk('a', '', a.site.replace(/^https:\/\//, ''));
    site.href = a.site;
    site.target = '_blank';
    site.rel = 'noopener';
    const hosts = mk('div', 'hosts');
    a.hosts.forEach((h) => hosts.append(mk('span', 'mono', h)));
    const perm = a.builtin
      ? 'Included with SayItBetter. No extra permission needed.'
      : usable(a)
        ? 'Chrome asks you to allow access to the sites above when you turn this on. Turning it off removes that access.'
        : 'None yet.';
    const dd = (...nodes) => { const n = mk('dd'); n.append(...nodes); return n; };
    kv.append(mk('dt', '', 'Website'), dd(site), mk('dt', '', 'Runs on'), dd(hosts), mk('dt', '', 'Status'), dd(document.createTextNode(STATUS_LABEL[a.status])), mk('dt', '', 'Permission'), dd(document.createTextNode(perm)));
    info.append(mk('h2', '', 'Details'), kv);

    const note = mk('div', 'd-sec');
    const co = mk('div', 'callout');
    co.append(mk('b', '', a.status === 'soon' ? 'Not available yet. ' : a.status === 'beta' ? 'Beta. ' : 'Note. '), document.createTextNode(a.note));
    note.append(co);

    d.append(back, head, err, about, feat, info, note);
    (refs[a.id] = refs[a.id] || {}).detail = { input: sw.input, state, err };
    syncAddonUi();
    history.replaceState(null, '', '#addons/' + id);
    back.focus({ preventScroll: true });
  }

  function closeDetail() {
    const id = detailId;
    detailId = null;
    if (id && refs[id]) refs[id].detail = null;
    $('#mpDetail').hidden = true;
    $('#mpList').hidden = false;
    history.replaceState(null, '', '#addons');
    const btn = id && document.querySelector('.card-open[data-id="' + id + '"]');
    if (btn) btn.focus({ preventScroll: true });
  }

  async function initMarketplace() {
    await reconcileAddons();
    buildGrid();
    $('#mpSearch').addEventListener('input', (e) => { mpQuery = e.target.value; buildGrid(); });
    document.querySelectorAll('.chip').forEach((c) => c.addEventListener('click', () => {
      mpFilter = c.dataset.filter;
      document.querySelectorAll('.chip').forEach((x) => x.setAttribute('aria-pressed', String(x === c)));
      buildGrid();
    }));
    // Keep the UI right if settings change elsewhere (another options tab, the popup).
    chrome.storage.onChanged.addListener((ch, area) => {
      if (area !== 'sync' || !ch.enabledAddons) return;
      enabled = new Set(Array.isArray(ch.enabledAddons.newValue) ? ch.enabledAddons.newValue : []);
      settings.enabledAddons = [...enabled];
      syncAddonUi();
    });
  }

  /* ---------- snippets & templates ---------- */
  const EXAMPLES = {
    snippet: [
      { name: 'Polite closing', kind: 'snippet', text: 'Thank you for your time and consideration.' },
      { name: 'Out of office', kind: 'snippet', text: 'I am currently away from my desk and will reply as soon as I am back.' },
      { name: 'Sign-off', kind: 'signature', text: 'Kind regards,\nYour name' }
    ],
    template: [
      { name: 'Follow-up', text: 'Hi {name},\n\nI wanted to follow up on my email from {date}. Could you let me know where things stand?\n\nThank you,' },
      { name: 'Meeting request', text: 'Hi {name},\n\nWould you be free for a short call on {weekday}? It should take about 20 minutes, and I am happy to work around your schedule.\n\nThank you,' },
      { name: 'Thanks after a meeting', text: 'Hi {name},\n\nThank you for your time on {date}. I appreciated the discussion and will follow up on the next steps soon.\n\nBest regards,' }
    ]
  };
  let libData = { snippets: [], templates: [] };
  let libEdit = null;   // { kind, id|null }

  async function loadLibrary() {
    try { libData = await SIB.getLibrary(); } catch (_) { libData = { snippets: [], templates: [] }; }
    renderLibrary();
  }

  function renderLibrary() {
    [['snippet', 'Snippet', libData.snippets], ['template', 'Template', libData.templates]].forEach(([kind, Kind, items]) => {
      const list = $('#list' + Kind);
      list.textContent = '';
      if (!items.length) {
        list.append(mk('div', 'lib-empty', kind === 'snippet' ? 'No snippets yet. Save sign-offs, intro lines and boilerplate here.' : 'No templates yet. Save a whole email with variables like {name} and {date}.'));
        return;
      }
      items.forEach((it) => {
        const row = mk('div', 'lib-item');
        const meta = mk('div', 'meta');
        const b = mk('b', '', it.name);
        if (it.kind === 'signature') b.append(mk('span', 'badge', 'Signature'));
        meta.append(b, mk('span', 'pv', it.text.replace(/\s+/g, ' ').trim().slice(0, 140)));
        const acts = mk('div', 'acts');
        const edit = mk('button', 'btn', 'Edit');
        edit.setAttribute('aria-label', 'Edit ' + it.name);
        edit.addEventListener('click', () => openLibForm(kind, it));
        const del = mk('button', 'btn danger', 'Delete');
        del.setAttribute('aria-label', 'Delete ' + it.name);
        del.addEventListener('click', async () => {
          if (!confirm('Delete “' + it.name + '”?')) return;
          try { await SIB.deleteItem(kind, it.id); flash('Deleted'); } catch (_) { flash('Could not delete. Try again.'); }
          if (libEdit && libEdit.id === it.id) closeLibForm();
          loadLibrary();
        });
        acts.append(edit, del);
        row.append(meta, acts);
        list.append(row);
      });
    });
  }

  function openLibForm(kind, item) {
    libEdit = { kind, id: item ? item.id : null, created: item ? item.created : null };
    $('#libFormTitle').textContent = (item ? 'Edit ' : 'New ') + kind;
    $('#libName').value = item ? item.name : '';
    $('#libText').value = item ? item.text : '';
    $('#libKind').value = item && item.kind === 'signature' ? 'signature' : 'snippet';
    $('#libKindWrap').hidden = kind !== 'snippet';
    $('#libVarHint').hidden = kind !== 'template';
    $('#libText').placeholder = kind === 'template' ? 'Hi {name},\n\nFollowing up on {date}…' : 'Text to insert';
    $('#libErr').textContent = '';
    const f = $('#libForm');
    f.hidden = false;
    f.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    $('#libName').focus();
  }

  function closeLibForm() {
    libEdit = null;
    $('#libForm').hidden = true;
  }

  async function saveLibForm(e) {
    e.preventDefault();
    if (!libEdit) return;
    const name = $('#libName').value.trim();
    const text = $('#libText').value.replace(/\r\n/g, '\n').trim();
    const err = (m) => { $('#libErr').textContent = m; };
    if (!name) { err('Give it a name.'); return $('#libName').focus(); }
    if (!text) { err('Add some text.'); return $('#libText').focus(); }
    const group = libEdit.kind === 'template' ? libData.templates : libData.snippets;
    if (!libEdit.id && group.length >= SIB.LIB.MAX_ITEMS) return err('You can save up to ' + SIB.LIB.MAX_ITEMS + ' of these. Delete one first.');
    const item = { id: libEdit.id || SIB.newId(), name: name.slice(0, SIB.LIB.MAX_NAME), text: text.slice(0, SIB.LIB.MAX_TEXT), created: libEdit.created || Date.now() };
    if (libEdit.kind === 'snippet') item.kind = $('#libKind').value === 'signature' ? 'signature' : 'snippet';
    try {
      await SIB.saveItem(libEdit.kind, item);
    } catch (_) {
      return err('Could not save. Your browser’s sync storage may be full.');
    }
    closeLibForm();
    flash('Saved');
    loadLibrary();
  }

  async function addExamples() {
    let added = 0;
    for (const kind of ['snippet', 'template']) {
      const group = kind === 'template' ? libData.templates : libData.snippets;
      const have = new Set(group.map((x) => x.name));
      let n = group.length;
      for (const ex of EXAMPLES[kind]) {
        if (have.has(ex.name) || n >= SIB.LIB.MAX_ITEMS) continue;
        try { await SIB.saveItem(kind, Object.assign({ id: SIB.newId(), created: Date.now() + added }, ex)); added++; n++; } catch (_) {}
      }
    }
    flash(added ? 'Added ' + added + ' examples' : 'Examples are already there');
    loadLibrary();
  }

  function initLibrary() {
    document.querySelectorAll('[data-new]').forEach((b) => b.addEventListener('click', () => openLibForm(b.dataset.new, null)));
    $('#libForm').addEventListener('submit', saveLibForm);
    $('#libCancel').addEventListener('click', closeLibForm);
    $('#libExamples').addEventListener('click', addExamples);
    document.querySelectorAll('.vchip').forEach((c) => c.addEventListener('click', () => {
      const ta = $('#libText');
      const tag = '{' + c.dataset.var + '}';
      const a = ta.selectionStart == null ? ta.value.length : ta.selectionStart;
      const z = ta.selectionEnd == null ? a : ta.selectionEnd;
      ta.setRangeText(tag, a, z, 'end');
      ta.focus();
    }));
    chrome.storage.onChanged.addListener((ch, area) => {
      if (area === 'sync' && Object.keys(ch).some((k) => k.indexOf(SIB.LIB.SNIPPET) === 0 || k.indexOf(SIB.LIB.TEMPLATE) === 0)) loadLibrary();
    });
    return loadLibrary();
  }

  async function init() {
    settings = await SIB.getSettings();
    applyTheme();
    $('#ver').textContent = SIB.VERSION;

    const langSel = $('#outputLanguage');
    SIB.LANGUAGES.forEach(([v, label]) => {
      const o = document.createElement('option');
      o.value = v;
      o.textContent = label;
      langSel.appendChild(o);
    });

    document.querySelectorAll('[data-key]').forEach((el) => {
      const k = el.dataset.key;
      if (el.type === 'checkbox') el.checked = !!settings[k]; else el.value = settings[k];
      el.addEventListener('change', async () => {
        settings[k] = el.type === 'checkbox' ? el.checked : el.value;
        await chrome.storage.sync.set({ [k]: settings[k] });
        if (k === 'settingsTheme') applyTheme();
        flash('Saved');
      });
    });

    document.querySelectorAll('#nav button').forEach((b) => b.addEventListener('click', () => showTab(b.dataset.tab)));
    $('#gGo').addEventListener('click', () => showTab('provider'));
    $('#reveal').addEventListener('click', () => {
      const i = $('#apiKey');
      const show = i.type === 'password';
      i.type = show ? 'text' : 'password';
      $('#reveal').textContent = show ? 'Hide' : 'Show';
      $('#reveal').setAttribute('aria-pressed', String(show));
    });
    $('#save').addEventListener('click', save);
    $('#test').addEventListener('click', testConnection);
    $('#remove').addEventListener('click', removeKey);
    $('#refresh').addEventListener('click', async () => { $('#modelNote').textContent = 'Loading\u2026'; await loadModels($('#apiKey').value.trim() || undefined); });
    $('#model').addEventListener('change', async () => {
      settings.model = $('#model').value;
      await chrome.storage.sync.set({ model: settings.model });
      flash('Saved');
      refreshKeyState();
    });
    $('#reset').addEventListener('click', async () => {
      if (!confirm('Erase your API key and all SayItBetter settings from this browser?')) return;
      await chrome.storage.local.clear();
      await chrome.storage.sync.clear();
      await send({ type: 'syncAddons' });
      try { await chrome.permissions.remove({ origins: SIB.installableAddons().flatMap(SIB.originsOf) }); } catch (_) {}
      location.reload();
    });

    const { modelsCache } = await chrome.storage.local.get('modelsCache');
    fillModels(modelsCache || []);
    await refreshKeyState();
    if (hasKey && !modelsCache) loadModels();

    await initMarketplace();
    await initLibrary();

    const [tab, sub] = location.hash.slice(1).split('/');
    if (document.getElementById('tab-' + tab)) showTab(tab);
    if (tab === 'addons' && sub && SIB.ADDONS.some((a) => a.id === sub)) showDetail(sub);
  }

  init();
})();
