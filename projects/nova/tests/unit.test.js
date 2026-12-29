import test from 'node:test';
import assert from 'node:assert/strict';
import { COMMANDS, parse, siteUrl, spokenAddress, hasWakeWord } from '../extension/src/commands.js';
import { parseNumber } from '../extension/src/numbers.js';
import { suggest } from '../extension/src/suggest.js';

for (const { id, say } of COMMANDS) {
  test(`"${say}" means ${id}`, () => assert.equal(parse(say)?.id, id));
}

test('command ids are unique', () => {
  assert.equal(new Set(COMMANDS.map((c) => c.id)).size, COMMANDS.length);
});

const cases = [
  // politeness, wake word, capitals and punctuation from the recogniser
  ['Hey Nova, scroll down please.', 'scroll.down', {}],
  ['Nova could you please go back', 'nav.back', {}],
  ['Okay Nova. Open my email.', 'mail.open', {}],
  ['PAUSE THE VIDEO', 'media.pause', {}],
  // look-alike phrases that must not be mixed up
  ['read email two', 'mail.openNumber', { n: 2 }],
  ['open the third email', 'mail.openNumber', { n: 3 }],
  ['read my emails', 'mail.list', {}],
  ['search youtube for piano lessons', 'youtube.search', { query: 'piano lessons' }],
  ['play Frank Sinatra on YouTube', 'youtube.search', { query: 'Frank Sinatra' }],
  ['search my email for hydro bill', 'mail.search', { query: 'hydro bill' }],
  ['search for apple pie', 'web.search', { query: 'apple pie' }],
  ['google the weather in Brampton', 'web.search', { query: 'the weather in Brampton' }],
  ['open new tab', 'tab.new', {}],
  ['open tab three', 'tab.number', { n: 3 }],
  ['skip ahead thirty seconds', 'media.forward', { seconds: 30 }],
  ['fast forward', 'media.forward', { seconds: 10 }],
  ['jump back 5 seconds', 'media.rewind', { seconds: 5 }],
  ['go back', 'nav.back', {}],
  ['go back to the top', 'scroll.top', {}],
  ['stop the video', 'media.pause', {}],
  ['stop', 'read.stop', {}],
  // choosing links
  ['click twenty three', 'click.number', { n: 23 }],
  ['click on number 7', 'click.number', { n: 7 }],
  ['ninety nine', 'click.number', { n: 99 }],
  ['12', 'click.number', { n: 12 }],
  ['click Contact us', 'click.name', { name: 'Contact us' }],
  ['press the Sign in button', 'click.name', { name: 'Sign in' }],
  // opening sites
  ['open YouTube', 'nav.open', { url: 'https://www.youtube.com/', name: 'YouTube' }],
  ['go to example dot com', 'nav.open', { url: 'https://example.com', name: 'example dot com' }],
  // dictation keeps capitals, polite words and spoken punctuation
  ['type Dear Mary comma thank you', 'text.type', { text: 'Dear Mary, thank you' }],
  ['type are you coming question mark', 'text.type', { text: 'are you coming?' }],
  // drafting
  ['write an email to mary at example dot com about lunch saying see you at noon', 'mail.compose', { to: 'mary@example.com', subject: 'lunch', body: 'see you at noon' }],
  ['write an email', 'mail.compose', { to: '', subject: '', body: '' }],
  ['reply saying I will be there', 'mail.reply', { body: 'I will be there' }],
];
for (const [spoken, id, args] of cases) {
  test(`"${spoken}" -> ${id}`, () => {
    const got = parse(spoken);
    assert.equal(got?.id, id);
    assert.deepEqual(got.args, args);
  });
}

test('everyday talk is not taken as a command', () => {
  for (const s of ['', 'nova', 'to', 'for', 'I had a lovely lunch today', 'the number is not here', 'click one hundred and five thousand things now'.slice(6)]) {
    assert.equal(parse(s), null, s);
  }
});

test('numbers above 99 are not links', () => assert.notEqual(parse('click one hundred')?.id, 'click.number'));

test('spoken numbers', () => {
  for (const [s, n] of [['zero', 0], ['ten', 10], ['forty-two', 42], ['one hundred and five', 105], ['number 8', 8], ['for', 4], ['five twenty', null], ['two three', null], ['banana', null]]) {
    assert.equal(parseNumber(s), n, s);
  }
  assert.equal(parseNumber('for', { strict: true }), null);
});

test('only plain web addresses are opened', () => {
  assert.equal(siteUrl('javascript:alert(1)'), null);
  assert.equal(siteUrl('constructor'), null);
  assert.equal(siteUrl('my garden shed'), null);
  assert.equal(siteUrl('cbc dot ca slash news'), 'https://cbc.ca/news');
});

test('spoken email addresses', () => {
  assert.equal(spokenAddress('john dot smith at example dot com'), 'john.smith@example.com');
  assert.equal(spokenAddress('Mary'), 'Mary');
});

test('wake word', () => {
  assert.ok(hasWakeWord('Hey Nova, scroll down'));
  assert.ok(!hasWakeWord('the novel is good'));
  assert.ok(!hasWakeWord('we went to Nova Scotia'));
});

test('close misses get a suggestion, unrelated talk does not', () => {
  assert.equal(suggest('scroll town'), 'scroll down');
  assert.equal(suggest('show numbness'), 'show numbers');
  assert.equal(suggest('I had soup for lunch'), null);
});
