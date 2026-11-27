/* SayItBetter Gmail content script. UI lives in a closed Shadow DOM so Gmail's styles can't leak in or out. */
(() => {
  'use strict';
  if (window.__sibLoaded) return;
  // Which webmail add-on (and selector set) applies to this site? See addons.js.
  const ADDON = SIB.addonForHost(location.hostname);
  if (!ADDON) return;
  window.__sibLoaded = true;
  const A = ADDON.adapter;

  const EDITOR_SEL = A.editorSel;
  const PROTECTED_SEL = A.protectedSel;
  const CONFETTI_COLORS = ['#ff595e', '#ffca3a', '#8ac926', '#1982c4', '#6a4c93', '#ff924c'];
  const QUICK = [['grammar', 'Fix grammar'], ['shorten', 'Shorten'], ['expand', 'Expand'], ['formal', 'Formal'], ['friendly', 'Friendly']];

  let settings = Object.assign({}, SIB.DEFAULTS);
  const instances = new Map();
  let nextId = 1;
  let scanTimer = 0;
  let selTimer = 0;
  let rafPending = false;

  const prefersReduced = () => settings.reduceMotion || window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const toneName = (v) => { const t = SIB.TONES.find((x) => x[0] === v); return t ? t[1] : ''; };
  const langName = () => { const l = SIB.LANGUAGES.find((x) => x[0] === settings.outputLanguage); return l && l[0] !== 'auto' ? l[0] : ''; };

  /* ---------- styles ---------- */
  const CSS = `
:host{all:initial}
*{box-sizing:border-box}
.root{position:fixed;inset:0;pointer-events:none;font-family:Inter,"Geist Sans",system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;-webkit-font-smoothing:antialiased;
 --bg:#000;--fg:#fff;--bd:#333;--ring:#000;--shine:rgba(255,255,255,.16)}
.root.light{--bg:#fff;--fg:#111;--bd:#d4d4d4;--ring:#111;--shine:rgba(0,0,0,.07)}
.dock{position:absolute;display:flex;flex-direction:column;align-items:flex-end;gap:10px;pointer-events:none;
 transition:transform .5s cubic-bezier(.22,1.15,.36,1),opacity .3s ease;will-change:transform,opacity}
.dock.left{align-items:flex-start}
.dock.down{flex-direction:column-reverse}
.dock.hidden{transform:translateY(110px);opacity:0}
.root.rm .dock{transition:opacity .15s linear}
.root.rm .dock.hidden{transform:none}
.dock>*{pointer-events:auto}
.row{display:flex;gap:8px;align-items:center}
.dock.left .row{flex-direction:row-reverse}
button{font:inherit;color:inherit;margin:0}
.btn{position:relative;overflow:hidden;display:inline-flex;align-items:center;gap:8px;height:38px;padding:0 16px 0 14px;border-radius:999px;
 background:var(--bg);color:var(--fg);border:1px solid var(--bd);font:500 13px/1 Inter,system-ui,sans-serif;letter-spacing:-.005em;cursor:pointer;white-space:nowrap;
 box-shadow:0 1px 2px rgba(0,0,0,.2),0 6px 16px rgba(0,0,0,.16);
 transition:transform .18s cubic-bezier(.2,.8,.2,1),box-shadow .18s ease}
.btn:hover{transform:translateY(-1px);box-shadow:0 2px 4px rgba(0,0,0,.2),0 10px 24px rgba(0,0,0,.22)}
.btn:active{transform:scale(.97);box-shadow:0 1px 2px rgba(0,0,0,.2)}
.btn:focus-visible,.cancel:focus-visible,.more:focus-visible,.tbtn:focus-visible,.pbtn:focus-visible,.mi:focus-visible,.qb:focus-visible,.tab:focus-visible,.opt:focus-visible{outline:2px solid var(--ring);outline-offset:3px}
.btn svg{width:16px;height:16px;flex:none;transition:transform .3s cubic-bezier(.34,1.56,.64,1)}
.btn:hover svg{transform:rotate(14deg) scale(1.12)}
.btn.busy{cursor:progress}
.btn[hidden]{display:none}
.btn:disabled{opacity:.5;cursor:not-allowed;transform:none}
.btn.busy:hover{transform:none}
.btn.busy::after{content:"";position:absolute;inset:0;background:linear-gradient(90deg,transparent,var(--shine),transparent);transform:translateX(-100%);animation:sh 1.5s ease-in-out infinite}
.root.rm .btn.busy::after{animation:none}
.spin{width:14px;height:14px;border-radius:50%;border:2px solid currentColor;border-right-color:transparent;animation:rot .8s linear infinite;flex:none}
.root.rm .spin{animation-duration:2s}
.cancel,.more{width:38px;height:38px;border-radius:50%;background:var(--bg);color:var(--fg);border:1px solid var(--bd);cursor:pointer;line-height:1;display:grid;place-items:center;
 box-shadow:0 1px 2px rgba(0,0,0,.2),0 6px 16px rgba(0,0,0,.12);transition:transform .15s}
.cancel{width:30px;height:30px;font-size:16px}
.cancel:hover,.more:hover{transform:translateY(-1px)}
.more:active{transform:scale(.95)}
.more svg{width:16px;height:16px;transition:transform .2s}
.more[aria-expanded=true] svg{transform:rotate(180deg)}
.more:disabled{opacity:.4;cursor:not-allowed}
.cancel[hidden]{display:none}
.toast{max-width:360px;background:#111;color:#fff;border:1px solid #333;border-radius:12px;padding:10px 12px;font:400 13px/1.4 Inter,system-ui,sans-serif;
 box-shadow:0 8px 28px rgba(0,0,0,.28);display:flex;gap:14px;align-items:center;animation:pop .3s cubic-bezier(.16,1,.3,1)}
.toast .msg{flex:1}
.tbtn{all:unset;cursor:pointer;font:600 13px/1 Inter,system-ui,sans-serif;text-decoration:underline;text-underline-offset:3px;padding:4px 2px;border-radius:4px}
.tbtn:focus-visible{outline:2px solid #fff;outline-offset:2px}
.menu{width:230px;background:#fff;color:#111;border:1px solid #d4d4d4;border-radius:12px;box-shadow:0 12px 40px rgba(0,0,0,.24);padding:6px;animation:pop .22s cubic-bezier(.16,1,.3,1)}
.mhead{padding:8px 10px 4px;font:600 10.5px/1 Inter,system-ui,sans-serif;letter-spacing:.07em;text-transform:uppercase;color:#999}
.mi{all:unset;box-sizing:border-box;display:flex;align-items:center;gap:8px;width:100%;padding:8px 10px;border-radius:8px;font:400 13px/1.2 Inter,system-ui,sans-serif;cursor:pointer;color:#111}
.mi:hover,.mi:focus-visible{background:#f0f0f0}
.mi:focus-visible{outline:2px solid #111;outline-offset:-2px}
.mi .ck{width:14px;flex:none;font-weight:700;opacity:0}
.mi[aria-checked=true] .ck{opacity:1}
.mi small{margin-left:auto;color:#999;font-size:11.5px}
.sep{height:1px;background:#eee;margin:6px 4px}
.panel{width:380px;max-width:calc(100vw - 32px);background:#fff;color:#111;border:1px solid #d4d4d4;border-radius:14px;box-shadow:0 12px 40px rgba(0,0,0,.24);overflow:hidden;animation:pop .3s cubic-bezier(.16,1,.3,1)}
.phead{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:10px 12px 10px 14px;border-bottom:1px solid #eee}
.phead h3{margin:0;font:600 11px/1 Inter,system-ui,sans-serif;letter-spacing:.06em;text-transform:uppercase;color:#666}
.tabs{display:flex;gap:2px;background:#f0f0f0;border-radius:8px;padding:2px}
.tab{all:unset;cursor:pointer;padding:5px 10px;border-radius:6px;font:500 12px/1 Inter,system-ui,sans-serif;color:#666}
.tab.on{background:#fff;color:#111;box-shadow:0 1px 2px rgba(0,0,0,.12)}
.tab:focus-visible{outline:2px solid #111;outline-offset:1px}
.pbody{padding:14px;max-height:min(340px,max(110px,calc(var(--pmax,520px) - 112px)));overflow:auto;font:400 13px/1.6 Inter,system-ui,sans-serif;white-space:pre-wrap;word-wrap:break-word}
.pbody ins{text-decoration:none;background:#111;color:#fff;border-radius:3px;padding:0 2px}
.pbody del{color:#999;text-decoration:line-through}
.legend{display:flex;gap:12px;font:500 11px/1 Inter,system-ui,sans-serif;color:#666;margin-bottom:10px;white-space:normal}
.pbody textarea{width:100%;min-height:96px;resize:vertical;border:1px solid #d4d4d4;border-radius:8px;padding:10px;font:400 13px/1.5 Inter,system-ui,sans-serif;color:#111;background:#fff}
.pbody textarea:focus{outline:2px solid #111;outline-offset:1px}
.pbody .hint{display:block;margin-top:8px;color:#666;font-size:12px;white-space:normal}
.opt{all:unset;box-sizing:border-box;display:block;width:100%;padding:10px 12px;border:1px solid #d4d4d4;border-radius:10px;margin-bottom:8px;cursor:pointer;font:500 13px/1.4 Inter,system-ui,sans-serif;white-space:normal;transition:background-color .15s,transform .15s}
.opt:hover{background:#f5f5f5}.opt:active{transform:scale(.99)}
.opt:focus-visible{outline:2px solid #111;outline-offset:1px}
.actions{display:flex;justify-content:flex-end;gap:8px;padding:10px 12px;border-top:1px solid #eee;background:#f5f5f5}
.lbl{display:block;margin:0 0 8px;font:600 10.5px/1 Inter,system-ui,sans-serif;letter-spacing:.07em;text-transform:uppercase;color:#999}
.pbody textarea.notes{min-height:60px;height:60px}
.chipset{display:flex;flex-wrap:wrap;gap:6px;margin-bottom:16px}
.chp{all:unset;box-sizing:border-box;cursor:pointer;padding:7px 12px;border:1px solid #d4d4d4;border-radius:999px;font:500 12.5px/1 Inter,system-ui,sans-serif;color:#111;background:#fff;transition:background-color .15s,color .15s,transform .15s}
.chp:hover{background:#111;color:#fff;border-color:#111}.chp:active{transform:scale(.97)}
.chp:focus-visible,.sg:focus-visible,.tw:focus-visible{outline:2px solid #111;outline-offset:2px}
.seg{display:inline-flex;gap:2px;background:#f0f0f0;border-radius:8px;padding:2px;margin-bottom:16px}
.sg{all:unset;cursor:pointer;padding:6px 12px;border-radius:6px;font:500 12px/1 Inter,system-ui,sans-serif;color:#666}
.sg[aria-checked=true]{background:#fff;color:#111;box-shadow:0 1px 2px rgba(0,0,0,.12)}
.tweaks{display:flex;align-items:center;flex-wrap:wrap;gap:6px;padding:9px 12px;border-top:1px solid #eee}
.tweaks .lbl{margin:0 4px 0 0}
.tw{all:unset;cursor:pointer;padding:6px 10px;border:1px solid #d4d4d4;border-radius:8px;font:500 12px/1 Inter,system-ui,sans-serif;color:#111;background:#fff;transition:background-color .15s}
.tw:hover{background:#f0f0f0}
.opt .t{display:block;font-weight:600}
.opt .p{display:block;margin-top:3px;font-weight:400;font-size:12px;color:#666;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.empty{display:grid;gap:10px;justify-items:start}
.fld{display:block;margin-bottom:10px}
.fld>span{display:block;margin-bottom:5px;font:600 12px/1 Inter,system-ui,sans-serif;color:#111}
.fld input{width:100%;height:34px;border:1px solid #d4d4d4;border-radius:8px;padding:0 10px;font:400 13px Inter,system-ui,sans-serif;color:#111;background:#fff}
.fld input:focus{outline:2px solid #111;outline-offset:1px}
.pbtn{all:unset;cursor:pointer;height:32px;padding:0 14px;display:inline-flex;align-items:center;border-radius:8px;font:500 13px/1 Inter,system-ui,sans-serif;border:1px solid #d4d4d4;background:#fff;color:#111;transition:transform .15s}
.pbtn:active{transform:scale(.97)}
.pbtn.primary{background:#000;color:#fff;border-color:#000}
.qbar{position:absolute;display:flex;gap:2px;padding:4px;background:#111;border:1px solid #333;border-radius:10px;box-shadow:0 8px 24px rgba(0,0,0,.3);pointer-events:auto;animation:pop .18s ease-out;white-space:nowrap}
.qbar[hidden]{display:none}
.qb{all:unset;cursor:pointer;padding:6px 9px;border-radius:7px;font:500 12px/1 Inter,system-ui,sans-serif;color:#fff;transition:background-color .12s}
.qb:hover{background:#333}
.qb:focus-visible{outline:2px solid #fff;outline-offset:-2px}
@keyframes sh{to{transform:translateX(100%)}}
@keyframes rot{to{transform:rotate(360deg)}}
@keyframes pop{from{opacity:0;transform:translateY(8px) scale(.98)}to{opacity:1;transform:none}}
@media (prefers-reduced-motion:reduce){.toast,.panel,.menu,.qbar{animation:none}}
`;

  const SPARKLE = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M11 3l1.9 5.3L18 10l-5.1 1.7L11 17l-1.9-5.3L4 10l5.1-1.7z"/><path d="M19 3v4M17 5h4"/></svg>';
  const CHEVRON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 15l6-6 6 6"/></svg>';

  const REPLY = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 14L4 9l5-5"/><path d="M4 9h9a7 7 0 0 1 7 7v3"/></svg>';

  /* ---------- tiny DOM helper ---------- */
  function el(tag, cls, text) {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    if (tag === 'button') n.type = 'button';
    return n;
  }

  /* ---------- draft helpers ---------- */
  const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const textToHtml = (t) => t.split('\n').map((l) => (l.trim() === '' ? '<div><br></div>' : '<div>' + esc(l) + '</div>')).join('');
  const norm = (s) => s.replace(/\s+/g, ' ').trim();

  // Splits editor children into the user's own text and the protected tail (quoted reply, signature).
  function splitDraft(editor) {
    const keep = [];
    const tail = [];
    let hit = false;
    editor.childNodes.forEach((n) => {
      if (!hit && n.nodeType === 1 && (n.matches(PROTECTED_SEL) || n.querySelector(PROTECTED_SEL))) hit = true;
      (hit ? tail : keep).push(n);
    });
    return { keep, tail };
  }

  function toText(nodes) {
    let out = '';
    const walk = (n) => {
      if (n.nodeType === 3) { out += n.nodeValue; return; }
      if (n.nodeType !== 1) return;
      const t = n.tagName;
      if (t === 'BR') { out += '\n'; return; }
      const block = /^(DIV|P|LI|UL|OL|BLOCKQUOTE|H[1-6])$/.test(t);
      if (block && out && !out.endsWith('\n')) out += '\n';
      n.childNodes.forEach(walk);
      if (block && !out.endsWith('\n')) out += '\n';
    };
    nodes.forEach(walk);
    return out.replace(/\u00a0/g, ' ').replace(/\n{3,}/g, '\n\n').trim();
  }

  const readDraft = (editor) => toText(splitDraft(editor).keep);

  // The message being replied to (Gmail keeps it in .gmail_quote inside the editor).
  function readQuoted(editor) {
    if (A.quoteMode === 'tail') {
      const t = toText(splitDraft(editor).tail.map((n) => n.cloneNode(true)));
      return t.slice(0, 6000);
    }
    const q = editor.querySelector(A.quoteSel);
    return q ? toText([q.cloneNode(true)]).slice(0, 6000) : '';
  }

  // Inline replies may not have the quote inside the editor; fall back to the latest opened message in the thread.
  function readThread() {
    if (!A.messageSel) return '';
    const all = document.querySelectorAll(A.messageSel);
    for (let i = all.length - 1; i >= 0; i--) {
      if (all[i].closest(EDITOR_SEL)) continue;
      const t = toText([all[i].cloneNode(true)]);
      if (t) return t.slice(0, 6000);
    }
    return '';
  }

  function fireInput(editor, data) {
    try {
      editor.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertReplacementText', data: data || null }));
    } catch (_) {
      editor.dispatchEvent(new Event('input', { bubbles: true }));
    }
  }

  function replaceDraft(editor, text) {
    const html = textToHtml(text);
    editor.focus();
    const { tail } = splitDraft(editor);
    const sel = window.getSelection();
    const r = document.createRange();
    r.setStart(editor, 0);
    if (tail.length) r.setEndBefore(tail[0]); else r.setEnd(editor, editor.childNodes.length);
    sel.removeAllRanges();
    sel.addRange(r);
    let ok = false;
    try { ok = document.execCommand('insertHTML', false, html); } catch (_) {}
    if (ok && norm(readDraft(editor)) === norm(text)) return true;

    const parts = splitDraft(editor);
    const before = parts.tail[0] || null;
    parts.keep.forEach((n) => n.remove());
    const tpl = document.createElement('template');
    tpl.innerHTML = html;
    editor.insertBefore(tpl.content, before);
    fireInput(editor, text);
    return norm(readDraft(editor)) === norm(text);
  }

  function replaceSelection(editor, range, text) {
    const sel = window.getSelection();
    editor.focus();
    sel.removeAllRanges();
    sel.addRange(range);
    const html = text.split('\n').map(esc).join('<br>');
    let ok = false;
    try { ok = document.execCommand('insertHTML', false, html); } catch (_) {}
    return ok && norm(readDraft(editor)).includes(norm(text));
  }

  function restoreDraft(editor, html) {
    editor.innerHTML = html;
    editor.focus();
    fireInput(editor, null);
  }

  /* ---------- word diff ---------- */
  function diffWords(a, b) {
    const A = a.split(/(\s+)/).filter((x) => x !== '');
    const B = b.split(/(\s+)/).filter((x) => x !== '');
    const n = A.length;
    const m = B.length;
    if (n * m > 3e6 || n > 60000 || m > 60000) return null;
    const w = m + 1;
    const dp = new Uint16Array((n + 1) * w);
    for (let i = n - 1; i >= 0; i--) {
      for (let j = m - 1; j >= 0; j--) {
        dp[i * w + j] = A[i] === B[j] ? dp[(i + 1) * w + j + 1] + 1 : Math.max(dp[(i + 1) * w + j], dp[i * w + j + 1]);
      }
    }
    const out = [];
    const push = (t, s) => { const l = out[out.length - 1]; if (l && l.t === t) l.s += s; else out.push({ t, s }); };
    let i = 0;
    let j = 0;
    while (i < n && j < m) {
      if (A[i] === B[j]) { push('eq', A[i]); i++; j++; }
      else if (dp[(i + 1) * w + j] >= dp[i * w + j + 1]) { push('del', A[i]); i++; }
      else { push('ins', B[j]); j++; }
    }
    while (i < n) push('del', A[i++]);
    while (j < m) push('ins', B[j++]);
    return out;
  }

  function renderDiff(body, original, text) {
    const ops = diffWords(original, text);
    if (!ops) { body.textContent = 'This email is too long to compare word by word.'; return; }
    if (!ops.some((o) => o.t !== 'eq')) { body.textContent = 'No changes.'; return; }
    const legend = el('div', 'legend');
    legend.append(el('span', '', 'Added'), el('span', '', 'Removed'));
    legend.children[0].style.cssText = 'background:#111;color:#fff;border-radius:3px;padding:2px 4px';
    legend.children[1].style.cssText = 'text-decoration:line-through;color:#999;padding:2px 4px';
    body.append(legend);
    ops.forEach((o) => {
      if (o.t === 'eq') body.append(document.createTextNode(o.s));
      else body.append(el(o.t === 'ins' ? 'ins' : 'del', '', o.s));
    });
  }

  /* ---------- messaging ---------- */
  function send(msg) {
    return new Promise((resolve) => {
      const fail = () => resolve({ ok: false, error: 'SayItBetter was updated or restarted. Reload this Gmail tab and try again.' });
      try {
        chrome.runtime.sendMessage(msg, (r) => {
          if (chrome.runtime.lastError || !r) fail(); else resolve(r);
        });
      } catch (_) { fail(); }
    });
  }

  /* ---------- confetti ---------- */
  function fireConfetti(rect) {
    if (typeof window.confetti !== 'function' || !window.confetti.create) return;
    const host = document.createElement('div');
    host.style.cssText = 'all:initial;position:fixed;inset:0;z-index:2147483001;pointer-events:none;';
    const canvas = document.createElement('canvas');
    canvas.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;pointer-events:none;';
    host.appendChild(canvas);
    document.documentElement.appendChild(host);
    const fire = window.confetti.create(canvas, { resize: true, useWorker: false });
    const ox = Math.min(Math.max((rect.left + rect.width / 2) / window.innerWidth, 0.05), 0.95);
    const oy = Math.min(Math.max(rect.top / window.innerHeight, 0.05), 0.95);
    const base = { origin: { x: ox, y: oy }, colors: CONFETTI_COLORS, ticks: 130, gravity: 1.1, scalar: 0.9, disableForReducedMotion: true };
    Promise.all([
      fire(Object.assign({}, base, { particleCount: 34, angle: 70, spread: 55, startVelocity: 38 })),
      fire(Object.assign({}, base, { particleCount: 34, angle: 110, spread: 55, startVelocity: 38 }))
    ]).then(() => host.remove(), () => host.remove());
    setTimeout(() => host.remove(), 4000);
  }

  /* ---------- instance UI ---------- */
  function createInstance(editor) {
    const host = document.createElement('sayitbetter-root');
    host.style.cssText = 'all:initial;position:fixed;inset:0;z-index:2147483000;pointer-events:none;';
    // Keep keystrokes typed in our panels from reaching Gmail's bubble-phase shortcut handlers.
    ['keydown', 'keyup', 'keypress'].forEach((t) => host.addEventListener(t, (e) => e.stopPropagation()));
    const shadow = host.attachShadow({ mode: 'closed' });
    shadow.innerHTML =
      '<style>' + CSS + '</style><div class="root">' +
      '<div class="qbar" hidden role="toolbar" aria-label="Quick actions for selected text"></div>' +
      '<div class="dock hidden" style="display:none"><div class="slot"></div><div class="row">' +
      '<button class="cancel" type="button" hidden aria-label="Cancel">\u00d7</button>' +
      '<button class="more" type="button" aria-haspopup="menu" aria-expanded="false" aria-label="More options: tone, reply, subject lines">' + CHEVRON + '</button>' +
      '<button class="btn rbtn" type="button" hidden aria-label="Draft a reply with SayItBetter">' + REPLY + '<span>Reply</span></button>' +
      '<button class="btn polish" type="button" aria-label="Polish email with SayItBetter">' + SPARKLE + '<span class="label">Polish email</span></button>' +
      '</div></div></div>';
    const q = (s) => shadow.querySelector(s);
    const inst = {
      id: nextId++, editor, host,
      root: q('.root'), dock: q('.dock'), slot: q('.slot'), btn: q('.btn.polish'), reply: q('.rbtn'), label: q('.label'), cancel: q('.cancel'), more: q('.more'), qbar: q('.qbar'),
      busy: false, visible: false, lastOutput: null, reqId: null, cancelled: false, toastTimer: 0, hideTimer: 0, ro: null, roTarget: null,
      tone: null, menuOpen: false, last: null, sel: null, isReply: false, caret: null
    };
    inst.btn.addEventListener('click', () => polish(inst));
    inst.reply.addEventListener('click', () => draftReply(inst));
    inst.cancel.addEventListener('click', () => cancelRequest(inst));
    inst.more.addEventListener('click', () => (inst.menuOpen ? closeMenu(inst, true) : openMenu(inst)));
    inst.slot.addEventListener('keydown', (e) => { if (e.key === 'Escape') { clearSlot(inst); inst.more.focus(); } });
    inst.qbar.addEventListener('mousedown', (e) => e.preventDefault()); // keep the editor selection
    document.documentElement.appendChild(host);
    buildQbar(inst);
    applyAppearance(inst);
    instances.set(editor, inst);
    return inst;
  }

  function buildQbar(inst) {
    inst.qbar.textContent = '';
    QUICK.forEach(([action, label]) => {
      const b = el('button', 'qb', label);
      b.addEventListener('click', () => runQuick(inst, action));
      inst.qbar.append(b);
    });
    const lang = langName();
    if (lang) {
      const b = el('button', 'qb', '\u2192 ' + lang);
      b.addEventListener('click', () => runQuick(inst, 'translate'));
      inst.qbar.append(b);
    }
  }

  function applyAppearance(inst) {
    inst.root.classList.toggle('light', settings.buttonTheme === 'light');
    inst.root.classList.toggle('rm', prefersReduced());
    inst.dock.classList.toggle('left', settings.buttonSide === 'left');
    if (!inst.busy) inst.label.textContent = idleLabel(inst);
    buildQbar(inst);
  }

  function destroyInstance(inst) {
    instances.delete(inst.editor);
    clearTimeout(inst.toastTimer);
    clearTimeout(inst.hideTimer);
    if (inst.ro) inst.ro.disconnect();
    if (inst.busy && inst.reqId) send({ type: 'cancel', id: inst.reqId });
    inst.dock.classList.add('hidden');
    inst.qbar.hidden = true;
    setTimeout(() => inst.host.remove(), 320);
  }

  function setVisible(inst, v) {
    if (v === inst.visible) return;
    inst.visible = v;
    clearTimeout(inst.hideTimer);
    if (v) {
      inst.dock.style.display = 'flex';
      inst.dock.classList.add('hidden');
      void inst.dock.offsetWidth;
      inst.dock.classList.remove('hidden');
    } else {
      inst.dock.classList.add('hidden');
      inst.hideTimer = setTimeout(() => { if (!inst.visible) inst.dock.style.display = 'none'; }, 320);
    }
  }

  const containerOf = (inst) => inst.editor.closest(A.containerSel);

  /* ---------- is this editor a reply? (the Reply button only shows for replies) ---------- */
  function isReply(inst) {
    const ed = inst.editor;
    const subj = findSubject(inst);
    const subject = subj ? subj.value : '';
    if (/^\s*(fwd?|fw)\s*:/i.test(subject)) return false;          // forwards are not replies
    if (ed.querySelector(A.quoteSel)) return true;                  // quoted message inside the editor
    if (/^\s*re\s*:/i.test(subject)) return true;                   // "Re:" subject
    if (A.inlineIsReply && !containerOf(inst)) return true;         // Gmail: inline editors are always replies
    return false;
  }

  function syncReplyUi(inst) {
    const r = isReply(inst);
    if (r !== inst.isReply) {
      inst.isReply = r;
      inst.reply.hidden = !r;
      if (!r && inst.menuOpen) clearSlot(inst);
    }
  }

  function position(inst) {
    const ed = inst.editor;
    if (!ed.isConnected) return;
    syncReplyUi(inst);
    const dlg = containerOf(inst);
    const rect = (dlg || ed).getBoundingClientRect();
    const vw = document.documentElement.clientWidth;
    const vh = document.documentElement.clientHeight;
    // Compose dialogs are big; inline replies start as a line or two (until "trimmed content" is expanded), so they need a far lower height bar.
    const minH = dlg ? 150 : 24;
    const shown = ed.offsetParent !== null && rect.width > 220 && rect.height > minH && rect.bottom > 60 && rect.top < vh - 40 && rect.right > 40 && rect.left < vw - 40;
    if (!shown) { setVisible(inst, false); return; }
    const target = dlg || ed;
    if (inst.roTarget !== target) {
      if (inst.ro) inst.ro.disconnect();
      inst.ro = new ResizeObserver(() => schedulePosition());
      inst.ro.observe(target);
      inst.roTarget = target;
    }
    let y;
    if (dlg || rect.height >= 130) {
      const bottomEdge = Math.min(rect.bottom, vh) - (dlg ? 66 : 12);
      y = Math.max(bottomEdge, rect.top + 90);
    } else if (rect.top - 8 > 70) {
      y = rect.top - 8;                      // short inline reply: float just above it so it never covers the text
    } else {
      y = Math.min(rect.bottom, vh) - 12;    // no room above (editor at top of the screen)
    }
    // Panels open upward by default. If there is little room above but more below, flip the dock so panels open downward.
    const rowBottom = Math.min(Math.max(y, 60), vh - 8);
    const rowEl = inst.dock.querySelector('.row');
    const rowH = (rowEl && rowEl.offsetHeight) || 40;
    const above = rowBottom - rowH - 12;
    const below = vh - rowBottom - 12;
    const down = above < 420 && below > above;
    inst.dock.classList.toggle('down', down);
    if (down) {
      inst.dock.style.bottom = 'auto';
      inst.dock.style.top = Math.max(rowBottom - rowH, 8) + 'px';
      inst.dock.style.setProperty('--pmax', Math.max(below - 10, 200) + 'px');
    } else {
      inst.dock.style.top = 'auto';
      inst.dock.style.bottom = Math.max(vh - y, 8) + 'px';
      inst.dock.style.setProperty('--pmax', Math.max(above, 200) + 'px');
    }
    if (settings.buttonSide === 'left') {
      inst.dock.style.right = 'auto';
      inst.dock.style.left = Math.max(rect.left + 16, 8) + 'px';
    } else {
      inst.dock.style.left = 'auto';
      inst.dock.style.right = Math.max(vw - Math.min(rect.right, vw) + 16, 8) + 'px';
    }
    setVisible(inst, true);
  }

  function schedulePosition() {
    if (rafPending) return;
    rafPending = true;
    requestAnimationFrame(() => {
      rafPending = false;
      instances.forEach(position);
    });
  }

  /* ---------- slot: toast / menu / panels ---------- */
  function clearSlot(inst) {
    clearTimeout(inst.toastTimer);
    inst.slot.textContent = '';
    inst.menuOpen = false;
    inst.more.setAttribute('aria-expanded', 'false');
  }

  function toast(inst, kind, message, actions, ttl) {
    clearSlot(inst);
    const t = el('div', 'toast');
    t.setAttribute('role', kind === 'error' ? 'alert' : 'status');
    t.append(el('span', 'msg', message));
    (actions || []).forEach((a) => {
      const b = el('button', 'tbtn', a.label);
      b.addEventListener('click', () => { clearSlot(inst); a.run && a.run(); });
      t.append(b);
    });
    inst.slot.append(t);
    if (ttl) inst.toastTimer = setTimeout(() => clearSlot(inst), ttl);
  }

  function showPanel(inst, { title, views, actions, startIndex, tweaks }) {
    clearSlot(inst);
    const p = el('div', 'panel');
    p.setAttribute('role', 'dialog');
    p.setAttribute('aria-label', title);
    const head = el('div', 'phead');
    head.append(el('h3', '', title));
    const body = el('div', 'pbody');
    const tabs = [];
    const select = (i) => {
      body.textContent = '';
      views[i].render(body);
      tabs.forEach((t, j) => { t.classList.toggle('on', i === j); t.setAttribute('aria-selected', String(i === j)); });
    };
    if (views.length > 1) {
      const tl = el('div', 'tabs');
      tl.setAttribute('role', 'tablist');
      views.forEach((v, i) => {
        const b = el('button', 'tab', v.label);
        b.setAttribute('role', 'tab');
        b.addEventListener('click', () => select(i));
        tabs.push(b);
        tl.append(b);
      });
      head.append(tl);
    }
    const bar = el('div', 'actions');
    actions.forEach((a) => {
      const b = el('button', 'pbtn' + (a.primary ? ' primary' : ''), a.label);
      b.addEventListener('click', () => { if (!a.keep) clearSlot(inst); a.run && a.run(); });
      bar.append(b);
    });
    p.append(head, body);
    if (tweaks && tweaks.length) {
      const tw = el('div', 'tweaks');
      tw.append(el('span', 'lbl', 'Tweak'));
      tweaks.forEach((t) => {
        const b = el('button', 'tw', t.label);
        b.addEventListener('click', () => { clearSlot(inst); t.run(); });
        tw.append(b);
      });
      p.append(tw);
    }
    p.append(bar);
    inst.slot.append(p);
    select(startIndex || 0);
    const first = bar.querySelector('.primary') || bar.querySelector('.pbtn');
    if (first && !body.querySelector('textarea')) first.focus({ preventScroll: true });
    return { body };
  }

  /* ---------- tone / actions menu ---------- */
  function openMenu(inst) {
    if (inst.busy) return;
    clearSlot(inst);
    const m = el('div', 'menu');
    m.setAttribute('role', 'menu');
    m.setAttribute('aria-label', 'SayItBetter options');
    m.append(el('div', 'mhead', 'Tone for this email'));
    const def = el('button', 'mi');
    def.setAttribute('role', 'menuitemradio');
    def.setAttribute('aria-checked', String(!inst.tone));
    def.append(el('span', 'ck', '\u2713'), el('span', '', 'Default'), el('small', '', toneName(settings.tone)));
    def.addEventListener('click', () => { inst.tone = null; closeMenu(inst, true); applyAppearance(inst); });
    m.append(def);
    SIB.TONES.forEach(([v, label]) => {
      const b = el('button', 'mi');
      b.setAttribute('role', 'menuitemradio');
      b.setAttribute('aria-checked', String(inst.tone === v));
      b.append(el('span', 'ck', '\u2713'), el('span', '', label));
      b.addEventListener('click', () => { inst.tone = v; closeMenu(inst, true); applyAppearance(inst); });
      m.append(b);
    });
    m.append(el('div', 'sep'));
    const lib = el('button', 'mi');
    lib.setAttribute('role', 'menuitem');
    lib.append(el('span', 'ck'), el('span', '', 'Snippets & templates'));
    lib.addEventListener('click', () => { closeMenu(inst, false); openLibrary(inst, 0); });
    m.append(lib);
    if (isReply(inst)) {
      // Replies keep the original subject, so no subject-line suggestions here.
      const reply = el('button', 'mi');
      reply.setAttribute('role', 'menuitem');
      reply.append(el('span', 'ck'), el('span', '', 'Draft reply'));
      reply.addEventListener('click', () => { closeMenu(inst, false); draftReply(inst); });
      m.append(reply);
    } else {
      const subj = el('button', 'mi');
      subj.setAttribute('role', 'menuitem');
      subj.append(el('span', 'ck'), el('span', '', 'Suggest subject lines'));
      subj.addEventListener('click', () => { closeMenu(inst, false); suggestSubjects(inst); });
      m.append(subj);
    }
    m.addEventListener('keydown', (e) => {
      const items = [...m.querySelectorAll('.mi')];
      const i = items.indexOf(e.target.closest ? e.target.closest('.mi') : null);
      if (e.key === 'ArrowDown') { e.preventDefault(); items[(i + 1) % items.length].focus(); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); items[(i - 1 + items.length) % items.length].focus(); }
      else if (e.key === 'Home') { e.preventDefault(); items[0].focus(); }
      else if (e.key === 'End') { e.preventDefault(); items[items.length - 1].focus(); }
      else if (e.key === 'Tab') closeMenu(inst, false);
    });
    inst.slot.append(m);
    inst.menuOpen = true;
    inst.more.setAttribute('aria-expanded', 'true');
    const checked = m.querySelector('[aria-checked="true"]') || m.querySelector('.mi');
    checked.focus({ preventScroll: true });
  }

  function closeMenu(inst, refocus) {
    clearSlot(inst);
    if (refocus) inst.more.focus({ preventScroll: true });
  }

  document.addEventListener('pointerdown', (e) => {
    const path = e.composedPath();
    instances.forEach((inst) => { if (inst.menuOpen && !path.includes(inst.host)) clearSlot(inst); });
  }, true);

  /* ---------- busy state ---------- */
  const idleLabel = (inst) => (inst.tone ? 'Polish email \u00b7 ' + toneName(inst.tone) : 'Polish email');

  function setBusy(inst, busy, label) {
    inst.busy = busy;
    inst.btn.classList.toggle('busy', busy);
    inst.btn.setAttribute('aria-busy', String(busy));
    inst.cancel.hidden = !busy;
    inst.more.disabled = busy;
    inst.reply.disabled = busy;
    const icon = inst.btn.querySelector('svg, .spin');
    if (busy) {
      icon.replaceWith(el('span', 'spin'));
      inst.label.textContent = label || 'Making your email clearer...';
    } else {
      const tpl = document.createElement('template');
      tpl.innerHTML = SPARKLE;
      icon.replaceWith(tpl.content.firstChild);
      inst.label.textContent = idleLabel(inst);
    }
  }

  function cancelRequest(inst) {
    if (!inst.busy) return;
    inst.cancelled = true;
    send({ type: 'cancel', id: inst.reqId });
    setBusy(inst, false);
    toast(inst, 'info', 'Cancelled. Your draft was not changed.', [], 3500);
  }

  /* ---------- main flows ---------- */
  async function request(inst, type, payload, busyLabel) {
    clearSlot(inst);
    inst.cancelled = false;
    inst.reqId = 'r' + Date.now() + '-' + inst.id;
    setBusy(inst, true, busyLabel);
    const res = await send(Object.assign({ type, id: inst.reqId }, payload));
    if (inst.cancelled) return null;
    setBusy(inst, false);
    if (!res.ok && res.cancelled) return null;
    return res;
  }

  async function polish(inst) {
    if (inst.busy) return;
    const original = readDraft(inst.editor);
    if (!original) return toast(inst, 'error', 'Write a draft first, then polish it.', [], 5000);
    if (original.length > SIB.MAX_CHARS) return toast(inst, 'error', 'Draft is too long (max ' + SIB.MAX_CHARS + ' characters).', [], 6000);
    if (inst.lastOutput && norm(original) === norm(inst.lastOutput)) return toast(inst, 'info', 'This draft is already polished.', [], 3500);
    const retry = () => polish(inst);
    const res = await request(inst, 'polish', { text: original, tone: inst.tone });
    if (!res) return;
    if (!res.ok) return toast(inst, 'error', res.error || 'Something went wrong.', [{ label: 'Retry', run: retry }], 12000);
    handleResult(inst, { original, text: res.text, doneMsg: 'Email polished.', diff: true, celebrate: true, retry });
  }

  /* ---------- reply panel: quick replies, length, your own notes ---------- */
  function draftReply(inst) {
    if (inst.busy) return;
    openReplyPanel(inst);
  }

  function openReplyPanel(inst) {
    const context = readQuoted(inst.editor) || readThread();
    let length = SIB.LENGTHS.some((l) => l[0] === settings.replyLength) ? settings.replyLength : 'normal';
    const ta = el('textarea');
    ta.className = 'notes';
    ta.setAttribute('aria-label', 'What do you want to say?');
    ta.placeholder = 'e.g. say yes to Thursday, ask them to send the invoice first';
    ta.value = readDraft(inst.editor);
    const run = (starter) => {
      const notes = ta.value.trim();
      if (!starter && !notes) { ta.focus(); return; }
      clearSlot(inst);
      runReply(inst, { notes, context, starter, length });
    };
    ta.addEventListener('keydown', (e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); run(null); } });
    showPanel(inst, {
      title: 'Reply',
      views: [{ render: (body) => {
        body.append(el('span', 'lbl', 'Quick reply'));
        const chips = el('div', 'chipset');
        SIB.STARTERS.forEach(([id, label]) => {
          const b = el('button', 'chp', label);
          b.addEventListener('click', () => run(id));
          chips.append(b);
        });
        const seg = el('div', 'seg');
        seg.setAttribute('role', 'radiogroup');
        seg.setAttribute('aria-label', 'Reply length');
        SIB.LENGTHS.forEach(([id, label]) => {
          const b = el('button', 'sg', label);
          b.setAttribute('role', 'radio');
          b.setAttribute('aria-checked', String(id === length));
          b.addEventListener('click', () => {
            length = id;
            seg.querySelectorAll('.sg').forEach((x) => x.setAttribute('aria-checked', String(x === b)));
            settings.replyLength = id;
            try { chrome.storage.sync.set({ replyLength: id }); } catch (_) {}
          });
          seg.append(b);
        });
        const hint = (context ? 'A quick reply writes from the message above, and anything you type here is added as details. ' : 'No quoted message found, so replies are written from your notes. ') + 'Ctrl/Cmd+Enter to draft.';
        body.append(chips, el('span', 'lbl', 'Length'), seg, el('span', 'lbl', 'Or say it in your own words'), ta, el('span', 'hint', hint));
        setTimeout(() => ta.focus({ preventScroll: true }), 0);
      } }],
      actions: [{ label: 'Cancel' }, { label: 'Draft reply', primary: true, keep: true, run: () => run(null) }]
    });
  }

  async function runReply(inst, opts) {
    const original = readDraft(inst.editor);
    const retry = () => runReply(inst, opts);
    const res = await request(inst, 'reply', { instruction: opts.notes, context: opts.context, tone: inst.tone, starter: opts.starter || null, length: opts.length }, 'Drafting your reply...');
    if (!res) return;
    if (!res.ok) return toast(inst, 'error', res.error || 'Something went wrong.', [{ label: 'Retry', run: retry }], 12000);
    handleResult(inst, { original, text: res.text, doneMsg: 'Reply drafted.', diff: false, celebrate: false, retry });
  }

  function handleResult(inst, o) {
    if (!inst.editor.isConnected) return;
    if (norm(readDraft(inst.editor)) !== norm(o.original)) {
      return toast(inst, 'error', 'Your draft changed meanwhile, so nothing was replaced.', [{ label: 'Retry', run: o.retry }], 9000);
    }
    if (settings.previewBeforeReplace) return showResultPanel(inst, o, 'preview');
    applyResult(inst, o);
  }

  function undoLast(inst) {
    const l = inst.last;
    if (!l || !inst.editor.isConnected) return;
    restoreDraft(inst.editor, l.snapshot);
    inst.lastOutput = null;
    inst.last = null;
    toast(inst, 'info', 'Original restored.', [], 3000);
  }

  function applyResult(inst, o) {
    const editor = inst.editor;
    const snapshot = editor.innerHTML;
    let ok = false;
    try { ok = replaceDraft(editor, o.text); } catch (_) { ok = false; }
    if (!ok) {
      restoreDraft(editor, snapshot);
      return toast(inst, 'error', 'Could not update the Gmail draft. Your original text was kept.', [{ label: 'Retry', run: o.retry }], 10000);
    }
    inst.lastOutput = o.text;
    inst.last = { snapshot, original: o.original, text: o.text };
    const actions = [{ label: 'Undo', run: () => undoLast(inst) }];
    if (o.retry) actions.push({ label: 'Tweak', run: () => showResultPanel(inst, o, 'applied') });
    else if (o.diff) actions.push({ label: 'View changes', run: () => showResultPanel(inst, o, 'applied') });
    toast(inst, 'success', o.doneMsg, actions, 12000);
    if (o.celebrate && settings.confetti && !prefersReduced()) fireConfetti(inst.btn.getBoundingClientRect());
  }

  function showResultPanel(inst, o, mode) {
    const textView = { label: mode === 'preview' ? 'Polished' : 'Result', render: (b) => { b.textContent = o.text; } };
    const diffView = { label: 'Changes', render: (b) => renderDiff(b, o.original, o.text) };
    const views = o.diff ? (mode === 'preview' ? [textView, diffView] : [diffView, textView]) : [textView];
    const actions = mode === 'preview'
      ? [{ label: 'Discard', run: () => inst.editor.focus() }, { label: 'Replace draft', primary: true, run: () => applyResult(inst, o) }]
      : [{ label: 'Undo', run: () => undoLast(inst) }, { label: 'Close', primary: true }];
    const tweaks = !o.retry ? null : [
      { label: 'Try again', run: () => tweakAgain(inst, o, mode) },
      { label: 'Shorter', run: () => tweakRewrite(inst, o, mode, 'shorten') },
      { label: 'More formal', run: () => tweakRewrite(inst, o, mode, 'formal') }
    ];
    showPanel(inst, { title: mode === 'preview' ? 'Preview' : (o.diff ? 'Changes' : 'Result'), views, actions, tweaks });
  }

  /* ---------- regenerate & tweak ---------- */
  const draftMoved = (inst) => toast(inst, 'error', 'Your draft changed since, so nothing was replaced. Undo or edit it first.', [], 9000);

  function tweakAgain(inst, o, mode) {
    if (inst.busy) return;
    if (mode === 'applied') {
      if (!inst.editor.isConnected || !inst.last) return;
      if (norm(readDraft(inst.editor)) !== norm(o.text)) return draftMoved(inst);
      restoreDraft(inst.editor, inst.last.snapshot);   // back to the original so the retry starts from it
      inst.lastOutput = null;
      inst.last = null;
    }
    o.retry();
  }

  async function tweakRewrite(inst, o, mode, action) {
    if (inst.busy) return;
    if (mode === 'applied' && norm(readDraft(inst.editor)) !== norm(o.text)) return draftMoved(inst);
    const retry = () => tweakRewrite(inst, o, mode, action);
    const res = await request(inst, 'rewrite', { action, text: o.text }, action === 'shorten' ? 'Making it shorter...' : 'Making it more formal...');
    if (!res) return;
    if (!res.ok) return toast(inst, 'error', res.error || 'Something went wrong.', [{ label: 'Retry', run: retry }], 12000);
    const o2 = Object.assign({}, o, { text: res.text });
    if (mode === 'preview') return showResultPanel(inst, o2, 'preview');
    const editor = inst.editor;
    const first = inst.last;                       // keep the very first snapshot so Undo still restores the user's original
    const snapshot = editor.innerHTML;
    let ok = false;
    try { ok = replaceDraft(editor, res.text); } catch (_) { ok = false; }
    if (!ok) {
      restoreDraft(editor, snapshot);
      return toast(inst, 'error', 'Could not update the Gmail draft. Your text was kept.', [{ label: 'Retry', run: retry }], 10000);
    }
    inst.lastOutput = res.text;
    inst.last = { snapshot: first ? first.snapshot : snapshot, original: o.original, text: res.text };
    toast(inst, 'success', action === 'shorten' ? 'Made shorter.' : 'Made more formal.', [
      { label: 'Undo', run: () => undoLast(inst) },
      { label: 'Tweak', run: () => showResultPanel(inst, o2, 'applied') }
    ], 12000);
  }


  /* ---------- snippets, signatures & templates ---------- */
  const labelize = (v) => v.replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase());
  const previewOf = (t) => t.replace(/\s+/g, ' ').trim().slice(0, 90);

  function guessRecipientName(inst) {
    try {
      const root = containerOf(inst);
      if (!root) return '';
      const chip = root.querySelector('[email][data-name], [data-hovercard-id][data-name]');
      const n = chip && chip.getAttribute('data-name');
      return n ? n.trim().split(/\s+/)[0] : '';
    } catch (_) { return ''; }
  }

  // Remember the last caret position inside each editor so a click on our menu can insert there.
  function trackCaret() {
    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0 || !sel.anchorNode) return;
    const node = sel.anchorNode;
    const elNode = node.nodeType === 1 ? node : node.parentElement;
    if (!elNode || elNode.closest(PROTECTED_SEL)) return;
    for (const inst of instances.values()) {
      if (inst.editor === elNode || inst.editor.contains(elNode)) { inst.caret = sel.getRangeAt(0).cloneRange(); return; }
    }
  }

  // mode 'caret': inline at the cursor. mode 'end': as new lines after your own text, above any quoted reply.
  function insertText(inst, text, mode) {
    const editor = inst.editor;
    if (!editor.isConnected) return;
    const snapshot = editor.innerHTML;
    const hadText = !!readDraft(editor);
    editor.focus();
    let range = null;
    if (mode === 'caret' && inst.caret && editor.contains(inst.caret.startContainer)) range = inst.caret.cloneRange();
    if (!range) {
      const { tail } = splitDraft(editor);
      range = document.createRange();
      range.setStart(editor, 0);
      if (tail.length) range.setEndBefore(tail[0]); else range.setEnd(editor, editor.childNodes.length);
      range.collapse(false);
      mode = 'end';
    }
    const html = mode === 'caret' ? text.split('\n').map(esc).join('<br>') : textToHtml(hadText ? '\n' + text : text);
    const sel = window.getSelection();
    sel.removeAllRanges();
    sel.addRange(range);
    let ok = false;
    try { ok = document.execCommand('insertHTML', false, html); } catch (_) {}
    if (!ok) {
      try {
        range.deleteContents();
        const tpl = document.createElement('template');
        tpl.innerHTML = html;
        range.insertNode(tpl.content);
        fireInput(editor, text);
        ok = true;
      } catch (_) { ok = false; }
    }
    if (!ok || !norm(readDraft(editor)).includes(norm(text.split('\n')[0]))) {
      restoreDraft(editor, snapshot);
      return toast(inst, 'error', 'Could not insert that into the draft.', [], 7000);
    }
    inst.caret = null;
    inst.lastOutput = null;
    inst.last = { snapshot, original: '', text };
    toast(inst, 'success', 'Inserted.', [{ label: 'Undo', run: () => undoLast(inst) }], 8000);
  }

  function askTemplateVars(inst, t, vars) {
    const builtins = SIB.builtinVars();
    const inputs = {};
    const submit = () => {
      const vals = {};
      vars.forEach((v) => { vals[v] = inputs[v].value.trim(); });
      clearSlot(inst);
      insertText(inst, SIB.fillVars(t.text, vals), 'end');
    };
    showPanel(inst, {
      title: t.name,
      views: [{ render: (body) => {
        vars.forEach((v) => {
          const wrap = el('label', 'fld');
          const i = el('input');
          i.type = 'text';
          i.value = builtins[v] || (v === 'name' ? guessRecipientName(inst) : '');
          i.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); submit(); } });
          inputs[v] = i;
          wrap.append(el('span', '', labelize(v)), i);
          body.append(wrap);
        });
        body.append(el('span', 'hint', 'Leave a field empty to keep its {placeholder} in the text and fill it in yourself.'));
        const first = inputs[vars.find((v) => !inputs[v].value) || vars[0]];
        setTimeout(() => first.focus({ preventScroll: true }), 0);
      } }],
      actions: [{ label: 'Back', run: () => openLibrary(inst, 1) }, { label: 'Insert', primary: true, keep: true, run: submit }]
    });
  }

  async function openLibrary(inst, startIndex) {
    if (inst.busy) return;
    let lib;
    try { lib = await SIB.getLibrary(); } catch (_) { lib = { snippets: [], templates: [] }; }
    const manage = () => send({ type: 'openOptions', tab: 'library' });
    const empty = (what) => {
      const d = el('div', 'empty');
      d.append(el('span', 'hint', 'No ' + what + ' yet. Add some in SayItBetter settings.'));
      const b = el('button', 'pbtn', 'Open settings');
      b.addEventListener('click', manage);
      d.append(b);
      return d;
    };
    const rows = (body, list, what, pick) => {
      if (!list.length) return body.append(empty(what));
      list.forEach((item) => {
        const b = el('button', 'opt');
        b.append(el('span', 't', item.name + (item.kind === 'signature' ? ' \u00b7 signature' : '')), el('span', 'p', previewOf(item.text)));
        b.addEventListener('click', () => pick(item));
        body.append(b);
      });
    };
    showPanel(inst, {
      title: 'Insert',
      startIndex: startIndex || 0,
      views: [
        { label: 'Snippets', render: (body) => rows(body, lib.snippets, 'snippets', (sn) => { clearSlot(inst); insertText(inst, sn.text, sn.kind === 'signature' ? 'end' : 'caret'); }) },
        { label: 'Templates', render: (body) => rows(body, lib.templates, 'templates', (t) => {
          const vars = SIB.varsIn(t.text);
          if (vars.length) return askTemplateVars(inst, t, vars);
          clearSlot(inst);
          insertText(inst, t.text, 'end');
        }) }
      ],
      actions: [{ label: 'Manage', run: manage }, { label: 'Close', primary: true }]
    });
  }

  /* ---------- subject lines ---------- */
  function findSubject(inst) {
    const dlg = containerOf(inst);
    if (dlg) return dlg.querySelector(A.subjectSel);
    return A.subjectGlobal ? document.querySelector(A.subjectSel) : null;
  }

  function setSubject(input, value) {
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
    setter.call(input, value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new Event('change', { bubbles: true }));
  }

  async function suggestSubjects(inst) {
    if (inst.busy) return;
    const text = readDraft(inst.editor) || readQuoted(inst.editor).slice(0, 3000);
    if (!text) return toast(inst, 'error', 'Write your email first, then ask for subject lines.', [], 5000);
    const retry = () => suggestSubjects(inst);
    const res = await request(inst, 'subjects', { text: text.slice(0, SIB.MAX_CHARS) }, 'Writing subject lines...');
    if (!res) return;
    if (!res.ok) return toast(inst, 'error', res.error || 'Something went wrong.', [{ label: 'Retry', run: retry }], 12000);
    const input = findSubject(inst);
    showPanel(inst, {
      title: 'Subject lines',
      views: [{ render: (body) => {
        res.subjects.forEach((s) => {
          const b = el('button', 'opt', s);
          b.addEventListener('click', async () => {
            if (input && input.isConnected) {
              const prev = input.value;
              setSubject(input, s);
              toast(inst, 'success', 'Subject set.', [{ label: 'Undo', run: () => setSubject(input, prev) }], 8000);
            } else {
              let copied = false;
              try { await navigator.clipboard.writeText(s); copied = true; } catch (_) {}
              toast(inst, copied ? 'success' : 'error', copied ? 'Copied. Paste it into the subject field.' : 'Could not copy. Select and copy it manually.', [], 5000);
            }
          });
          body.append(b);
        });
        body.append(el('span', 'hint', input ? 'Click one to use it as the subject.' : 'This reply has no subject field. Click one to copy it.'));
      } }],
      actions: [{ label: 'Regenerate', run: retry }, { label: 'Close', primary: true }]
    });
  }

  /* ---------- quick actions on selection ---------- */
  function hideQbars(except) {
    instances.forEach((i) => { if (i !== except) i.qbar.hidden = true; });
  }

  function updateQuickBar() {
    selTimer = 0;
    const sel = window.getSelection();
    if (!settings.quickActions || !sel || sel.isCollapsed || sel.rangeCount === 0) return hideQbars();
    const range = sel.getRangeAt(0);
    const node = range.commonAncestorContainer;
    const elNode = node.nodeType === 1 ? node : node.parentElement;
    if (!elNode) return hideQbars();
    let target = null;
    for (const inst of instances.values()) {
      if (inst.editor === elNode || inst.editor.contains(elNode)) { target = inst; break; }
    }
    if (!target || target.busy || elNode.closest(PROTECTED_SEL)) return hideQbars();
    const text = sel.toString().trim();
    if (text.length < 3 || text.length > SIB.MAX_CHARS) return hideQbars();
    const rect = range.getBoundingClientRect();
    if (!rect || (!rect.width && !rect.height)) return hideQbars();
    hideQbars(target);
    target.sel = { range: range.cloneRange(), text };
    const vw = document.documentElement.clientWidth;
    const bar = target.qbar;
    const cx = Math.min(Math.max(rect.left + rect.width / 2, 170), vw - 170);
    bar.style.left = cx + 'px';
    if (rect.top > 70) { bar.style.top = rect.top - 8 + 'px'; bar.style.transform = 'translate(-50%,-100%)'; }
    else { bar.style.top = rect.bottom + 8 + 'px'; bar.style.transform = 'translate(-50%,0)'; }
    bar.hidden = false;
  }

  function scheduleQuickBar() {
    if (selTimer) return;
    selTimer = setTimeout(updateQuickBar, 120);
  }

  async function runQuick(inst, action) {
    if (inst.busy || !inst.sel) return;
    const { range, text } = inst.sel;
    inst.qbar.hidden = true;
    const retry = () => runQuick(inst, action);
    const res = await request(inst, 'rewrite', { action, text }, 'Rewriting selection...');
    if (!res) return;
    if (!res.ok) return toast(inst, 'error', res.error || 'Something went wrong.', [{ label: 'Retry', run: retry }], 12000);
    const editor = inst.editor;
    if (!editor.isConnected || range.toString().trim() !== text) {
      return toast(inst, 'error', 'The selection changed meanwhile, so nothing was replaced.', [{ label: 'Retry', run: retry }], 9000);
    }
    const snapshot = editor.innerHTML;
    let ok = false;
    try { ok = replaceSelection(editor, range, res.text); } catch (_) { ok = false; }
    if (!ok) {
      restoreDraft(editor, snapshot);
      return toast(inst, 'error', 'Could not update the selection. Your text was kept.', [{ label: 'Retry', run: retry }], 10000);
    }
    inst.last = { snapshot, original: text, text: res.text };
    inst.lastOutput = null;
    inst.sel = null;
    const o = { original: text, text: res.text, diff: true };
    toast(inst, 'success', 'Selection updated.', [
      { label: 'Undo', run: () => undoLast(inst) },
      { label: 'View changes', run: () => showResultPanel(inst, o, 'applied') }
    ], 12000);
  }

  /* ---------- detection ---------- */
  function scan() {
    scanTimer = 0;
    const addonOn = Array.isArray(settings.enabledAddons) && settings.enabledAddons.indexOf(ADDON.id) !== -1;
    if (!settings.floatingEnabled || !addonOn) {
      instances.forEach(destroyInstance);
      return;
    }
    const found = new Set(document.querySelectorAll(EDITOR_SEL));
    found.forEach((ed) => { if (!instances.has(ed)) createInstance(ed); });
    instances.forEach((inst, ed) => { if (!found.has(ed) || !ed.isConnected) destroyInstance(inst); });
    schedulePosition();
  }

  function scheduleScan() {
    if (scanTimer) return;
    scanTimer = setTimeout(scan, 150);
  }

  function onKeydown(e) {
    if (!settings.shortcuts || !e.altKey || !e.shiftKey || e.code !== 'KeyP') return;
    const a = document.activeElement;
    for (const inst of instances.values()) {
      if (inst.editor === a || inst.editor.contains(a)) {
        e.preventDefault();
        polish(inst);
        return;
      }
    }
  }

  function applySettings() {
    instances.forEach(applyAppearance);
    if (!settings.quickActions) hideQbars();
    scan();
  }

  async function init() {
    try { settings = await SIB.getSettings(); } catch (_) { return; }
    chrome.storage.onChanged.addListener((changes, area) => {
      if (area !== 'sync') return;
      Object.keys(changes).forEach((k) => { settings[k] = 'newValue' in changes[k] ? changes[k].newValue : SIB.DEFAULTS[k]; });
      applySettings();
    });
    new MutationObserver(scheduleScan).observe(document.body, { childList: true, subtree: true });
    window.addEventListener('resize', schedulePosition, { passive: true });
    window.addEventListener('scroll', () => { schedulePosition(); scheduleQuickBar(); }, { passive: true, capture: true });
    document.addEventListener('keydown', onKeydown, true);
    document.addEventListener('selectionchange', scheduleQuickBar);
    document.addEventListener('selectionchange', trackCaret);
    setInterval(() => { if (instances.size) schedulePosition(); }, 1000);
    scan();
  }

  init();
})();
