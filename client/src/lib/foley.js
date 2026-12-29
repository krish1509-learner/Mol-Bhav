// Pure Web Audio API micro-foley synthesizer (zero external MP3 assets).
// Every sound respects the global mute toggle and cleans up its AudioContext safely.

function withAudioCtx(muted, fn) {
  if (muted || typeof window === "undefined") return;
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    if (ctx.state === "suspended") void ctx.resume().catch(() => {});
    fn(ctx);
    window.setTimeout(() => {
      void ctx.close().catch(() => {});
    }, 1200);
  } catch {
    // Audio is strictly optional.
  }
}

/** Crisp brass ₹ coin clink when the negotiated price drops. */
export function playCoinClink(muted) {
  withAudioCtx(muted, (ctx) => {
    const t = ctx.currentTime;
    [1320, 1980].forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(freq, t + i * 0.03);
      gain.gain.setValueAtTime(0.001, t + i * 0.03);
      gain.gain.linearRampToValueAtTime(i === 0 ? 0.065 : 0.04, t + i * 0.03 + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.0008, t + i * 0.03 + 0.28);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t + i * 0.03);
      osc.stop(t + i * 0.03 + 0.3);
    });
  });
}

/** Playful gentle Pune auto-rickshaw peep-peep horn on click/tap. */
export function playAutoHorn(muted) {
  withAudioCtx(muted, (ctx) => {
    const t = ctx.currentTime;
    [0, 0.14].forEach((offset) => {
      const osc = ctx.createOscillator();
      const filter = ctx.createBiquadFilter();
      const gain = ctx.createGain();
      osc.type = "sawtooth";
      osc.frequency.setValueAtTime(440, t + offset);
      osc.frequency.linearRampToValueAtTime(465, t + offset + 0.08);
      filter.type = "bandpass";
      filter.frequency.value = 920;
      filter.Q.value = 2.4;
      gain.gain.setValueAtTime(0.001, t + offset);
      gain.gain.linearRampToValueAtTime(0.055, t + offset + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.001, t + offset + 0.1);
      osc.connect(filter);
      filter.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t + offset);
      osc.stop(t + offset + 0.11);
    });
  });
}

/** Tactile rubber-stamp thud for the Scorecard receipt finale. */
export function playStampThud(muted) {
  withAudioCtx(muted, (ctx) => {
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(160, t);
    osc.frequency.exponentialRampToValueAtTime(42, t + 0.14);
    gain.gain.setValueAtTime(0.001, t);
    gain.gain.linearRampToValueAtTime(0.22, t + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.19);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(t);
    osc.stop(t + 0.21);
  });
}
