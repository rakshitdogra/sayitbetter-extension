/* Shared constants + settings helpers (classic script: works in content script, service worker, and extension pages). */
var SIB = {
  VERSION: '1.4.0',
  MAX_CHARS: 8000,
  MAX_CUSTOM: 600,
  TONES: [['professional', 'Professional'], ['friendly', 'Friendly'], ['academic', 'Academic'], ['concise', 'Concise'], ['polite', 'Polite'], ['neutral', 'Neutral']],
  GROQ_BASE: 'https://api.groq.com/openai/v1',
  KEYS_URL: 'https://console.groq.com/keys',
  DEFAULTS: {
    // writing preferences
    tone: 'professional',
    outputLanguage: 'auto',
    customInstructions: '',
    preserveLength: false,
    concise: false,
    addGreeting: true,
    addSignoff: true,
    preserveFormatting: true,
    confetti: true,
    // general
    floatingEnabled: true,
    shortcuts: true,
    previewBeforeReplace: false,
    quickActions: true,
    // add-ons (ids from addons.js). Gmail is built in and on by default.
    enabledAddons: ['gmail'],
    // replies
    replyLength: 'normal',
    // provider
    model: 'llama-3.3-70b-versatile',
    // appearance
    buttonTheme: 'dark',
    buttonSide: 'right',
    settingsTheme: 'system',
    reduceMotion: false
  },
  // 'auto' keeps the language of the draft. Others rewrite (and translate if needed) into that language.
  LANGUAGES: [
    ['auto', 'Same as my draft (auto-detect)'],
    ['English', 'English'], ['Hindi', 'हिन्दी (Hindi)'], ['Spanish', 'Español (Spanish)'], ['French', 'Français (French)'],
    ['German', 'Deutsch (German)'], ['Portuguese', 'Português (Portuguese)'], ['Italian', 'Italiano (Italian)'], ['Dutch', 'Nederlands (Dutch)'],
    ['Arabic', 'العربية (Arabic)'], ['Bengali', 'বাংলা (Bengali)'], ['Urdu', 'اردو (Urdu)'], ['Tamil', 'தமிழ் (Tamil)'],
    ['Telugu', 'తెలుగు (Telugu)'], ['Marathi', 'मराठी (Marathi)'], ['Gujarati', 'ગુજરાતી (Gujarati)'], ['Punjabi', 'ਪੰਜਾਬੀ (Punjabi)'],
    ['Chinese (Simplified)', '简体中文 (Chinese, Simplified)'], ['Chinese (Traditional)', '繁體中文 (Chinese, Traditional)'],
    ['Japanese', '日本語 (Japanese)'], ['Korean', '한국어 (Korean)'], ['Russian', 'Русский (Russian)'], ['Turkish', 'Türkçe (Turkish)'],
    ['Indonesian', 'Bahasa Indonesia (Indonesian)'], ['Vietnamese', 'Tiếng Việt (Vietnamese)'], ['Thai', 'ไทย (Thai)'],
    ['Polish', 'Polski (Polish)'], ['Ukrainian', 'Українська (Ukrainian)'], ['Swedish', 'Svenska (Swedish)']
  ],
  // One-click reply intents (prompt wording lives in background.js) and reply lengths.
  STARTERS: [['accept', 'Accept'], ['decline', 'Decline politely'], ['info', 'Ask for more info'], ['thanks', 'Say thanks'], ['reschedule', 'Reschedule']],
  LENGTHS: [['short', 'Short'], ['normal', 'Normal'], ['detailed', 'Detailed']],
  // Saved snippets/signatures and templates: one storage.sync key per item (sync allows 8 KB per item).
  LIB: { SNIPPET: 'snip_', TEMPLATE: 'tpl_', MAX_ITEMS: 25, MAX_NAME: 40, MAX_TEXT: 1500 },
  getSettings: function () {
    return chrome.storage.sync.get(null).then(function (s) {
      return Object.assign({}, SIB.DEFAULTS, s);
    });
  }
};

/* ---------- snippets & templates ---------- */
SIB.newId = function () { return Date.now().toString(36) + Math.random().toString(36).slice(2, 6); };

SIB.getLibrary = function () {
  return chrome.storage.sync.get(null).then(function (all) {
    var out = { snippets: [], templates: [] };
    Object.keys(all).forEach(function (k) {
      var v = all[k];
      if (!v || typeof v !== 'object' || typeof v.text !== 'string') return;
      if (k.indexOf(SIB.LIB.SNIPPET) === 0) out.snippets.push(v);
      else if (k.indexOf(SIB.LIB.TEMPLATE) === 0) out.templates.push(v);
    });
    var by = function (a, b) { return (a.created || 0) - (b.created || 0); };
    out.snippets.sort(by);
    out.templates.sort(by);
    return out;
  });
};

SIB.saveItem = function (kind, item) {
  var o = {};
  o[(kind === 'template' ? SIB.LIB.TEMPLATE : SIB.LIB.SNIPPET) + item.id] = item;
  return chrome.storage.sync.set(o);
};

SIB.deleteItem = function (kind, id) {
  return chrome.storage.sync.remove((kind === 'template' ? SIB.LIB.TEMPLATE : SIB.LIB.SNIPPET) + id);
};

// Template variables look like {name}. Built-ins are pre-filled (and editable); others are asked for.
SIB.VAR_RE = /\{([A-Za-z][A-Za-z0-9_]{0,23})\}/g;

SIB.builtinVars = function (now) {
  now = now || new Date();
  var tom = new Date(now.getTime() + 86400000);
  var long = { day: 'numeric', month: 'long', year: 'numeric' };
  var wd = now.toLocaleDateString(undefined, { weekday: 'long' });
  return {
    date: now.toLocaleDateString(undefined, long),
    today: now.toLocaleDateString(undefined, long),
    time: now.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }),
    weekday: wd,
    day: wd,
    tomorrow: tom.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' })
  };
};

SIB.varsIn = function (text) {
  var seen = [];
  String(text).replace(SIB.VAR_RE, function (m, n) {
    var k = n.toLowerCase();
    if (seen.indexOf(k) === -1) seen.push(k);
    return m;
  });
  return seen;
};

// Empty values leave the {placeholder} in the text so it is easy to spot and finish by hand.
SIB.fillVars = function (text, vals) {
  return String(text).replace(SIB.VAR_RE, function (m, n) {
    var v = vals[n.toLowerCase()];
    return v ? v : m;
  });
};
