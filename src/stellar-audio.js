const WHITE = [247, 246, 255];
const ACCENTS = [[255, 151, 65], [184, 133, 255]];
const clamp = (value) => Math.max(0, Math.min(1, value));
const mix = (start, end, fraction) => start + (end - start) * fraction;
const ease = (value) => value * value * (3 - 2 * value);
const color = (rgb, alpha) => `rgba(${rgb.join(",")},${alpha})`;
const TAU = Math.PI * 2;
const STARS_PER_STRING = 58;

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

export function createStellarField(canvas, players, random) {
  const context = canvas?.getContext("2d");
  const stars = Array.from({ length: 240 }, (_, index) => ({
    x: random(), y: random(), phase: random() * TAU,
    blink: .7 + random() * 1.7, size: .48 + random() ** 2 * 1.05,
    bend: (random() - .5) * 180, delay: random() * .36,
    track: index < STARS_PER_STRING * 2 ? index % 2 : -1,
    ratio: Math.floor(index / 2) / (STARS_PER_STRING - 1),
    offset: 0, velocity: 0
  }));
  const stringStars = ACCENTS.map((_, index) => stars.filter(star => star.track === index));
  let width = 0;
  let height = 0;
  let previousTime = 0;

  function measure() {
    if (!context) return;
    width = document.documentElement.clientWidth;
    height = window.innerHeight;
    const scale = Math.min(window.devicePixelRatio || 1, 1.5);
    canvas.width = Math.round(width * scale);
    canvas.height = Math.round(height * scale);
    context.setTransform(scale, 0, 0, scale, 0, 0);
  }

  function draw(now, reducedMotion) {
    if (!context || !width || !height) return;
    const elapsed = previousTime ? Math.min((now - previousTime) / 1000, .04) : 0;
    previousTime = now;
    const steps = Math.max(1, Math.ceil(elapsed * 120));
    const step = elapsed / steps;
    const seconds = now / 1000;
    context.clearRect(0, 0, width, height);

    const tracks = players.map((player, index) => {
      const rect = player.string?.getBoundingClientRect();
      if (!rect || rect.bottom < 0 || rect.top > height || !rect.width) {
        player.gather = 0;
        return null;
      }
      const { audio, voice } = player;
      const playing = !audio.paused && !audio.ended;
      player.gather = clamp(player.gather + elapsed * (playing ? .86 : -1.35));
      const frame = voice?.frames[Math.floor(audio.currentTime * voice.framesPerSecond)];
      const pitch = frame?.hz ?? 0;
      // Scale measured pitch into a visible oscillation, keeping octave relationships.
      const frequency = pitch ? 1.4 + Math.log2(pitch / 70) * 1.65 : 0;
      player.phase = (player.phase + frequency * elapsed * TAU) % TAU;
      const left = rect.left + 5;
      const span = rect.width - 10;
      const y = rect.top + rect.height / 2;
      const accent = ACCENTS[index];
      const active = reducedMotion ? Number(playing) * .75 : player.gather;
      return { left, span, y, accent, active, playing, frequency, level: frame?.level ?? 0 };
    });

    for (const [index, track] of tracks.entries()) {
      if (!track) continue;
      context.beginPath();
      stringStars[index].forEach((star, starIndex) => {
        const { ratio } = star;
        const drive = track.playing && !reducedMotion
          ? Math.sin(players[index].phase - ratio * track.frequency * 1.32)
            * Math.sin(ratio * Math.PI) * track.level * (track.frequency ? 34 : 2)
          : 0;
        for (let i = 0; i < steps; i += 1) {
          star.velocity += (265 * (drive - star.offset) - 16 * star.velocity) * step;
          star.offset += star.velocity * step;
        }
        const x = track.left + ratio * track.span;
        const y = track.y + (reducedMotion ? 0 : star.offset * track.active);
        if (starIndex < 2) context.moveTo(x, y);
        else context.lineTo(x, y);
      });
      context.strokeStyle = color(track.accent, .2 + track.active * .31);
      context.stroke();
      context.fillStyle = color(track.accent, reducedMotion ? .35 + track.active * .55 : .28 * (1 - track.active));
      for (let mark = 0; mark <= 26; mark += 1) {
        context.beginPath();
        context.arc(track.left + track.span * mark / 26, track.y, 1.05, 0, TAU);
        context.fill();
      }
    }

    for (const star of stars) {
      const track = tracks[star.track];
      const capture = track && !reducedMotion ? ease(clamp((track.active - star.delay) / (1 - star.delay))) : 0;
      const sparkle = reducedMotion ? .56 : (.5 + .5 * Math.sin(seconds * star.blink + star.phase)) ** 1.7;
      const ambientX = width * star.x;
      const ambientY = height * star.y;
      const x = capture ? mix(ambientX, track.left + track.span * star.ratio, capture) : ambientX;
      const y = capture
        ? mix(ambientY, track.y + star.offset, capture) + Math.sin(capture * Math.PI) * star.bend
        : ambientY;
      const tint = capture ? WHITE.map((channel, index) => Math.round(mix(channel, track.accent[index], capture))) : WHITE;
      const opacity = mix(.11 + sparkle * .46, .67 + sparkle * .33, capture);
      const radius = star.size + capture * (.45 + .5 * sparkle);
      context.fillStyle = color(tint, opacity);
      context.beginPath();
      context.arc(x, y, radius, 0, TAU);
      context.fill();
      if (star.size > 1.2 && (sparkle > .42 || capture > .45)) {
        context.fillStyle = color(tint, opacity * .29);
        context.fillRect(x - radius * 2.8, y - .35, radius * 5.6, .7);
        context.fillRect(x - .35, y - radius * 2.8, .7, radius * 5.6);
      }
    }
  }

  return { measure, draw };
}
