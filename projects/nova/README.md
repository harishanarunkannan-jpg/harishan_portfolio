# Nova

A voice assistant for people who find a mouse and keyboard hard to use, such as seniors and people with arthritis. It has two parts that work on their own:

- **A Windows app** (C#, WPF, .NET 10) that waits for "Hey Nova", even while minimized. It opens apps, types what you say, moves windows, sets timers and reminders, and controls sound. Speech is recognised on the computer, without the internet.
- **A Chrome extension** (JavaScript, Manifest V3) that works web pages by voice. It puts numbers on links, reads pages aloud, types, controls video, and reads and drafts Gmail.

![Nova in Chrome with a number on each link of nodejs.org](screenshots/chrome-numbers.png)

| The Windows app hearing a request | The badge shown while Nova is minimized |
| --- | --- |
| ![The Nova window with its talk button lit](screenshots/windows-listen.png) | ![A sign saying "I am listening" over Notepad](screenshots/windows-wake-word-while-minimized.png) |

The Windows pictures show the real app running under Wine on Linux, which is why the window frames do not look like Windows 11.

## Made to be easy to use

- Every button is at least 60 pixels tall. Accessibility guides ask for 44.
- Hover click presses a button after the pointer rests on it, for people who cannot click.
- High contrast colours, larger text, and the [Atkinson Hyperlegible](https://www.brailleinstitute.org/freefont/) typeface.
- Everything can be done by voice, by pressing a button, or by typing.
- Nova never sends an email. It writes the draft and leaves Send to the person.
- Nova will not type into password boxes.

## Try the Chrome extension

1. Open `chrome://extensions` and turn on **Developer mode**.
2. Press **Load unpacked** and choose the `extension` folder.
3. Press **Alt+Shift+V**, or the Nova icon, to open the side panel.

While the microphone is on, Chrome sends sound to Google to turn it into words. That is how speech recognition works in Chrome.

## Try the Windows app

You need the [.NET 10 SDK](https://dotnet.microsoft.com/download).

```powershell
cd windows
powershell -ExecutionPolicy Bypass -File get-models.ps1   # once, about 120 MB
dotnet run --project Nova.App
```

Then say "Hey Nova, open Notepad".

## How the Windows app hears you

```
microphone -> wake word model -> record until you pause -> speech to words -> command -> action
              (always on)       (kept in memory only)      (after waking)
```

- The wake word model is small (about 5 MB) and runs all the time. The larger model that understands sentences runs only after the wake word.
- The wake word is noticed a little late, so the app keeps the last two seconds of sound. That is why "Hey Nova, open Notepad" works in one breath.
- "Hey Nova" is often written down wrongly when it runs into the next word, for example "He know a open calculator". Nova looks for the request a few words in, and corrects common slips such as "closed the window".
- App names are matched by how many letters differ, so "calculater" still opens Calculator.

## Tests and results

Measured on 29 December 2026.

| What was tested | Result |
| --- | --- |
| Extension logic (`npm test`) | 104 of 104 passed |
| Extension in real Chrome, with the real side panel (`npm run test:chrome`) | 27 of 27 passed, using all 62 commands |
| Windows app logic (`dotnet test windows/Nova.Tests`) | 114 of 114 passed, covering all 41 commands |
| Woke to "Hey Nova", quiet room | 95 of 100 |
| Woke and then did the right thing, quiet room | 86 of 100 |
| Woke to "Hey Nova", background noise (15 dB) | 71 of 100 |
| Woke and then did the right thing, background noise | 49 of 100 |
| Woke by mistake during ordinary talk | 1 of 160 sentences |
| Time to turn a sentence into words, 4-core cloud computer | 105 ms median |

The speech rows use **computer-made voices**, one voice for each request, and none of them were used while tuning. They have not been checked with real people, and older voices may do worse.

### What has not been tested

- **Windows itself.** The app was run under Wine, with sound played into a virtual microphone. Waking while minimized, opening Notepad, dictation, moving windows, copy and paste, timers, hover click and high contrast worked there. Volume and music keys, web links, switching windows, scrolling, the spoken voice, and listing Microsoft Store apps have not been tried.
- **Live Gmail.** The tests use a stand-in page with the same element names. Gmail can change its page at any time, so `extension/src/gmail.js` keeps all of that in one place.
- **Google's speech service.** The Chrome tests hand Nova the words directly.

### Run the speech check yourself

```sh
pip install sherpa-onnx==1.13.8 numpy
curl -L https://github.com/k2-fsa/sherpa-onnx/releases/download/tts-models/vits-piper-en_US-libritts_r-medium.tar.bz2 | tar xj
windows/get-models.sh models
python tools/make-recordings.py vits-piper-en_US-libritts_r-medium test-audio 500
dotnet run -c Release --project windows/Nova.SpeechCheck -- models test-audio -v
```

The Chrome tests need `npm install`, `npx playwright install chromium`, and on Linux `xdotool` and a display such as Xvfb.

## Where things are

| Folder | What is in it |
| --- | --- |
| `extension/src/commands.js` | Every browser command and the parser |
| `extension/src/content.js` | What Nova does inside a page |
| `extension/src/background.js` | Tabs, zoom and opening sites |
| `extension/panel/` | The side panel |
| `windows/Nova.Core/` | Commands, wake word, listening, app matching, timers. No Windows calls, so it is tested on any system |
| `windows/Nova.App/` | The window, microphone and keyboard control |
| `windows/Nova.SpeechCheck/` | Measures speech accuracy |

## Credits

Speech runs on [sherpa-onnx](https://github.com/k2-fsa/sherpa-onnx) (Apache 2.0) with its GigaSpeech wake word model and NVIDIA's Parakeet TDT-CTC 110M (CC BY 4.0). Microphone access uses [NAudio](https://github.com/naudio/NAudio) (MIT). Atkinson Hyperlegible is by the Braille Institute, under the licence in `extension/fonts/OFL.txt`.
