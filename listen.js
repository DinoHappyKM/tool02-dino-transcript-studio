const byId = id => document.getElementById(id);

export function createListener(state) {
  const players = [byId('video-player'), byId('audio-player')];
  const player = () => players.find(item => !item.hidden);
  const list = byId('segment-list');
  let following = true;
  let audition;
  let savedTime = 0;
  let frame;
  let current;
  let lastText;

  function highlight(force = false) {
    const media = player();
    const ms = (media?.currentTime || 0) * 1000;
    const index = audition ? state.segments.indexOf(audition) :
      state.segments.findLastIndex(segment => segment.start_ms <= ms);
    const row = list.querySelector('[data-index="' + index + '"]');
    if (current !== row) {
      current?.removeAttribute('aria-current');
      current = row;
      current?.setAttribute('aria-current', 'true');
    }
    const status = !media ? '請重新選取原音' : index < 0 ? '準備播放' :
      (audition ? '單句試聽' : media.paused ? '已暫停' : '播放中') + ' · 第 ' + (index + 1) + ' 句';
    if (lastText !== status) byId('now-playing').textContent = lastText = status;
    if (!row || !following || state.view !== 'review') return;
    const rect = row.getBoundingClientRect();
    const top = document.querySelector('.play-dock').getBoundingClientRect().bottom + 12;
    const bottom = window.innerHeight - 24;
    if (force || rect.top < top - 4 || rect.top > bottom - Math.min(rect.height, 110)) {
      window.scrollBy(0, rect.top - top - 10);
    }
  }

  function stop() {
    cancelAnimationFrame(frame);
    const media = player();
    if (!media) return;
    media.pause();
    if (audition) {
      audition = null;
      media.currentTime = savedTime;
    }
    highlight();
  }

  function tick() {
    cancelAnimationFrame(frame);
    const media = player();
    if (!media) return;
    if (audition && media.currentTime * 1000 >= audition.end_ms) return stop();
    highlight();
    if (!media.paused) frame = requestAnimationFrame(tick);
  }

  for (const media of players) {
    for (const event of ['playing', 'timeupdate', 'seeked']) {
      media.addEventListener(event, () => { if (media === player()) tick(); });
    }
    media.addEventListener('pause', () => {
      if (media !== player() || !media.paused) return;
      if (audition) stop();
      else highlight();
    });
  }
  function suspend() { following = false; }
  for (const event of ['wheel', 'touchmove']) window.addEventListener(event, suspend, { passive: true });
  window.addEventListener('keydown', event => {
    if (['PageDown','PageUp','ArrowDown','ArrowUp','Home','End'].includes(event.key)) suspend();
  });
  window.addEventListener('pointerdown', event => {
    if (event.clientX >= document.documentElement.clientWidth) suspend();
  });
  list.addEventListener('focusin', suspend);
  window.visualViewport?.addEventListener('resize', () => {
    const active = document.activeElement;
    if (list.contains(active) && active.matches('textarea')) active.scrollIntoView({block:'center'});
  });
  byId('follow').onclick = () => {
    if (state.reviewOnly) byId('toggle-review-only-btn').click();
    following = true;
    highlight(true);
  };

  async function playLine(segment) {
    const media = player();
    if (!media) return;
    following = false;
    if (audition === segment) return stop();
    if (!audition) savedTime = media.currentTime;
    media.pause();
    audition = segment;
    media.currentTime = segment.start_ms / 1000;
    highlight();
    try { await media.play(); }
    catch {
      if (audition !== segment) return;
      stop();
      byId('now-playing').textContent = '原音無法播放，請重新選取。';
    }
  }
  return { stop, highlight, playLine };
}

// Only compare equal-length passages with strong local context. Never fill a skipped line.
export function suggestWords(text, script) {
  const spoken = text.replace(/[\s\p{P}]/gu, '');
  if (spoken.length < 4 || spoken.length > 220) return [];
  const candidates = new Set();
  for (let i = 0; i <= spoken.length - 2; i++) {
    const pair = spoken.slice(i, i + 2);
    let pos = script.indexOf(pair);
    for (let n = 0; n < 40 && pos >= 0; n++) {
      if (pos >= i) candidates.add(pos - i);
      pos = script.indexOf(pair, pos + 1);
    }
  }
  let best;
  let count = Math.min(4, Math.floor(spoken.length * 0.30)) + 1;
  for (const start of candidates) {
    const phrase = script.slice(start, start + spoken.length);
    if (phrase.length !== spoken.length) continue;
    const differences = [];
    for (let i = 0; i < spoken.length && differences.length < count; i++) {
      if (spoken[i] !== phrase[i]) differences.push(i);
    }
    if (!differences.length) return [];
    if (differences.length < count) {
      count = differences.length;
      best = { phrase, differences };
    }
  }
  if (!best) return [];
  return best.differences.map(index => {
    const start = Math.max(0, index - 2);
    const end = index + 3;
    return spoken.slice(start, end) + ' → ' + best.phrase.slice(start, end);
  });
}
