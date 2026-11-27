/* SayItBetter add-on catalogue (classic script: content script, service worker and options page).
 *
 * Each add-on = one webmail website. `adapter` tells content.js how to find the compose editor on that site.
 * To support a new site: add an entry below (hosts + adapter). Nothing else needs to change; the marketplace,
 * permission prompt and content-script registration are all driven from this list.
 *
 * status: 'builtin' (ships enabled, no extra permission) | 'beta' (selectors are best-effort) | 'soon' (not available yet)
 *
 * adapter fields
 *   editorSel      CSS selector for the compose body (contenteditable)
 *   protectedSel   quoted reply / signature blocks that must never be rewritten
 *   quoteSel       element that marks "this editor contains a quoted message" (=> it is a reply)
 *   quoteMode      'node' (default: read text of quoteSel) | 'tail' (read everything from the first protected node on)
 *   containerSel   the compose window wrapper, used for positioning
 *   subjectSel     the subject <input>
 *   subjectGlobal  true = look for the subject input anywhere on the page (sites without a compose dialog)
 *   messageSel     (optional) opened messages in the thread; used for inline replies that have no quote in the editor
 *   inlineIsReply  true = an editor outside the compose dialog is always a reply (Gmail only)
 */
SIB.ADDONS = [
  {
    id: 'gmail', name: 'Gmail', mono: 'G', status: 'builtin', builtin: true,
    tagline: 'Compose, reply and forward in Gmail.',
    description: 'The original SayItBetter experience. Adds the Polish email button to Gmail compose windows and a Reply button when you answer a message.',
    site: 'https://mail.google.com',
    hosts: ['mail.google.com'],
    features: ['Polish email button in every compose window', 'Reply button, shown only when you are answering a message', 'Per-email tone picker and subject-line suggestions', 'Quick actions on selected text'],
    note: 'Built in. Turning it off hides SayItBetter in Gmail until you switch it back on.',
    adapter: {
      editorSel: 'div[role="textbox"][g_editable="true"], div.Am.Al.editable[contenteditable="true"]',
      protectedSel: '.gmail_quote, .gmail_signature, .gmail_extra, [data-smartmail="gmail_signature"]',
      quoteSel: '.gmail_quote',
      containerSel: 'div[role="dialog"]',
      subjectSel: 'input[name="subjectbox"]',
      messageSel: 'div.a3s.aiL',
      inlineIsReply: true
    }
  },
  {
    id: 'outlook', name: 'Outlook', mono: 'O', status: 'beta',
    tagline: 'Outlook on the web (Microsoft 365, outlook.com).',
    description: 'Brings the Polish email and Reply buttons to Outlook on the web, for personal and work or school accounts.',
    site: 'https://outlook.live.com/mail/',
    hosts: ['outlook.live.com', 'outlook.office.com', 'outlook.office365.com'],
    features: ['Polish email button in new messages and replies', 'Reply button when a quoted message is present', 'Quoted history and signatures are never rewritten'],
    note: 'Beta: Outlook changes its page markup often. If the button does not appear, reload the tab.',
    adapter: {
      editorSel: 'div[role="textbox"][contenteditable="true"][aria-label*="Message body" i], div[id^="editorParent"] div[contenteditable="true"]',
      protectedSel: '#appendonsend, #divRplyFwdMsg, #Signature, #x_Signature, .gmail_quote, blockquote[type="cite"]',
      quoteSel: '#divRplyFwdMsg',
      quoteMode: 'tail',
      containerSel: 'div[role="dialog"]',
      subjectSel: 'input[aria-label="Add a subject"], input[placeholder="Add a subject"]',
      subjectGlobal: true
    }
  },
  {
    id: 'yahoo', name: 'Yahoo Mail', mono: 'Y', status: 'beta',
    tagline: 'Compose and reply in Yahoo Mail.',
    description: 'Adds the Polish email and Reply buttons to the Yahoo Mail composer.',
    site: 'https://mail.yahoo.com',
    hosts: ['mail.yahoo.com'],
    features: ['Polish email button in the composer', 'Reply button when a quoted message is present', 'Subject-line suggestions'],
    note: 'Beta: built from the public page structure and not yet tested across every Yahoo layout.',
    adapter: {
      editorSel: 'div[data-test-id="rte"][contenteditable="true"], div[contenteditable="true"][aria-label="Message body"]',
      protectedSel: '.yahoo_quoted, blockquote[type="cite"], .gmail_quote',
      quoteSel: '.yahoo_quoted, blockquote[type="cite"]',
      containerSel: 'div[role="dialog"]',
      subjectSel: 'input[data-test-id="compose-subject"], input[aria-label="Subject"]',
      subjectGlobal: true
    }
  },
  {
    id: 'fastmail', name: 'Fastmail', mono: 'F', status: 'beta',
    tagline: 'Compose and reply in Fastmail.',
    description: 'Adds the Polish email and Reply buttons to the Fastmail web app.',
    site: 'https://www.fastmail.com',
    hosts: ['app.fastmail.com'],
    features: ['Polish email button in the composer', 'Reply button when a quoted message is present', 'Subject-line suggestions'],
    note: 'Beta: built from the public page structure and not yet tested across every Fastmail layout.',
    adapter: {
      editorSel: '.v-Compose-body [contenteditable="true"], .v-Compose-body[contenteditable="true"]',
      protectedSel: 'blockquote[type="cite"], .gmail_quote',
      quoteSel: 'blockquote[type="cite"]',
      containerSel: 'div[role="dialog"]',
      subjectSel: 'input[name="subject"], input[aria-label="Subject"]',
      subjectGlobal: true
    }
  },
  {
    id: 'zoho', name: 'Zoho Mail', mono: 'Z', status: 'soon',
    tagline: 'Zoho Mail on the web.',
    description: 'Support for the Zoho Mail composer is planned.',
    site: 'https://mail.zoho.com',
    hosts: ['mail.zoho.com', 'mail.zoho.in', 'mail.zoho.eu'],
    features: ['Polish email and Reply buttons', 'Works on the .com, .in and .eu domains'],
    note: 'Not available yet: Zoho’s editor sits inside an embedded frame, which needs extra work.',
    adapter: null
  },
  {
    id: 'proton', name: 'Proton Mail', mono: 'P', status: 'soon',
    tagline: 'Proton Mail on the web.',
    description: 'Support for the Proton Mail composer is planned.',
    site: 'https://mail.proton.me',
    hosts: ['mail.proton.me'],
    features: ['Polish email and Reply buttons'],
    note: 'Not available yet: Proton’s composer runs in a sandboxed frame, which needs extra work.',
    adapter: null
  }
];

SIB.originsOf = function (addon) {
  return addon.hosts.map(function (h) { return 'https://' + h + '/*'; });
};

// The usable add-on (has an adapter) for a hostname, or null.
SIB.addonForHost = function (host) {
  for (var i = 0; i < SIB.ADDONS.length; i++) {
    var a = SIB.ADDONS[i];
    if (a.adapter && a.hosts.indexOf(host) !== -1) return a;
  }
  return null;
};

// Add-ons that need an optional permission and a registered content script.
SIB.installableAddons = function () {
  return SIB.ADDONS.filter(function (a) { return !a.builtin && a.adapter; });
};
