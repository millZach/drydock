// The weight under your own rifle shot: a low thump and the first scattered reflections, computed once when the sound starts. The recordings
// of audio.js are played over it. From the same patch as optics.js.

/** The thump, about half a second of it, in both ears a little differently. */
export function makeReport(ctx) {
  const hz = ctx.sampleRate, LONG = 0.53, buffer = ctx.createBuffer(2, Math.ceil(hz * LONG), hz);
  for (let ear = 0; ear < 2; ear++) {
    const out = buffer.getChannelData(ear); let low = 0, mid = 0, seed = 8941 + ear;
    for (let i = 0; i < out.length; i++) {
      const t = i / hz, turn = 2 * Math.PI * (54 * t + 2.45 * (1 - Math.exp(-t * 45)));
      const body = Math.sin(turn) * 0.49 * Math.exp(-17 * t), crack = Math.sin(turn * 2.33) * 0.19 * Math.exp(-61 * t);
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; const noise = seed / 2147483648 - 1;
      low += (noise - low) * (1 - Math.exp(-610 / hz)); mid += (noise - mid) * (1 - Math.exp(-9700 / hz));
      const first = Math.max(0, t - 0.032 - ear * 0.007), second = Math.max(0, t - 0.099 + ear * 0.009);
      const air = 0.28 * Math.exp(-35 * t) + 0.27 * (1 - Math.exp(-first * 400)) * Math.exp(-first * 16) + 0.14 * (1 - Math.exp(-second * 180)) * Math.exp(-second * 10);
      out[i] = (1 - Math.exp(-t * 1100)) * (body + crack + (mid - low) * air) * Math.min(1, (LONG - t) * 40);
    }
  }
  return buffer;
}

/** After the compressor, which lets the first moment of a shot through: whatever is still over the top is bent instead of cut off. Below 0.8 nothing changes. */
export function soften(ctx) {
  const room = ctx.createGain(), bend = ctx.createWaveShaper(); room.gain.value = 0.5;
  bend.curve = Float32Array.from({ length: 4097 }, (_, i) => { const x = (i - 2048) / 1024, a = Math.abs(x); return a <= 0.8 ? x : Math.sign(x) * (0.8 + 0.18 * Math.tanh((a - 0.8) / 0.18)); });
  room.connect(bend); return { in: room, out: bend };
}
