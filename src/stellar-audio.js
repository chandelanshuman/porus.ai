const WHITE = [247, 246, 255];
const ACCENTS = [[255, 151, 65], [184, 133, 255]];
const clamp = (value) => Math.max(0, Math.min(1, value));
const mix = (start, end, fraction) => start + (end - start) * fraction;
const ease = (value) => value * value * (3 - 2 * value);
const color = (rgb, alpha) => `rgba(${rgb.join(",")},${alpha})`;
const TAU = Math.PI * 2;
const STARS_PER_STRING = 58;
const STARS_PER_MARKER = 24;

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

const PORUS_GOLD = [245, 217, 168];
const STRING_INSET = 7;
const blend = (from, to, amount) => from.map((channel, i) => Math.round(mix(channel, to[i], amount)));

function createLayer(canvas) {
  return { canvas, context: canvas?.getContext("2d"), width: 0, height: 0 };
}

function resizeLayer(layer, width, height) {
  if (!layer.context || !width || !height) return;
  const scale = Math.min(window.devicePixelRatio || 1, 1.5);
  const pixelWidth = Math.round(width * scale);
  const pixelHeight = Math.round(height * scale);
  if (layer.canvas.width !== pixelWidth || layer.canvas.height !== pixelHeight) {
    layer.canvas.width = pixelWidth;
    layer.canvas.height = pixelHeight;
  }
  layer.context.setTransform(scale, 0, 0, scale, 0, 0);
  layer.width = width;
  layer.height = height;
}

function paintStar(context, x, y, radius, tint, opacity, glint) {
  if (opacity < .01) return;
  if (glint > 0) {
    context.fillStyle = color(tint, opacity * glint * .18);
    context.beginPath();
    context.arc(x, y, radius * 2.9, 0, TAU);
    context.fill();
    context.fillStyle = color(tint, opacity * glint * .46);
    context.fillRect(x - radius * 2.7, y - .35, radius * 5.4, .7);
    context.fillRect(x - .35, y - radius * 2.7, .7, radius * 5.4);
  }
  context.fillStyle = color(tint, opacity);
  context.beginPath();
  context.arc(x, y, radius, 0, TAU);
  context.fill();
}

function stringX(track, ratio) {
  return STRING_INSET + ratio * (track.width - STRING_INSET * 2);
}

function updateString(track, elapsed, reducedMotion) {
  const { audio, voice } = track.player;
  const playing = !audio.paused && !audio.ended;
  const progress = audio.duration > 0 ? clamp(audio.currentTime / audio.duration) : 0;
  track.gather = reducedMotion ? 0 : clamp(track.gather + elapsed * (playing ? 1.45 : -1.12));
  if (playing) track.progress = progress;
  track.playing = playing;

  const index = Math.floor(audio.currentTime * (voice?.framesPerSecond ?? 0));
  const current = voice?.frames[index];
  const pitch = current?.hz || voice?.frames[index - 1]?.hz || voice?.frames[index + 1]?.hz;
  const energy = ((voice?.frames[index - 1]?.level ?? 0) + 2 * (current?.level ?? 0)
    + (voice?.frames[index + 1]?.level ?? 0)) / 4;
  const target = playing && !reducedMotion ? energy : 0;
  track.level = mix(track.level, target, 1 - Math.exp(-elapsed * (target > track.level ? 38 : 16)));
  // Map the measured pitch to a visible oscillation without changing its contour.
  if (pitch) track.frequency = mix(track.frequency, 2.2 + Math.log2(pitch / 70) * 1.52, 1 - Math.exp(-elapsed * 22));
  track.phase = (track.phase + elapsed * track.frequency * TAU) % TAU;
  const substeps = Math.max(1, Math.ceil(elapsed * 160));
  const step = elapsed / substeps;

  for (const star of track.stars) {
    const position = star.ratio;
    const arch = Math.sin(position * Math.PI);
    const phase = track.phase - position * track.frequency * 2.4;
    const displacement = track.level * Math.min(track.height * .56, 61) * arch
      * (.8 * Math.sin(phase) + .2 * Math.sin(phase * 2 + position * Math.PI));
    for (let index = 0; index < substeps; index += 1) {
      star.velocity += (950 * (displacement - star.offset) - 24 * star.velocity) * step;
      star.offset += star.velocity * step;
    }
    star.offset = Math.max(-track.height * .42, Math.min(track.height * .42, star.offset));
  }
}

function paintString(track, reducedMotion) {
  const { context, width, height, accent, stars } = track;
  const middle = height / 2;
  context.clearRect(0, 0, width, height);
  const active = reducedMotion ? Number(track.playing) : ease(track.gather);
  const glow = blend(PORUS_GOLD, accent, active);

  context.beginPath();
  for (const star of stars) {
    const x = stringX(track, star.ratio);
    const y = middle + (reducedMotion ? 0 : star.offset);
    if (star.ratio === 0) context.moveTo(x, y);
    else context.lineTo(x, y);
  }
  context.lineWidth = 5;
  context.strokeStyle = color(glow, active * .13);
  context.stroke();
  context.lineWidth = 1;
  context.strokeStyle = color(glow, .24 + active * .51);
  context.stroke();

  for (let i = 0; i < stars.length; i += 1) {
    const star = stars[i];
    const knot = i % 8 === 0 || i === stars.length - 1;
    const opacity = knot ? .55 : .24;
    paintStar(context, stringX(track, star.ratio), middle + (reducedMotion ? 0 : star.offset),
      knot ? 1.4 : .85, glow, opacity * (reducedMotion ? 1 : 1 - active * .87), knot ? .65 : 0);
  }
}

function markerPosition(track, reducedMotion) {
  const sample = track.progress * (track.stars.length - 1);
  const left = Math.floor(sample);
  const offset = mix(track.stars[left].offset, track.stars[Math.ceil(sample)].offset, sample - left);
  return { x: stringX(track, track.progress), y: track.height / 2 + (reducedMotion ? 0 : offset) };
}

function orbitPosition(star, track, seconds) {
  const { x, y } = track.marker;
  const angle = star.phase + seconds * (2.15 + star.orbit * .58);
  const radius = (8 + 19 * star.orbit) * (.87 + track.level * .48);
  const centerX = Math.max(22, Math.min(track.width - 22, x - 3));
  return {
    x: centerX + Math.cos(angle) * radius,
    y: y + Math.sin(angle) * radius * .66 + Math.cos(angle) * radius * .15
  };
}

export function createStellarField(canvas, players, random) {
  const sky = createLayer(canvas);
  const stars = Array.from({ length: 240 }, (_, index) => ({
    x: random(), y: random(), phase: random() * TAU,
    blink: .7 + random() * 1.7, size: .48 + random() ** 2 * 1.05,
    bend: (random() - .5) * 144, delay: random() * .26,
    track: index < (STARS_PER_STRING + STARS_PER_MARKER) * 2 ? index % 2 : -1,
    ratio: Math.floor(index / 2) / (STARS_PER_STRING - 1),
    orbit: clamp((Math.floor(index / 2) - STARS_PER_STRING + 1) / STARS_PER_MARKER),
    offset: 0, velocity: 0
  }));
  const tracks = players.map((player, index) => ({
    ...createLayer(player.string), player, accent: ACCENTS[index],
    stars: stars.filter(star => star.track === index && !star.orbit), rect: null, marker: null,
    progress: 0, playing: false, gather: 0, phase: 0, frequency: 3, level: 0
  }));
  let previousTime = 0;

  function measure() {
    resizeLayer(sky, document.documentElement.clientWidth, window.innerHeight);
    for (const track of tracks) {
      resizeLayer(track, track.canvas.clientWidth, track.canvas.clientHeight);
    }
  }

  function draw(now, reducedMotion) {
    if (!sky.context || !sky.width || !sky.height) return;
    const elapsed = previousTime ? Math.min(Math.max(0, (now - previousTime) / 1000), .05) : 0;
    previousTime = now;
    const seconds = now / 1000;
    sky.context.clearRect(0, 0, sky.width, sky.height);

    // The strings and their bound stars share a canvas inside each card. The
    // viewport canvas only carries background stars and stars still in flight.
    for (const track of tracks) {
      if (!track.context || !track.width) continue;
      updateString(track, elapsed, reducedMotion);
      track.rect = track.canvas.getBoundingClientRect();
      track.marker = markerPosition(track, reducedMotion);
      track.visible = track.rect.bottom > 0 && track.rect.top < sky.height;
      if (track.visible) paintString(track, reducedMotion);
    }

    for (const star of stars) {
      const track = tracks[star.track];
      const sparkle = reducedMotion ? .56 : (.5 + .5 * Math.sin(seconds * star.blink + star.phase)) ** 1.7;
      const ambientX = sky.width * star.x;
      const ambientY = sky.height * star.y;
      const dim = .11 + sparkle * .42;
      if (!track?.rect || !track.gather) {
        paintStar(sky.context, ambientX, ambientY, star.size, WHITE, dim, star.size > 1.2 ? sparkle : 0);
        continue;
      }

      // Stagger arrival and release along the string, including at the end of the take.
      const delay = star.delay * .65 + (star.orbit || star.ratio) * .13;
      const capture = ease(clamp((track.gather - delay) / (1 - delay)));
      const landing = star.orbit
        ? orbitPosition(star, track, seconds)
        : { x: stringX(track, star.ratio), y: track.height / 2 + star.offset };
      const dock = ease(clamp((capture - .89) / .11));
      const x = mix(ambientX, track.rect.left + landing.x, capture);
      const y = mix(ambientY, track.rect.top + landing.y, capture) + Math.sin(capture * Math.PI) * star.bend;
      const touched = star.orbit ? .45 + sparkle * .55 : Math.exp(-Math.abs(star.ratio - track.progress) * 12);
      const radius = star.size + capture * (.45 + .42 * touched);
      const tint = blend(WHITE, track.accent, capture * (star.orbit ? .6 + star.orbit * .4 : 1));
      const opacity = mix(dim, .68 + sparkle * .3, capture);
      const glint = mix(star.size > 1.2 ? sparkle : 0, .35 + touched * .65, capture);

      paintStar(sky.context, x, y, radius, tint, opacity * (1 - dock), glint);
      if (dock && track.visible) {
        paintStar(track.context, x - track.rect.left, y - track.rect.top, radius, tint, opacity * dock, glint);
      }
    }

    for (const track of tracks) {
      if (!track.visible || !track.playing) continue;
      paintStar(track.context, track.marker.x, track.marker.y, 2.5, WHITE, .92, 1);
    }
  }

  return { measure, draw };
}
