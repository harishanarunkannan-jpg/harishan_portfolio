// Everything Nova knows about Gmail's page layout, kept in one place because
// Gmail can change it at any time.
globalThis.novaGmail ??= (() => {
  const SELECTORS = {
    row: 'tr.zA',
    sender: '.yW [email], .yW .zF, .yW .yP',
    subject: '.bog',
    snippet: '.y2',
    openSubject: 'h2.hP',
    openSender: '.gD',
    openBody: '.a3s',
    reply: '[role="button"][aria-label^="Reply"], .ams.bkH',
    editor: 'div[contenteditable="true"][aria-label*="Message Body"], div[contenteditable="true"][role="textbox"]',
  };
  const shown = (el) => el.getClientRects().length > 0;
  const all = (sel, root = document) => [...root.querySelectorAll(sel)].filter(shown);
  const words = (el) => (el?.innerText || '').replace(/\s+/g, ' ').trim();

  return {
    here: () => location.hostname === 'mail.google.com',
    list: () => all(SELECTORS.row).map((row) => ({
      row,
      unread: row.classList.contains('zE'),
      sender: words(row.querySelector(SELECTORS.sender)) || 'Unknown sender',
      subject: words(row.querySelector(SELECTORS.subject)) || 'no subject',
      snippet: words(row.querySelector(SELECTORS.snippet)).replace(/^[-–\s]+/, ''),
    })),
    open: () => {
      const bodies = all(SELECTORS.openBody);
      if (bodies.length === 0) return null;
      return {
        subject: words(all(SELECTORS.openSubject)[0]) || 'no subject',
        sender: words(all(SELECTORS.openSender).at(-1)) || 'Unknown sender',
        body: words(bodies.at(-1)),
      };
    },
    replyButton: () => all(SELECTORS.reply).at(-1),
    editor: () => all(SELECTORS.editor).at(-1),
  };
})();
