// ============================================================
//  AUDIO — Web Audio synth + master volume
// ============================================================

let audioCtx = null;
let masterGain = null;
 
// ---------- Volume ----------
const VOLUME_STEP = 0.1;
let volume = 0.7; // 0..1 (UI level). Actual gain is volume² (perceptual curve)
 
function applyVolume() {
  if (!audioCtx || !masterGain) return;
  masterGain.gain.setTargetAtTime(volume * volume, audioCtx.currentTime, 0.02);
}
 
export function getVolume() {
  return volume;
}
 
export function setVolume(v) {
  volume = Math.round(Math.min(1, Math.max(0, v)) * 100) / 100;
  applyVolume();
  return volume;
}
 
export function volumeUp() {
  return setVolume(volume + VOLUME_STEP);
}
 
export function volumeDown() {
  return setVolume(volume - VOLUME_STEP);
}
 
// Short blip so you can hear the new level after pressing +/-
export function playVolumeBlip() {
  ensureAudio();
  if (!audioCtx) return;
  playHarpNote(660.0, audioCtx.currentTime, 0.25, 0.1);
}
 
// ---------- Context ----------
export function ensureAudio() {
  if (!audioCtx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (AC) {
      audioCtx = new AC();
      masterGain = audioCtx.createGain();
      masterGain.connect(audioCtx.destination);
      applyVolume();
    }
  }
  if (audioCtx && audioCtx.state === "suspended") audioCtx.resume();
}
 
// ---------- Emotion roots for harp pitch ----------
// Lower notes feel heavier/sadder; higher notes feel brighter.
export const EMOTION_ROOTS = {
  sad: 196.0, // G3  — low, heavy
  lonely: 246.94, // B3  — muted, isolated
  fear: 311.13, // Eb4 — tense, sharp
  hope: 440.0, // A4  — bright, open
  peace: 261.63, // C4  — calm, stable
};
 
// ---------- Dial ticks ----------
export function playRingClick(speed) {
  ensureAudio();
  if (!audioCtx) return;
  const t0 = audioCtx.currentTime;
  const dur = 0.09;
 
  // filtered noise, muted and warm
  const bufferSize = Math.floor(audioCtx.sampleRate * dur);
  const buffer = audioCtx.createBuffer(1, bufferSize, audioCtx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < bufferSize; i++) {
    const env = Math.pow(1 - i / bufferSize, 2);
    data[i] = (Math.random() * 2 - 1) * env;
  }
 
  const noise = audioCtx.createBufferSource();
  noise.buffer = buffer;
 
  const filter = audioCtx.createBiquadFilter();
  filter.type = "lowpass";
  filter.frequency.value = 500 + speed * 900;
  filter.Q.value = 0.7;
 
  const noiseGain = audioCtx.createGain();
  const vol = Math.min(0.07, 0.015 + speed * 0.5);
  noiseGain.gain.setValueAtTime(vol, t0);
  noiseGain.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
 
  noise.connect(filter).connect(noiseGain).connect(masterGain);
  noise.start(t0);
  noise.stop(t0 + dur + 0.01);
 
  // soft sine "breath" underneath
  const osc = audioCtx.createOscillator();
  osc.type = "sine";
  osc.frequency.value = 180 + speed * 300;
 
  const oscGain = audioCtx.createGain();
  const oscVol = Math.min(0.05, 0.01 + speed * 0.3);
  oscGain.gain.setValueAtTime(0.0001, t0);
  oscGain.gain.exponentialRampToValueAtTime(oscVol, t0 + 0.015);
  oscGain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur + 0.04);
 
  osc.connect(oscGain).connect(masterGain);
  osc.start(t0);
  osc.stop(t0 + dur + 0.05);
}
 
// ---------- Harp ----------
export function playHarpNote(freq, when, duration, vol) {
  if (!audioCtx) return;
  const t0 = when != null ? when : audioCtx.currentTime;
 
  const osc1 = audioCtx.createOscillator();
  osc1.type = "triangle";
  osc1.frequency.value = freq;
  const osc2 = audioCtx.createOscillator();
  osc2.type = "sine";
  osc2.frequency.value = freq * 2;
  const osc3 = audioCtx.createOscillator();
  osc3.type = "sine";
  osc3.frequency.value = freq * 3;
 
  const g1 = audioCtx.createGain();
  g1.gain.value = 1.0;
  const g2 = audioCtx.createGain();
  g2.gain.value = 0.22;
  const g3 = audioCtx.createGain();
  g3.gain.value = 0.08;
 
  const master = audioCtx.createGain();
  master.gain.value = 0.0001;
 
  osc1.connect(g1).connect(master);
  osc2.connect(g2).connect(master);
  osc3.connect(g3).connect(master);
  master.connect(masterGain);
 
  master.gain.setValueAtTime(0.0001, t0);
  master.gain.exponentialRampToValueAtTime(vol, t0 + 0.012);
  master.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);
 
  osc1.start(t0);
  osc2.start(t0);
  osc3.start(t0);
  osc1.stop(t0 + duration + 0.05);
  osc2.stop(t0 + duration + 0.05);
  osc3.stop(t0 + duration + 0.05);
}
 
// Build a chord around an emotion-specific root
function chordFor(root, kind) {
  if (kind === "sweepOut") return [root, root * 1.25, root * 1.5, root * 2.0];
  if (kind === "sweepIn") return [root * 2.0, root * 1.5, root * 1.25, root];
  // rotate — shimmering up-down
  return [root, root * 1.5, root * 2.0, root * 1.25, root * 1.5];
}
 
// kind: "sweepOut" | "sweepIn" | "rotate"
// emotionKey: "sad" | "lonely" | "fear" | "hope" | "peace"
export function playConfirmSound(kind, emotionKey) {
  ensureAudio();
  if (!audioCtx) return;
  const t0 = audioCtx.currentTime;
  const root = EMOTION_ROOTS[emotionKey] || 261.63;
  chordFor(root, kind).forEach((f, i) =>
    playHarpNote(f, t0 + i * 0.075, 1.3, 0.11),
  );
}
 
// ---------- Button sounds ----------
export function playButtonPress() {
  ensureAudio();
  if (!audioCtx) return;
  playHarpNote(880.0, audioCtx.currentTime, 0.3, 0.08);
}
 
export function playButtonHold() {
  ensureAudio();
  if (!audioCtx) return;
  const t0 = audioCtx.currentTime;
  playHarpNote(440.0, t0, 1.0, 0.09);
  playHarpNote(523.25, t0 + 0.05, 1.0, 0.07);
}
 
export function playVoiceToggle() {
  ensureAudio();
  if (!audioCtx) return;
  const t0 = audioCtx.currentTime;
  playHarpNote(659.25, t0, 0.55, 0.09);
  playHarpNote(987.77, t0 + 0.07, 0.55, 0.07);
}
 
// Falling two-note "take-back" sound for undo
export function playUndo() {
  ensureAudio();
  if (!audioCtx) return;
  const t0 = audioCtx.currentTime;
  playHarpNote(783.99, t0, 0.4, 0.08);
  playHarpNote(523.25, t0 + 0.08, 0.5, 0.08);
}

export function onVolumeUp() {
  volumeUp();
  playVolumeBlip();
  updateVolumeDisplay(getVolume());
}

export function onVolumeDown() {
  volumeDown();
  playVolumeBlip();
  updateVolumeDisplay(getVolume());
}