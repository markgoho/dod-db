"""Speak one text with Kokoro and record when each word starts.

Usage: python -I kokoro-timed.py <text> <out.wav> [voice] [speed]

Writes <out.wav> (24 kHz mono) and <out.wav>.json: [{"w": word, "s": start, "e": end}]
in seconds, so timeline animations can start on the word that names them.
Runs in the voice-clone venv, like kokoro-speak.py.
"""

import json
import sys

import numpy as np
import soundfile as sf
from kokoro import KPipeline

text, out = sys.argv[1], sys.argv[2]
voice = sys.argv[3] if len(sys.argv) > 3 else "bf_emma"
speed = float(sys.argv[4]) if len(sys.argv) > 4 else 0.9

pipeline = KPipeline(lang_code=voice[0])
chunks, words, offset = [], [], 0.0
for result in pipeline(text, voice=voice, speed=speed):
    audio = np.asarray(result.audio)
    for token in result.tokens or []:
        if token.start_ts is not None:
            end = token.end_ts if token.end_ts is not None else token.start_ts
            words.append({"w": token.text, "s": round(offset + token.start_ts, 3), "e": round(offset + end, 3)})
    chunks.append(audio)
    offset += len(audio) / 24000
sf.write(out, np.concatenate(chunks), 24000)
with open(out + ".json", "w") as handle:
    json.dump(words, handle)
