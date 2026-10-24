// <reference types="p5/global" />

// ============================================================
//  RING SCREEN — the digital screen only (p5).
//  The dial, buttons and phase slider live in main.js; this file draws
//  the artwork / voice screen onto a hidden canvas that main.js uses as a
//  texture on "Centre_Face_Fixed".
//
//  Exports used by main.js:
//    p5Ready               promise, resolves once the canvas exists
//    p5Canvas              the p5 canvas (main.js reads p5Canvas.elt)
//    redrawP5()            draw ONE complete frame (call it every frame)
//    updateLastInteraction()  user did something (speeds up the rings)
//    onConfirmEmotion()    forward button pressed
//    onUndoEmotion()       backward button pressed
//    setLastAngle(a)       dial.rotation.y, whenever the dial turns
//    switchScreenMode()    ai_assistant_button: artwork <-> voice
//    setDemoFill(on)       DEMO FILL checkbox (see checkbox.js)
// ============================================================

import p5 from "p5";
import { PHASES, phaseIndexAt, phaseProgress } from "./phases.js";
import {
  playButtonHold,
  playButtonPress,
  playConfirmSound,
  playUndo,
} from "./audio.js";
import { renderVoiceScreen } from "./voice-screen.js";
import { CANVAS_SIZE, SCREEN_R, TAU_, HALF_PI_ } from "../helpers/constants.js";

const MAX_DAYS = 40;
const DEFAULT_BASE_COLOR = [200, 205, 220];
const BG = [7, 8, 12];

// Show the p5 canvas in the top-left corner (handy to tell a drawing problem
// from a texture-mapping problem)
const DEBUG_SHOW_CANVAS = false;
// Log dial.rotation.y as you turn the dial (to find DIAL_REST_ANGLE)
const DEBUG_LOG_DIAL = false;
// Draw a small swatch at the top of the screen showing the colour the code
// thinks is under the notch (compare it with the dial)
const DEBUG_SHOW_SWATCH = false;

// ---------- Dial -> emotion wheel calibration ----------
// Wheel angles run clockwise from the notch, FEAR = 0.
// Turn the dial until FEAR (red) sits under the notch, read dial.rotation.y
// (DEBUG_LOG_DIAL) and paste it here.
const DIAL_REST_ANGLE = 5.692;
// Flip to -1 if the colours run backwards when you spin the dial.
const DIAL_DIRECTION = 1;

// ---------- Emotions (angle = position on the wheel, clockwise from top) ----------
const EMOTIONS = [
  { key: "fear", angle: (0 / 5) * TAU_ },
  { key: "hope", angle: (1 / 5) * TAU_ },
  { key: "peace", angle: (2 / 5) * TAU_ },
  { key: "lonely", angle: (3 / 5) * TAU_ },
  { key: "sad", angle: (4 / 5) * TAU_ },
];

// Colours sampled from the dial image, every 18°
const WHEEL_STOPS = [
  { angle: (0 / 20) * TAU_, col: [227, 59, 40] }, //   0° fear
  { angle: (1 / 20) * TAU_, col: [228, 142, 42] }, //  18°
  { angle: (2 / 20) * TAU_, col: [228, 187, 44] }, //  36°
  { angle: (3 / 20) * TAU_, col: [228, 221, 44] }, //  54°
  { angle: (4 / 20) * TAU_, col: [204, 228, 45] }, //  72° hope
  { angle: (5 / 20) * TAU_, col: [165, 228, 42] }, //  90°
  { angle: (6 / 20) * TAU_, col: [108, 227, 40] }, // 108°
  { angle: (7 / 20) * TAU_, col: [37, 227, 95] }, // 126°
  { angle: (8 / 20) * TAU_, col: [34, 227, 157] }, // 144° peace
  { angle: (9 / 20) * TAU_, col: [33, 227, 198] }, // 162°
  { angle: (10 / 20) * TAU_, col: [30, 223, 226] }, // 180°
  { angle: (11 / 20) * TAU_, col: [31, 190, 226] }, // 198°
  { angle: (12 / 20) * TAU_, col: [30, 147, 226] }, // 216° lonely
  { angle: (13 / 20) * TAU_, col: [29, 72, 226] }, // 234°
  { angle: (14 / 20) * TAU_, col: [29, 72, 226] }, // 252°
  { angle: (15 / 20) * TAU_, col: [119, 31, 226] }, // 270°
  { angle: (16 / 20) * TAU_, col: [172, 30, 226] }, // 288° sad
  { angle: (17 / 20) * TAU_, col: [209, 32, 226] }, // 306°
  { angle: (18 / 20) * TAU_, col: [226, 33, 213] }, // 324°
  { angle: (19 / 20) * TAU_, col: [227, 37, 129] }, // 342°
];

// ---------- State ----------
let customFont;
let CX = 0;
let CY = 0;
let ready = false;
let lastFrame = 0;

/** @type {WavyRing[]} */
let rings = [];
let dialAngle = 0; // dial.rotation.y
let currentMix = {
  col: WHEEL_STOPS[0].col,
  wheelAngle: 0,
  emotion: EMOTIONS[0],
};

let reaction = null; // { kind, t0, isHold }
let holding = false;
let holdStart = 0;

let screenMode = "artwork"; // "artwork" | "voice"
let demoFill = false; // preview mode: fill every ring with demo colours
let lastInteraction = 0;

// ============================================================
//  PUBLIC API (used by main.js)
// ============================================================
/** @type {(c: HTMLCanvasElement) => void} */
let resolveReady = () => {};
/** @type {Promise<HTMLCanvasElement>} */
export const p5Ready = new Promise((res) => {
  resolveReady = res;
});

/** The p5 canvas; main.js reads p5Canvas.elt once it exists */
export let p5Canvas = null;

export function redrawP5() {
  if (ready) drawFrame();
}

export function updateLastInteraction() {
  lastInteraction = performance.now();
}

export function setLastAngle(a) {
  dialAngle = a;
  if (DEBUG_LOG_DIAL) {
    console.log(
      "dial.rotation.y =",
      a.toFixed(3),
      "-> segment",
      computeMix().segIndex,
    );
  }
}

export function switchScreenMode() {
  screenMode = screenMode === "artwork" ? "voice" : "artwork";
  holding = false;
  updateLastInteraction();
}

// Preview the finished artwork: every ring gets demo colours (the user's own win)
export function setDemoFill(on) {
  demoFill = !!on;
}

export function onConfirmEmotion() {
  playButtonPress();
  if (screenMode !== "artwork") return;
  const now = performance.now();
  lastInteraction = now;
  holding = true;
  holdStart = now;
  confirmEmotion(now);
}

// Removes the last colour the user added to the outermost ring.
// Once the ring has none left it falls back to the default grey.
export function onUndoEmotion() {
  const ring = rings[rings.length - 1]; // outermost ring
  const undone =
    screenMode === "artwork" && ring ? ring.removeLastColorStop() : false;
  if (undone) playUndo();
  else playButtonPress(); // nothing to undo: just the normal press sound
}

// main.js has no "button released" hook, so listen for it here
function releaseConfirm() {
  if (!holding) return;
  holding = false;
  if (reaction) {
    reaction.isHold = false;
    reaction.t0 = performance.now();
  }
}
window.addEventListener("pointerup", releaseConfirm);
window.addEventListener("pointercancel", releaseConfirm);

// ============================================================
//  COLOUR HELPERS
// ============================================================
function mixCol(a, b, t) {
  return [
    Math.round(a[0] + (b[0] - a[0]) * t),
    Math.round(a[1] + (b[1] - a[1]) * t),
    Math.round(a[2] + (b[2] - a[2]) * t),
  ];
}

function angularDist(a, b) {
  let d = (((a - b) % TAU_) + TAU_) % TAU_;
  if (d > Math.PI) d = TAU_ - d;
  return d;
}

// Blend between the two stops either side of `angle`
function colorAt(stops, angle, baseColor = DEFAULT_BASE_COLOR) {
  if (stops.length === 0) return baseColor;
  if (stops.length === 1) return stops[0].col;

  const a = ((angle % TAU_) + TAU_) % TAU_;
  let prev = null,
    next = null;
  for (let i = 0; i < stops.length; i++) {
    if (stops[i].angle > a) {
      next = stops[i];
      prev = stops[(i - 1 + stops.length) % stops.length];
      break;
    }
  }
  if (!next) {
    next = stops[0];
    prev = stops[stops.length - 1];
  }

  let aPrev = prev.angle,
    aNext = next.angle,
    aTgt = a;
  if (aNext <= aPrev) {
    aNext += TAU_;
    if (aTgt < aPrev) aTgt += TAU_;
  }
  const t = Math.min(1, Math.max(0, (aTgt - aPrev) / (aNext - aPrev)));
  return mixCol(prev.col, next.col, t);
}

// ============================================================
//  DEMO FILL — fake "one colour per day" data
// ============================================================
// Small seeded random generator (mulberry32), so the demo artwork is
// identical every time instead of changing on each toggle / refresh.
function seededRand(seed) {
  let s = Math.imul(seed + 1, 0x9e3779b1) >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// 1-3 colours per ring, picked from the dial wheel
function makeDemoStops(day) {
  const rand = seededRand(day);
  const count = 1 + Math.floor(rand() * 3);
  // golden-ratio spread: neighbouring rings land on clearly different hues
  const first = ((day * 0.61803398875) % 1) * TAU_;

  const out = [];
  for (let k = 0; k < count; k++) {
    const angle = k === 0 ? first : rand() * TAU_;
    out.push({ angle, col: colorAt(WHEEL_STOPS, angle) });
  }
  out.sort((p, q) => p.angle - q.angle);
  return out;
}

// ============================================================
//  WAVY RING (one per day)
// ============================================================
class WavyRing {
  constructor(day, total, phaseIdx) {
    this.day = day;
    this.total = total;
    this.phaseIdx = phaseIdx;
    this.baseR = (day + 1) / total;

    const s = day * 0.71 + 1.3;
    this.lobes = Math.floor(map(noise(s), 0, 1, 3, 6));
    this.lobes2 = Math.floor(map(noise(s + 5), 0, 1, 2, 4));
    this.seed = noise(s + 11) * 100;
    this.rot = noise(s + 17) * TAU_;
    this.spinDir = noise(s + 23) > 0.5 ? 1 : -1;
    this.spinBase = map(noise(s + 29), 0, 1, 0.04, 0.16);
    this.amp = map(noise(s + 37), 0, 1, 6, 12); // 2.5, 5.5 -> 6, 12 for more variation in wobble size when idle

    this.revealT = 0;
    this.targetReveal = 0;

    /** Colours the user actually added @type {{angle:number, col:number[]}[]} */
    this.colorStops = [];
    this.baseColor = DEFAULT_BASE_COLOR;

    /** Undo history; prevCol === null means the stop was newly created
     * @type {{stop: {angle:number, col:number[]}, prevCol: number[] | null}[]} */
    this.history = [];

    // Demo fill (only shown while the DEMO FILL checkbox is on)
    /** @type {{angle:number, col:number[]}[]} */
    this.demoStops = makeDemoStops(day);
    this._ver = 0; // bumped whenever the user's stops change
    this._mergedVer = -1;
    /** @type {{angle:number, col:number[]}[]} */
    this._merged = [];
  }

  // The stops actually used for drawing. In demo mode the user's own colours
  // win, and the demo colours fill in everywhere else.
  get stops() {
    if (!demoFill) return this.colorStops;
    if (this._mergedVer !== this._ver) {
      const merged = this.colorStops.slice();
      for (const d of this.demoStops) {
        if (
          !this.colorStops.some((s) => angularDist(s.angle, d.angle) < 0.08)
        ) {
          merged.push(d);
        }
      }
      merged.sort((p, q) => p.angle - q.angle);
      this._merged = merged;
      this._mergedVer = this._ver;
    }
    return this._merged;
  }

  addColorStop(angle, col) {
    const a = ((angle % TAU_) + TAU_) % TAU_;
    this._ver++;
    for (const s of this.colorStops) {
      if (angularDist(a, s.angle) < 0.08) {
        this.history.push({ stop: s, prevCol: s.col });
        s.col = col.slice();
        return;
      }
    }
    const stop = { angle: a, col: col.slice() };
    this.history.push({ stop, prevCol: null });
    this.colorStops.push(stop);
    this.colorStops.sort((p, q) => p.angle - q.angle);
  }

  // Returns true if something was undone
  removeLastColorStop() {
    const h = this.history.pop();
    if (!h) return false;
    this._ver++;
    if (h.prevCol) {
      h.stop.col = h.prevCol; // it had overwritten an older colour: restore it
    } else {
      this.colorStops.splice(this.colorStops.indexOf(h.stop), 1);
    }
    return true;
  }

  colorAt(angle) {
    return colorAt(this.stops, angle, this.baseColor);
  }
}

// ============================================================
//  p5 LIFECYCLE
// ============================================================
async function setup() {
  pixelDensity(1); // 2 for sharper texture on the 3D screen
  p5Canvas = createCanvas(CANVAS_SIZE, CANVAS_SIZE);
  // some p5 versions don't put .elt on the returned object
  if (!p5Canvas.elt) p5Canvas.elt = drawingContext.canvas;
  noLoop(); // frames are driven by redrawP5() from main.js's render loop

  // The canvas is only a texture source; keep it out of the page
  const cvs = drawingContext.canvas;
  if (DEBUG_SHOW_CANVAS) {
    Object.assign(cvs.style, {
      position: "fixed",
      top: "8px",
      left: "8px",
      width: "240px",
      height: "240px",
      zIndex: "50",
      pointerEvents: "none",
      borderRadius: "50%",
    });
  } else {
    cvs.style.display = "none";
  }

  try {
    customFont = await loadFont("tektur.ttf");
    textFont(customFont);
  } catch (err) {
    console.warn("tektur.ttf failed to load, using the default font", err);
  }

  CX = width / 2;
  CY = height / 2;
  lastInteraction = lastFrame = performance.now();

  ready = true;
  resolveReady(p5Canvas.elt);
}

// Unused (noLoop), but p5 expects a draw function to exist
function draw() {}

// p5 global mode: ES modules don't create globals, so expose setup/draw on
// window and then start p5.
Object.assign(window, { setup, draw });
new p5();

// ============================================================
//  FRAME
// ============================================================
function drawFrame() {
  resetMatrix();
  background(BG[0], BG[1], BG[2]);

  const now = performance.now();
  // p5's deltaTime isn't updated in noLoop mode, so measure it ourselves
  const dt = Math.min(now - lastFrame, 50) / 16.667;
  lastFrame = now;

  const since = (now - lastInteraction) / 1000;
  const idleBoost = map(constrain(since, 0, 4), 0, 4, 1, 1.6);

  // promote short -> long press
  if (holding && reaction && !reaction.isHold && now - holdStart > 350) {
    reaction.isHold = true;
    reaction.t0 = now;
    playButtonHold();
  }

  syncRings();

  for (const r of rings) {
    r.rot += r.spinDir * r.spinBase * 0.01 * dt * idleBoost;
  }

  currentMix = computeMix();

  drawScreen(now, dt);
}

// ============================================================
//  RINGS
// ============================================================
function syncRings() {
  const want = Math.round(phaseProgress * MAX_DAYS);
  while (rings.length < want) {
    const idx = rings.length;
    const phaseIdx = phaseIndexAt((idx + 0.5) / MAX_DAYS);
    const r = new WavyRing(idx, MAX_DAYS, phaseIdx);
    r.targetReveal = 1;
    rings.push(r);
  }
  while (rings.length > want) rings.pop();
}

// ============================================================
//  SELECTOR SAMPLING — which part of the wheel is under the notch
// ============================================================
function computeMix() {
  const wheelAngle =
    (((DIAL_DIRECTION * (dialAngle - DIAL_REST_ANGLE)) % TAU_) + TAU_) % TAU_;

  let emotion = EMOTIONS[0];
  let best = Infinity;
  for (const e of EMOTIONS) {
    const d = angularDist(wheelAngle, e.angle);
    if (d < best) {
      best = d;
      emotion = e;
    }
  }

  // The dial's colours are 20 flat segments, so snap to the segment under the
  // notch instead of blending between neighbours
  const segIndex =
    Math.round(wheelAngle / (TAU_ / WHEEL_STOPS.length)) % WHEEL_STOPS.length;
  const seg = WHEEL_STOPS[segIndex];

  return { col: seg.col, wheelAngle: seg.angle, segIndex, emotion };
}

// ============================================================
//  CONFIRM
// ============================================================
function confirmEmotion(now) {
  if (rings.length === 0) return;

  const mix = computeMix();
  currentMix = mix;

  const ring = rings[rings.length - 1];
  ring.addColorStop(mix.wheelAngle, mix.col);

  const kinds = ["sweepOut", "sweepIn", "rotate"];
  const kind = kinds[Math.floor(Math.random() * kinds.length)];
  reaction = { kind, t0: now, isHold: false };

  // Harp arpeggio, pitch keyed to the emotion under the notch
  playConfirmSound(kind, mix.emotion.key);
}

// ============================================================
//  SCREEN
// ============================================================
function drawScreen(now, dt) {
  push();
  translate(CX, CY);

  noStroke();
  fill(10, 12, 26);
  ellipse(0, 0, SCREEN_R * 2, SCREEN_R * 2);

  drawingContext.save();
  drawingContext.beginPath();
  drawingContext.arc(0, 0, SCREEN_R - 6, 0, TAU_);
  drawingContext.clip();

  if (screenMode === "artwork") {
    renderArtwork(now, dt);
    drawCentreInvitation(now);
  } else {
    renderVoiceScreen(now);
  }

  drawingContext.restore();

  noFill();
  stroke(0, 0, 0, 120);
  strokeWeight(12);
  ellipse(0, 0, (SCREEN_R - 2) * 2, (SCREEN_R - 2) * 2);

  if (DEBUG_SHOW_SWATCH) {
    stroke(255);
    strokeWeight(2);
    fill(currentMix.col[0], currentMix.col[1], currentMix.col[2]);
    ellipse(0, -SCREEN_R + 28, 26, 26);
  }
  pop();
}

function drawCentreInvitation(now) {
  if (rings.length > 0) return;
  const t = now / 1000;
  const pulse = 0.6 + 0.4 * Math.sin(t * 1.6);
  noStroke();
  fill(110, 120, 160, 90 * pulse);
  ellipse(0, 0, 12 + 8 * pulse, 12 + 8 * pulse);
}

// ------------------------------------------------------------
//  Artwork
// ------------------------------------------------------------
function renderArtwork(now, dt) {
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
    const amp = ring.amp * (1 + react * 1.4);

    const N = 100; // every ring is drawn as 100 separate lines.
    const pts = [];
    for (let i = 0; i <= N; i++) {
      const a = (i / N) * TAU_;
      const wob =
        amp * Math.sin(ring.lobes * a + ring.rot + ring.seed) +
        amp * 0.5 * Math.sin(ring.lobes2 * a - ring.rot * 1.3 + ring.seed * 2);
      const r = baseR + wob;
      pts.push({ x: r * Math.cos(a), y: r * Math.sin(a), a });
    }

    const arc = [0];
    for (let i = 1; i <= N; i++) {
      arc.push(
        arc[i - 1] +
          Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y),
      );
    }

    const dash = phase.dash && phase.dash.length ? phase.dash : null;
    const cycle = dash ? dash.reduce((s, v) => s + v, 0) : 0;

    strokeCap(ROUND);
    strokeWeight(1.4 + react * 1.8);

    for (let i = 0; i < N; i++) {
      if (dash) {
        const pos = arc[i] % cycle;
        let acc = 0,
          on = true;
        for (let k = 0; k < dash.length; k++) {
          acc += dash[k];
          if (pos < acc) {
            on = k % 2 === 0;
            break;
          }
        }
        if (!on) continue;
      }
      const midA = (pts[i].a + pts[i + 1].a) / 2;
      // ring angles start at 3 o'clock; wheel angles start at the top
      let col = ring.colorAt(midA + HALF_PI_);
      if (react > 0.02) col = mixCol(col, currentMix.col, react * 0.45);
      stroke(col[0], col[1], col[2], alpha);
      line(pts[i].x, pts[i].y, pts[i + 1].x, pts[i + 1].y);
    }
  }
}

// ============================================================
//  REACTION
// ============================================================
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
