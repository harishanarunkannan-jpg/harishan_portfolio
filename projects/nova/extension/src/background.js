// Carries out commands that need the browser itself (tabs, zoom, opening
// sites) and passes page commands on to the content script.
const GMAIL = 'https://mail.google.com/mail/u/0/';
const ZOOM_STEP = 0.25;

chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true });

const q = encodeURIComponent;
const ok = (say, extra = {}) => ({ ok: true, say, ...extra });
const fail = (say) => ({ ok: false, say });

async function activeTab(windowId) {
  const where = windowId ? { active: true, windowId } : { active: true, lastFocusedWindow: true };
  const [tab] = await chrome.tabs.query(where);
  return tab;
}

async function step(tab, by) {
  const tabs = await chrome.tabs.query({ windowId: tab.windowId });
  if (tabs.length < 2) return fail('This is the only tab open.');
  const next = tabs[(tab.index + by + tabs.length) % tabs.length];
  await chrome.tabs.update(next.id, { active: true });
  return ok(next.title || 'Switched tab');
}

async function zoom(tab, change) {
  const now = await chrome.tabs.getZoom(tab.id);
  const next = change === 0 ? 1 : Math.min(3, Math.max(0.5, now + change));
  await chrome.tabs.setZoom(tab.id, next);
  return ok(`${Math.round(next * 100)} percent`);
}

async function open(tab, url, say) {
  await chrome.tabs.update(tab.id, { url });
  return ok(say);
}

// goBack and goForward reject when there is nowhere to go.
async function travel(go, say, problem) {
  try { await go(); return ok(say); } catch { return fail(problem); }
}

const actions = {
  'mail.open': (tab) => open(tab, GMAIL, 'Opening your email'),
  'mail.inbox': (tab) => open(tab, `${GMAIL}#inbox`, 'Back to your inbox'),
  'mail.search': (tab, { query }) => open(tab, `${GMAIL}#search/${q(query)}`, `Looking in your email for ${query}`),
  // Nova writes the draft and leaves pressing Send to the person.
  'mail.compose': async (tab, { to, subject, body }) => {
    const url = `https://mail.google.com/mail/?view=cm&fs=1&to=${q(to)}&su=${q(subject)}&body=${q(body)}`;
    await chrome.tabs.create({ url, index: tab.index + 1 });
    return ok('Here is your draft. Check who it goes to, then press Send yourself when you are happy with it.');
  },
  'youtube.search': (tab, { query }) => open(tab, `https://www.youtube.com/results?search_query=${q(query)}`, `Searching YouTube for ${query}`),
  'web.search': (tab, { query }) => open(tab, `https://www.google.com/search?q=${q(query)}`, `Searching for ${query}`),
  'nav.open': (tab, { url, name }) => open(tab, url, `Opening ${name}`),
  'nav.back': (tab) => travel(() => chrome.tabs.goBack(tab.id), 'Going back', 'There is no page to go back to.'),
  'nav.forward': (tab) => travel(() => chrome.tabs.goForward(tab.id), 'Going forward', 'There is no page to go forward to.'),
  'nav.reload': async (tab) => { await chrome.tabs.reload(tab.id); return ok('Reloading'); },
  'tab.new': async () => { await chrome.tabs.create({}); return ok('New tab'); },
  'tab.close': async (tab) => { await chrome.tabs.remove(tab.id); return ok('Closed. Say reopen the closed tab to get it back.'); },
  'tab.reopen': async () => travel(() => chrome.sessions.restore(), 'Here it is again', 'There is no closed tab to bring back.'),
  'tab.next': (tab) => step(tab, 1),
  'tab.previous': (tab) => step(tab, -1),
  'tab.number': async (tab, { n }) => {
    const tabs = await chrome.tabs.query({ windowId: tab.windowId });
    const target = tabs[n - 1];
    if (!target) return fail(`There ${tabs.length === 1 ? 'is only one tab' : `are only ${tabs.length} tabs`} open.`);
    await chrome.tabs.update(target.id, { active: true });
    return ok(target.title || `Tab ${n}`);
  },
  'tab.mute': async (tab) => { await chrome.tabs.update(tab.id, { muted: true }); return ok('Muted'); },
  'tab.unmute': async (tab) => { await chrome.tabs.update(tab.id, { muted: false }); return ok('Sound is on'); },
  'zoom.in': (tab) => zoom(tab, ZOOM_STEP),
  'zoom.out': (tab) => zoom(tab, -ZOOM_STEP),
  'zoom.reset': (tab) => zoom(tab, 0),
};

async function toPage(tab, message) {
  if (!/^https?:/.test(tab.url || '')) {
    return fail('I cannot work on this page. Say "open" and a website name to go somewhere else.');
  }
  try {
    return await chrome.tabs.sendMessage(tab.id, message);
  } catch {
    // The page was open before Nova was installed, so add the script now.
    try {
      await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ['src/gmail.js', 'src/content.js'] });
      return await chrome.tabs.sendMessage(tab.id, message);
    } catch {
      return fail('Chrome does not let me work on this page.');
    }
  }
}

export async function run({ id, where, args, windowId }) {
  const tab = await activeTab(windowId);
  if (!tab) return fail('I cannot find an open tab.');
  if (where === 'browser') return actions[id](tab, args);
  return toPage(tab, { nova: id, args });
}

chrome.runtime.onMessage.addListener((message, sender, reply) => {
  // Only Nova's own panel may give commands, never a web page.
  if (message?.type !== 'run' || !sender.url?.startsWith(chrome.runtime.getURL(''))) return false;
  run(message).then(reply, (error) => {
    console.error(error);
    reply(fail('Something went wrong with that. Please try again.'));
  });
  return true;
});
