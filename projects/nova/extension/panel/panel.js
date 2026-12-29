import { COMMANDS, hasWakeWord, parse } from '../src/commands.js';
import { suggest } from '../src/suggest.js';

const $ = (id) => document.getElementById(id);
const DEFAULTS = { requireWake: false, hoverClick: false, hoverMs: 1200, speak: true, rate: 1, textSize: 20, highContrast: false };
const settings = { ...DEFAULTS, ...(await chrome.storage.local.get('settings')).settings };
const { id: windowId } = await chrome.windows.getCurrent();

// --- Talking ---------------------------------------------------------------------
let lastSaid = '';
let speaking = 0; // counts pieces still to be spoken

function stopTalking() {
  speaking = 0;
  speechSynthesis.cancel();
}
function talk(words) {
  stopTalking();
  // Chrome cuts off long speech, so say it in sentences.
  const pieces = words.match(/[^.!?\n]+[.!?]*|\n/g)?.map((s) => s.trim()).filter(Boolean) ?? [];
  speaking = pieces.length;
  for (const piece of pieces) {
    const speech = new SpeechSynthesisUtterance(piece);
    speech.rate = settings.rate;
    speech.onend = speech.onerror = () => { speaking = Math.max(0, speaking - 1); };
    speechSynthesis.speak(speech);
  }
}

function answer(words, { always = false } = {}) {
  lastSaid = words;
  $('answer').textContent = words;
  $('answer').scrollTop = 0;
  if (settings.speak || always) talk(words);
}

// --- Settings -----------------------------------------------------------------------
function showSettings() {
  document.documentElement.style.setProperty('--size', `${settings.textSize}px`);
  document.documentElement.classList.toggle('contrast', settings.highContrast);
  for (const input of document.querySelectorAll('[data-setting]')) {
    if (input.type === 'checkbox') input.checked = settings[input.dataset.setting];
    else input.value = settings[input.dataset.setting];
  }
  const units = { hoverMs: (settings.hoverMs / 1000).toFixed(1), rate: `${Math.round(settings.rate * 100)}%`, textSize: settings.textSize };
  for (const out of document.querySelectorAll('output')) out.textContent = units[out.dataset.for];
}
async function change(name, value) {
  settings[name] = value;
  showSettings();
  await chrome.storage.local.set({ settings });
}
for (const input of document.querySelectorAll('[data-setting]')) {
  input.addEventListener('input', () => change(input.dataset.setting, input.type === 'checkbox' ? input.checked : Number(input.value)));
}

// --- Sections ---------------------------------------------------------------------------
function show(view) {
  for (const button of document.querySelectorAll('[data-view]')) {
    button.setAttribute('aria-pressed', String(button.dataset.view === view));
    $(button.dataset.view).hidden = button.dataset.view !== view;
  }
  scrollTo(0, 0);
}
for (const button of document.querySelectorAll('[data-view]')) button.addEventListener('click', () => show(button.dataset.view));

const groups = Map.groupBy ? Map.groupBy(COMMANDS, (c) => c.group)
  : COMMANDS.reduce((map, c) => map.set(c.group, [...(map.get(c.group) ?? []), c]), new Map());
for (const [name, commands] of groups) {
  const title = document.createElement('h3');
  title.textContent = name;
  $('commands').append(title);
  for (const { say } of commands) {
    const button = document.createElement('button');
    button.type = 'button';
    button.dataset.say = say;
    button.textContent = `“${say}”`;
    $('commands').append(button);
  }
}

// --- Commands -------------------------------------------------------------------------------
const panelActions = {
  'read.stop': () => { stopTalking(); $('answer').textContent = 'Stopped'; },
  'read.repeat': () => answer(lastSaid || 'I have not said anything yet.', { always: true }),
  'read.slower': async () => { await change('rate', Math.max(0.6, Math.round((settings.rate - 0.2) * 10) / 10)); answer('I will speak slower'); },
  'read.faster': async () => { await change('rate', Math.min(1.6, Math.round((settings.rate + 0.2) * 10) / 10)); answer('I will speak faster'); },
  'hover.on': async () => { await change('hoverClick', true); answer('Rest the pointer on something to click it'); },
  'hover.off': async () => { await change('hoverClick', false); answer('Hover click is off'); },
  'contrast.on': async () => { await change('highContrast', true); answer('High contrast is on'); },
  'contrast.off': async () => { await change('highContrast', false); answer('High contrast is off'); },
  'panel.help': () => { show('help'); answer('Here is everything you can say.'); },
  'panel.stopListening': () => { stopListening(); answer('I stopped listening. Press the big button when you need me.'); },
};

let offered = null;
async function handle(spoken) {
  let command = parse(spoken);
  if (!command && offered && /^(?:yes|yeah|yep|sure|ok|okay|yes please)[.!]?$/i.test(spoken.trim())) command = parse(offered);
  offered = null;
  $('suggestion').hidden = true;
  $('heard').hidden = false;
  $('heard').textContent = `You said: ${spoken}`;

  if (!command) {
    offered = suggest(spoken);
    if (offered) {
      $('suggestion').hidden = false;
      $('suggestion').textContent = `Yes, “${offered}”`;
      answer(`I did not catch that. Did you mean ${offered}?`);
    } else {
      answer('I do not know that one. Say “what can I say” to see ideas.');
    }
    return;
  }
  if (command.id !== 'panel.help') show('home');
  if (command.where === 'panel') { await panelActions[command.id](command.args); return; }
  const result = await chrome.runtime.sendMessage({ type: 'run', ...command, windowId });
  answer(result?.say ?? 'That page did not answer. Please try again.', { always: result?.reading });
}

document.addEventListener('click', (event) => {
  const button = event.target.closest('[data-say]');
  if (button) handle(button.dataset.say);
});
$('suggestion').addEventListener('click', () => { if (offered) handle(offered); });
$('typed').addEventListener('submit', (event) => {
  event.preventDefault();
  const words = $('command').value.trim();
  if (words) handle(words);
  $('command').value = '';
});

// --- Listening ---------------------------------------------------------------------------------
const Recognition = globalThis.SpeechRecognition ?? globalThis.webkitSpeechRecognition;
let recognition = null;
let wanted = false; // the person wants the microphone on
let failures = 0;

function showListening() {
  $('mic').classList.toggle('on', wanted);
  $('mic').setAttribute('aria-pressed', String(wanted));
  $('micLabel').textContent = wanted ? 'Listening. Press to stop' : 'Press to talk';
}
function stopListening() {
  wanted = false;
  recognition?.abort();
  showListening();
}

function hear(spoken) {
  // Nova can hear itself, so while it talks it only obeys a request to stop.
  if (speaking > 0 && parse(spoken)?.id !== 'read.stop') return;
  if (settings.requireWake && !hasWakeWord(spoken)) return;
  handle(spoken);
}

async function startListening() {
  if (!Recognition) { answer('This browser cannot turn speech into words. You can type or press the buttons instead.'); return; }
  const { state } = await navigator.permissions.query({ name: 'microphone' });
  if (state !== 'granted') {
    // Chrome will not show the microphone question inside a side panel.
    await chrome.tabs.create({ url: chrome.runtime.getURL('panel/microphone.html') });
    answer('Please allow the microphone on the page I just opened, then press the big button again.');
    return;
  }
  stopTalking();
  wanted = true;
  failures = 0;
  recognition ??= makeRecognition();
  try { recognition.start(); } catch { /* it is already running */ }
  showListening();
}

function makeRecognition() {
  const r = new Recognition();
  r.continuous = true;
  r.interimResults = true;
  r.lang = navigator.language.startsWith('en') ? navigator.language : 'en-CA';
  r.onresult = (event) => {
    failures = 0;
    for (let i = event.resultIndex; i < event.results.length; i += 1) {
      const words = event.results[i][0].transcript.trim();
      if (!words) continue;
      if (event.results[i].isFinal) hear(words);
      else if (speaking === 0) { $('heard').hidden = false; $('heard').textContent = `Hearing: ${words}`; }
    }
  };
  r.onerror = ({ error }) => {
    if (error === 'no-speech' || error === 'aborted') return;
    failures += 1;
    if (error === 'not-allowed' || error === 'service-not-allowed' || error === 'audio-capture') {
      stopListening();
      answer('I cannot use the microphone. Check that it is plugged in and allowed, or type instead.');
    } else if (failures >= 3) {
      stopListening();
      answer('I cannot reach the speech service. Check the internet, or type instead.');
    }
  };
  // Chrome ends listening after a while; start again until the person stops it.
  r.onend = () => { if (wanted) setTimeout(() => { if (wanted) try { r.start(); } catch { /* already running */ } }, 250 * 2 ** failures); };
  return r;
}
$('mic').addEventListener('click', () => { if (wanted) stopListening(); else startListening(); });

showSettings();
showListening();
document.documentElement.dataset.ready = 'true';
