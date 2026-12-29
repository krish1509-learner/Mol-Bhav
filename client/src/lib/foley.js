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

/** Mechanical corrugated steel rolling-shutter rattle + top latch clunk. */
export function playShutterFoley(muted) {
  withAudioCtx(muted, (ctx) => {
    const dur = 0.78;
    const buf = ctx.createBuffer(1, Math.floor(ctx.sampleRate * dur), ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < data.length; i += 1) {
      // Rhythmic slat corrugation rattle modulation
      const slatRipple = 0.55 + 0.45 * Math.sin(i * 0.016);
      data[i] = (Math.random() * 2 - 1) * slatRipple;
    }

    const noise = ctx.createBufferSource();
    noise.buffer = buf;

    const filter = ctx.createBiquadFilter();
    filter.type = "bandpass";
    filter.frequency.setValueAtTime(175, ctx.currentTime);
    filter.frequency.exponentialRampToValueAtTime(460, ctx.currentTime + dur * 0.78);
    filter.Q.value = 1.9;

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.001, ctx.currentTime);
    gain.gain.linearRampToValueAtTime(0.11, ctx.currentTime + 0.07);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + dur);

    noise.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    noise.start();
    noise.stop(ctx.currentTime + dur);

    // Metallic top-hood latch clunk
    const osc = ctx.createOscillator();
    const clunkGain = ctx.createGain();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(145, ctx.currentTime + dur * 0.84);
    osc.frequency.exponentialRampToValueAtTime(48, ctx.currentTime + dur * 0.96);
    clunkGain.gain.setValueAtTime(0.001, ctx.currentTime + dur * 0.84);
    clunkGain.gain.linearRampToValueAtTime(0.14, ctx.currentTime + dur * 0.86);
    clunkGain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + dur * 0.99);
    osc.connect(clunkGain);
    clunkGain.connect(ctx.destination);
    osc.start(ctx.currentTime + dur * 0.84);
    osc.stop(ctx.currentTime + dur);
  });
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
