import * as THREE from "three";

export function makeIconTexture(
  draw,
  color = "#ffffff",
  px = 256,
  anisotropy = 8,
) {
  const c = document.createElement("canvas");
  c.width = c.height = px;
  const ctx = c.getContext("2d");
  ctx.clearRect(0, 0, px, px);
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = px * 0.09;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  draw(ctx, px);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = anisotropy;
  return tex;
}

export const drawTick = (ctx, s) => {
  ctx.beginPath();
  ctx.moveTo(s * 0.2, s * 0.55);
  ctx.lineTo(s * 0.42, s * 0.76);
  ctx.lineTo(s * 0.8, s * 0.28);
  ctx.stroke();
};

export const drawUndo = (ctx, s) => {
  // curved body
  ctx.beginPath();
  ctx.arc(s * 0.5, s * 0.58, s * 0.26, Math.PI * 1.1, Math.PI * 2.1);
  ctx.stroke();
  // arrow head at the left end
  const x = s * 0.5 + Math.cos(Math.PI * 1.1) * s * 0.26;
  const y = s * 0.58 + Math.sin(Math.PI * 1.1) * s * 0.26;
  ctx.beginPath();
  ctx.moveTo(x - s * 0.02, y - s * 0.2);
  ctx.lineTo(x, y);
  ctx.lineTo(x + s * 0.2, y + s * 0.02);
  ctx.stroke();
};

export const drawMic = (ctx, s) => {
  // capsule
  const w = s * 0.22,
    h = s * 0.38,
    x = s * 0.5 - w / 2,
    y = s * 0.14;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, w / 2);
  ctx.fill();
  // cradle
  ctx.beginPath();
  ctx.arc(s * 0.5, s * 0.46, s * 0.19, 0, Math.PI);
  ctx.stroke();
  // stem + base
  ctx.beginPath();
  ctx.moveTo(s * 0.5, s * 0.65);
  ctx.lineTo(s * 0.5, s * 0.82);
  ctx.moveTo(s * 0.36, s * 0.82);
  ctx.lineTo(s * 0.64, s * 0.82);
  ctx.stroke();
};

// Puts an icon on the outward-facing top of a button.
// Uses the same "thinnest axis = depth, outward = away from model center" idea
// as computeInwardDirection.
const _raycaster = new THREE.Raycaster();

function basisFromNormal(normal, upHint) {
  const up =
    upHint?.clone() ??
    (Math.abs(normal.y) > 0.7
      ? new THREE.Vector3(0, 0, -1)
      : new THREE.Vector3(0, 1, 0));
  const xAxis = new THREE.Vector3().crossVectors(up, normal).normalize();
  const yAxis = new THREE.Vector3().crossVectors(normal, xAxis).normalize();
  return { xAxis, yAxis };
}

function castDown(btn, point, normal, L) {
  _raycaster.set(
    point.clone().addScaledVector(normal, L),
    normal.clone().negate(),
  );
  const h = _raycaster.intersectObject(btn, true)[0];
  if (!h || !h.face) return null;
  const n = h.face.normal
    .clone()
    .transformDirection(h.object.matrixWorld)
    .normalize();
  if (n.dot(normal) < 0) n.negate();
  return { point: h.point, normal: n };
}

export function addIcon(
  btn,
  tex,
  modelCenter,
  {
    scale = 0.55,
    spin = 0,
    upHint = null,
    outward = null,
    offset = [0, 0],
  } = {},
) {
  if (!btn) return;
  btn.updateWorldMatrix(true, true);

  const box = new THREE.Box3().setFromObject(btn);
  const size = box.getSize(new THREE.Vector3());
  const c = box.getCenter(new THREE.Vector3());
  const L = size.length();
  const dims = [size.x, size.y, size.z].sort((a, b) => a - b);
  const faceSize = dims[1] * scale;

  // Rough outward direction
  let dir = outward ? outward.clone().normalize() : null;
  if (!dir) {
    let axis = "x";
    if (size.y < size[axis]) axis = "y";
    if (size.z < size[axis]) axis = "z";
    dir = new THREE.Vector3();
    dir[axis] = Math.sign(c[axis] - modelCenter[axis]) || 1;
  }

  // Pass 1: rough surface hit at the button center
  const first = castDown(btn, c, dir, L);
  if (!first) {
    console.warn(`${btn.name}: icon raycast missed, try passing { outward }`);
    return;
  }
  const b1 = basisFromNormal(first.normal, upHint);

  // Pass 2: move to the offset target, then sample the surface under the
  // icon's footprint (center + 4 points) and average points and normals.
  const target = first.point
    .clone()
    .addScaledVector(b1.xAxis, offset[0] * dims[1])
    .addScaledVector(b1.yAxis, offset[1] * dims[1]);

  const r = faceSize * 0.4;
  const samples = [
    [0, 0],
    [r, 0],
    [-r, 0],
    [0, r],
    [0, -r],
  ];
  const pos = new THREE.Vector3();
  const nrm = new THREE.Vector3();
  let count = 0;

  for (const [sx, sy] of samples) {
    const p = target
      .clone()
      .addScaledVector(b1.xAxis, sx)
      .addScaledVector(b1.yAxis, sy);
    const h = castDown(btn, p, first.normal, L);
    if (!h) continue;
    pos.add(h.point);
    nrm.add(h.normal);
    count++;
  }
  if (!count) return;
  pos.divideScalar(count);
  nrm.normalize();

  // Final orientation from the averaged normal (spin baked into the axes,
  // so the vertex projection below matches the final orientation)
  const basis = basisFromNormal(nrm, upHint);
  const spinRad = THREE.MathUtils.degToRad(spin);
  const xAxis = basis.xAxis.applyAxisAngle(nrm, spinRad);
  const yAxis = basis.yAxis.applyAxisAngle(nrm, spinRad);
  const m = new THREE.Matrix4().makeBasis(xAxis, yAxis, nrm);

  // Subdivided plane, so it can bend with the dome
  const SEG = 24;
  const geo = new THREE.PlaneGeometry(faceSize, faceSize, SEG, SEG);
  const posAttr = geo.attributes.position;
  const lift = L * 0.002; // small gap above the surface
  const world = new THREE.Vector3();

  for (let i = 0; i < posAttr.count; i++) {
    const vx = posAttr.getX(i);
    const vy = posAttr.getY(i);

    // where this vertex would be on the flat plane (world space)
    world.copy(pos).addScaledVector(xAxis, vx).addScaledVector(yAxis, vy);

    // cast onto the button surface along -normal
    _raycaster.set(world.clone().addScaledVector(nrm, L), nrm.clone().negate());
    const h = _raycaster.intersectObject(btn, true)[0];

    // height of the surface above the flat plane at this vertex
    const z = h ? h.point.clone().sub(pos).dot(nrm) : 0;
    posAttr.setZ(i, z + lift);
  }
  posAttr.needsUpdate = true;

  const mesh = new THREE.Mesh(
    geo,
    new THREE.MeshBasicMaterial({
      map: tex,
      transparent: true,
      depthWrite: false,
      toneMapped: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    }),
  );

  mesh.quaternion.setFromRotationMatrix(m);
  mesh.position.copy(pos);

  mesh.raycast = () => {};
  mesh.updateMatrixWorld(true);
  btn.attach(mesh);
}
