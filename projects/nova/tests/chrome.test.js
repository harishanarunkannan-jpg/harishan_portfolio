// End-to-end tests in a real Chrome window with the real side panel.
// Run with: xvfb-run npm run test:chrome (Linux), or npm run test:chrome.
//
// Two things are stand-ins, because a test cannot sign in or speak:
//  - mail.google.com is answered by pages/mail.html, which copies the element
//    names Nova looks for. It is not a test against live Gmail.
//  - speech results are handed to Nova directly; Google's recogniser is not used.
import test, { before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { COMMANDS, parse } from '../extension/src/commands.js';
import { start, until, sleep } from './chrome-driver.js';

let nova;
let page;
const used = new Set();
const say = (words) => { used.add(parse(words)?.id); return nova.say(words); };
const visit = async (name) => { await page.goto(`${nova.site}/${name}`); await page.bringToFront(); };
const tabUrl = async () => (await nova.current()).pendingUrl || (await nova.current()).url;

before(async () => {
  nova = await start({ routes: { 'https://mail.google.com/**': 'mail.html', 'https://www.youtube.com/**': 'events.html', 'https://www.google.com/**': 'events.html', 'https://en.wikipedia.org/**': 'events.html' } });
  page = nova.page;
});
after(() => nova?.stop());
beforeEach(() => visit('library.html'));

test('show numbers, then click one by number', async () => {
  assert.match(await say('show numbers'), /^\d+ choices/);
  assert.match(await say('click two'), /Clicking Events/);
  await page.waitForURL('**/events.html');
});

test('hide numbers, then a number no longer clicks', async () => {
  await say('show numbers');
  assert.equal(await say('hide numbers'), 'Numbers hidden');
  assert.match(await say('click two'), /show numbers first/);
});

test('up to 99 links are numbered and the rest come next', async () => {
  await visit('links.html');
  assert.match(await say('show numbers'), /^99 choices.*more numbers/);
  assert.match(await say('more numbers'), /^51 choices/);
  await say('click one');
  await until(() => page.url().endsWith('#item100'), 'link 100');
  await say('show numbers');
  await say('click ninety nine');
  await until(() => page.url().endsWith('#item99'), 'link 99');
});

test('click a button by its name', async () => {
  assert.match(await say('click request delivery'), /Clicking Request delivery/);
  await until(async () => await page.textContent('#deliver') === 'Delivery requested', 'the button');
  assert.match(await say('click purple elephant'), /do not see purple elephant/);
});

test('type, new line, delete word and clear', async () => {
  await page.focus('#note');
  await say('type Dear Mary comma see you soon');
  assert.equal(await page.inputValue('#note'), 'Dear Mary, see you soon');
  await say('delete last word');
  assert.equal(await page.inputValue('#note'), 'Dear Mary, see you');
  await say('new line');
  await say('type Rose');
  assert.equal(await page.inputValue('#note'), 'Dear Mary, see you\nRose');
  await say('clear the text');
  assert.equal(await page.inputValue('#note'), '');
});

test('move between boxes and press enter', async () => {
  await page.focus('#q');
  assert.equal(await say('next box'), 'Your note');
  assert.equal(await say('previous box'), 'Search books');
  await say('type gardening');
  await say('press enter');
  await until(async () => await page.title() === 'Searched gardening', 'the search');
});

test('never types into a password box', async () => {
  await page.focus('#pin');
  assert.match(await say('type 1234'), /do not type passwords/);
  assert.equal(await page.inputValue('#pin'), '');
});

test('scrolling', async () => {
  const y = () => page.evaluate(() => scrollY);
  await say('scroll down');
  await until(async () => await y() > 300, 'scrolling down');
  await sleep(500);
  const low = await y();
  await say('scroll up');
  await until(async () => await y() < low - 200, 'scrolling up');
  await say('go to the bottom');
  await until(() => page.evaluate(() => scrollY + innerHeight >= document.documentElement.scrollHeight - 2), 'the bottom');
  assert.equal(await say('scroll down'), 'This is the bottom');
  await say('go to the top');
  await until(async () => await y() === 0, 'the top');
});

test('reading the page, its headings and where I am', async () => {
  const words = await say('read this page');
  assert.match(words, /Good books, warm room/);
  assert.match(words, /Meets on the first Tuesday/);
  assert.match(await say('read the headings'), /Home delivery\.\nBook club/);
  assert.match(await say('where am I'), /Maple Street Library, at 127\.0\.0\.1/);
});

test('find a word', async () => {
  assert.equal(await say('find the word marmalade'), 'Found marmalade');
  await until(() => page.evaluate(() => scrollY > 300), 'the word');
  assert.match(await say('find the word submarine'), /did not find submarine/);
});

test('stop, repeat, slower and faster', async () => {
  assert.equal(await say('stop reading'), 'Stopped');
  await say('where am I');
  assert.match(await say('say that again'), /Maple Street Library/);
  const rate = () => nova.worker.evaluate(async () => (await chrome.storage.local.get('settings')).settings.rate);
  await say('speak slower');
  assert.equal(await rate(), 0.8);
  await say('speak faster');
  assert.equal(await rate(), 1);
});

test('back, forward and reload', async () => {
  await visit('events.html');
  await say('go back');
  await page.waitForURL('**/library.html');
  await say('go forward');
  await page.waitForURL('**/events.html');
  await page.evaluate(() => { document.title = 'changed'; });
  await say('reload the page');
  await until(async () => await page.title().catch(() => '') === 'Library events', 'the reload');
});

test('open a site and search the web', async () => {
  await say('open Wikipedia');
  await until(async () => (await tabUrl()).startsWith('https://en.wikipedia.org/'), 'Wikipedia');
  await say('search for apple pie');
  await until(async () => (await tabUrl()).includes('google.com/search?q=apple%20pie'), 'the search');
});

test('search YouTube', async () => {
  await say('search YouTube for gardening tips');
  await until(async () => (await tabUrl()).includes('youtube.com/results?search_query=gardening%20tips'), 'the search');
});

test('tabs: new, by number, next, previous, close and reopen', async () => {
  const count = () => nova.worker.evaluate(async () => (await chrome.tabs.query({})).length);
  const index = async () => (await nova.current()).index;
  const first = await count();
  await say('new tab');
  await until(async () => await count() === first + 1, 'the new tab');
  await say('go to tab one');
  assert.equal(await index(), 0);
  await say('next tab');
  assert.equal(await index(), 1);
  await say('previous tab');
  assert.equal(await index(), 0);
  assert.match(await say('go to tab nine'), /only \d tabs/);
  const extra = await nova.context.newPage();
  await extra.goto(`${nova.site}/events.html`);
  await extra.bringToFront();
  const open = await count();
  await say('close this tab');
  await until(async () => await count() === open - 1, 'the tab to close');
  await say('reopen the closed tab');
  await until(async () => await count() === open, 'the tab to return');
  for (const other of nova.context.pages().filter((p) => p !== page)) await other.close();
});

test('mute and unmute', async () => {
  await say('mute');
  assert.equal((await nova.current()).mutedInfo.muted, true);
  await say('unmute');
  assert.equal((await nova.current()).mutedInfo.muted, false);
});

test('bigger, smaller and normal size', async () => {
  assert.equal(await say('make it bigger'), '125 percent');
  assert.equal(await say('make it smaller'), '100 percent');
  await say('make it bigger');
  assert.equal(await say('normal size'), '100 percent');
});

test('video controls', async () => {
  await visit('video.html');
  const video = (field) => page.$eval('#v', (v, name) => v[name], field);
  await until(async () => await video('readyState') >= 2, 'the video');
  await page.click('#v', { position: { x: 200, y: 100 } });
  await say('play');
  await until(async () => !(await video('paused')) && await video('currentTime') > 0, 'the video to play');
  await say('pause');
  assert.equal(await video('paused'), true);
  await say('start the video over');
  await say('skip ahead 30 seconds');
  await until(async () => Math.abs(await video('currentTime') - 30) < 0.5, 'second 30');
  await say('rewind 10 seconds');
  await until(async () => Math.abs(await video('currentTime') - 20) < 0.5, 'second 20');
  await say('start the video over');
  await until(async () => await video('currentTime') < 0.5, 'the start');
  await say('quieter');
  assert.equal(await video('volume'), 0.8);
  await say('louder');
  assert.equal(await video('volume'), 1);
});

test('email (stand-in page): list, open, read and reply without sending', async () => {
  await say('open my email');
  await until(async () => (await tabUrl()).startsWith('https://mail.google.com/'), 'the inbox');
  await page.waitForSelector('.zA');
  assert.match(await say('read my inbox'), /Email 1, new, from Ana Test: Lunch on Friday\.\nEmail 2, from Ben Test/);
  await say('open email two');
  await page.waitForSelector('.a3s');
  assert.match(await say('read this email'), /From Ben Test\. Subject: Garden photos\.\nHello, this is the message/);
  assert.match(await say('reply saying thank you'), /Nothing is sent/);
  assert.equal(await page.textContent('[contenteditable]'), 'thank you');
  assert.notEqual(await page.title(), 'SENT');
  await say('back to inbox');
  await until(async () => (await tabUrl()).endsWith('#inbox'), 'the inbox');
  await say('search my email for hydro bill');
  await until(async () => (await tabUrl()).endsWith('#search/hydro%20bill'), 'the search');
});

test('email draft opens filled in and is not sent', async () => {
  assert.match(await say('write an email to mary at example dot com about lunch saying see you at noon'), /press Send yourself/);
  await until(async () => (await tabUrl()).includes('view=cm'), 'the draft');
  const url = new URL(await tabUrl());
  assert.deepEqual(['to', 'su', 'body'].map((k) => url.searchParams.get(k)), ['mary@example.com', 'lunch', 'see you at noon']);
  for (const other of nova.context.pages().filter((p) => p !== page)) await other.close();
});

test('hover to click works only while it is on, and once per visit', async () => {
  await page.evaluate(() => { window.clicks = 0; document.getElementById('deliver').addEventListener('click', () => { window.clicks += 1; }); });
  const clicks = () => page.evaluate(() => window.clicks);
  await page.hover('#deliver');
  await sleep(1600);
  assert.equal(await clicks(), 0);
  await say('turn on hover click');
  await page.mouse.move(5, 5);
  await page.hover('#deliver');
  await sleep(400);
  assert.equal(await clicks(), 0, 'must not click straight away');
  await until(async () => await clicks() === 1, 'the hover click');
  await page.mouse.move(5, 5);
  await sleep(50);
  await say('turn off hover click');
  await page.hover('#deliver');
  await sleep(1600);
  assert.equal(await clicks(), 1);
});

test('high contrast and help', async () => {
  const dark = () => nova.panel.eval('getComputedStyle(document.body).backgroundColor');
  await say('turn on high contrast');
  assert.equal(await dark(), 'rgb(0, 0, 0)');
  await say('turn off high contrast');
  assert.notEqual(await dark(), 'rgb(0, 0, 0)');
  await say('what can I say');
  assert.equal(await nova.panel.eval('document.querySelectorAll("#commands button").length'), COMMANDS.length);
});

test('every button in the panel is at least 60 pixels tall', async () => {
  const smallest = await nova.panel.eval(`(() => { let low = 1e9;
    for (const view of ['home', 'help', 'settings']) {
      document.querySelector('[data-view=' + view + ']').click();
      for (const b of document.querySelectorAll('button')) { const h = b.getBoundingClientRect().height; if (h) low = Math.min(low, h); }
    }
    document.querySelector('[data-view=home]').click(); return low; })()`);
  assert.ok(smallest >= 60, `smallest was ${smallest}`);
});

test('a near miss offers the closest command, and yes accepts it', async () => {
  assert.match(await nova.say('scroll town'), /Did you mean scroll down/);
  assert.equal(await nova.say('yes'), 'Scrolling down');
  assert.match(await nova.say('I had soup for lunch'), /do not know that one/);
});

test('speech results (handed over directly) run commands', async () => {
  await nova.panel.eval(`navigator.permissions.query = async () => ({ state: 'granted' });
    webkitSpeechRecognition.prototype.start = function () { window.heard = this; };
    webkitSpeechRecognition.prototype.abort = function () {}; document.getElementById('mic').click()`);
  await until(() => nova.panel.eval('Boolean(window.heard)'), 'listening to start');
  const speak = (words) => nova.panel.eval(`window.heard.onresult({ resultIndex: 0, results: [Object.assign([{ transcript: ${JSON.stringify(words)} }], { isFinal: true })] })`);
  await nova.panel.eval('speechSynthesis.cancel()');
  await say('stop reading');
  assert.match(await nova.answered(() => speak('Hey Nova, where am I?')), /Maple Street Library/);
  // With "only when I say Nova" on, other talk in the room is ignored.
  await say('stop reading');
  await nova.panel.eval(`document.querySelector('[data-setting=requireWake]').click()`);
  await nova.panel.eval('document.getElementById("answer").textContent = "unchanged"');
  await speak('scroll down');
  await sleep(400);
  assert.equal(await nova.panel.eval('document.getElementById("answer").textContent'), 'unchanged');
  await speak('Nova scroll down');
  await until(async () => await nova.panel.eval('document.getElementById("answer").textContent') === 'Scrolling down', 'the wake word');
  await nova.panel.eval(`document.querySelector('[data-setting=requireWake]').click()`);
  await say('stop listening');
  assert.equal(await nova.panel.eval('document.getElementById("mic").getAttribute("aria-pressed")'), 'false');
});

test('a web page cannot give Nova commands', async () => {
  const reached = await page.evaluate(() => typeof chrome !== 'undefined' && Boolean(chrome.runtime?.sendMessage));
  assert.equal(reached, false);
});

test('all commands were used in Chrome', () => {
  assert.deepEqual(COMMANDS.map((c) => c.id).filter((id) => !used.has(id)), []);
});
