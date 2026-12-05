const cueRequests = new Map();

function seconds(timestamp) {
  return timestamp.split(':').reduce((total, part) => total * 60 + Number(part), 0);
}

function loadCues(source) {
  if (!source) return Promise.resolve([]);
  if (!cueRequests.has(source)) {
    const request = fetch(source).then(response => {
      if (!response.ok) return [];
      return response.text().then(text => {
        const cues = [];
        for (const block of text.trim().split(/\r?\n\s*\r?\n/)) {
          const lines = block.split(/\r?\n/);
          const timingIndex = lines.findIndex(line => /^\d[\d:.]+\s+-->\s+\d/.test(line));
          if (timingIndex < 0) continue;
          const [start, , end] = lines[timingIndex].trim().split(/\s+/);
          cues.push({ start: seconds(start), end: seconds(end), text: lines.slice(timingIndex + 1).join(' ') });
        }
        return cues;
      });
    }).catch(() => []);
    cueRequests.set(source, request);
  }
  return cueRequests.get(source);
}

function connectCaptions(root, audioAttribute, caption, languageButtons = []) {
  if (!root || !caption) return;
  const tracks = [...root.querySelectorAll(`[${audioAttribute}]`)].map(audio => ({
    audio, language: audio.getAttribute(audioAttribute), cues: []
  }));
  let active = tracks[0];

  function update() {
    if (!active?.cues.length) return;
    const { audio, language, cues } = active;
    const time = audio.currentTime;
    const cue = audio.paused && time === 0
      ? cues[0]
      : cues.find(cue => time >= cue.start && time < cue.end);
    const text = cue ? `“${cue.text}”` : '';
    if (caption.lang !== language) caption.lang = language;
    if (caption.textContent !== text) caption.textContent = text;
  }

  for (const track of tracks) {
    const source = document.querySelector(`video track[kind="captions"][srclang="${track.language}"]`)?.src;
    loadCues(source).then(cues => {
      track.cues = cues;
      if (active === track) update();
    });
    track.audio.addEventListener('play', () => {
      active = track;
      update();
    });
    for (const event of ['timeupdate', 'seeking', 'seeked', 'pause', 'ended']) {
      track.audio.addEventListener(event, () => { if (active === track) update(); });
    }
  }
  for (const button of languageButtons) {
    button.addEventListener('click', () => {
      active = tracks.find(track => track.language === button.dataset.rvLanguage);
      update();
    });
  }
}

const listen = document.querySelector('#listen');
const studio = document.querySelector('[data-rv-studio]');
connectCaptions(listen, 'data-launch-audio', listen?.querySelector('[data-launch-caption]'));
connectCaptions(studio, 'data-rv-audio', studio?.querySelector('[data-rv-caption]'),
  studio?.querySelectorAll('[data-rv-language]'));
