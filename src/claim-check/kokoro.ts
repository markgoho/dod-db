/** Kokoro text-to-speech for Short answers without a recording of Mark's. */

import os from "node:os";
import path from "node:path";

export const KOKORO_VOICE = "bf_emma";
export const KOKORO_SPEED = 0.9;

const SCRIPT = path.resolve("src/claim-check/kokoro-speak.py");

function python(): string {
  return (
    process.env.KOKORO_PYTHON ??
    path.join(os.homedir(), ".local/share/voice-clone/.venv/bin/python")
  );
}

/** Speak `text` into a 24 kHz WAV at `out`. */
export async function synthesizeKokoro(options: {
  text: string;
  out: string;
  voice?: string;
  speed?: number;
}): Promise<string> {
  const { text, out, voice = KOKORO_VOICE, speed = KOKORO_SPEED } = options;
  const proc = Bun.spawn(
    [python(), "-I", SCRIPT, text, out, voice, String(speed)],
    { stdout: "ignore", stderr: "pipe" },
  );
  const errors = await new Response(proc.stderr).text();
  if ((await proc.exited) !== 0) {
    throw new Error(`Kokoro failed:\n${errors.trim().split("\n").at(-1)}`);
  }
  return out;
}
