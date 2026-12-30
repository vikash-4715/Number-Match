/* Tenhive: sound effects and music, played from the files in audio/. */
const GameAudio = (() => {
  'use strict';

  const EFFECTS = { click: .5, pick: .5, correct: .7, wrong: .6, shuffle: .6, puzzle: .7, stage: .8, revive: .7 };
  const MUSIC_VOLUME = .22;
  const MUSIC_TAIL = .087; // Seconds of silence at the end of the file, skipped so the loop has no gap.

  const Context = window.AudioContext ?? window.webkitAudioContext;
  const ctx = Context ? new Context() : null; // Stays suspended until the first tap or key press.
  const buffers = {};
  let settings = { sound: false, music: false };
  /** Reasons the game must be silent, whatever the player's own sound setting is. */
  const mutedBy = new Set();
  let unlocked = false;
  let music = null;

  async function load(onProgress) {
    const names = [...Object.keys(EFFECTS), 'music'];
    let done = 0;
    await Promise.all(names.map(async (name) => {
      try {
        const response = await fetch(`audio/${name}.${name === 'music' ? 'mp3' : 'ogg'}`);
        if (!response.ok) throw new Error(`${response.status}`);
        buffers[name] = await ctx.decodeAudioData(await response.arrayBuffer());
      } catch (error) {
        console.warn(`Sound "${name}" did not load:`, error);
      }
      onProgress(Math.round(++done / names.length * 100));
    }));
  }

  function start(name, volume, loop) {
    if (!buffers[name]) return null;
    const source = ctx.createBufferSource();
    const gain = ctx.createGain();
    source.buffer = buffers[name];
    source.loop = loop;
    if (loop) source.loopEnd = source.buffer.duration - MUSIC_TAIL;
    gain.gain.value = volume;
    source.connect(gain).connect(ctx.destination);
    source.start();
    return source;
  }

  function update() {
    if (!ctx || !unlocked) return;
    void (mutedBy.size ? ctx.suspend() : ctx.resume());
    const play = settings.sound && settings.music;
    if (play && !music) music = start('music', MUSIC_VOLUME, true);
    else if (!play && music) {
      music.stop();
      music = null;
    }
  }

  function unlockAudio() {
    unlocked = true;
    update();
  }

  function configureAudio(next) {
    settings = next;
    update();
  }

  /** `reason` is 'ad', 'platform', 'pause' or 'hidden'. Sound returns once no reason is left. */
  function setMuted(reason, on) {
    if (on) mutedBy.add(reason);
    else mutedBy.delete(reason);
    update();
  }

  function playSound(name) {
    if (unlocked && settings.sound && !mutedBy.size) start(name, EFFECTS[name], false);
  }

  document.addEventListener('visibilitychange', () => setMuted('hidden', document.hidden));

  return { load, unlockAudio, configureAudio, setMuted, playSound };
})();
