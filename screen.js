import p5 from "p5";

const TAU = Math.PI * 2;
const HALF_PI = Math.PI / 2;

const EMOTIONS = [
  { key: "sad",    emoji: "😢", col: [170, 40, 225] },
  { key: "lonely", emoji: "😔", col: [50, 140, 225] },
  { key: "fear",   emoji: "😨", col: [228, 68, 48] },
  { key: "hope",   emoji: "🥹", col: [165, 225, 50] },
  { key: "peace",  emoji: "😌", col: [50, 225, 150] },
];

function mixCol(a, b, t) {
  return [
    a[0] + (b[0] - a[0]) * t,
    a[1] + (b[1] - a[1]) * t,
    a[2] + (b[2] - a[2]) * t,
  ];
}

/**
 * Create the p5 sketch that paints the round screen content.
 *
 * Returns:
 *   - ready                     Promise resolved when canvas exists
 *   - canvas                    HTMLCanvasElement (null until ready)
 *   - instance                  p5 instance
 *   - setMode(m) / toggleVoice()
 *   - setDialAngle(a)           feed the 3D dial rotation in
 *   - setProgress(v)            0..1, drives ring count
 *   - confirm()                 forward button
 *   - undo()                    backward button
 *   - releaseHold()             pointer-up
 *   - setProgressChangeHandler(fn) called when confirm/undo move progress
 */
export function createScreenSketch({
  size = 1024,
  dialOffset = 0,
  show = false,
} = {}) {
  // ---------- state ----------
  let mode = "artwork";          // "artwork" | "voice"
  let dialAngle = 0;             // from the 3D dial (radians)
  let progress = 0;              // 0..1
  let holding = false;
  let holdStart = 0;
  let lastInteraction = 0;
  /** @type {null | {kind:string, t0:number, isHold:boolean}} */
  let reaction = null;
  let rings = [];
  let currentMix = { col: [200, 205, 220] };
  let font = null;
  let canvasEl = null;
  let instance = null;
  let onProgressChange = null;

  const MAX_DAYS = 40;
  const SCREEN_R = 240; // logical radius in sketch units
  const PHASES = [
    { end: 0.25, dash: null },
    { end: 0.50, dash: [6, 4] },
    { end: 0.75, dash: [4, 4] },
    { end: 1.00, dash: [2, 4] },
  ];

  // ---------- helpers ----------
  function ringColorAtLocal(a) {
    const N = EMOTIONS.length;
    const sector = TAU / N;
    const aRel = (((a - -HALF_PI) % TAU) + TAU) % TAU;
    const idx = Math.floor(aRel / sector) % N;
    const t = (aRel - idx * sector) / sector;
    return mixCol(EMOTIONS[idx].col, EMOTIONS[(idx + 1) % N].col, t);
  }

  function computeMix() {
    const sel = (((-HALF_PI - (dialAngle + dialOffset)) % TAU) + TAU) % TAU;
    const N = EMOTIONS.length;
    const sector = TAU / N;
    const aRel = (((sel - -HALF_PI) % TAU) + TAU) % TAU;
    const idx = Math.floor(aRel / sector) % N;
    const t = (aRel - idx * sector) / sector;
    return {
      col: ringColorAtLocal(sel),
      parts: [
        { label: EMOTIONS[idx].emoji, weight: 1 - t, col: EMOTIONS[idx].col },
        { label: EMOTIONS[(idx + 1) % N].emoji, weight: t, col: EMOTIONS[(idx + 1) % N].col },
      ],
    };
  }

  class WavyRing {
    constructor(day, total, phaseIdx) {
      this.day = day;
      this.total = total;
      this.phaseIdx = phaseIdx;
      this.baseR = 0.16 + 0.55 * Math.random();
      this.amp = 0.02 + 0.06 * Math.random();
      this.lobes = 3 + Math.floor(Math.random() * 5);
      this.lobes2 = 2 + Math.floor(Math.random() * 4);
      this.rot = Math.random() * TAU;
      this.spinDir = Math.random() < 0.5 ? -1 : 1;
      this.spinBase = 0.3 + Math.random() * 0.7;
      this.seed = Math.random() * TAU;
      this.revealT = 0;
      this.targetReveal = 0;
    }
    colorAt(a) { return ringColorAtLocal(a); }
  }

  function phaseIndexAt(p) {
    for (let i = 0; i < PHASES.length; i++) if (p < PHASES[i].end) return i;
    return PHASES.length - 1;
  }

  function syncRings() {
    const want = Math.round(progress * MAX_DAYS);
    while (rings.length < want) {
      const idx = rings.length;
      const phaseIdx = phaseIndexAt((idx + 0.5) / MAX_DAYS);
      const r = new WavyRing(idx, MAX_DAYS, phaseIdx);
      r.targetReveal = 1;
      rings.push(r);
    }
    while (rings.length > want) rings.pop();
  }

  function reactAmount(ring, now) {
    if (!reaction) return 0;
    const age = (now - reaction.t0) / 1000;
    const rFrac = ring.day / Math.max(1, ring.total - 1);

    if (holding && reaction.isHold) {
      const A = 1.35;
      if (reaction.kind === "sweepOut") {
        const phase = (age * 0.7) % 1;
        return Math.max(0, 1 - Math.abs(rFrac - phase) * 3) * A;
      }
      if (reaction.kind === "sweepIn") {
        const phase = 1 - ((age * 0.7) % 1);
        return Math.max(0, 1 - Math.abs(rFrac - phase) * 3) * A;
      }
      return (0.5 + 0.5 * Math.sin(age * 5 - ring.day * 0.35)) * A;
    }

    const duration = 1.8;
    if (age > duration) return 0;
    const fade = Math.pow(1 - age / duration, 0.85);
    if (reaction.kind === "sweepOut") {
      const phase = age / duration;
      return Math.max(0, 1 - Math.abs(rFrac - phase) * 2.5) * fade;
    }
    if (reaction.kind === "sweepIn") {
      const phase = 1 - age / duration;
      return Math.max(0, 1 - Math.abs(rFrac - phase) * 2.5) * fade;
    }
    return Math.sin(age * 6 - ring.day * 0.35) * 0.5 * fade;
  }

  function renderArtwork(p, now, dt) {
    const maxDay = Math.max(1, MAX_DAYS - 1);

    for (const ring of rings) {
      ring.revealT += (ring.targetReveal - ring.revealT) * 0.09 * dt;
      if (ring.revealT < 0.01) continue;

      const phase = PHASES[ring.phaseIdx];
      const react = reactAmount(ring, now);

      const dayFrac = ring.day / maxDay;
      const baseOpacity = 0.6 + 0.4 * dayFrac;
      const breath = 0.78 + 0.22 * Math.sin(now * 0.0013 + ring.day * 0.55);
      const alpha = 255 * baseOpacity * breath * ring.revealT;

      const baseR = ring.baseR * (SCREEN_R - 20) * ring.revealT;
      // NB: unchanged from your original — amp is a small fraction (subtle wobble).
      const amp = ring.amp * (1 + react * 1.4);

      const N = 120;
      const pts = [];
      for (let i = 0; i <= N; i++) {
        const a = (i / N) * TAU;
        const wob =
          amp * Math.sin(ring.lobes * a + ring.rot + ring.seed) +
          amp * 0.5 * Math.sin(ring.lobes2 * a - ring.rot * 1.3 + ring.seed * 2);
        const r = baseR + wob;
        pts.push({ x: r * Math.cos(a), y: r * Math.sin(a), a });
      }

      const arc = [0];
      for (let i = 1; i <= N; i++) {
        arc.push(arc[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y));
      }

      const dash = phase.dash && phase.dash.length ? phase.dash : null;
      const cycle = dash ? dash.reduce((s, v) => s + v, 0) : 0;

      p.strokeCap(p.ROUND);
      p.strokeWeight(1.4 + react * 1.8);

      for (let i = 0; i < N; i++) {
        if (dash) {
          const pos = arc[i] % cycle;
          let acc = 0, on = true;
          for (let k = 0; k < dash.length; k++) {
            acc += dash[k];
            if (pos < acc) { on = k % 2 === 0; break; }
          }
          if (!on) continue;
        }
        const midA = (pts[i].a + pts[i + 1].a) / 2;
        let col = ring.colorAt(midA);
        if (react > 0.02) col = mixCol(col, currentMix.col, react * 0.45);
        p.stroke(col[0], col[1], col[2], alpha);
        p.line(pts[i].x, pts[i].y, pts[i + 1].x, pts[i + 1].y);
      }
    }
  }

  function drawCentreInvitation(p) {
    if (rings.length > 0) return;
    const t = p.millis() / 1000;
    const pulse = 0.6 + 0.4 * Math.sin(t * 1.6);
    p.noStroke();
    p.fill(110, 120, 160, 90 * pulse);
    p.ellipse(0, 0, 12 + 8 * pulse, 12 + 8 * pulse);
  }

  function renderVoiceScreen(p, now) {
    const t = now / 1000;

    p.push();
    p.translate(0, -20);

    const g = p.drawingContext.createRadialGradient(0, 0, 0, 0, 0, 180);
    g.addColorStop(0, "rgba(80, 140, 220, 0.35)");
    g.addColorStop(1, "rgba(80, 140, 220, 0)");
    p.drawingContext.fillStyle = g;
    p.drawingContext.fillRect(-SCREEN_R, -SCREEN_R, SCREEN_R * 2, SCREEN_R * 2);

    for (let i = 0; i < 3; i++) {
      const phase = (t * 0.6 + i * 0.33) % 1;
      const r = 30 + phase * 130;
      const a = 180 * (1 - phase);
      p.noFill();
      p.stroke(140, 200, 255, a);
      p.strokeWeight(1.5);
      p.ellipse(0, 0, r * 2, r * 2);
    }

    const pulse = 0.9 + 0.1 * Math.sin(t * 4);
    p.noStroke();
    p.fill(120, 180, 255, 220);
    p.ellipse(0, 0, 52 * pulse);

    p.fill(255, 255, 255, 240);
    p.rectMode(p.CENTER);
    p.rect(0, -6, 12, 20, 6);

    p.noFill();
    p.stroke(255, 255, 255, 240);
    p.strokeWeight(2);
    p.arc(0, 4, 24, 24, 0, Math.PI);
    p.line(0, 16, 0, 22);
    p.line(-6, 22, 6, 22);
    p.pop();

    p.noStroke();
    p.fill(200, 220, 245);
    p.textAlign(p.CENTER, p.CENTER);
    p.textSize(10);
    p.textStyle(p.BOLD);
    p.text("LISTENING", 0, -110);

    p.fill(150, 168, 200);
    p.textSize(8.5);
    p.textStyle(p.NORMAL);
    p.text("Speak when you're ready", 0, 100);

    const nBars = 9;
    p.rectMode(p.CENTER);
    for (let i = 0; i < nBars; i++) {
      const x = (i - (nBars - 1) / 2) * 14;
      const h = 6 + 26 * (0.5 + 0.5 * Math.sin(t * 5 + i * 0.7));
      p.fill(140, 200, 255, 200);
      p.rect(x, 140, 3, h, 1.5);
    }
  }

  // ---------- p5 sketch ----------
  let resolveReady;
  const ready = new Promise((res) => { resolveReady = res; });

  const sketch = (p) => {
    p.setup = () => {
      const c = p.createCanvas(size, size);
      canvasEl = c.elt;
      if (!show) c.hide();
      p.pixelDensity(1);
      p.textFont("sans-serif");
      p.noStroke();

      try {
        p.loadFont(
          "tektur.ttf",
          (f) => { font = f; p.textFont(f); },
          () => { /* font missing — fall back to sans-serif */ },
        );
      } catch { /* ignore */ }

      lastInteraction = p.millis();
      syncRings();
      resolveReady();
    };

    p.draw = () => {
      const now = p.millis();
      const dt = Math.min(p.deltaTime, 50) / 16.667;

      const since = (now - lastInteraction) / 1000;
      const idleBoost = p.constrain(p.map(p.constrain(since, 0, 4), 0, 4, 1, 1.6), 1, 1.6);

      if (holding && reaction && !reaction.isHold && now - holdStart > 350) {
        reaction.isHold = true;
        reaction.t0 = now;
      }

      syncRings();
      for (const r of rings) r.rot += r.spinDir * r.spinBase * 0.01 * dt * idleBoost;
      currentMix = computeMix();

      // transparent corners; circle is opaque
      p.clear();

      const scale = (size / 2) / SCREEN_R;
      p.push();
      p.translate(size / 2, size / 2);
      p.scale(scale);

      const ctx = p.drawingContext;
      ctx.save();
      ctx.beginPath();
      ctx.arc(0, 0, SCREEN_R - 4, 0, TAU);
      ctx.clip();

      p.noStroke();
      p.fill(10, 12, 26);
      p.ellipse(0, 0, SCREEN_R * 2, SCREEN_R * 2);

      if (mode === "artwork") {
        renderArtwork(p, now, dt);
        drawCentreInvitation(p);
      } else {
        renderVoiceScreen(p, now);
      }

      ctx.restore();
      p.pop();
    };
  };

  instance = new p5(sketch);

  // ---------- public API ----------
  function _setProgress(v, notify) {
    progress = Math.max(0, Math.min(1, v));
    if (notify) onProgressChange?.(progress);
  }

  const api = {
    ready,
    get canvas() { return canvasEl; },
    get instance() { return instance; },
    get mode() { return mode; },

    setMode(m) {
      if (m === mode) return;
      mode = m;
      if (instance) lastInteraction = instance.millis();
    },
    toggleVoice() {
      api.setMode(mode === "artwork" ? "voice" : "artwork");
    },

    setDialAngle(a) { dialAngle = a; },
    setProgress(v) { _setProgress(v, false); },

    confirm() {
      if (mode !== "artwork" || !instance) return;
      holding = true;
      holdStart = instance.millis();
      reaction = { kind: "sweepOut", t0: holdStart, isHold: false };
      lastInteraction = holdStart;
      _setProgress(progress + 1 / MAX_DAYS, true);
    },

    releaseHold() {
      if (!holding) return;
      holding = false;
      if (reaction && instance) {
        reaction.isHold = false;
        reaction.t0 = instance.millis();
      }
    },

    undo() {
      reaction = null;
      _setProgress(progress - 1 / MAX_DAYS, true);
    },

    setProgressChangeHandler(fn) { onProgressChange = fn; },
  };

  return api;
}