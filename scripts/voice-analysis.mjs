const clamp = (value) => Math.max(0, Math.min(1, value));

export function analyzeVoice(buffer) {
  // Average adjacent samples before decimating to a speech analysis rate.
  const stride = Math.max(1, Math.round(buffer.sampleRate / 8000));
  const rate = buffer.sampleRate / stride;
  const channel = buffer.getChannelData(0);
  const signal = new Float32Array(Math.floor(channel.length / stride));
  for (let index = 0; index < signal.length; index += 1) {
    for (let offset = 0; offset < stride; offset += 1) {
      signal[index] += channel[index * stride + offset] / stride;
    }
  }

  const hop = Math.round(rate * .03);
  const windowSize = Math.round(rate * .025);
  const minLag = Math.floor(rate / 390);
  const maxLag = Math.ceil(rate / 70);
  const differences = new Float32Array(maxLag + 1);
  const frames = [];
  for (let start = 0; start < signal.length; start += hop) {
    let energy = 0;
    for (let index = 0; index < windowSize; index += 1) {
      energy += (signal[start + index] ?? 0) ** 2;
    }
    const level = Math.sqrt(energy / windowSize);
    let hz = 0;
    if (level > .012 && start + windowSize + maxLag <= signal.length) {
      // YIN's cumulative mean difference favors the first strong period.
      let sum = 0;
      for (let lag = 1; lag <= maxLag; lag += 1) {
        let squared = 0;
        for (let index = start; index < start + windowSize; index += 1) {
          squared += (signal[index] - signal[index + lag]) ** 2;
        }
        sum += squared;
        differences[lag] = sum > 0 ? squared * lag / sum : 1;
      }
      for (let lag = minLag; lag < maxLag; lag += 1) {
        if (differences[lag] >= .23) continue;
        while (lag < maxLag && differences[lag + 1] < differences[lag]) lag += 1;
        hz = rate / lag;
        break;
      }
    }
    frames.push({ hz, level: clamp(Math.sqrt(level) * 2.5) });
  }
  return { frames, framesPerSecond: rate / hop };
}
