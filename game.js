(() => {
  'use strict';

  const { roster, difficulties, Duel, fighter, ArenaRenderer } = window.Nightfall;
  const $ = id => document.getElementById(id);
  const renderer = new ArenaRenderer($('arena'));
  const demo = [fighter(612, 1, 100, '#f5c78d'), fighter(841, -1, 100, '#fab485')];
  const held = new Map();
  const pressed = new Set();
  const keys = {
    KeyA: 'left', ArrowLeft: 'left', KeyD: 'right', ArrowRight: 'right', KeyW: 'jump', ArrowUp: 'jump',
    KeyJ: 'light', KeyK: 'heavy', KeyL: 'guard', ArrowDown: 'guard', Space: 'dodge',
  };
  const controlButtons = [...document.querySelectorAll('[data-action]')];
  const difficultyButtons = [...document.querySelectorAll('[data-difficulty]')];
  const continuous = new Set(['left', 'right', 'guard']);

  let progress = {};
  try { progress = JSON.parse(localStorage.getItem('nightfall-duel-v2')) || {}; } catch { /* Local file storage varies by browser. */ }
  let difficulty = Object.hasOwn(difficulties, progress.difficulty) ? progress.difficulty : 'duelist';
  let victories = Number.isInteger(progress.victories) ? Math.min(3, Math.max(0, progress.victories)) : 0;
  let sound = progress.sound !== false;
  let duel, selection = 0, paused = false, ended = false, training = false;
  let queued = '', queueTime = 0, announcementTime = 0;
  let audio, noise;

  function saveProgress() {
    try { localStorage.setItem('nightfall-duel-v2', JSON.stringify({ difficulty, victories, sound })); } catch { /* Current-session progress still works. */ }
  }

  function enableAudio() {
    if (!sound) return;
    const Audio = window.AudioContext || window.webkitAudioContext;
    if (!Audio) return;
    try {
      if (!audio) {
        audio = new Audio();
        noise = audio.createBuffer(1, audio.sampleRate, audio.sampleRate);
        const data = noise.getChannelData(0);
        for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
      }
      if (audio.state === 'suspended') audio.resume().catch(() => {});
    } catch { /* Audio is optional on playback-restricted devices. */ }
  }

  function playEffect(type, heavy) {
    if (!sound || audio?.state !== 'running') return;
    const effects = {
      swing: [1150, 410, .17, .14, true], dodge: [490, 260, .17, .09, true],
      hit: [heavy ? 126 : 206, 45, heavy ? .24 : .13, .3, false],
      block: [890, 410, .18, .18, false], break: [257, 58, .31, .27, false],
      fight: [207, 83, .55, .20, false], roundEnd: [146, 64, .6, .17, false],
      land: [163, 60, .11, .08, true],
    };
    const effect = effects[type];
    if (!effect) return;
    const [start, end, length, volume, useNoise] = effect;
    const now = audio.currentTime;
    const gain = audio.createGain();
    const source = useNoise ? audio.createBufferSource() : audio.createOscillator();
    if (useNoise) {
      source.buffer = noise;
      const filter = audio.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(start, now);
      filter.frequency.exponentialRampToValueAtTime(end, now + length);
      source.connect(filter).connect(gain);
    } else {
      source.type = type === 'block' ? 'triangle' : 'sine';
      source.frequency.setValueAtTime(start, now);
      source.frequency.exponentialRampToValueAtTime(end, now + length);
      source.connect(gain);
    }
    gain.connect(audio.destination);
    gain.gain.setValueAtTime(.001, now);
    gain.gain.exponentialRampToValueAtTime(volume, now + .017);
    gain.gain.exponentialRampToValueAtTime(.001, now + length);
    source.start(now);
    source.stop(now + length + .01);
  }

  function clearInput() {
    held.clear();
    pressed.clear();
    queued = '';
    controlButtons.forEach(btn => btn.classList.remove('active'));
  }

  function announce(message, duration = Infinity) {
    $('announcement').textContent = message;
    announcementTime = duration;
  }

  function showMenu({ kicker, title, description, main, alt, options = false, home = false, focus = true }) {
    $('menu').hidden = false;
    $('menuKicker').textContent = kicker;
    $('menuTitle').classList.toggle('compact', !home);
    $('menuTitle').textContent = title;
    if (home) {
      const line = document.createElement('em');
      line.textContent = 'Duel';
      $('menuTitle').append(' ', line);
    }
    $('menuDescription').textContent = description;
    $('difficultyPicker').hidden = !options;
    $('mainAction').textContent = main[0];
    const arrow = document.createElement('span');
    arrow.textContent = '→';
    arrow.setAttribute('aria-hidden', 'true');
    $('mainAction').append(arrow);
    $('mainAction').onclick = main[1];
    $('altAction').textContent = alt[0];
    $('altAction').onclick = alt[1];
    if (focus) $('menuTitle').focus({ preventScroll: true });
  }

  function updateRoster() {
    $('roster').replaceChildren(...roster.map((opponent, index) => {
      const li = document.createElement('li');
      const button = document.createElement('button');
      const note = document.createElement('small');
      button.type = 'button';
      button.textContent = opponent.name;
      button.disabled = Boolean(duel) || index > victories;
      note.textContent = index > victories ? 'Locked' : index < victories ? 'Defeated · replay' : opponent.style;
      button.append(note);
      button.addEventListener('click', () => start(index));
      li.append(button);
      return li;
    }));
  }

  function titleScreen(focus = true) {
    duel = null;
    paused = false;
    ended = false;
    demo[0].x = 612;
    clearInput();
    $('hud').hidden = true;
    $('pause').hidden = true;
    $('controls').hidden = true;
    $('stage').classList.remove('in-match');
    $('location').textContent = 'The Ember Gate';
    announce('');
    updateRoster();
    const label = victories === 0 ? 'Begin campaign' : victories < roster.length ? 'Continue campaign' : 'Replay campaign';
    showMenu({ kicker: 'The Ember Gate', title: 'Nightfall', description: 'Three guardians stand between you and the Ember Gate. Read their attacks and fight your way through.', main: [label, () => start(victories < roster.length ? victories : 0)], alt: ['Training', () => start(0, true)], options: true, home: true, focus });
  }

  function start(index, practice = false) {
    enableAudio();
    clearInput();
    selection = index;
    training = practice;
    paused = false;
    ended = false;
    renderer.particles = [];
    renderer.slashes = [];
    renderer.hitStop = 0;
    renderer.shake = 0;
    $('stage').classList.add('in-match');
    $('menu').hidden = true;
    $('hud').hidden = false;
    $('controls').hidden = false;
    $('pause').hidden = false;
    $('pause').textContent = 'Pause';
    $('opponentName').textContent = practice ? 'Training partner' : roster[index].name;
    $('location').textContent = roster[index].arena;
    duel = new Duel(roster[index], difficulty, practice, onEvent);
    updateRoster();
    updateHUD();
    $('pause').focus({ preventScroll: true });
    // Leave Space available for dodging rather than activating a focused button.
    $('pause').blur();
    $('stage').scrollIntoView({ block: 'nearest', behavior: 'instant' });
  }

  function togglePause() {
    if (!duel || ended) return;
    paused = !paused;
    clearInput();
    $('pause').textContent = paused ? 'Resume' : 'Pause';
    if (paused) {
      showMenu({ kicker: training ? 'Training' : roster[selection].name, title: 'Paused', description: 'Your duel is on hold.', main: ['Resume', togglePause], alt: ['Main menu', titleScreen] });
    } else {
      $('menu').hidden = true;
      document.activeElement?.blur();
    }
  }

  function finish(won) {
    ended = true;
    clearInput();
    $('pause').hidden = true;
    $('controls').hidden = true;
    announce('');
    if (won) {
      victories = Math.max(victories, selection + 1);
      saveProgress();
    }
    const next = won && selection < roster.length - 1;
    showMenu({
      kicker: roster[selection].name,
      title: won ? next ? 'Victory' : 'Champion' : 'Defeat',
      description: won ? next ? `You won ${duel.score[0]}–${duel.score[1]}. ${roster[selection+1].name} awaits.` : 'The Ember Gate is yours. All three guardians have fallen.' : `You lost ${duel.score[0]}–${duel.score[1]}. Try again when you’re ready.`,
      main: next ? ['Next opponent', () => start(selection + 1)] : ['Rematch', () => start(selection)],
      alt: ['Main menu', titleScreen],
    });
  }

  function onEvent(type, value, kind, attacker) {
    playEffect(type, kind === 'heavy');
    if (type === 'ready') announce('Ready');
    else if (type === 'fight') announce(training ? 'Practice your moves' : 'Fight', .85);
    else if (type === 'roundEnd') announce(duel.roundResult);
    else if (type === 'complete') finish(value);
    else {
      renderer.effect(type, value, kind, attacker);
      if (type === 'break') announce('Guard broken', .75);
      if (type === 'hit' && attacker === duel?.player && attacker.combo > 1) announce(`${attacker.combo} hits`, .55);
    }
  }

  function meter(id, value) {
    const el = $(id);
    const percent = Math.ceil(value);
    if (el.getAttribute('aria-valuenow') === String(percent)) return;
    el.style.setProperty('--level', `${percent}%`);
    el.setAttribute('aria-valuenow', percent);
  }

  function updateHUD() {
    const set = (id, text) => { if ($(id).textContent !== text) $(id).textContent = text; };
    set('clock', training ? '∞' : String(Math.ceil(duel.timer)));
    set('round', training ? 'TRAINING' : `ROUND ${duel.roundNumber}`);
    set('playerRounds', training ? '' : '◆'.repeat(duel.score[0]) + '◇'.repeat(2-duel.score[0]));
    set('enemyRounds', training ? '' : '◆'.repeat(duel.score[1]) + '◇'.repeat(2-duel.score[1]));
    meter('playerMeter', duel.player.hp / duel.player.maxHp * 100);
    meter('enemyMeter', duel.enemy.hp / duel.enemy.maxHp * 100);
    meter('stamina', duel.player.stamina);
  }

  function press(source, action) {
    if (!duel || paused || ended || held.has(source)) return;
    held.set(source, action);
    pressed.add(action);
    controlButtons.find(btn => btn.dataset.action === action)?.classList.add('active');
    if (!continuous.has(action)) {
      queued = action;
      queueTime = .19;
    }
  }

  function release(source) {
    const action = held.get(source);
    held.delete(source);
    if (![...held.values()].includes(action)) {
      pressed.delete(action);
      controlButtons.find(btn => btn.dataset.action === action)?.classList.remove('active');
    }
  }

  for (const button of controlButtons) {
    button.addEventListener('pointerdown', event => {
      if (event.button !== 0) return;
      event.preventDefault();
      button.setPointerCapture(event.pointerId);
      press(`pointer-${event.pointerId}`, button.dataset.action);
    });
    for (const event of ['pointerup', 'pointercancel', 'lostpointercapture']) {
      button.addEventListener(event, e => release(`pointer-${e.pointerId}`));
    }
    button.addEventListener('click', event => {
      if (event.detail || !duel || paused || ended) return;
      const source = `activated-${button.dataset.action}`;
      press(source, button.dataset.action);
      setTimeout(() => release(source), 200);
    });
  }

  window.addEventListener('keydown', event => {
    if (event.code === 'Escape' && duel && !ended) { event.preventDefault(); if (!event.repeat) togglePause(); return; }
    if (!duel || paused || ended || event.altKey || event.ctrlKey || event.metaKey || !keys[event.code]) return;
    if (event.code === 'Space' && event.target instanceof HTMLButtonElement) return;
    event.preventDefault();
    if (!event.repeat) press(event.code, keys[event.code]);
  });
  window.addEventListener('keyup', event => release(event.code));
  window.addEventListener('blur', clearInput);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && duel && !paused && !ended) togglePause();
  });

  function updateSound() {
    $('sound').textContent = sound ? 'Sound on' : 'Sound off';
    $('sound').setAttribute('aria-pressed', sound);
  }
  $('sound').addEventListener('click', () => {
    sound = !sound;
    if (sound) enableAudio();
    else if (audio?.state === 'running') audio.suspend().catch(() => {});
    updateSound();
    saveProgress();
  });
  $('pause').addEventListener('click', togglePause);
  for (const btn of difficultyButtons) {
    btn.setAttribute('aria-pressed', btn.dataset.difficulty === difficulty);
    btn.addEventListener('click', () => {
      difficulty = btn.dataset.difficulty;
      for (const choice of difficultyButtons) choice.setAttribute('aria-pressed', choice === btn);
      saveProgress();
    });
  }

  let last = performance.now(), time = 0, accumulator = 0;
  const step = 1 / 120;
  function pending(consumed = false) {
    if (consumed) queued = '';
    return queued;
  }
  function frame(now) {
    const dt = Math.max(0, Math.min(.04, (now - last) / 1000));
    last = now;
    if (!paused) time += dt;
    if (duel && !paused && !ended) {
      if (renderer.hitStop <= 0) accumulator += dt;
      while (accumulator >= step && !ended) {
        queueTime -= step;
        if (queueTime <= 0) queued = '';
        duel.tick(step, pressed, pending);
        accumulator -= step;
      }
      if (Number.isFinite(announcementTime) && announcementTime > 0) {
        announcementTime -= dt;
        if (announcementTime <= 0) announce('');
      }
      updateHUD();
    }
    const fighters = duel ? [duel.player, duel.enemy] : $('stage').clientWidth < 521 ? [] : demo;
    renderer.render(paused ? 0 : dt, time, fighters, duel ? selection : 0);
    requestAnimationFrame(frame);
  }

  const standalone = Boolean(window.NIGHTFALL_ARENA);
  if (standalone || location.protocol === 'file:') $('offlineStatus').textContent = 'OFFLINE READY';
  if (!standalone && /^https?:$/.test(location.protocol)) {
    $('download').hidden = false;
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.register('./sw.js').then(() => navigator.serviceWorker.ready).then(() => {
        $('offlineStatus').textContent = 'OFFLINE READY';
      }).catch(() => {});
    }
  }
  updateSound();
  titleScreen(false);
  requestAnimationFrame(frame);
})();
