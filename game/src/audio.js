// Ridgeline Run — procedural sound, no audio files.
// A WebAudio engine hum whose pitch follows the throttle, wind noise that
// grows with speed, a two-note chime for a ring and a low thud for a crash.
// Everything is synthesised, so the game still loads no network request.
export function createAudio() {
  let context = null;
  let engineOsc = null;
  let engineGain = null;
  let windGain = null;
  let muted = false;

  function ensure() {
    if (context) return true;
    try {
      const AudioContext = window.AudioContext ?? window.webkitAudioContext;
      if (!AudioContext) return false;
      context = new AudioContext();
      engineOsc = context.createOscillator();
      engineOsc.type = 'sawtooth';
      engineOsc.frequency.value = 55;
      const engineFilter = context.createBiquadFilter();
      engineFilter.type = 'lowpass';
      engineFilter.frequency.value = 420;
      engineGain = context.createGain();
      engineGain.gain.value = 0;
      engineOsc.connect(engineFilter);
      engineFilter.connect(engineGain);
      engineGain.connect(context.destination);
      engineOsc.start();

      const buffer = context.createBuffer(1, context.sampleRate * 2, context.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < data.length; i += 1) data[i] = Math.random() * 2 - 1;
      const noise = context.createBufferSource();
      noise.buffer = buffer;
      noise.loop = true;
      const windFilter = context.createBiquadFilter();
      windFilter.type = 'bandpass';
      windFilter.frequency.value = 600;
      windGain = context.createGain();
      windGain.gain.value = 0;
      noise.connect(windFilter);
      windFilter.connect(windGain);
      windGain.connect(context.destination);
      noise.start();
      return true;
    } catch {
      return false;
    }
  }

  function note(frequency, at, duration, volume) {
    const osc = context.createOscillator();
    osc.type = 'sine';
    osc.frequency.value = frequency;
    const gain = context.createGain();
    gain.gain.setValueAtTime(0, at);
    gain.gain.linearRampToValueAtTime(volume, at + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.001, at + duration);
    osc.connect(gain);
    gain.connect(context.destination);
    osc.start(at);
    osc.stop(at + duration + 0.05);
  }

  return {
    unlock() {
      if (ensure() && context.state === 'suspended') void context.resume();
    },
    update(throttle, speed, flying) {
      if (!context || muted) return;
      const now = context.currentTime;
      engineOsc.frequency.setTargetAtTime(48 + throttle * 70 + speed * 0.35, now, 0.1);
      engineGain.gain.setTargetAtTime(flying ? 0.045 + throttle * 0.05 : 0.0, now, 0.15);
      windGain.gain.setTargetAtTime(flying ? Math.max(0, (speed - 40) * 0.0012) : 0, now, 0.2);
    },
    ring() {
      if (!ensure() || muted) return;
      const now = context.currentTime;
      note(880, now, 0.22, 0.16);
      note(1318.5, now + 0.09, 0.3, 0.14);
    },
    crash() {
      if (!ensure() || muted) return;
      const now = context.currentTime;
      const osc = context.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(120, now);
      osc.frequency.exponentialRampToValueAtTime(32, now + 0.5);
      const gain = context.createGain();
      gain.gain.setValueAtTime(0.3, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.6);
      osc.connect(gain);
      gain.connect(context.destination);
      osc.start(now);
      osc.stop(now + 0.65);
    },
    land() {
      if (!ensure() || muted) return;
      const now = context.currentTime;
      note(523.25, now, 0.25, 0.14);
      note(659.25, now + 0.1, 0.25, 0.14);
      note(783.99, now + 0.2, 0.4, 0.16);
    },
    toggleMute() {
      muted = !muted;
      if (context) {
        engineGain.gain.value = 0;
        windGain.gain.value = 0;
      }
      return muted;
    },
  };
}
