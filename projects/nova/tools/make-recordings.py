"""Makes the recordings that Nova.SpeechCheck listens to, using many computer voices.

pip install sherpa-onnx==1.13.8 numpy
python make-recordings.py <vits-piper-en_US-libritts_r-medium folder> <output folder> [first voice]

These are synthetic voices. They are useful for comparing versions of Nova, but they are not
a test with real people, and older or unwell voices are not represented.
"""
import sys
import wave
from pathlib import Path

import numpy as np
import sherpa_onnx

RATE = 16000
COMMANDS = [
    "open notepad", "open calculator", "what time is it", "close the window", "turn the volume up",
    "turn the volume down", "mute the sound", "next song", "pause the music", "set a timer for ten minutes",
    "minimize the window", "search the web for soup recipes", "type good morning everyone", "what day is it",
    "switch window", "open my email", "scroll down", "what can I say", "show the desktop",
    "remind me to take my pills in one hour",
]
TALK = [
    "Have you ever been to Nova Scotia in the summer?", "The novel is over there on the shelf.",
    "Hey Noah, are you coming over later?", "I know a good place for lunch.", "No, a nap would be better.",
    "Hey, no problem at all.", "We watched the news over dinner.", "It is over now, thank goodness.",
    "Can you open the window please? It is warm in here.", "What time is the bus on Sunday?",
]


def main() -> None:
    model, out = Path(sys.argv[1]), Path(sys.argv[2])
    first = int(sys.argv[3]) if len(sys.argv) > 3 else 11
    out.mkdir(parents=True, exist_ok=True)
    vits = sherpa_onnx.OfflineTtsVitsModelConfig(
        model=str(next(model.glob("*.onnx"))), tokens=str(model / "tokens.txt"), data_dir=str(model / "espeak-ng-data"))
    tts = sherpa_onnx.OfflineTts(sherpa_onnx.OfflineTtsConfig(model=sherpa_onnx.OfflineTtsModelConfig(vits=vits, num_threads=4)))
    noise = np.random.default_rng(7)
    lines = []

    def record(text: str, group: str, wanted: str, voice: int) -> None:
        audio = tts.generate(text, sid=voice)
        sound = np.asarray(audio.samples, dtype=np.float32)
        length = int(len(sound) * RATE / audio.sample_rate)
        sound = np.interp(np.linspace(0, len(sound) - 1, length), np.arange(len(sound)), sound)
        versions = [(group, sound)]
        if wanted:
            level = np.sqrt(np.mean(sound**2)) / 10 ** (15 / 20)
            versions.append((group + " with background noise", sound + noise.normal(0, level, length)))
        for name, samples in versions:
            file = f"{len(lines):04}.wav"
            with wave.open(str(out / file), "wb") as w:
                w.setnchannels(1)
                w.setsampwidth(2)
                w.setframerate(RATE)
                w.writeframes((np.clip(samples, -1, 1) * 32767).astype("<i2").tobytes())
            lines.append(f"{file}\t{name}\t{wanted}")

    # Every sentence gets different voices, spread over the 904 in the model.
    for i, command in enumerate(COMMANDS):
        for j in range(5):
            record(f"Hey Nova, {command}.", "commands", command, (first + 37 * (i * 5 + j)) % 904)
    for i, sentence in enumerate(TALK):
        for j in range(16):
            record(sentence, "ordinary talk", "", (first + 53 * (i * 16 + j)) % 904)
    (out / "list.tsv").write_text("\n".join(lines) + "\n", encoding="utf-8")
    print(f"{len(lines)} recordings")


main()
