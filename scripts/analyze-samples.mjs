// Regenerate with "node scripts/analyze-samples.mjs" after replacing a sample.
import { execFileSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { analyzeVoice } from "./voice-analysis.mjs";

const rate = 8000;
const samples = {};
for (const [id, language] of [["en", "english"], ["hi", "hindi"]]) {
  const path = fileURLToPath(new URL(`../public/media/porus-revoice-${language}.m4a`, import.meta.url));
  const pcm = execFileSync("ffmpeg", ["-v", "error", "-i", path, "-ac", "1", "-ar", String(rate), "-f", "s16le", "-"]);
  const channel = Float32Array.from({ length: pcm.length / 2 }, (_, index) => pcm.readInt16LE(index * 2) / 32768);
  const { frames, framesPerSecond } = analyzeVoice({ sampleRate: rate, getChannelData: () => channel });
  samples[id] = {
    framesPerSecond,
    pitch: frames.map(frame => Math.round(frame.hz)),
    level: frames.map(frame => Math.round(frame.level * 255))
  };
}
writeFileSync(new URL("../src/voice-samples.json", import.meta.url), JSON.stringify(samples) + "\n");
