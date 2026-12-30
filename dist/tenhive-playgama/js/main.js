/* Number Match: screens, dialogs and the main game flow. */
(() => {
  'use strict';

  const NM = NumberMatch;
  const { PUZZLES_PER_STAGE, MAX_LIVES, formatTime, puzzleSpec, stageRecord } = NM;
  const app = document.getElementById('app');

  let state = { save: NM.newSave(), event: null };
  let screen = 'home'; // 'home' | 'stages' | 'game'
  let overlay = null; // 'howto' | 'settings' | 'erase' | 'restart'
  let adPlaying = false;
  let adNote = '';
  let adsOff = false; // True once the platform says this session has no ads.
  let frozen = false; // True while the platform has paused the game.
  const rules = Crazy.rules ?? {}; // Extra requirements of the site the game runs on.

  // ---------- Small pieces ----------

  const ICONS = {
    shuffle: 'M3 7h3.5c1.5 0 2.7.8 3.5 2l4 6c.8 1.2 2 2 3.5 2H21M3 17h3.5c1.5 0 2.7-.8 3.5-2M14 9c.8-1.2 2-2 3.5-2H21M18 4l3 3-3 3M18 14l3 3-3 3',
    video: 'M3 6h12v12H3zM15 10.5l6-3.5v10l-6-3.5',
    restart: 'M4 5v5h5M4.6 10A8 8 0 1 1 4 13.5',
    pause: 'M8 5v14M16 5v14',
    back: 'M15 5l-7 7 7 7',
    lock: 'M6 11h12v9H6zM8.5 11V8a3.5 3.5 0 0 1 7 0v3',
    check: 'M5 12.5l4.5 4.5L19 7.5',
    soundOn: 'M4 9.5v5h3.5L12 18.5v-13L7.5 9.5zM15.5 9a4 4 0 0 1 0 6M18 6.5a8 8 0 0 1 0 11',
    soundOff: 'M4 9.5v5h3.5L12 18.5v-13L7.5 9.5zM16 9.5l5 5M21 9.5l-5 5',
  };
  const icon = (name) => `<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="${ICONS[name]}"/></svg>`;

  /** A button that runs ACTIONS[action] when pressed. */
  const button = (action, label, style = '') =>
    `<button type="button" class="btn ${style}" data-action="${action}">${label}</button>`;

  const HEART = 'M12 20.5S3.5 15.5 3.5 9.3A4.6 4.6 0 0 1 12 6.8a4.6 4.6 0 0 1 8.5 2.5c0 6.2-8.5 11.2-8.5 11.2z';
  const hearts = () => `<div class="hearts" role="img">${`
    <svg class="heart" viewBox="0 0 24 24"><path class="heart__outline" d="${HEART}"/><path class="heart__fill" d="${HEART}"/></svg>`.repeat(MAX_LIVES)}</div>`;

  /** Toggling a class, rather than redrawing, is what animates a lost heart. */
  function setHearts(root, lives) {
    const box = root.querySelector('.hearts');
    box.setAttribute('aria-label', `${lives} of ${MAX_LIVES} lives left`);
    [...box.children].forEach((heart, i) => heart.classList.toggle('heart--lost', i >= lives));
  }

  // ---------- State ----------

  function dispatch(action) {
    const before = state;
    state = NM.reducer(state, action);
    if (state === before) return;
    if (state.save !== before.save && !(rules.skipTickSaves && action.type === 'tick')) NM.storeSave(state.save);
    reportLevel(action.type === 'replayStage' ? null : before.save.session, state.save.session);
    if (state.save.settings !== before.save.settings) GameAudio.configureAudio(state.save.settings);
    if (state.event && state.event !== before.event) GameAudio.playSound(state.event.type);
    const { session } = state.save;
    if (session?.status === 'complete' && before.save.session?.status !== 'complete') {
      const sound = session.puzzle === PUZZLES_PER_STAGE ? 'stage' : 'puzzle';
      setTimeout(() => GameAudio.playSound(sound), 500);
      if (state.save.unlocked > before.save.unlocked) Crazy.celebrate();
    }
    render();
  }

  /** Tells the site when a puzzle starts, pauses, resumes and ends. */
  function reportLevel(old, now) {
    if (!Crazy.level || !now) return;
    const fresh = !old || old.stage !== now.stage || old.puzzle !== now.puzzle || old.status === 'complete';
    if (fresh) Crazy.level('started', now);
    else if (old.status !== now.status) {
      const what = { playing: 'resumed', paused: 'paused', complete: 'completed', gameover: 'failed' }[now.status];
      if (what) Crazy.level(what, now);
    }
    if (now.status === 'complete' && now.puzzle === PUZZLES_PER_STAGE) setRevived(0);
  }

  /** Where only one revive is allowed, this remembers the stage it was used on. */
  const REVIVED_KEY = 'tenhive:revived';
  const setRevived = (stage) => { if (rules.oneRevive) Crazy.setItem(REVIVED_KEY, String(stage)); };
  const canRevive = () => !adsOff && !(rules.oneRevive && Number(Crazy.getItem(REVIVED_KEY)) === state.save.session.stage);

  /** Runs `next` after an ad break, on sites that have them. */
  const afterBreak = (next) => async () => {
    if (adPlaying) return;
    if (Crazy.adBreak) {
      adPlaying = true;
      app.inert = true;
      render();
      await Crazy.adBreak();
      adPlaying = false;
      app.inert = false;
    }
    next();
  };

  function openPuzzle(stage, puzzle) {
    adNote = '';
    screen = 'game';
    dispatch({ type: 'open', stage, puzzle });
    render();
  }

  function goTo(next) {
    overlay = null;
    if (screen === 'game') dispatch({ type: 'pause' });
    screen = next;
    render();
  }

  function setOverlay(name) {
    overlay = name;
    render();
  }

  const ADBLOCK_NOTE = 'An ad blocker stopped the ad. Turn it off for this site to use this.';

  /** Plays a rewarded ad and dispatches `reward` only if it was watched to the end. `noAds` runs when this session has none. */
  async function playAd(options, reward, closedNote, unavailableNote, noAds) {
    if (adPlaying) return;
    adNote = '';
    adPlaying = true;
    app.inert = true; // The board stays frozen while the ad loads and plays.
    // The ad must start inside the player's click, so request it before anything else.
    const ad = GameAds.showRewardedAd(options);
    render();
    const result = await ad.catch(() => 'unavailable');
    adPlaying = false;
    app.inert = false;
    if (result === 'completed') return dispatch(reward());
    if (result === 'disabled') {
      adsOff = true;
      return noAds();
    }
    adNote = { dismissed: closedNote, adblock: ADBLOCK_NOTE }[result] ?? unavailableNote;
    render();
  }

  const watchAd = () => playAd(
    { name: 'restore-lives', reward: 'Collect 3 lives' },
    () => {
      setRevived(state.save.session.stage);
      return { type: 'adReward' };
    },
    'The ad was closed early, so no lives were restored.',
    'No ad is available right now. Try again in a moment, or replay the stage.',
    () => {
      adNote = 'Ads are not available here. Replay the stage to get 3 new lives.';
      render();
    },
  );

  const shuffleNow = () => {
    dispatch({ type: 'shuffle', seed: Date.now() });
    render();
  };

  /** Every shuffle needs an ad, except where the platform has switched ads off. */
  const shuffleWithAd = () => {
    overlay = null;
    adNote = '';
    return adsOff ? shuffleNow() : playShuffleAd();
  };

  const playShuffleAd = () => playAd(
    { name: 'shuffle', reward: 'Shuffle numbers' },
    () => ({ type: 'shuffle', seed: Date.now() }),
    'The ad was closed early, so the numbers were not shuffled.',
    'No ad is available right now. Try the shuffle again in a moment.',
    shuffleNow,
  );

  const ACTIONS = {
    play: () => openPuzzle(state.save.current.stage, state.save.current.puzzle),
    next: afterBreak(() => openPuzzle(state.save.current.stage, state.save.current.puzzle)),
    open: (el) => openPuzzle(Number(el.dataset.stage), Number(el.dataset.puzzle)),
    home: () => goTo('home'),
    stages: () => goTo('stages'),
    howto: () => setOverlay('howto'),
    settings: () => setOverlay('settings'),
    erase: () => setOverlay('erase'),
    restart: () => setOverlay('restart'),
    close: () => setOverlay(null),
    eraseNow: () => { overlay = null; setRevived(0); dispatch({ type: 'resetAll' }); render(); },
    restartNow: () => { overlay = null; adNote = ''; dispatch({ type: 'restartPuzzle' }); render(); },
    toggleSound: () => dispatch({ type: 'settings', settings: { sound: !state.save.settings.sound } }),
    shuffle: () => setOverlay('shuffle'),
    shuffleWithAd,
    pause: () => dispatch({ type: 'pause' }),
    resume: () => dispatch({ type: 'resume' }),
    replayStage: afterBreak(() => { adNote = ''; setRevived(0); dispatch({ type: 'replayStage' }); render(); }),
    shuffleFree: () => shuffleNow(),
    watchAd,
  };

  // ---------- Home ----------

  function backdrop() {
    const cols = Math.min(24, Math.ceil(window.innerWidth / 62) + 2);
    const rows = Math.min(24, Math.ceil(window.innerHeight / 54) + 2);
    const { board, values } = NM.decorBoard(rows, cols, 10);
    const b = NM.boardBounds(board.cells);
    const numbers = board.cells.map((cell) => {
      const c = NM.center(cell);
      return `<text class="num" x="${c.x}" y="${c.y}">${values[cell.id]}</text>`;
    }).join('');
    return `<svg class="backdrop" aria-hidden="true" preserveAspectRatio="xMidYMid slice"
      viewBox="${b.minX + 26} ${b.minY + 15} ${b.maxX - b.minX - 52} ${b.maxY - b.minY - 30}">
      ${GameBoard.wallsMarkup(board)}${numbers}</svg>`;
  }

  function buildHome() {
    app.innerHTML = `
      <main class="home">
        ${backdrop()}
        <header class="home__band">
          <svg class="logo" viewBox="0 0 64 64" aria-hidden="true"><path d="M32 4 56 18v28L32 60 8 46V18z"/><text x="32" y="33">10</text></svg>
          <div><h1>Tenhive</h1><p>Find sums of 10</p></div>
        </header>
        <nav class="home__panel" aria-label="Main menu">
          <button type="button" class="btn btn--big" data-action="play"><span data-play></span><small data-where></small></button>
          ${button('stages', 'Stages', 'btn--light')}
          ${button('howto', 'How to play', 'btn--light')}
          <div class="home__row">
            ${button('settings', 'Settings', 'btn--light')}
            <button type="button" class="btn btn--light btn--icon" data-action="toggleSound" aria-label="Sound"></button>
          </div>
          <p class="home__score"><span>Score <b data-total></b></span> <span>Best <b data-best></b></span></p>
        </nav>
      </main>`;
    const find = (s) => app.querySelector(s);
    return () => {
      const { save } = state;
      find('[data-play]').textContent = save.session || save.highScore > 0 ? 'Continue' : 'Play';
      find('[data-where]').textContent = `Stage ${save.current.stage} · Puzzle ${save.current.puzzle}`;
      find('[data-total]').textContent = NM.totalScore(save);
      find('[data-best]').textContent = save.highScore;
      const sound = find('[data-action="toggleSound"]');
      sound.innerHTML = icon(save.settings.sound ? 'soundOn' : 'soundOff');
      sound.setAttribute('aria-pressed', String(save.settings.sound));
    };
  }

  // ---------- Stages ----------

  function stageMarkup(stage) {
    const { save } = state;
    const locked = stage > save.unlocked;
    const record = stageRecord(save, stage);
    const done = NM.isStageComplete(record);
    const count = NM.completedCount(record);
    const label = locked ? 'Locked' : done ? 'Completed' : 'Unlocked';

    const chips = record.results.map((result, k) => {
      const puzzle = k + 1;
      const open = NM.isPuzzleOpen(save, stage, puzzle);
      const { tier } = puzzleSpec(stage, puzzle);
      const status = result ? 'completed' : open ? 'ready to play' : 'locked';
      return `
        <button type="button" class="chip ${result ? 'chip--done' : ''}" ${open ? '' : 'disabled'}
          data-action="open" data-stage="${stage}" data-puzzle="${puzzle}" aria-label="Puzzle ${puzzle}, ${tier}, ${status}">
          <span class="chip__hex">${result ? icon('check') : open ? puzzle : icon('lock')}</span><small>${tier}</small>
        </button>`;
    }).join('');

    return `
      <li class="stage stage--${locked ? 'locked' : done ? 'done' : 'open'}" ${stage === save.current.stage ? 'data-here' : ''}>
        <div class="stage__badge">${locked ? icon('lock') : stage}</div>
        <div class="stage__info"><h2>Stage ${stage}</h2><p>${NM.stageName(stage)} · ${label}</p></div>
        <div class="stage__count"><b>${count}/${PUZZLES_PER_STAGE}</b>${count ? `<span>${NM.stageScore(record)} pts</span>` : ''}</div>
        ${locked ? `<p class="stage__note">Complete stage ${stage - 1} to unlock</p>` : `<div class="chips">${chips}</div>`}
      </li>`;
  }

  function buildStages() {
    // Stages are endless; show a few beyond the furthest one reached.
    const count = Math.max(10, state.save.unlocked + 3);
    app.innerHTML = `
      <main class="stages">
        <header class="bar">
          <button type="button" class="round" data-action="home" aria-label="Back to home">${icon('back')}</button>
          <h1>Stages</h1>
        </header>
        <ol class="stage-list">${Array.from({ length: count }, (_, i) => stageMarkup(i + 1)).join('')}</ol>
      </main>`;
    app.querySelector('[data-here]')?.scrollIntoView({ block: 'center' });
    return () => {};
  }

  // ---------- Game ----------

  function describe(event) {
    switch (event?.type) {
      case 'wrong':
        return event.reason === 'sum'
          ? "Those don't add up to 10. You lost a life."
          : 'That makes 10, but the way is blocked. You lost a life.';
      case 'shuffle': return 'Numbers shuffled.';
      case 'revive': return '3 lives restored. Carry on!';
      default: return '';
    }
  }

  /** Shows a new player their first two matches on the very first board. */
  function coach({ stage, puzzle, status, values, solution }) {
    if (!rules.coach || stage !== 1 || puzzle !== 1 || status !== 'playing' || state.save.unlocked > 1) return null;
    const matched = values.filter((n) => n === null).length / 2;
    if (matched >= 2) return null;
    const moves = NM.findMoves(NM.getPuzzle(1, 1).board, values);
    const same = (p, q) => p.includes(q[0]) && p.includes(q[1]);
    const pair = solution.find((s) => moves.some((m) => same(m, s))) ?? moves[0];
    if (!pair) return null;
    const [a, b] = pair.map((i) => values[i]);
    return { pair, text: matched ? `Nice! Cleared cells open new paths. Now join ${a} and ${b}.` : `Drag from ${a} to ${b} to make 10.` };
  }

  function buildGame() {
    const { stage, puzzle } = state.save.session;
    const tool = (action, label) =>
      `<button type="button" data-action="${action}">${icon(action)}${label}</button>`;
    app.innerHTML = `
      <main class="game">
        <header class="game__head">
          <div class="game__title"><h1>Tenhive</h1>${hearts()}</div>
          <div class="game__band">
            <p class="game__goal">Find sums of 10</p>
            <p>Stage ${stage} · Puzzle ${puzzle}/${PUZZLES_PER_STAGE} · ${puzzleSpec(stage, puzzle).tier}</p>
          </div>
          <dl class="game__stats">
            <div><dt>Score</dt><dd data-score></dd></div>
            <div><dt>Time</dt><dd data-time></dd></div>
            <div><dt>Left</dt><dd data-left></dd></div>
          </dl>
        </header>
        <div class="game__board"></div>
        <footer class="game__foot">
          <p class="game__note" role="status"></p>
          <div class="tools">
            ${tool('shuffle', 'Shuffle')}${tool('restart', 'Restart')}${tool('pause', 'Pause')}
          </div>
        </footer>
      </main>`;

    const board = GameBoard.create(app.querySelector('.game__board'), NM.getPuzzle(stage, puzzle).board, {
      onConnect: (a, b) => { adNote = ''; dispatch({ type: 'connect', a, b }); },
      onPick: () => GameAudio.playSound('pick'),
    });
    const setText = (selector, text) => {
      const el = app.querySelector(selector);
      if (el.textContent !== String(text)) el.textContent = text;
    };
    return () => {
      const { save, event } = state;
      const { session } = save;
      const coaching = coach(session);
      setHearts(app, stageRecord(save, stage).lives);
      setText('[data-score]', session.points);
      setText('[data-time]', formatTime(session.seconds));
      setText('[data-left]', session.values.filter((n) => n !== null).length);
      setText('.game__note', session.status === 'playing' && adNote ? adNote : describe(event) || coaching?.text || '');
      board.update(session, event, coaching?.pair);
    };
  }

  // ---------- Dialogs ----------

  const stats = (rows) =>
    `<dl class="stats">${rows.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('')}</dl>`;

  function confetti() {
    const pieces = Array.from({ length: 28 }, (_, i) =>
      `<i style="--x:${(i * 37) % 100}%;--d:${0.6 + ((i * 13) % 12) / 10}s;--s:${10 + ((i * 7) % 14)}px"></i>`);
    return `<div class="confetti" aria-hidden="true">${pieces.join('')}</div>`;
  }

  function completeDialog() {
    const { save } = state;
    const { stage, puzzle, points, seconds, mistakes } = save.session;
    const record = stageRecord(save, stage);
    if (puzzle === PUZZLES_PER_STAGE && NM.isStageComplete(record)) {
      const sum = (key) => record.results.reduce((n, r) => n + r[key], 0);
      return {
        title: `Stage ${stage} completed!`,
        late: true,
        body: `${confetti()}<p>Stage ${stage + 1} is unlocked, with 3 fresh lives.</p>
          ${stats([
            ['Stage score', NM.stageScore(record)], ['Total score', NM.totalScore(save)],
            ['Time', formatTime(sum('seconds'))], ['Mistakes', sum('mistakes')],
          ])}
          ${button('next', 'Continue')}${button('stages', 'All stages', 'btn--light')}`,
      };
    }
    return {
      title: 'Puzzle completed!',
      late: true,
      body: `<div class="burst" aria-hidden="true"><span>10</span></div>
        <p>${mistakes === 0 ? 'Cleared with no mistakes.' : 'Every number is matched.'}</p>
        ${stats([['Puzzle score', points], ['Total score', NM.totalScore(save)], ['Time', formatTime(seconds)]])}
        ${button('next', 'Next puzzle')}${button('stages', 'All stages', 'btn--light')}`,
    };
  }

  /** Ad and non-ad choices look alike, so the ad is never pushed on the player. */
  const adButton = (action, label) => button(action, icon('video') + label);
  const shuffleButton = () => adsOff ? button('shuffleWithAd', 'Shuffle') : adButton('shuffleWithAd', 'Watch ad &amp; shuffle');

  /** `escape` names the action for the Esc key. Without it, the player has to choose a button. */
  const DIALOGS = {
    howto: () => ({
      title: 'How to play',
      escape: 'close',
      body: `
        <ul class="rules">
          <li><b>Make 10.</b> Drag from one number to another that adds up to 10, or tap one and then the other.</li>
          <li><b>Follow the gaps.</b> The two numbers need an open path. Blue walls and other numbers block the way.</li>
          <li><b>Clear space.</b> Matched numbers disappear, and later paths can run through the empty cells.</li>
          <li><b>Mind your lives.</b> You get 3 per stage. A wrong or blocked connection costs one. Letting go on an empty cell is free.</li>
          <li><b>Out of moves?</b> Shuffle the numbers.</li>
        </ul>
        <p class="points">Match +10 · Puzzle +50 · Stage +100<br>Shuffle or mistake −5</p>
        ${button('close', 'Got it')}`,
    }),
    settings: () => {
      const { sound, music } = state.save.settings;
      return {
        title: 'Settings',
        escape: 'close',
        body: `
          <label class="switch">Sound <input type="checkbox" data-setting="sound" ${sound ? 'checked' : ''}></label>
          <label class="switch">Background music
            <input type="checkbox" data-setting="music" ${music ? 'checked' : ''} ${sound ? '' : 'disabled'}></label>
          ${button('close', 'Done')}${button('erase', 'Erase progress', 'btn--text')}`,
      };
    },
    erase: () => ({
      title: 'Erase progress?',
      escape: 'settings',
      body: `<p>This erases every stage, score and record. It can't be undone.</p>
        ${button('settings', 'Keep it')}${button('eraseNow', 'Erase progress', 'btn--danger')}`,
    }),
    restart: () => ({
      title: 'Restart this puzzle?',
      escape: 'close',
      body: `<p>The board goes back to the start. Lives you've lost stay lost.</p>
        ${button('restartNow', 'Restart')}${button('close', 'Keep playing', 'btn--light')}`,
    }),
    paused: () => ({
      title: 'Paused',
      escape: 'resume',
      body: button('resume', 'Resume') + button('howto', 'How to play', 'btn--light')
        + button('stages', 'Stages', 'btn--light') + button('home', 'Home', 'btn--light'),
    }),
    stuck: () => ({
      title: 'No way through',
      late: !adNote,
      body: `<p>The numbers left can't all be matched from here. ${adsOff || rules.freeRescue ? 'Shuffle' : 'Watch an ad to shuffle'} them, or restart the puzzle.</p>
        ${adNote ? `<p class="notice" role="alert">${adNote}</p>` : ''}
        ${rules.freeRescue ? button('shuffleFree', 'Shuffle') : shuffleButton()}${button('restartNow', 'Restart puzzle')}`,
    }),
    shuffle: () => ({
      title: 'Shuffle the numbers?',
      escape: 'close',
      body: `<p>${adsOff ? 'The' : 'Watch a video ad and the'} numbers left on the board change places. It costs 5 points.</p>
        ${shuffleButton()}${button('close', 'Keep playing')}`,
    }),
    gameover: () => ({
      title: 'Game over',
      late: !adNote,
      body: `${hearts()}
        <p>You're out of lives. ${!canRevive() ? 'Replay' : 'Watch an ad to get 3 back and keep this board, or replay'} stage ${state.save.session.stage} from puzzle 1.</p>
        ${adNote ? `<p class="notice" role="alert">${adNote}</p>` : ''}
        ${!canRevive() ? '' : adButton('watchAd', 'Watch ad &amp; continue')}${button('replayStage', 'Replay stage')}
        ${button('home', 'Home', 'btn--text')}`,
    }),
    complete: completeDialog,
  };

  function wantedDialog() {
    if (overlay) return overlay;
    if (screen !== 'game' || adPlaying) return null;
    const { status } = state.save.session;
    return status === 'playing' ? null : status;
  }

  let dialog = null;
  let dialogKey = null;

  function updateDialog() {
    const name = wantedDialog();
    const key = name && `${name}|${name === 'gameover' || name === 'stuck' ? adNote : ''}`;
    if (key === dialogKey) return;
    dialogKey = key;
    dialog?.close();
    dialog?.remove();
    dialog = null;
    if (!name) return;

    const { title, body, late, escape } = DIALOGS[name]();
    dialog = document.createElement('dialog');
    dialog.className = late ? 'modal modal--late' : 'modal';
    dialog.setAttribute('aria-label', title);
    dialog.innerHTML = `<h2>${title}</h2>${body}`;
    if (name === 'gameover') setHearts(dialog, 0);
    dialog.addEventListener('cancel', (e) => e.preventDefault());
    dialog.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape' || rules.noEscape) return;
      e.preventDefault();
      e.stopPropagation();
      if (escape) ACTIONS[escape]();
    });
    document.body.append(dialog);
    dialog.showModal();
  }

  // ---------- Rendering ----------

  let screenKey = null;
  let updateScreen = () => {};

  /** Rebuilds the page only when the screen changes; otherwise just refreshes what moved. */
  function render() {
    const { session } = state.save;
    if (screen === 'game' && !session) screen = 'home';
    const key = screen === 'game' ? `game ${session.stage}-${session.puzzle}` : screen;
    if (key !== screenKey) {
      screenKey = key;
      window.scrollTo(0, 0);
      updateScreen = { home: buildHome, stages: buildStages, game: buildGame }[screen]();
    }
    updateScreen();
    updateDialog();
    Crazy.setPlaying(screen === 'game' && !adPlaying && !wantedDialog());
  }

  // ---------- Page events ----------

  window.addEventListener('pointerdown', GameAudio.unlockAudio);
  document.addEventListener('click', (e) => {
    GameAudio.unlockAudio();
    if (e.target.closest('button, input')) GameAudio.playSound('click');
    const el = e.target.closest('[data-action]');
    if (el) ACTIONS[el.dataset.action](el);
  });
  document.addEventListener('change', (e) => {
    const { setting } = e.target.dataset;
    if (!setting) return;
    dispatch({ type: 'settings', settings: { [setting]: e.target.checked } });
    if (setting === 'sound') dialog.querySelector('[data-setting="music"]').disabled = !e.target.checked;
  });
  window.addEventListener('keydown', (e) => {
    if (!rules.noEscape && e.key === 'Escape' && screen === 'game' && !adPlaying && !wantedDialog()) dispatch({ type: 'pause' });
  });
  setInterval(() => {
    if (screen === 'game' && !document.hidden && !frozen && !adPlaying && !wantedDialog()) dispatch({ type: 'tick' });
  }, 1000);

  if (rules.skipTickSaves) {
    document.addEventListener('visibilitychange', () => { if (document.hidden) NM.storeSave(state.save); });
    document.addEventListener('contextmenu', (e) => e.preventDefault());
  }
  /** The site can pause everything, for example during an ad or when the player switches tabs. */
  Crazy.onPause = (paused) => {
    frozen = paused;
    document.body.inert = paused;
  };

  // Saves may live in the player's CrazyGames account, so wait for the SDK before reading them.
  app.innerHTML = '<p class="loading">Loading…</p>';
  Crazy.init().then(() => {
    state = { save: NM.loadSave(), event: null };
    adsOff = Crazy.adsOff?.() ?? false;
    if (rules.musicOn && Crazy.getItem('number-match:save') === null) state.save.settings.music = true;
    GameAudio.configureAudio(state.save.settings);
    render();
    Crazy.loaded();
  });
})();
