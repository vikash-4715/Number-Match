/* Number Match: rewarded ads. Providers resolve to 'completed', 'dismissed', 'unavailable', 'adblock' or 'disabled'. */
const GameAds = (() => {
  'use strict';

  const SECONDS = 5;

  /** Stand-in for a real advert: finishing the countdown rewards, closing early does not. */
  function showMockAd({ reward }) {
    return new Promise((resolve) => {
      const dialog = document.createElement("dialog");
      dialog.className = "mock-ad";
      dialog.innerHTML = `
        <p class="mock-ad__tag">Test advertisement</p>
        <p class="mock-ad__body">A real rewarded ad will play here.</p>
        <p class="mock-ad__count" role="timer"></p>
        <button class="btn btn--light" type="button"></button>`;
      const count = dialog.querySelector(".mock-ad__count");
      const button = dialog.querySelector("button");
      let left = SECONDS;

      const draw = () => {
        count.textContent = left > 0 ? `Reward in ${left}` : "Reward ready";
        button.textContent = left > 0 ? "Close without reward" : reward;
      };
      const finish = () => {
        clearInterval(timer);
        dialog.close();
        dialog.remove();
        resolve(left > 0 ? "dismissed" : "completed");
      };
      const timer = setInterval(() => {
        left--;
        draw();
        if (left <= 0) clearInterval(timer);
      }, 1e3);

      button.addEventListener("click", finish);
      dialog.addEventListener("cancel", (e) => {
        e.preventDefault();
        finish();
      });
      draw();
      document.body.append(dialog);
      dialog.showModal();
    });
  }

  const START_TIMEOUT_MS = 6e3;

  function createAdSenseProvider(client, testMode) {
    const host = window;
    host.adsbygoogle ??= [];
    const push = (options) => host.adsbygoogle.push(options);

    let failed = false;
    const script = document.createElement("script");
    script.async = true;
    script.crossOrigin = "anonymous";
    script.src = `https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${encodeURIComponent(client)}`;
    if (testMode) script.dataset.adbreakTest = "on";
    script.onerror = () => failed = true;
    document.head.append(script);
    push({
      preloadAdBreaks: "on",
      sound: "on"
    });

    return ({ name }) => new Promise((resolve) => {
      if (failed) return resolve("unavailable");
      let result = "unavailable";
      let expired = false;
      const timer = setTimeout(() => {
        expired = true;
        resolve("unavailable");
      }, START_TIMEOUT_MS);

      // Runs inside the player's click, which Google requires for showing the ad.
      push({
        type: "reward",
        name,
        beforeReward: (showAd) => {
          if (expired) return;
          clearTimeout(timer);
          showAd();
        },
        adViewed: () => result = "completed",
        adDismissed: () => result = "dismissed",
        adBreakDone: () => {
          clearTimeout(timer);
          resolve(result);
        }
      });
    });
  }

  const { adsenseClient, adsenseTestMode } = window.NUMBER_MATCH_CONFIG;
  return {
    /** Takes { name, reward }: the placement name and the test ad's button text. Only 'completed' earns the reward. */
    showRewardedAd: Crazy.expected ? Crazy.showRewardedAd : adsenseClient ? createAdSenseProvider(adsenseClient, adsenseTestMode) : showMockAd,
  };
})();
