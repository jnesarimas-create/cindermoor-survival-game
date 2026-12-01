// CINDERMOOR — procedural sound: no audio files, every sound is synthesised with
// Web Audio when the player first interacts. Wind is looped filtered noise, the
// fire crackles with random pops, and each action has its own small voice.
export function createAudio() {
  let ctx = null;
  let windGain = null;
  let fireGain = null;
  let muted = false;

  function ensure() {
    if (ctx) return ctx;
    const AC = window.AudioContext ?? window.webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
    const buffer = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i += 1) data[i] = Math.random() * 2 - 1;
    const windSrc = ctx.createBufferSource();
    windSrc.buffer = buffer;
    windSrc.loop = true;
    const windFilter = ctx.createBiquadFilter();
    windFilter.type = 'lowpass';
    windFilter.frequency.value = 420;
    windGain = ctx.createGain();
    windGain.gain.value = 0.05;
    windSrc.connect(windFilter).connect(windGain).connect(ctx.destination);
    windSrc.start();
    fireGain = ctx.createGain();
    fireGain.gain.value = 0;
    fireGain.connect(ctx.destination);
    return ctx;
  }

  function blip(freq, dur, type, vol, slideTo) {
    if (!ctx || muted) return;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, ctx.currentTime);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, ctx.currentTime + dur);
    gain.gain.setValueAtTime(vol, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + dur);
    osc.connect(gain).connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + dur);
  }

  function crackle() {
    if (!ctx || muted || !fireGain || fireGain.gain.value < 0.01) return;
    const dur = 0.02 + Math.random() * 0.05;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'square';
    osc.frequency.value = 900 + Math.random() * 2400;
    gain.gain.setValueAtTime(0.05 + Math.random() * 0.08, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + dur);
    osc.connect(gain).connect(fireGain);
    osc.start();
    osc.stop(ctx.currentTime + dur);
  }

  return {
    unlock() { const c = ensure(); if (c && c.state === 'suspended') c.resume(); },
    setWind(strength) { if (windGain) windGain.gain.value = 0.02 + strength * 0.06; },
    setFire(level) { if (fireGain) fireGain.gain.value = level * 0.12; },
    tick() { if (Math.random() < 0.12) crackle(); },
    pickup() { blip(660, 0.09, 'sine', 0.12, 990); },
    chop() { blip(180, 0.08, 'triangle', 0.16, 90); },
    craft() { blip(520, 0.12, 'triangle', 0.12, 780); blip(780, 0.1, 'sine', 0.08, 1040); },
    hit() { blip(140, 0.14, 'sawtooth', 0.18, 70); },
    hurt() { blip(220, 0.25, 'sawtooth', 0.2, 90); },
    eat() { blip(440, 0.08, 'sine', 0.1, 560); blip(560, 0.08, 'sine', 0.08, 660); },
    howl() { blip(520, 1.1, 'sine', 0.07, 880); blip(660, 0.9, 'sine', 0.05, 990); },
    wisp() { blip(980, 0.5, 'sine', 0.05, 1240); },
    build() { blip(300, 0.1, 'triangle', 0.14, 180); blip(200, 0.12, 'triangle', 0.12, 120); },
    toggleMute() { muted = !muted; return muted; },
  };
}
