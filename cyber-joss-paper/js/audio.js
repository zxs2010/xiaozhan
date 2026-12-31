export function createAudio() {
  let ctx = null;
  let master = null;
  let fireGain = null;
  let fireFilter = null;
  let muted = false;
  let heat = 0.16;
  let lastFriction = 0;
  let crackleTimer = 0;

  function ensure() {
    if (ctx) return ctx;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = muted ? 0 : 0.9;
    master.connect(ctx.destination);

    const buffer = makeNoise(ctx, 2.4, "brown");
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.loop = true;
    fireFilter = ctx.createBiquadFilter();
    fireFilter.type = "lowpass";
    fireFilter.frequency.value = 420;
    fireFilter.Q.value = 0.7;
    fireGain = ctx.createGain();
    fireGain.gain.value = 0.0001;
    src.connect(fireFilter);
    fireFilter.connect(fireGain);
    fireGain.connect(master);
    src.start();
    return ctx;
  }

  function makeNoise(audio, seconds, kind) {
    const length = Math.floor(audio.sampleRate * seconds);
    const buffer = audio.createBuffer(1, length, audio.sampleRate);
    const data = buffer.getChannelData(0);
    let last = 0;
    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      if (kind === "brown") {
        last = (last + 0.02 * white) / 1.02;
        data[i] = last * 3.2;
      } else {
        data[i] = white;
      }
    }
    return buffer;
  }

  function noiseBurst({ duration, gain, type, freq, q, attack, sweep }) {
    const audio = ensure();
    if (!audio || muted) return;
    const src = audio.createBufferSource();
    src.buffer = makeNoise(audio, Math.max(0.08, duration + 0.02), "white");
    const filter = audio.createBiquadFilter();
    filter.type = type;
    filter.frequency.value = freq;
    filter.Q.value = q;
    if (sweep) {
      filter.frequency.setValueAtTime(freq, audio.currentTime);
      filter.frequency.exponentialRampToValueAtTime(Math.max(80, sweep), audio.currentTime + duration);
    }
    const g = audio.createGain();
    const now = audio.currentTime;
    g.gain.setValueAtTime(0.0001, now);
    g.gain.exponentialRampToValueAtTime(gain, now + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    src.connect(filter);
    filter.connect(g);
    g.connect(master);
    src.start(now);
    src.stop(now + duration + 0.02);
  }

  function tone(freq, duration, gain) {
    const audio = ensure();
    if (!audio || muted) return;
    const osc = audio.createOscillator();
    const g = audio.createGain();
    osc.type = "sine";
    osc.frequency.value = freq;
    const now = audio.currentTime;
    g.gain.setValueAtTime(0.0001, now);
    g.gain.exponentialRampToValueAtTime(gain, now + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    osc.connect(g);
    g.connect(master);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  return {
    unlock() {
      const audio = ensure();
      if (audio && audio.state === "suspended") audio.resume().catch(() => {});
    },
    setMuted(value) {
      muted = !!value;
      if (master) master.gain.setTargetAtTime(muted ? 0 : 0.9, ctx.currentTime, 0.03);
    },
    setHeat(value) {
      heat = value;
      if (!fireGain || !ctx) return;
      const level = muted ? 0.0001 : 0.012 + Math.pow(Math.min(1.2, heat), 1.35) * 0.09;
      fireGain.gain.setTargetAtTime(level, ctx.currentTime, 0.12);
      if (fireFilter) {
        fireFilter.frequency.setTargetAtTime(320 + heat * 280, ctx.currentTime, 0.15);
      }
    },
    friction(speed = 1) {
      const now = performance.now();
      if (now - lastFriction < 46) return;
      lastFriction = now;
      const g = Math.min(0.08, 0.018 + speed * 0.012);
      noiseBurst({
        duration: 0.07,
        gain: g,
        type: "bandpass",
        freq: 1400 + Math.random() * 700,
        q: 0.8,
        attack: 0.008,
      });
    },
    launch() {
      noiseBurst({
        duration: 0.22,
        gain: 0.07,
        type: "bandpass",
        freq: 900,
        q: 0.6,
        attack: 0.012,
        sweep: 280,
      });
    },
    ignite() {
      noiseBurst({
        duration: 0.16,
        gain: 0.09,
        type: "highpass",
        freq: 700,
        q: 0.5,
        attack: 0.006,
      });
      this.crackle(0.7 + heat * 0.4);
    },
    crackle(intensity = 0.6) {
      const pops = 2 + Math.floor(Math.random() * 3);
      for (let i = 0; i < pops; i++) {
        const delay = i * (18 + Math.random() * 28);
        setTimeout(() => {
          noiseBurst({
            duration: 0.035 + Math.random() * 0.03,
            gain: 0.03 + intensity * 0.04,
            type: "bandpass",
            freq: 1800 + Math.random() * 2200,
            q: 1.4,
            attack: 0.003,
          });
        }, delay);
      }
    },
    tick(dt) {
      if (muted || heat < 0.28) return;
      crackleTimer -= dt;
      if (crackleTimer <= 0) {
        crackleTimer = 180 + Math.random() * (520 - heat * 180);
        if (Math.random() < 0.35 + heat * 0.4) this.crackle(0.35 + heat * 0.5);
      }
    },
    complete() {
      tone(392, 0.7, 0.045);
      setTimeout(() => tone(587, 0.9, 0.035), 90);
    },
  };
}
