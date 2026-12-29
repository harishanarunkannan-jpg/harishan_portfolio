// The full list of things Nova understands in the browser, and the parser that
// turns a spoken sentence into one of them. This file has no browser calls, so
// it can be tested on its own with Node.
import { parseNumber } from './numbers.js';

const text = (name) => (m) => ({ [name]: m[1].trim() });
const number = (name, fallback) => (m) => {
  if (m[1] === undefined) return fallback === undefined ? null : { [name]: fallback };
  const n = parseNumber(m[1]);
  return n === null ? null : { [name]: n };
};

/**
 * Order matters: the first matching rule wins, so specific phrases come before
 * open-ended ones. `where` says who carries it out:
 * browser = background worker, page = content script, panel = side panel.
 * `dictated` patterns carry the person's own words, so they are matched against
 * the sentence before its last full stop and polite words are trimmed away.
 * An `args` function may return null to reject a match and let later rules try.
 */
export const COMMANDS = [
  // --- Email -------------------------------------------------------------
  { id: 'mail.open', group: 'Email', where: 'browser', say: 'open my email',
    match: [/^(?:open|check|go to|show)(?: me)? (?:my |the )?(?:gmail|g mail|e-?mails?|inbox|mail)$/] },
  { id: 'mail.list', group: 'Email', where: 'page', say: 'read my inbox',
    match: [/^(?:read|list) (?:me )?(?:my |the )?(?:inbox|e-?mails|new e-?mails|messages)$/, /^(?:do i have any |any )(?:new )?(?:e-?mails?|mail)$/] },
  { id: 'mail.openNumber', group: 'Email', where: 'page', say: 'open email two',
    match: [/^(?:open|show|read) (?:e-?mail|message) (?:number )?(.+)$/, /^(?:open|show|read) (?:the )?(first|second|third|fourth|fifth|sixth|seventh|eighth|ninth|tenth) (?:e-?mail|message)$/],
    args: number('n') },
  { id: 'mail.read', group: 'Email', where: 'page', say: 'read this email',
    match: [/^read (?:me )?(?:this |the |that )?(?:e-?mail|message)(?: (?:out loud|to me|aloud))?$/] },
  { id: 'mail.compose', group: 'Email', where: 'browser', say: 'write an email to Mary about lunch saying see you at noon',
    dictated: [/^(?:write|compose|draft|start|send)(?: an?| a new| new)? (?:e-?mail|message)(?: to (.+?))?(?: about (.+?))? (?:saying|that says) (.+)$/],
    match: [/^(?:write|compose|draft|start|send)(?: an?| a new| new)? (?:e-?mail|message)(?: to (.+?))?(?: about (.+?))?$/],
    args: (m) => ({ to: spokenAddress(m[1] || ''), subject: m[2] || '', body: spokenPunctuation(m[3] || '') }) },
  { id: 'mail.reply', group: 'Email', where: 'page', say: 'reply saying thank you',
    dictated: [/^reply(?: to (?:this|that|the) (?:e-?mail|message))? (?:saying|with|that says) (.+)$/],
    match: [/^reply(?: to (?:this|that|the) (?:e-?mail|message))?$/],
    args: (m) => ({ body: spokenPunctuation(m[1] || '') }) },
  { id: 'mail.search', group: 'Email', where: 'browser', say: 'search my email for receipts',
    match: [/^(?:search|look in) (?:my )?(?:gmail|e-?mails?|inbox|mail) for (.+)$/, /^find (?:the |an? )?e-?mails? (?:from|about) (.+)$/],
    args: text('query') },
  { id: 'mail.inbox', group: 'Email', where: 'browser', say: 'back to inbox',
    match: [/^(?:go )?back to (?:my |the )?inbox$/] },

  // --- YouTube and media ---------------------------------------------------
  { id: 'youtube.search', group: 'Video', where: 'browser', say: 'search YouTube for gardening',
    match: [/^(?:search|look on) you ?tube for (.+)$/, /^(?:search|look) for (.+) on you ?tube$/, /^(?:find|play|watch) (.+) on you ?tube$/, /^you ?tube search (?:for )?(.+)$/],
    args: text('query') },
  { id: 'media.play', group: 'Video', where: 'page', say: 'play',
    match: [/^(?:play|resume|continue)(?: (?:the |this )?(?:video|music|song))?$/] },
  { id: 'media.pause', group: 'Video', where: 'page', say: 'pause',
    match: [/^pause(?: (?:the |this )?(?:video|music|song))?$/, /^stop (?:the |this )?(?:video|music|song)$/] },
  { id: 'media.forward', group: 'Video', where: 'page', say: 'skip ahead 30 seconds',
    match: [/^(?:skip|jump|go|fast) (?:ahead|forward)(?: (?:by )?(.+?) seconds?)$/, /^(?:skip ahead|fast forward|skip forward)$/],
    args: number('seconds', 10) },
  { id: 'media.rewind', group: 'Video', where: 'page', say: 'rewind 10 seconds',
    match: [/^(?:rewind|(?:skip|jump|go) back)(?: (?:by )?(.+?) seconds?)$/, /^(?:rewind|skip back)$/],
    args: number('seconds', 10) },
  { id: 'media.restart', group: 'Video', where: 'page', say: 'start the video over',
    match: [/^(?:start|play) (?:the |this )?(?:video|song) (?:over|again|from the (?:start|beginning))$/, /^restart (?:the |this )?(?:video|song)$/] },
  { id: 'media.louder', group: 'Video', where: 'page', say: 'louder',
    match: [/^(?:louder|volume up|turn (?:it |the volume |the sound )?up|turn up the (?:volume|sound))$/] },
  { id: 'media.quieter', group: 'Video', where: 'page', say: 'quieter',
    match: [/^(?:quieter|softer|volume down|turn (?:it |the volume |the sound )?down|turn down the (?:volume|sound))$/] },
  { id: 'tab.mute', group: 'Video', where: 'browser', say: 'mute',
    match: [/^mute(?: (?:the |this )?(?:tab|video|sound|page))?$/] },
  { id: 'tab.unmute', group: 'Video', where: 'browser', say: 'unmute',
    match: [/^(?:unmute|un mute|sound on)(?: (?:the |this )?(?:tab|video|sound|page))?$/] },

  // --- Choosing things on the page ------------------------------------------
  { id: 'numbers.show', group: 'Choosing', where: 'page', say: 'show numbers',
    match: [/^(?:show|display|number)(?: me)?(?: the)? (?:numbers|links|buttons)$/] },
  { id: 'numbers.more', group: 'Choosing', where: 'page', say: 'more numbers',
    match: [/^(?:more|next) (?:numbers|links)$/] },
  { id: 'numbers.hide', group: 'Choosing', where: 'page', say: 'hide numbers',
    match: [/^(?:hide|remove|clear)(?: the)? (?:numbers|links)$/] },
  { id: 'click.number', group: 'Choosing', where: 'page', say: 'click five',
    match: [/^(?:click|press|choose|select|pick|tap|open)(?: on)?(?: link| button)? (?:number )?(.+)$/, /^(?:number )?(\d{1,2}|[a-z]+(?:[ -][a-z]+)?)$/],
    // A lone word such as "to" is more likely noise than "two", so be strict then.
    args: (m) => { const n = parseNumber(m[1], { strict: m[0] === m[1] }); return n && n <= 99 ? { n } : null; } },

  // --- Typing ----------------------------------------------------------------
  { id: 'text.type', group: 'Typing', where: 'page', say: 'type hello there',
    dictated: [/^(?:type|dictate|enter the words|write down) (.+)$/], match: [],
    args: (m) => ({ text: spokenPunctuation(m[1].trim()) }) },
  { id: 'text.newline', group: 'Typing', where: 'page', say: 'new line', match: [/^(?:new|next) line$/] },
  { id: 'text.deleteWord', group: 'Typing', where: 'page', say: 'delete last word',
    match: [/^(?:delete|erase|remove)(?: the)?(?: last)? word$/, /^scratch that$/] },
  { id: 'text.clear', group: 'Typing', where: 'page', say: 'clear the text',
    match: [/^(?:clear|erase|delete)(?: all)?(?: the)? (?:text|box|field|everything)$/] },
  { id: 'text.submit', group: 'Typing', where: 'page', say: 'press enter',
    match: [/^(?:press |hit )?(?:enter|submit|return)$/] },
  { id: 'text.nextField', group: 'Typing', where: 'page', say: 'next box', match: [/^(?:go to )?(?:the )?next (?:box|field)$/] },
  { id: 'text.previousField', group: 'Typing', where: 'page', say: 'previous box', match: [/^(?:go to )?(?:the )?(?:previous|last) (?:box|field)$/] },

  // --- Reading aloud -----------------------------------------------------------
  { id: 'read.page', group: 'Reading', where: 'page', say: 'read this page',
    match: [/^read(?: (?:me )?(?:this|the) (?:page|article|story)| it| to me| aloud| out loud)?(?: (?:to me|aloud|out loud))?$/] },
  { id: 'read.headings', group: 'Reading', where: 'page', say: 'read the headings',
    match: [/^(?:read|list)(?: me)?(?: the)? headings$/] },
  { id: 'read.where', group: 'Reading', where: 'page', say: 'where am I',
    match: [/^where am i$/, /^what (?:page|site|website) is this$/] },
  { id: 'read.stop', group: 'Reading', where: 'panel', say: 'stop reading',
    match: [/^stop(?: (?:reading|talking|speaking))?$/, /^(?:be )?quiet$/] },
  { id: 'read.repeat', group: 'Reading', where: 'panel', say: 'say that again',
    match: [/^(?:say that again|repeat(?: that)?|what did you say)$/] },
  { id: 'read.slower', group: 'Reading', where: 'panel', say: 'speak slower', match: [/^(?:speak|talk|read) (?:slower|more slowly)$/, /^slow down$/] },
  { id: 'read.faster', group: 'Reading', where: 'panel', say: 'speak faster', match: [/^(?:speak|talk|read) faster$/, /^speed up$/] },

  // --- Moving around the page -----------------------------------------------------
  { id: 'scroll.top', group: 'Moving', where: 'page', say: 'go to the top',
    match: [/^(?:scroll|go|jump)(?: back)? to (?:the )?(?:very )?top(?: of the page)?$/] },
  { id: 'scroll.bottom', group: 'Moving', where: 'page', say: 'go to the bottom',
    match: [/^(?:scroll|go|jump) to (?:the )?(?:very )?bottom(?: of the page)?$/] },
  { id: 'scroll.down', group: 'Moving', where: 'page', say: 'scroll down', match: [/^(?:(?:scroll|move|page|go) down|down)(?: (?:a bit|more|a page))?$/] },
  { id: 'scroll.up', group: 'Moving', where: 'page', say: 'scroll up', match: [/^(?:(?:scroll|move|page|go) up|up)(?: (?:a bit|more|a page))?$/] },
  { id: 'page.find', group: 'Moving', where: 'page', say: 'find the word recipe',
    match: [/^find (?:the )?word (.+)$/, /^find (.+) on (?:this|the) page$/], args: text('query') },
  { id: 'nav.back', group: 'Moving', where: 'browser', say: 'go back', match: [/^(?:go )?back(?: a page)?$/, /^previous page$/] },
  { id: 'nav.forward', group: 'Moving', where: 'browser', say: 'go forward', match: [/^(?:go )?forward(?: a page)?$/] },
  { id: 'nav.reload', group: 'Moving', where: 'browser', say: 'reload the page', match: [/^(?:reload|refresh)(?: (?:the |this )?page)?$/] },

  // --- Tabs ------------------------------------------------------------------------
  { id: 'tab.new', group: 'Tabs', where: 'browser', say: 'new tab', match: [/^(?:open )?(?:a )?new tab$/] },
  { id: 'tab.close', group: 'Tabs', where: 'browser', say: 'close this tab', match: [/^close (?:this |the )?(?:tab|page)$/] },
  { id: 'tab.reopen', group: 'Tabs', where: 'browser', say: 'reopen the closed tab',
    match: [/^(?:reopen|bring back|restore)(?: the| my)?(?: last| closed| last closed)? tab$/] },
  { id: 'tab.next', group: 'Tabs', where: 'browser', say: 'next tab', match: [/^(?:go to )?(?:the )?next tab$/] },
  { id: 'tab.previous', group: 'Tabs', where: 'browser', say: 'previous tab', match: [/^(?:go to )?(?:the )?previous tab$/] },
  { id: 'tab.number', group: 'Tabs', where: 'browser', say: 'go to tab two', match: [/^(?:go to|switch to|open) tab (?:number )?(.+)$/], args: number('n') },

  // --- Making things easier to see and use --------------------------------------------
  { id: 'zoom.in', group: 'Comfort', where: 'browser', say: 'make it bigger', match: [/^(?:zoom in|bigger|make (?:it|the page|the text) (?:bigger|larger))$/] },
  { id: 'zoom.out', group: 'Comfort', where: 'browser', say: 'make it smaller', match: [/^(?:zoom out|smaller|make (?:it|the page|the text) smaller)$/] },
  { id: 'zoom.reset', group: 'Comfort', where: 'browser', say: 'normal size', match: [/^(?:normal size|reset (?:the )?zoom|regular size)$/] },
  { id: 'hover.on', group: 'Comfort', where: 'panel', say: 'turn on hover click', match: [/^(?:turn on|start|enable) hover(?:ing)?(?: to)?(?: click(?:ing)?)?$/] },
  { id: 'hover.off', group: 'Comfort', where: 'panel', say: 'turn off hover click', match: [/^(?:turn off|stop|disable) hover(?:ing)?(?: to)?(?: click(?:ing)?)?$/] },
  { id: 'contrast.on', group: 'Comfort', where: 'panel', say: 'turn on high contrast', match: [/^(?:turn on|use|enable) high contrast$/] },
  { id: 'contrast.off', group: 'Comfort', where: 'panel', say: 'turn off high contrast', match: [/^(?:turn off|disable) high contrast$/] },
  { id: 'panel.help', group: 'Comfort', where: 'panel', say: 'what can I say', match: [/^(?:help(?: me)?|what can (?:i|you) (?:say|do)|show(?: me)? (?:the )?commands)$/] },
  { id: 'panel.stopListening', group: 'Comfort', where: 'panel', say: 'stop listening', match: [/^(?:stop listening|go to sleep|goodbye)$/] },

  // --- Open-ended rules, tried last -------------------------------------------------------
  { id: 'web.search', group: 'Moving', where: 'browser', say: 'search for apple pie recipes',
    match: [/^(?:search|google|look up|search the web|search google)(?: for)? (.+)$/], args: text('query') },
  { id: 'nav.open', group: 'Moving', where: 'browser', say: 'open Wikipedia',
    match: [/^(?:open|go to|visit|take me to) (.+)$/], args: (m) => { const url = siteUrl(m[1]); return url ? { url, name: m[1].trim() } : null; } },
  { id: 'click.name', group: 'Choosing', where: 'page', say: 'click Sign in',
    match: [/^(?:click|press|choose|select|tap|open)(?: on)?(?: the)? (.+?)(?: (?:link|button))?$/], args: text('name') },
];

const SITES = {
  youtube: 'https://www.youtube.com/', 'you tube': 'https://www.youtube.com/',
  google: 'https://www.google.com/', wikipedia: 'https://en.wikipedia.org/',
  facebook: 'https://www.facebook.com/', amazon: 'https://www.amazon.ca/',
  netflix: 'https://www.netflix.com/', maps: 'https://www.google.com/maps',
  'google maps': 'https://www.google.com/maps', calendar: 'https://calendar.google.com/',
  weather: 'https://weather.gc.ca/', 'the weather': 'https://weather.gc.ca/',
  news: 'https://www.cbc.ca/news', 'the news': 'https://www.cbc.ca/news', cbc: 'https://www.cbc.ca/',
};

/** Accepts a known site name, or a spoken address such as "example dot com". */
export function siteUrl(spoken) {
  const name = spoken.toLowerCase().trim();
  if (Object.hasOwn(SITES, name)) return SITES[name];
  const address = name.replace(/ dot /g, '.').replace(/ slash /g, '/').replace(/^https?:\/\//, '');
  if (/^[a-z0-9-]+(?:\.[a-z0-9-]+)*\.[a-z]{2,}(?:\/[^\s]*)?$/.test(address)) return `https://${address}`;
  return null;
}

/** "mary at example dot com" -> "mary@example.com"; other names are left alone. */
export function spokenAddress(s) {
  const address = s.toLowerCase().replace(/ at /, '@').replace(/ dot /g, '.').replace(/ /g, '');
  return /^[^@\s]+@[^@\s]+\.[a-z]{2,}$/.test(address) ? address : s;
}

const WAKE = /^(?:(?:hey|hi|hello|ok|okay)[, ]+)?(?:nova|noah va|no va)\b[,.!? ]*/i;
const POLITE_START = /^(?:(?:please|can you|could you|would you|will you|i want to|i'd like to|i would like to|um|uh|so|now)[, ]+)+/i;
const POLITE_END = /[, ]+(?:please|thank you|thanks|for me)$/i;

export function hasWakeWord(spoken) {
  return WAKE.test(spoken.trim());
}

const PUNCTUATION = [
  [/\s*\bquestion mark\b/gi, '?'], [/\s*\bexclamation (?:mark|point)\b/gi, '!'],
  [/\s*\bcomma\b/gi, ','], [/\s*\b(?:period|full stop)\b/gi, '.'],
  [/\s*\bnew line\b\s*/gi, '\n'],
];
export function spokenPunctuation(s) {
  return PUNCTUATION.reduce((out, [from, to]) => out.replace(from, to), s);
}

/** Returns { id, where, args } or null when nothing matches. */
export function parse(spoken) {
  let s = spoken.trim().replace(/\s+/g, ' ').replace(WAKE, '');
  // Dictated text is kept exactly as said, including polite words at the end.
  const asDictated = s.replace(POLITE_START, '');
  s = asDictated.replace(/[.!?,]+$/, '').replace(POLITE_END, '');
  if (!s) return null;
  for (const { id, where, args, match, dictated = [] } of COMMANDS) {
    for (const [patterns, input] of [[dictated, asDictated], [match, s]]) {
      for (const pattern of patterns) {
        const m = new RegExp(pattern.source, 'i').exec(input);
        const values = m && (args ? args(m) : {});
        if (values) return { id, where, args: values };
      }
    }
  }
  return null;
}
