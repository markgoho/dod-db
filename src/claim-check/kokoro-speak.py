"""Speak one text as a 24 kHz mono WAV with Kokoro, for Claim Check Shorts.

Usage: python -I kokoro-speak.py <text> <out.wav> [voice] [speed]

Runs in the voice-clone venv (~/.local/share/voice-clone/.venv), which has
kokoro, torch and soundfile. Run with -I so a nearby module cannot shadow
the packages.
"""

import sys

import numpy as np
import soundfile as sf
from kokoro import KPipeline

text, out = sys.argv[1], sys.argv[2]
voice = sys.argv[3] if len(sys.argv) > 3 else "bf_emma"
speed = float(sys.argv[4]) if len(sys.argv) > 4 else 0.9

# "b" is British English; the bf_* voices live there.
pipeline = KPipeline(lang_code=voice[0])
audio = np.concatenate([a for _, _, a in pipeline(text, voice=voice, speed=speed)])
sf.write(out, audio, 24000)
