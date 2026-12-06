const WHITE = [247, 246, 255];
const ACCENTS = [[255, 151, 65], [184, 133, 255]];
const clamp = (value) => Math.max(0, Math.min(1, value));
const mix = (start, end, fraction) => start + (end - start) * fraction;
const ease = (value) => value * value * (3 - 2 * value);
const color = (rgb, alpha) => `rgba(${rgb.join(",")},${alpha})`;
const TAU = Math.PI * 2;
const PAGE_STARS = 420;

// The listening section has a gentle drift around the comparison player.
function ambientStarPosition(star, width, height, seconds, travel, still) {
  if (still) return { x: star.x * width, y: star.y * height };
  const depth = star.depth;
  const phase = star.phase + seconds * (.23 + depth * .18);
  const driftX = Math.sin(phase) * (3 + depth * 10);
  const driftY = Math.cos(phase * .76) * (2 + depth * 7);
  const x = star.x * width + driftX;
  const y = star.y * height + driftY - travel * (.027 + depth * .051);
  return { x, y: ((y % height) + height) % height };
}

const PORUS_GOLD = [245, 217, 168];
const DISK_TILT = -.18;
const blend = (from, to, amount) => from.map((channel, i) => Math.round(mix(channel, to[i], amount)));

function createLayer(canvas) {
  return { canvas, context: canvas?.getContext("2d"), width: 0, height: 0 };
}

function resizeLayer(layer, width, height, pixelRatio) {
  if (!layer.context || !width || !height) return;
  const scale = Math.min(window.devicePixelRatio || 1, pixelRatio);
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

function updateVisualizer(track, elapsed, reducedMotion) {
  const { audio, voice } = track.player;
  const playing = !audio.paused && !audio.ended;
  track.playing = playing;
  if (reducedMotion) {
    track.level = 0;
    return;
  }

  const index = Math.floor(audio.currentTime * (voice?.framesPerSecond ?? 0));
  const pitch = voice?.pitch[index] || voice?.pitch[index - 1] || voice?.pitch[index + 1];
  const energy = ((voice?.level[index - 1] ?? 0) + 2 * (voice?.level[index] ?? 0)
    + (voice?.level[index + 1] ?? 0)) / (4 * 255);
  const target = playing ? energy : 0;
  track.level = mix(track.level, target, 1 - Math.exp(-elapsed * (target > track.level ? 17 : 7)));
  if (pitch) {
    const frequency = 1.1 + Math.log2(pitch / 70) * 1.35;
    track.frequency = mix(track.frequency, frequency, 1 - Math.exp(-elapsed * 12));
  }
  track.phase = (track.phase + elapsed * track.frequency * TAU) % TAU;
}

function projectParticle(star, track, seconds) {
  const { radius, level, phase } = track;
  // Smaller orbits move faster, following the shape of Keplerian rotation.
  const angle = star.angle + seconds * 2.25 / star.orbit ** 1.5;
  const ripple = Math.sin(phase - star.orbit * 4 + angle * 2) * level;
  const distance = radius * (star.orbit - .06 * level + ripple * .075);
  const x = Math.cos(angle) * distance;
  const side = Math.sin(angle);
  // Lift the far side around the event horizon to suggest gravitational lensing.
  const lift = side < 0 ? radius * .59 * Math.exp(-((x / radius) ** 2)) * -side : 0;
  return {
    x: track.width / 2 + x,
    y: track.height / 2 + side * distance * .28 + x * DISK_TILT - lift,
    front: side >= 0,
    brightness: .81 + side * .19,
    heat: 1 - clamp((star.orbit - 1.1) / 1.5)
  };
}

function flightPoint(star, english, hindi, start, end, seconds, progress) {
  const x = english.rect.left + start.x;
  const y = english.rect.top + start.y;
  const targetX = hindi.rect.left + end.x;
  const targetY = hindi.rect.top + end.y;
  const dx = targetX - x;
  const dy = targetY - y;
  const distance = Math.max(1, Math.hypot(dx, dy));
  const sweep = Math.min(54, distance * .24) + star.bend * .34;
  const next = projectParticle(star, english, seconds + .2);
  const previous = projectParticle(star, hindi, seconds - .2);
  const departure = Math.max(1, Math.hypot(next.x - start.x, next.y - start.y));
  const arrival = Math.max(1, Math.hypot(previous.x - end.x, previous.y - end.y));
  const handle = Math.min(108, distance * .29);

  // The cubic starts and ends along the orbital tangents, with enough sweep
  // to carry stars out of the first orbit and curl them into the second.
  const controlX = x + (next.x - start.x) / departure * handle;
  const controlY = y + (next.y - start.y) / departure * handle;
  const approachX = targetX + (previous.x - end.x) / arrival * handle;
  const approachY = targetY + (previous.y - end.y) / arrival * handle;
  const remaining = 1 - progress;
  const from = remaining ** 3;
  const leaving = 3 * remaining ** 2 * progress;
  const arriving = 3 * remaining * progress ** 2;
  const to = progress ** 3;
  const arc = 16 * (progress * remaining) ** 2 * sweep;
  return {
    x: x * from + controlX * leaving + approachX * arriving + targetX * to + dy / distance * arc,
    y: y * from + controlY * leaving + approachY * arriving + targetY * to - dx / distance * arc
  };
}

function paintBackDisk(track, reducedMotion) {
  const { context, width, height, accent, radius, level } = track;
  const active = reducedMotion ? Number(track.playing) : ease(track.gather);
  track.tint = blend(PORUS_GOLD, accent, active);
  track.light = .23 + active * (.36 + level * .34);
  context.clearRect(0, 0, width, height);

  context.save();
  context.translate(width / 2, height / 2);
  context.rotate(DISK_TILT);
  context.scale(radius * 3.1, radius * 1.48);
  const glow = context.createRadialGradient(0, 0, .12, 0, 0, 1);
  glow.addColorStop(0, color(track.tint, track.light * .5));
  glow.addColorStop(.5, color(track.tint, track.light * .19));
  glow.addColorStop(1, color(track.tint, 0));
  context.fillStyle = glow;
  context.fillRect(-1, -1, 2, 2);
  context.restore();

  context.save();
  context.translate(width / 2, height / 2);
  for (let band = 0; band < 3; band += 1) {
    context.beginPath();
    context.ellipse(0, 0, radius * (1.46 + band * .19), radius * (.98 + band * .1), DISK_TILT, Math.PI, TAU);
    context.lineWidth = band === 0 ? 2 : 1;
    context.strokeStyle = color(track.tint, track.light * (.69 - band * .2));
    context.stroke();
  }
  context.restore();
}

function paintEventHorizon(track) {
  const { context, width, height, radius, tint, light, level, phase } = track;
  context.save();
  context.translate(width / 2, height / 2);
  context.beginPath();
  context.arc(0, 0, radius * .89, 0, TAU);
  context.fillStyle = "#020305";
  context.fill();
  context.lineWidth = 1.1;
  context.strokeStyle = color(blend(tint, WHITE, .37), light * .82);
  context.stroke();

  for (let band = 0; band < 4; band += 1) {
    const ripple = Math.sin(phase - band * .75) * level * .033;
    context.beginPath();
    context.ellipse(0, 0, radius * (1.23 + band * .29), radius * (.26 + band * .075 + ripple), DISK_TILT, 0, Math.PI);
    context.lineWidth = 1.25 + (3 - band) * light * .48;
    context.strokeStyle = color(blend(tint, WHITE, .39 - band * .1), light * (.96 - band * .16));
    context.stroke();
  }
  context.restore();
}

export function createStellarField(canvas, players, section, random) {
  const sky = createLayer(canvas);
  const makeOrbit = () => ({
    bend: (random() - .5) * 154, delay: random() * .38,
    angle: random() * TAU, orbit: 1.07 + random() ** 1.25 * 1.48, scatter: Math.sqrt(random())
  });
  const stars = Array.from({ length: PAGE_STARS }, () => ({
    x: random(), y: random(), phase: random() * TAU,
    blink: .7 + random() * 1.7, size: .52 + random() ** 2 * 1.17, depth: .28 + random() * .72,
    ...makeOrbit()
  }));
  const skyOrbits = [];
  const tracks = players.map((player, index) => ({
    ...createLayer(player.visualizer), player, accent: ACCENTS[index], rect: null,
    playing: false, gather: 0, phase: 0, frequency: 2, level: 0, radius: 0, foreground: []
  }));
  let previousTime = 0;
  let gather = 0;
  let handoff = 0;
  let lastPlaying = -1;
  let releaseAt = 0;
  let staticDrawn = false;
  let geometryDirty = true;
  let fieldTop = 0;
  let fieldOpacity = 0;

  function measure(profile) {
    staticDrawn = false;
    geometryDirty = true;
    resizeLayer(sky, document.documentElement.clientWidth, window.innerHeight, profile.pixelRatio);
    for (const track of tracks) {
      if (track.canvas) resizeLayer(track, track.canvas.clientWidth, track.canvas.clientHeight, profile.pixelRatio);
    }
  }

  function draw(now, reducedMotion, backgroundStars, profile, redraw, scrollY, originalStarOffset) {
    if (!sky.context || !sky.width || !sky.height) return 1;
    const elapsed = previousTime ? Math.min(Math.max(0, (now - previousTime) / 1000), .05) : 0;
    previousTime = now;
    const seconds = now / 1000;
    if (geometryDirty || redraw) {
      geometryDirty = false;
      fieldTop = section?.getBoundingClientRect().top ?? 0;
      fieldOpacity = ease(clamp((sky.height - fieldTop) / (sky.height * .58)));
      for (const track of tracks) {
        if (!track.context || !track.width) continue;
        track.rect = track.canvas.getBoundingClientRect();
        track.visible = track.rect.bottom > 0 && track.rect.top < sky.height;
        track.radius = Math.min(track.height * .28, track.width * .13);
      }
    }

    const playing = tracks.findIndex(track => track.rect && !track.context.isContextLost?.()
      && !track.player.audio.paused && !track.player.audio.ended);
    const entering = playing >= 0;
    const playbackChanged = playing !== lastPlaying;
    const active = tracks[playing];
    const center = active ? active.rect.top + active.rect.height / 2 : 0;
    const canGather = active && center > active.radius && center < sky.height - active.radius;
    if (entering) releaseAt = 0;
    else if (lastPlaying >= 0 && tracks[lastPlaying].player.audio.ended) releaseAt = now + 360;
    lastPlaying = playing;

    const previousGather = gather;
    if (reducedMotion) gather = 0;
    else if (canGather) gather = clamp(gather + elapsed * .81);
    else if (entering || now >= releaseAt) gather = clamp(gather - elapsed * .73);

    if (entering) {
      if (!previousGather) handoff = playing;
      else handoff = clamp(handoff + (playing === 0 ? -elapsed : elapsed) * .78);
    }
    const ambientOpacity = 1 - ease(clamp(gather * 2.6));
    const [english, hindi] = tracks;
    const still = reducedMotion || (!fieldOpacity && !gather && !canGather);
    if (still && staticDrawn && !redraw && !playbackChanged) return ambientOpacity;
    staticDrawn = still;
    sky.context.clearRect(0, 0, sky.width, sky.height);

    for (const track of tracks) {
      if (!track.context || !track.width) continue;
      updateVisualizer(track, elapsed, reducedMotion);
      track.gather = gather * (track === tracks[0] ? 1 - handoff : handoff);
      track.foreground.length = 0;
      if (track.visible) paintBackDisk(track, reducedMotion);
    }

    function paintParticle(star, orbit, ambientAlpha, ambientTint, ambientSize, sparkle, opacity, original = false) {
      const position = original
        ? { x: star.x * sky.width, y: star.y * sky.height }
        : ambientStarPosition(star, sky.width, sky.height, seconds, scrollY, reducedMotion);
      const offset = original ? originalStarOffset(star) : null;
      const ambientX = position.x + (offset?.x ?? 0);
      const ambientY = position.y + (offset?.y ?? 0);
      const homeOpacity = original ? 1 : fieldOpacity * ease(clamp((ambientY - fieldTop) / (sky.height * .16)));
      const detailed = profile.name === "full" || (profile.name === "balanced" && ambientSize > 1.1);
      const ambientGlint = detailed && ambientSize > 1.2 ? sparkle : 0;
      if (!gather) {
        paintStar(sky.context, ambientX, ambientY, ambientSize, ambientTint, ambientAlpha * opacity * homeOpacity, ambientGlint);
        return;
      }
      // The inner, faster orbits hold on a little longer before transferring.
      const delay = orbit.delay * .43 + (2.55 - orbit.orbit) * .038;
      const towardHindi = ease(clamp((handoff - delay) / (1 - delay * 2)));
      const destination = towardHindi < .5 ? english : hindi;
      if (!destination?.rect) {
        paintStar(sky.context, ambientX, ambientY, ambientSize, ambientTint, ambientAlpha * opacity * homeOpacity, ambientGlint);
        return;
      }

      const capture = ease(clamp((gather - orbit.delay) / (1 - orbit.delay)));
      const landing = projectParticle(orbit, destination, seconds);
      const blendAway = Math.min(towardHindi, 1 - towardHindi);
      const crossing = blendAway > 0 && english.rect && hindi.rect;
      let targetX = destination.rect.left + landing.x;
      let targetY = destination.rect.top + landing.y;
      let foreground = landing.brightness;
      let heat = landing.heat;
      let diskTint = destination.accent;
      if (crossing) {
        const start = destination === english ? landing : projectParticle(orbit, english, seconds);
        const end = destination === hindi ? landing : projectParticle(orbit, hindi, seconds);
        const transfer = flightPoint(orbit, english, hindi, start, end, seconds, towardHindi);
        // Let each star coast in its own direction near the midpoint before
        // the second black hole gathers the cloud back into orbit.
        const spread = ease(clamp(towardHindi / .44)) * ease(clamp((1 - towardHindi) / .44));
        const angle = orbit.angle + towardHindi * .72;
        const sideways = Math.cos(angle);
        const vertical = Math.sin(angle);
        const limitX = sideways > 0 ? sky.width - transfer.x : transfer.x;
        const limitY = vertical > 0 ? sky.height - transfer.y : transfer.y;
        const spreadX = Math.min(sky.width * .42, 250, Math.max(0, limitX - 8));
        const spreadY = Math.min(sky.height * .23, 168, Math.max(0, limitY - 8));
        targetX = transfer.x + sideways * spreadX * orbit.scatter * spread;
        targetY = transfer.y + vertical * spreadY * orbit.scatter * spread;
        foreground = mix(start.brightness, end.brightness, towardHindi);
        heat = mix(start.heat, end.heat, towardHindi) * (1 - spread * .65);
        diskTint = blend(blend(english.accent, hindi.accent, towardHindi), WHITE, spread * .78);
      }
      const dock = ease(clamp((capture - .88) / .12)) * (1 - ease(clamp(blendAway * 7)));
      const curl = Math.sin(capture * Math.PI) * .23;
      const x = mix(ambientX, targetX, capture) + (targetY - ambientY) * curl;
      const y = mix(ambientY, targetY, capture) - (targetX - ambientX) * curl + curl * orbit.bend;
      const radius = ambientSize * mix(1, foreground * (1.25 + heat * .75), capture);
      const tint = blend(ambientTint, diskTint, capture * (.66 - heat * .28));
      const alpha = mix(ambientAlpha * homeOpacity, foreground * (.59 + heat * .25 + sparkle * .13), capture) * opacity;
      const glint = detailed ? mix(ambientGlint, foreground * sparkle, capture) : 0;

      paintStar(sky.context, x, y, radius, tint, alpha * (1 - dock), glint);
      if (!dock || !destination.visible) return;
      const local = [x - destination.rect.left, y - destination.rect.top, radius, tint, alpha * dock, glint];
      if (landing.front) destination.foreground.push(local);
      else paintStar(destination.context, ...local);
    }

    const count = fieldOpacity || gather ? Math.round(stars.length * profile.particles) : 0;
    for (let index = 0; index < count; index += 1) {
      const star = stars[index];
      const sparkle = still ? .56 : (.5 + .5 * Math.sin(seconds * star.blink + star.phase)) ** 1.7;
      paintParticle(star, star, .11 + sparkle * .42, WHITE, star.size, sparkle, 1);
    }
    // Hand off the original ambient sky too, keeping each star's home position.
    if (gather) {
      backgroundStars.forEach((star, index) => {
        skyOrbits[index] ??= makeOrbit();
        const sparkle = .72 + .28 * Math.sin(seconds * star.speed + star.phase);
        paintParticle(star, skyOrbits[index], star.alpha * sparkle, star.color, star.radius, sparkle, 1 - ambientOpacity, true);
      });
    }

    // The horizon occludes the far particles while the near ones pass in front.
    for (const track of tracks) {
      if (!track.visible) continue;
      paintEventHorizon(track);
      for (const particle of track.foreground) paintStar(track.context, ...particle);
    }
    return ambientOpacity;
  }

  return {
    measure,
    draw,
    inTransition: () => (gather > 0 && gather < 1) || (gather > 0 && handoff > 0 && handoff < 1)
  };
}
