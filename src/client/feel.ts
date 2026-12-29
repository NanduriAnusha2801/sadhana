let audio: AudioContext | null = null;

/** Two seeds touching: a short woody knock, quieter than a keypress. */
export function beadSound() {
  try {
    audio ??= new AudioContext();
    if (audio.state === "suspended") void audio.resume();
    const t = audio.currentTime;
    const out = audio.createGain();
    out.gain.value = 0.22;
    out.connect(audio.destination);

    const length = Math.floor(audio.sampleRate * 0.03);
    const buffer = audio.createBuffer(1, length, audio.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / length) ** 5;
    const tick = audio.createBufferSource();
    tick.buffer = buffer;
    const band = audio.createBiquadFilter();
    band.type = "bandpass";
    band.frequency.value = 1900 + Math.random() * 500;
    band.Q.value = 1.6;
    tick.connect(band).connect(out);
    tick.start(t);

    const body = audio.createOscillator();
    const env = audio.createGain();
    body.frequency.setValueAtTime(420 + Math.random() * 40, t);
    body.frequency.exponentialRampToValueAtTime(210, t + 0.05);
    env.gain.setValueAtTime(0.35, t);
    env.gain.exponentialRampToValueAtTime(0.001, t + 0.06);
    body.connect(env).connect(out);
    body.start(t);
    body.stop(t + 0.07);
  } catch {
    // No audio available; counting carries on silently.
  }
}

/** Android browsers only; iOS doesn't expose vibration to web apps. */
export function haptic(pattern: number | number[]) {
  navigator.vibrate?.(pattern);
}
