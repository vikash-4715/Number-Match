/* Number Match: sound effects and music. */
const GameAudio = (() => {
  'use strict';

  /** Every effect is synthesised, so there are no audio files to download. */
  const SOUNDS = {
    click: [[
      520,
      0,
      .05,
      "triangle",
      .12
    ]],
    pick: [[
      660,
      0,
      .06,
      "sine",
      .12
    ]],
    correct: [[
      659,
      0,
      .12
    ], [
      988,
      .08,
      .22
    ]],
    wrong: [[
      196,
      0,
      .16,
      "sawtooth",
      .1
    ], [
      147,
      .12,
      .26,
      "sawtooth",
      .1
    ]],
    shuffle: [
      [
        392,
        0,
        .07
      ],
      [
        494,
        .06,
        .07
      ],
      [
        587,
        .12,
        .07
      ],
      [
        698,
        .18,
        .12
      ]
    ],
    puzzle: [
      [
        523,
        0,
        .16
      ],
      [
        659,
        .12,
        .16
      ],
      [
        784,
        .24,
        .16
      ],
      [
        1047,
        .36,
        .4
      ]
    ],
    stage: [
      [
        523,
        0,
        .2
      ],
      [
        659,
        .14,
        .2
      ],
      [
        784,
        .28,
        .2
      ],
      [
        1047,
        .42,
        .3
      ],
      [
        784,
        .62,
        .15
      ],
      [
        1047,
        .76,
        .6
      ],
      [
        1319,
        .76,
        .6
      ]
    ],
    revive: [
      [
        392,
        0,
        .14
      ],
      [
        587,
        .12,
        .14
      ],
      [
        784,
        .24,
        .3
      ]
    ]
  };

  const MELODY = [
    523,
    659,
    784,
    659,
    587,
    698,
    880,
    698,
    494,
    587,
    784,
    587,
    523,
    659,
    784,
    1047
  ];

  let ctx = null;
  let settings = {
    sound: false,
    music: false
  };
  /** Reasons the game must be silent, whatever the player's own sound setting is. */
  const mutedBy = new Set();
  let musicTimer;
  let beat = 0;

  function tone([frequency, at, length, type = "sine", volume = .2]) {
    if (!ctx) return;
    const start = ctx.currentTime + at;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.value = frequency;
    gain.gain.setValueAtTime(0, start);
    gain.gain.linearRampToValueAtTime(volume, start + .01);
    gain.gain.exponentialRampToValueAtTime(1e-4, start + length);
    osc.connect(gain).connect(ctx.destination);
    osc.start(start);
    osc.stop(start + length + .02);
  }

  function updateMusic() {
    const play = !mutedBy.size && settings.sound && settings.music && ctx !== null && !document.hidden;
    if (play && musicTimer === undefined) {
      musicTimer = window.setInterval(() => {
        tone([
          MELODY[beat % MELODY.length] / 2,
          0,
          .7,
          "sine",
          .05
        ]);
        if (beat % 4 === 0) tone([
          MELODY[beat % MELODY.length] / 4,
          0,
          1.6,
          "triangle",
          .05
        ]);
        beat++;
      }, 420);
    } else if (!play && musicTimer !== undefined) {
      clearInterval(musicTimer);
      musicTimer = undefined;
    }
  }

  /** Browsers only allow audio after a tap or key press, so call this from one. */
  function unlockAudio() {
    try {
      ctx ??= new AudioContext();
      if (ctx.state === "suspended" && !mutedBy.size) void ctx.resume();
    } catch {
      return;
    }
    updateMusic();
  }

  function configureAudio(next) {
    settings = next;
    updateMusic();
  }

  /** `reason` is 'ad' or 'platform'. Sound returns once no reason is left. */
  function setMuted(reason, on) {
    if (on) mutedBy.add(reason);
    else mutedBy.delete(reason);
    if (ctx) void (mutedBy.size ? ctx.suspend() : ctx.resume());
    updateMusic();
  }

  function playSound(name) {
    if (settings.sound && !mutedBy.size) SOUNDS[name].forEach(tone);
  }

  document.addEventListener("visibilitychange", updateMusic);

  return { unlockAudio, configureAudio, setMuted, playSound };
})();
