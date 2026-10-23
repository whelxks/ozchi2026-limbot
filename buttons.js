// ============================================================
//  CONFIRM
// ============================================================
function confirmEmotion() {
  if (rings.length === 0) return;

  const ring = rings[rings.length - 1];
  ring.addColorStop(currentMix.selAngleLocal, currentMix.col);

  const kinds = ["sweepOut", "sweepIn", "rotate"];
  const kind = kinds[Math.floor(Math.random() * kinds.length)];
  reaction = { kind, t0: millis(), isHold: false };

  // Harp arpeggio — pitch keyed to the dominant emotion
  playConfirmSound(kind);
}