// screen.js
import p5 from "p5";

export let p5Canvas;
let p5Instance;

export const p5Ready = new Promise((resolve) => {
  p5Instance = new p5((p) => {
    p.setup = () => {
      p5Canvas = p.createCanvas(550, 550);
      p5Canvas.hide(); // hide the DOM element
      p.noLoop(); // ← key, see Problem 2
      resolve(p5Canvas);
    };

    p.draw = () => {
      drawStar(p);
    };
  });
});

export function redrawP5() {
  if (p5Instance) p5Instance.redraw();
}
function drawStar(p) {
  p.background(5, 8, 20);
//   p.noFill();
//   p.stroke(255, 0, 0);
//   p.strokeWeight(4);
//   p.circle(p.width / 2, p.height / 2, Math.min(p.width, p.height)); // radius R

  const R = Math.min(p.width, p.height) / 2; // = 275 for 550×550

  p.push();
  p.translate(p.width / 2, p.height / 2);
  p.rotate(p.frameCount * 0.008);

  const outer = R; // star tips touch the mesh rim
  // const outer = R / 1.05;   // OR: glow ring touches the rim (see below)
  const inner = outer * 0.42;

  p.noStroke();
  p.fill(255, 230, 130);
  p.beginShape();
  for (let i = 0; i < 10; i++) {
    const r = i % 2 === 0 ? outer : inner;
    const a = (Math.PI / 5) * i - Math.PI / 2;
    p.vertex(Math.cos(a) * r, Math.sin(a) * r);
  }
  p.endShape(p.CLOSE);

  // glow: radius = outer * 1.05
  p.noFill();
  p.stroke(255, 200, 80, 120);
  p.strokeWeight(6);
  p.circle(0, 0, outer * 2.1);

  p.pop();
}
