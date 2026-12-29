// Runs inside each web page and carries out the page commands: numbered links,
// typing, reading, scrolling, video controls, Gmail and hover-to-click.
if (!globalThis.novaLoaded) {
  globalThis.novaLoaded = true;
  (() => {
    const MAX_NUMBERS = 99;
    const CLICKABLE = 'a[href], button, input:not([type="hidden"]), select, textarea, summary, label[for], '
      + '[role="button"], [role="link"], [role="tab"], [role="menuitem"], [role="checkbox"], [role="radio"], '
      + '[role="switch"], [role="option"], [contenteditable="true"], [onclick]';
    const ok = (say, extra = {}) => ({ ok: true, say, ...extra });
    const fail = (say) => ({ ok: false, say });
    const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
    const tidy = (s) => (s || '').replace(/\s+/g, ' ').trim();
    const wait = (ms) => new Promise((done) => setTimeout(done, ms));

    // Nova's own drawing lives in a closed shadow root so that page styles
    // cannot break it and it cannot break the page.
    const host = document.createElement('nova-overlay');
    host.style.cssText = 'all:initial;position:fixed;inset:0;z-index:2147483647;pointer-events:none';
    host.setAttribute('aria-hidden', 'true');
    const layer = host.attachShadow({ mode: 'closed' });
    layer.innerHTML = `<style>
      .tag{position:fixed;min-width:22px;padding:2px 6px;box-sizing:border-box;border-radius:7px;background:#ffb703;color:#14202b;
        border:2px solid #14202b;font:700 17px/1.15 system-ui,sans-serif;text-align:center}
      .ring{position:fixed;width:56px;height:56px;margin:-28px 0 0 -28px}
      .ring circle{fill:none;stroke-width:7}
      .ring .back{stroke:#14202b;opacity:.75}
      .ring .fill{stroke:#ffb703;stroke-width:5;stroke-dasharray:138;stroke-dashoffset:138;transform:rotate(-90deg);transform-origin:50% 50%}
      .found{position:fixed;border:4px solid #ffb703;outline:2px solid #14202b;border-radius:8px}
    </style><div id="tags"></div><div id="extra"></div>`;
    const tags = layer.getElementById('tags');
    const extra = layer.getElementById('extra');
    const attach = () => { if (!host.isConnected) document.documentElement.append(host); };

    // --- Finding things that can be clicked ---------------------------------
    function visibleBox(el) {
      const box = [...el.getClientRects()].find((r) => r.width >= 4 && r.height >= 4);
      if (!box || box.bottom <= 0 || box.right <= 0 || box.top >= innerHeight || box.left >= innerWidth) return null;
      const style = getComputedStyle(el);
      if (style.visibility === 'hidden' || Number(style.opacity) === 0 || el.disabled) return null;
      // Skip anything scrolled out of sight inside a smaller box.
      for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) {
        if (getComputedStyle(p).overflow === 'visible') continue;
        const edge = p.getBoundingClientRect();
        if (box.right <= edge.left + 4 || box.left >= edge.right - 4 || box.bottom <= edge.top + 4 || box.top >= edge.bottom - 4) return null;
      }
      // Skip anything covered by a menu or pop-up.
      const x = Math.min(innerWidth - 1, Math.max(0, box.left + box.width / 2));
      const y = Math.min(innerHeight - 1, Math.max(0, box.top + box.height / 2));
      const top = el.getRootNode().elementFromPoint?.(x, y);
      if (top && top !== el && !el.contains(top) && !top.contains(el)) return null;
      return box;
    }

    function targets({ onScreen = true } = {}) {
      const list = [];
      for (const el of document.querySelectorAll(CLICKABLE)) {
        const box = onScreen ? visibleBox(el) : el.getClientRects()[0];
        if (!box) continue;
        // A button inside a link is one target for the person, not two.
        if (list.some((t) => t.el.contains(el) && !el.matches('input, select, textarea'))) continue;
        list.push({ el, box });
      }
      return list;
    }

    const label = (el) => tidy(el.getAttribute('aria-label') || el.innerText || el.value || el.placeholder
      || el.title || el.querySelector?.('img[alt]')?.alt || el.labels?.[0]?.innerText);

    // --- Numbers ----------------------------------------------------------------
    let numbered = [];
    let page = 0;

    function hideNumbers() {
      numbered = [];
      tags.replaceChildren();
    }

    function showNumbers(startPage = 0) {
      hideNumbers();
      attach();
      const everything = targets();
      if (everything.length === 0) return fail('I do not see anything to click on this part of the page.');
      page = startPage * MAX_NUMBERS < everything.length ? startPage : 0;
      numbered = everything.slice(page * MAX_NUMBERS, (page + 1) * MAX_NUMBERS).map((t) => t.el);
      numbered.forEach((el, i) => {
        const box = visibleBox(el);
        const tag = document.createElement('div');
        tag.className = 'tag';
        tag.textContent = i + 1;
        tag.style.left = `${Math.min(innerWidth - 34, Math.max(0, box.left - 20))}px`;
        tag.style.top = `${Math.min(innerHeight - 26, Math.max(0, box.top - 10))}px`;
        tags.append(tag);
      });
      const more = everything.length > (page + 1) * MAX_NUMBERS;
      return ok(`${numbered.length} ${numbered.length === 1 ? 'choice' : 'choices'}. Say click and a number.${more ? ' Say more numbers for the rest.' : ''}`,
        { count: numbered.length, more });
    }

    function press(el) {
      const name = label(el) || 'that';
      el.scrollIntoView({ block: 'nearest' });
      if (el.matches('input:not([type="checkbox"], [type="radio"], [type="submit"], [type="button"]), textarea, select, [contenteditable="true"]')) {
        el.focus();
        remember(el);
        hideNumbers();
        return ok(`Ready to type in ${name}`);
      }
      hideNumbers();
      // Wait a moment so the answer gets back before the page changes.
      setTimeout(() => { el.focus?.({ preventScroll: true }); el.click(); }, 30);
      return ok(`Clicking ${name.slice(0, 80)}`);
    }

    function clickNumber({ n }) {
      if (numbered.length === 0) return fail('Say show numbers first, then pick one.');
      const el = numbered[n - 1];
      if (!el) return fail(`The numbers go up to ${numbered.length}.`);
      if (!el.isConnected) { showNumbers(); return fail('The page changed. Here are the new numbers.'); }
      return press(el);
    }

    function clickName({ name }) {
      const wanted = name.toLowerCase();
      const matches = targets({ onScreen: false }).map((t) => ({ el: t.el, name: label(t.el).toLowerCase() }));
      const hit = matches.find((m) => m.name === wanted)
        ?? matches.find((m) => m.name.startsWith(wanted))
        ?? matches.find((m) => m.name.includes(wanted));
      return hit ? press(hit.el) : fail(`I do not see ${name} on this page. Say show numbers to see your choices.`);
    }

    // --- Typing ---------------------------------------------------------------------
    const FIELD = 'input:not([type="hidden"], [type="checkbox"], [type="radio"], [type="submit"], [type="button"], [type="file"], [type="image"], [type="reset"], [type="range"], [type="color"]), textarea, [contenteditable="true"], [contenteditable=""]';
    let lastField = null;
    function remember(el) { if (el?.matches?.(FIELD)) lastField = el; }
    document.addEventListener('focusin', (e) => remember(e.composedPath()[0]), true);

    const fields = () => [...document.querySelectorAll(FIELD)].filter((el) => el.getClientRects().length && !el.disabled && !el.readOnly);

    function field() {
      const active = document.activeElement;
      if (active?.matches?.(FIELD)) return active;
      if (lastField?.isConnected) return lastField;
      const all = fields();
      return all.length === 1 ? all[0] : null;
    }

    // Uses the browser's own editing so that undo works and pages built with
    // React and similar tools notice the change.
    function edit(command, value) {
      const el = field();
      if (!el) return fail('Pick a text box first. Say show numbers to see them.');
      if (el.type === 'password') return fail('I do not type passwords, to keep them private. Please type this one yourself.');
      el.focus();
      if (command === 'clear') {
        if (el.select) el.select(); else getSelection().selectAllChildren(el);
        document.execCommand('delete');
        return ok('Cleared');
      }
      if (command === 'deleteWord') {
        const atEnd = getSelection();
        if (el.isContentEditable) { atEnd.selectAllChildren(el); atEnd.collapseToEnd(); atEnd.modify('extend', 'backward', 'word'); } else {
          const start = el.value.replace(/\s*\S+\s*$/, '').length;
          el.setSelectionRange(start, el.value.length);
        }
        document.execCommand('delete');
        return ok('Deleted');
      }
      const before = el.isContentEditable ? el.innerText : el.value;
      const space = before && !/\s$/.test(before) && !/^[\s.,?!]/.test(value) ? ' ' : '';
      if (value === '\n' && el.tagName === 'INPUT') return fail('This box only has one line.');
      document.execCommand('insertText', false, space + value);
      return ok(value === '\n' ? 'New line' : `Typed ${value}`);
    }

    function submit() {
      const el = field();
      if (!el) return fail('Pick a text box first.');
      el.focus();
      const options = { key: 'Enter', code: 'Enter', keyCode: 13, which: 13, bubbles: true, cancelable: true };
      setTimeout(() => {
        const go = el.dispatchEvent(new KeyboardEvent('keydown', options));
        el.dispatchEvent(new KeyboardEvent('keyup', options));
        if (go && el.form && el.tagName === 'INPUT') el.form.requestSubmit();
      }, 30);
      return ok('Pressing enter');
    }

    function moveField(by) {
      const all = fields();
      if (all.length === 0) return fail('There are no text boxes on this page.');
      const at = all.indexOf(field());
      const next = all[at === -1 ? 0 : (at + by + all.length) % all.length];
      next.focus();
      next.scrollIntoView({ block: 'center' });
      return ok(label(next) || 'Text box');
    }

    // --- Reading ------------------------------------------------------------------------
    function readPage() {
      const root = document.querySelector('article, main, [role="main"]') || document.body;
      const parts = [...root.querySelectorAll('h1, h2, h3, h4, p, li, blockquote')]
        .filter((el) => el.getClientRects().length && !el.closest('nav, footer, aside, [aria-hidden="true"]') && !el.querySelector('p, li'))
        .map((el) => tidy(el.innerText)).filter((s) => s.length > 1);
      const words = parts.join('\n') || tidy(root.innerText);
      return words ? ok(words, { reading: true }) : fail('I do not see any words to read here.');
    }

    function readHeadings() {
      const heads = [...document.querySelectorAll('h1, h2, h3')].filter((el) => el.getClientRects().length).map((el) => tidy(el.innerText)).filter(Boolean);
      return heads.length ? ok(heads.slice(0, 20).join('.\n'), { reading: true }) : fail('This page has no headings.');
    }

    function findWord({ query }) {
      extra.replaceChildren();
      getSelection().removeAllRanges();
      if (!window.find(query, false, false, true)) return fail(`I did not find ${query} on this page.`);
      const range = getSelection().getRangeAt(0);
      range.startContainer.parentElement.scrollIntoView({ block: 'center' });
      const box = range.getBoundingClientRect();
      attach();
      const mark = document.createElement('div');
      mark.className = 'found';
      mark.style.cssText = `left:${box.left - 8}px;top:${box.top - 6}px;width:${box.width + 8}px;height:${box.height + 4}px`;
      extra.append(mark);
      return ok(`Found ${query}`);
    }

    // --- Scrolling ---------------------------------------------------------------------------
    // Many sites scroll an inner panel instead of the page itself.
    function scroller() {
      const root = document.scrollingElement;
      if (root.scrollHeight > innerHeight + 4) return root;
      let el = document.elementFromPoint(innerWidth / 2, innerHeight / 2);
      for (; el; el = el.parentElement) {
        if (el.scrollHeight > el.clientHeight + 4 && /auto|scroll/.test(getComputedStyle(el).overflowY)) return el;
      }
      return root;
    }
    function scroll(top, say) {
      const el = scroller();
      const most = el.scrollHeight - el.clientHeight;
      const goal = Math.max(0, Math.min(most, top(el, most)));
      // A smooth scroll may still be settling, and nobody can see 4 pixels.
      if (Math.abs(goal - el.scrollTop) <= 4) return ok(goal < 2 ? 'This is the top' : 'This is the bottom');
      el.scrollTo({ top: goal, behavior: calm() ? 'instant' : 'smooth' });
      return ok(say);
    }

    // --- Video ---------------------------------------------------------------------------------
    function media(change) {
      const all = [...document.querySelectorAll('video, audio')];
      const el = all.find((m) => !m.paused) ?? all.sort((a, b) => b.clientWidth * b.clientHeight - a.clientWidth * a.clientHeight)[0];
      return el ? change(el) : fail('There is no video or music on this page.');
    }
    const seek = (by) => (m) => {
      m.currentTime = Math.max(0, Math.min(m.duration || Infinity, m.currentTime + by));
      return ok(`${by > 0 ? 'Ahead' : 'Back'} ${Math.abs(by)} seconds`);
    };
    const volume = (by) => (m) => {
      m.muted = false;
      m.volume = Math.max(0, Math.min(1, Math.round((m.volume + by) * 10) / 10));
      return ok(`Volume ${Math.round(m.volume * 100)} percent`);
    };

    // --- Gmail ------------------------------------------------------------------------------------
    const gmail = globalThis.novaGmail;
    const inGmail = (act) => (args) => (gmail.here() ? act(args) : fail('Say open my email first.'));

    function readInbox() {
      const mails = gmail.list().slice(0, 5);
      if (mails.length === 0) return fail('I do not see any emails here.');
      return ok(mails.map((m, i) => `Email ${i + 1}${m.unread ? ', new' : ''}, from ${m.sender}: ${m.subject}`).join('.\n'), { reading: true });
    }
    function openEmail({ n }) {
      const mail = gmail.list()[n - 1];
      if (!mail) return fail(`I do not see email ${n}.`);
      setTimeout(() => mail.row.click(), 30);
      return ok(`Opening ${mail.subject} from ${mail.sender}`);
    }
    function readEmail() {
      const mail = gmail.open();
      if (!mail) return fail('Open an email first. Say open email one.');
      return ok(`From ${mail.sender}. Subject: ${mail.subject}.\n${mail.body}`, { reading: true });
    }
    async function reply({ body }) {
      const button = gmail.replyButton();
      if (!button) return fail('Open an email first. Say open email one.');
      const already = gmail.editor();
      if (!already) button.click();
      for (let i = 0; i < 30 && !gmail.editor(); i += 1) await wait(100);
      const editor = gmail.editor();
      if (!editor) return fail('I could not open the reply box. Please press Reply yourself.');
      editor.focus();
      lastField = editor;
      if (body) document.execCommand('insertText', false, body);
      return ok(`${body ? 'I wrote your reply.' : 'Say type and then your words.'} Nothing is sent until you press Send yourself.`);
    }

    // --- Hover to click ----------------------------------------------------------------------------
    const hover = { on: false, ms: 1200, timer: 0, el: null, done: null };
    function cancelHover() {
      clearTimeout(hover.timer);
      hover.el = null;
      extra.querySelector('.ring')?.remove();
    }
    function onMove(e) {
      if (!hover.on) return;
      const el = e.target.closest?.(CLICKABLE) ?? null;
      if (el === hover.el) return;
      cancelHover();
      // After a click the pointer must leave before the same thing can be clicked again.
      if (el !== hover.done) hover.done = null;
      if (!el || el === hover.done || el.disabled) return;
      hover.el = el;
      attach();
      const box = document.createElement('div');
      box.className = 'ring';
      box.style.left = `${e.clientX}px`;
      box.style.top = `${e.clientY}px`;
      box.innerHTML = '<svg width="56" height="56"><circle class="back" cx="28" cy="28" r="22"/><circle class="fill" cx="28" cy="28" r="22"/></svg>';
      extra.append(box);
      box.querySelector('.fill').animate([{ strokeDashoffset: 138 }, { strokeDashoffset: 0 }], { duration: hover.ms, fill: 'forwards' });
      hover.timer = setTimeout(() => { hover.done = el; cancelHover(); press(el); }, hover.ms);
    }
    document.addEventListener('mousemove', onMove, { passive: true });
    document.addEventListener('mousedown', cancelHover, true);
    document.documentElement.addEventListener('mouseleave', cancelHover);

    function useSettings({ hoverClick = false, hoverMs = 1200 } = {}) {
      hover.on = hoverClick;
      hover.ms = hoverMs;
      if (!hoverClick) cancelHover();
    }
    chrome.storage.local.get('settings').then(({ settings }) => useSettings(settings));
    chrome.storage.onChanged.addListener((changes) => { if (changes.settings) useSettings(changes.settings.newValue); });

    // Numbers point at places on the screen, so take them away when things move.
    addEventListener('scroll', () => { if (numbered.length) hideNumbers(); extra.querySelector('.found')?.remove(); }, { capture: true, passive: true });
    addEventListener('resize', hideNumbers);

    const actions = {
      'numbers.show': () => showNumbers(0),
      'numbers.more': () => showNumbers(page + 1),
      'numbers.hide': () => { hideNumbers(); return ok('Numbers hidden'); },
      'click.number': clickNumber,
      'click.name': clickName,
      'text.type': ({ text }) => edit('insert', text),
      'text.newline': () => edit('insert', '\n'),
      'text.deleteWord': () => edit('deleteWord'),
      'text.clear': () => edit('clear'),
      'text.submit': submit,
      'text.nextField': () => moveField(1),
      'text.previousField': () => moveField(-1),
      'read.page': () => (gmail.here() && gmail.open() ? readEmail() : readPage()),
      'read.headings': readHeadings,
      'read.where': () => ok(`You are on ${document.title || location.hostname}, at ${location.hostname.replace(/^www\./, '')}`),
      'page.find': findWord,
      'scroll.down': () => scroll((el) => el.scrollTop + el.clientHeight * 0.8, 'Scrolling down'),
      'scroll.up': () => scroll((el) => el.scrollTop - el.clientHeight * 0.8, 'Scrolling up'),
      'scroll.top': () => scroll(() => 0, 'Going to the top'),
      'scroll.bottom': () => scroll((el, most) => most, 'Going to the bottom'),
      'media.play': () => media(async (m) => { try { await m.play(); return ok('Playing'); } catch { return fail('The browser needs you to press play once yourself.'); } }),
      'media.pause': () => media((m) => { m.pause(); return ok('Paused'); }),
      'media.forward': ({ seconds }) => media(seek(seconds)),
      'media.rewind': ({ seconds }) => media(seek(-seconds)),
      'media.restart': () => media((m) => { m.currentTime = 0; return ok('Starting over'); }),
      'media.louder': () => media(volume(0.2)),
      'media.quieter': () => media(volume(-0.2)),
      'mail.list': inGmail(readInbox),
      'mail.openNumber': inGmail(openEmail),
      'mail.read': inGmail(readEmail),
      'mail.reply': inGmail(reply),
    };

    chrome.runtime.onMessage.addListener((message, sender, answer) => {
      const act = actions[message?.nova];
      if (!act) return false;
      Promise.resolve().then(() => act(message.args || {})).then(answer, (error) => {
        console.error('Nova:', error);
        answer(fail('That did not work on this page.'));
      });
      return true;
    });
  })();
}
