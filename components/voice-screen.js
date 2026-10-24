import { SCREEN_R } from "../helpers/constants.js";

export function renderVoiceScreen(now) {
  const t = now / 1000;

  push();
  translate(0, -20);

  // soft radial glow
  const g = drawingContext.createRadialGradient(0, 0, 0, 0, 0, 180);
  g.addColorStop(0, "rgba(80, 140, 220, 0.35)");
  g.addColorStop(1, "rgba(80, 140, 220, 0)");
  drawingContext.fillStyle = g;
  drawingContext.fillRect(-SCREEN_R, -SCREEN_R, SCREEN_R * 2, SCREEN_R * 2);

  // pulsing rings — unchanged size
  for (let i = 0; i < 3; i++) {
    const phase = (t * 0.6 + i * 0.33) % 1;
    const r = 30 + phase * 130;
    const a = 180 * (1 - phase);
    noFill();
    stroke(140, 200, 255, a);
    strokeWeight(1.5);
    ellipse(0, 0, r * 2, r * 2);
  }

  // --- central mic, 2× the previous scale ---
  push();
  scale(1.0); // was 0.5 → now 1.0

  const pulse = 0.9 + 0.1 * Math.sin(t * 4);

  noStroke();
  fill(120, 180, 255, 220);
  ellipse(0, 0, 52 * pulse);

  fill(255, 255, 255, 240);
  rectMode(CENTER);
  rect(0, -6, 12, 20, 6);

  noFill();
  stroke(255, 255, 255, 240);
  strokeWeight(2);
  arc(0, 4, 24, 24, 0, Math.PI);
  line(0, 16, 0, 22);
  line(-6, 22, 6, 22);

  pop();
  // --- end mic ---

  pop();

  noStroke();
  fill(200, 220, 245);
  textAlign(CENTER, CENTER);
  textSize(10);
  textStyle(BOLD);
  text("LISTENING", 0, -110);

  fill(150, 168, 200);
  textSize(8.5);
  textStyle(NORMAL);
  text("Speak when you're ready", 0, 100);

  const nBars = 9;
  rectMode(CENTER);
  for (let i = 0; i < nBars; i++) {
    const x = (i - (nBars - 1) / 2) * 14;
    const h = 6 + 26 * (0.5 + 0.5 * Math.sin(t * 5 + i * 0.7));
    fill(140, 200, 255, 200);
    rect(x, 140, 3, h, 1.5);
  }
}
