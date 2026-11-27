(async () => {
  const s = await SIB.getSettings();
  if (s.settingsTheme !== 'system') document.documentElement.dataset.theme = s.settingsTheme;
  const lang = document.getElementById('lang');
  SIB.LANGUAGES.forEach(([v, label]) => {
    const o = document.createElement('option');
    o.value = v;
    o.textContent = v === 'auto' ? 'Same as draft' : label;
    lang.appendChild(o);
  });
  document.querySelectorAll('[data-key]').forEach((el) => {
    const k = el.dataset.key;
    if (el.type === 'checkbox') el.checked = !!s[k]; else el.value = s[k];
    el.addEventListener('change', () => chrome.storage.sync.set({ [k]: el.type === 'checkbox' ? el.checked : el.value }));
  });
  const { groqApiKey } = await chrome.storage.local.get('groqApiKey');
  document.getElementById('dot').className = 'dot' + (groqApiKey ? ' on' : '');
  document.getElementById('st').textContent = groqApiKey ? 'Ready \u00b7 ' + s.model : 'Add your Groq API key to get started';
  document.getElementById('open').addEventListener('click', () => {
    chrome.runtime.openOptionsPage();
    window.close();
  });
})();
