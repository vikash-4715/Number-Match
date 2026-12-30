/* Tenhive: Playgama Bridge SDK. Offers the same functions as js/crazygames.js, so the game code can use either. */
const Crazy = (() => {
  'use strict';

  const LANGUAGES = ['en'];
  const LOAD_KEYS = ['number-match:save', 'tenhive:revived'];
  const saved = new Map(); // Bridge storage is asynchronous, so everything is read once at the start.
  let ready = false;

  /** SDK problems must never stop the game. */
  function attempt(run, fallback) {
    try {
      return ready ? run(window.bridge) : fallback;
    } catch (error) {
      console.warn('Playgama Bridge:', error);
      return fallback;
    }
  }

  const within = (promise, ms) => Promise.race([
    promise,
    new Promise((_, reject) => setTimeout(() => reject(new Error('timed out')), ms)),
  ]);

  async function init() {
    try {
      await within(window.bridge.initialize(), 10000);
      ready = true;
      const values = await within(window.bridge.storage.get(LOAD_KEYS), 6000);
      // Bridge hands back JSON already parsed, but the game expects the text it saved.
      const text = (value) => typeof value === 'string' ? value : JSON.stringify(value);
      LOAD_KEYS.forEach((key, i) => values[i] != null && saved.set(key, text(values[i])));
    } catch (error) {
      console.warn('Playgama Bridge:', error);
    }
    attempt(({ platform, EVENT_NAME }) => {
      document.documentElement.lang = LANGUAGES.includes(platform.language) ? platform.language : 'en';
      GameAudio.setMuted('platform', platform.isAudioEnabled === false);
      platform.on(EVENT_NAME.AUDIO_STATE_CHANGED, (on) => GameAudio.setMuted('platform', !on));
      platform.on(EVENT_NAME.PAUSE_STATE_CHANGED, (paused) => {
        GameAudio.setMuted('pause', paused);
        api.onPause(paused);
      });
    });
    await GameAudio.load((percent) => attempt((bridge) => bridge.setGameLoadingProgress(percent)));
  }

  function send(message, options) {
    attempt(({ platform }) => platform.sendMessage(message, options)?.catch?.(() => {}));
  }

  /** Shows an ad and resolves with the last thing that happened: 'rewarded', 'closed' or 'failed'. */
  function runAd(event, show) {
    return new Promise((resolve) => {
      let rewarded = false;
      let timer;
      const finish = (result) => {
        clearTimeout(timer);
        attempt((bridge) => bridge.advertisement.off(event, onState));
        GameAudio.setMuted('ad', false);
        resolve(result);
      };
      function onState(state) {
        if (state === 'opened') {
          clearTimeout(timer);
          GameAudio.setMuted('ad', true);
        } else if (state === 'rewarded') rewarded = true;
        else if (state === 'closed') finish(rewarded ? 'rewarded' : 'closed');
        else if (state === 'failed') finish('failed');
      }
      timer = setTimeout(() => finish('failed'), 8000);
      const shown = attempt((bridge) => {
        bridge.advertisement.on(event, onState);
        show(bridge.advertisement);
        return true;
      }, false);
      if (!shown) finish('failed');
    });
  }

  const api = {
    /** Playgama's own requirements for the game. */
    rules: { noEscape: true, oneRevive: true, freeRescue: true, coach: true, skipTickSaves: true, musicOn: true },
    onPause: () => {},
    init,
    loaded: () => requestAnimationFrame(() => send('game_ready')),
    celebrate: () => send('player_got_achievement'),
    setPlaying: () => {},
    level: (what, { stage, puzzle }) => send(`level_${what}`, { world: String(stage), level: String(puzzle) }),

    adsOff: () => !attempt(({ advertisement }) => advertisement.isRewardedSupported, false),
    async showRewardedAd({ name }) {
      if (api.adsOff()) return 'disabled';
      const result = await runAd('rewarded_state_changed', (ads) => ads.showRewarded(name));
      return { rewarded: 'completed', closed: 'dismissed', failed: 'unavailable' }[result];
    },
    /** A full-screen ad between puzzles. Bridge decides how often one really appears. */
    async adBreak() {
      if (!attempt(({ advertisement }) => advertisement.isInterstitialSupported, false)) return;
      await runAd('interstitial_state_changed', (ads) => ads.showInterstitial('level_completed'));
    },

    getItem: (key) => saved.get(key) ?? null,
    setItem(key, value) {
      saved.set(key, value);
      attempt(({ storage }) => storage.set([key], [value])?.catch?.((error) => console.warn('Playgama Bridge:', error)));
    },
  };
  return api;
})();

const GameAds = { showRewardedAd: Crazy.showRewardedAd };
