/* Number Match: CrazyGames SDK (v3). Does nothing when the game runs anywhere else, such as straight from disk. */
const Crazy = (() => {
  'use strict';

  const { hostname, search } = location;
  const local = ['localhost', '127.0.0.1'].includes(hostname) || new URLSearchParams(search).has('useLocalSdk');
  /** On other sites the SDK takes 7 seconds to give up, so only start it where it can work. */
  const expected = local || window.self !== window.top || /(^|\.)crazygames\./.test(hostname);

  let sdk = null;
  let playing = false;

  /** SDK problems must never stop the game. */
  function attempt(run) {
    try {
      if (sdk) run(sdk);
    } catch (error) {
      console.warn('CrazyGames SDK:', error);
    }
  }

  async function init() {
    const found = window.CrazyGames?.SDK;
    if (!expected || !found) return;
    try {
      await found.init();
      if (['local', 'crazygames'].includes(found.environment)) sdk = found;
    } catch (error) {
      console.warn('CrazyGames SDK:', error);
    }
    attempt(({ game }) => {
      game.loadingStart();
      const applyMute = (settings) => GameAudio.setMuted('platform', Boolean(settings?.muteAudio));
      applyMute(game.settings);
      game.addSettingsChangeListener(applyMute);
    });
  }

  const AD_ERRORS = { adsDisabled: 'disabled', adsDisabledBasicLaunch: 'disabled', adblock: 'adblock' };

  /** Resolves to 'completed', 'disabled' (no ads in this session), 'adblock' or 'unavailable'. */
  function showRewardedAd() {
    if (!sdk) return Promise.resolve('unavailable');
    return new Promise((resolve) => {
      const finish = (result) => {
        GameAudio.setMuted('ad', false);
        resolve(result);
      };
      try {
        sdk.ad.requestAd('rewarded', {
          adStarted: () => GameAudio.setMuted('ad', true),
          adFinished: () => finish('completed'),
          adError: (error) => finish(AD_ERRORS[error?.code] ?? 'unavailable'),
        });
      } catch (error) {
        console.warn('CrazyGames SDK:', error);
        finish('unavailable');
      }
    });
  }

  return {
    expected,
    init,
    showRewardedAd,
    loaded: () => attempt(({ game }) => game.loadingStop()),
    celebrate: () => attempt(({ game }) => game.happytime()),
    /** Tells CrazyGames when the player is really playing, and when they are in a menu, dialog or ad. */
    setPlaying(next) {
      if (next === playing) return;
      playing = next;
      attempt(({ game }) => next ? game.gameplayStart() : game.gameplayStop());
    },
    /** Saves follow the player's CrazyGames account. Falls back to this browser if that is switched off. */
    getItem(key) {
      try {
        if (sdk) return sdk.data.getItem(key);
      } catch {}
      return localStorage.getItem(key);
    },
    setItem(key, value) {
      try {
        if (sdk) return sdk.data.setItem(key, value);
      } catch {}
      localStorage.setItem(key, value);
    },
  };
})();
