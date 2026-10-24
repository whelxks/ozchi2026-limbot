import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import {
  addIcon,
  makeIconTexture,
  drawTick,
  drawUndo,
  drawMic,
} from "./helpers/add-icon.js";
import { createPhaseSlider } from "./components/phases.js";
import {
  playRingClick,
  playVoiceToggle,
  onVolumeUp,
  onVolumeDown,
} from "./components/audio.js";
import {
  p5Ready,
  redrawP5,
  p5Canvas,
  updateLastInteraction,
  onConfirmEmotion,
  setLastAngle,
  switchScreenMode,
  onUndoEmotion,
  setDemoFill,
} from "./components/ring-screen.js";
import { createCheckbox } from "./components/checkbox.js";
import { TAU_ } from "./helpers/constants.js";

// audio for dials
const RING_CLICK_STEP = TAU_ / 20;
let ringClickAccum = 0;
let lastPointerAngle = 0;

// --- Setup ---
const scene = new THREE.Scene();
scene.background = new THREE.Color(0xf0f0f0);

const threeCamera = new THREE.PerspectiveCamera(
  45,
  window.innerWidth / window.innerHeight,
  0.1,
  1000,
);

const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
document.body.appendChild(renderer.domElement);

scene.add(new THREE.AmbientLight(0xffffff, 0.8));
const dirLight = new THREE.DirectionalLight(0xffffff, 2);
dirLight.position.set(3, 5, 4);
scene.add(dirLight);

const controls = new OrbitControls(threeCamera, renderer.domElement);
controls.enableDamping = true;

const timer = new THREE.Timer();

// --- Model objects (assigned once the GLB has loaded) ---
let dial = null;

let plus_vol_button = null;
let minus_vol_button = null;

let forward_button = null;
let backward_button = null;
let ai_assistant_button = null;

let screen = null;
let p5Texture = null;

// --- Button press state ---
const pressables = [];
let pressDepth = 0.005;
let activeButton = null;

const _n = new THREE.Vector3();
const _p = new THREE.Vector3();

const find = (root, name) => {
  const o = root.getObjectByName(name);
  if (!o) console.warn(`${name} not found`);
  return o;
};

// fixedDirection = true for vol buttons because volumne buttons have sides & can be pressed, without fixedDirection, clicking the side would move the button to the sides of the surface
const setPress = (obj, fn, { fixedDirection = false, modelCenter } = {}) => {
  if (!obj) return;
  obj.userData.onPress = fn;
  obj.userData.restPos = obj.position.clone();
  obj.userData.targetPos = obj.position.clone();

  if (fixedDirection) {
    obj.userData.worldInward = computeInwardDirection(obj, modelCenter);
    // console.log(
    //   obj.name,
    //   "press direction (world):",
    //   obj.userData.worldInward.toArray(),
    // );
  }

  pressables.push(obj);
};

// Finds the press direction automatically: the button's thinnest axis is its
// depth, and "outward" is the side facing away from the middle of the model.
function computeInwardDirection(obj, modelCenter) {
  const threeBox = new THREE.Box3().setFromObject(obj);
  const size = threeBox.getSize(new THREE.Vector3());
  const c = threeBox.getCenter(new THREE.Vector3());

  let axis = "x";
  if (size.y < size[axis]) axis = "y";
  if (size.z < size[axis]) axis = "z";

  const outward = new THREE.Vector3();
  outward[axis] = Math.sign(c[axis] - modelCenter[axis]) || 1;
  return outward.negate(); // inward
}

// --- Load model ---
new GLTFLoader().load("/device.glb", (gltf) => {
  const root = gltf.scene;

  [
    "ANIM_Backdrop",
    "Top_Render_White_Background_Plane",
    "Side_Render_White_Background",
  ].forEach((name) => {
    const o = root.getObjectByName(name);
    if (o) o.parent.remove(o);
  });

  scene.add(root);
  root.updateMatrixWorld(true);

  dial = find(root, "EMOTION_DIAL_MASTER");
  setLastAngle(dial.rotation.y);

  plus_vol_button = find(root, "Volume_Plus_Raised_Horizontal");
  minus_vol_button = find(root, "Volume_Minus_Raised");
  backward_button = find(root, "Bottom_Button_Left_Small_Oval");
  forward_button = find(root, "Bottom_Button_Right_Small_Oval");
  ai_assistant_button = find(root, "Bottom_Button_Centre_Large_Oval");

  // find elements in device.glb
  //   gltf.scene.traverse((o) => {
  //     console.log(o.name);
  //   });

  screen = find(root, "Centre_Face_Fixed");

  /* Instead of trying to force a clean 2D image onto the model's messy, triangulated screen mesh, we will create a brand-new, perfectly flat Circle mesh and place it exactly over Centre_Face_Fixed*/

  p5Ready.then((canvas) => {
    if (!screen) return;

    // ---------- 1. Remap UVs ----------
    const geometry = screen.geometry;
    geometry.computeBoundingBox();
    const bbox = geometry.boundingBox;
    const size = new THREE.Vector3();
    bbox.getSize(size);

    let uAxis = "x",
      vAxis = "y";
    const minSize = Math.min(size.x, size.y, size.z);
    if (size.x === minSize) {
      uAxis = "z";
      vAxis = "y";
    } else if (size.y === minSize) {
      uAxis = "x";
      vAxis = "z";
    }

    const pos = geometry.attributes.position;
    const uvs = new Float32Array(pos.count * 2);

    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i),
        y = pos.getY(i),
        z = pos.getZ(i);
      const u = uAxis === "x" ? x : uAxis === "y" ? y : z;
      const v = vAxis === "x" ? x : vAxis === "y" ? y : z;
      uvs[i * 2] = (u - bbox.min[uAxis]) / size[uAxis];
      uvs[i * 2 + 1] = 1.0 - (v - bbox.min[vAxis]) / size[vAxis];
    }
    geometry.setAttribute("uv", new THREE.BufferAttribute(uvs, 2));

    // ---------- 2. Physically separate the screen from the dial ----------
    // polygonOffset is a render-time hack. The real fix is to actually move
    // the screen mesh a hair outward along its own face normal so it can
    // never be coplanar with the dial beneath it.
    const depthAxis = ["x", "y", "z"].find((a) => a !== uAxis && a !== vAxis);

    // Topmost model root (walk past the scene node)
    let top = screen;
    while (top.parent && top.parent.type !== "Scene") top = top.parent;

    const modelBox = new THREE.Box3().setFromObject(top);
    const modelCenterWorld = modelBox.getCenter(new THREE.Vector3());
    const screenCenterWorld = new THREE.Box3()
      .setFromObject(screen)
      .getCenter(new THREE.Vector3());

    // Screen's local depth-axis direction, in world space
    screen.updateWorldMatrix(true, false);
    const localAxisWorld = new THREE.Vector3();
    localAxisWorld[depthAxis] = 1;
    localAxisWorld.transformDirection(screen.matrixWorld);

    // Outward = same side as (screen center - model center)
    const outward =
      Math.sign(
        localAxisWorld.dot(screenCenterWorld.clone().sub(modelCenterWorld)),
      ) || 1;

    // Nudge: 0.2% of model extent. Bump to 0.005 if flicker persists.
    const nudge = modelBox.getSize(new THREE.Vector3()).length() * 0.002;
    const worldDelta = localAxisWorld.multiplyScalar(outward * nudge);
    const targetWorldPos = screen
      .getWorldPosition(new THREE.Vector3())
      .add(worldDelta);
    screen.parent.worldToLocal(targetWorldPos);
    screen.position.copy(targetWorldPos);

    // console.log(
    //   `[screen] nudged ${nudge.toFixed(4)} along local ${depthAxis}×${outward}`,
    // );

    // ---------- 3. Apply the p5 texture ----------
    function attachP5Texture() {
      if (!p5Canvas || !p5Canvas.elt) {
        setTimeout(attachP5Texture, 30);
        return;
      }

      p5Texture = new THREE.CanvasTexture(p5Canvas.elt);
      p5Texture.wrapS = p5Texture.wrapT = THREE.ClampToEdgeWrapping;
      p5Texture.colorSpace = THREE.SRGBColorSpace;
      p5Texture.generateMipmaps = false;
      p5Texture.minFilter = THREE.LinearFilter; // THREE.LinearMipmapLinearFilter;
      p5Texture.magFilter = THREE.LinearFilter;
      p5Texture.anisotropy = renderer.capabilities.getMaxAnisotropy();

      screen.material = new THREE.MeshBasicMaterial({
        map: p5Texture,
        transparent: false,
        toneMapped: false,
        side: THREE.DoubleSide,
        polygonOffset: true,
        polygonOffsetFactor: -1, // safety net only; the mesh nudge does the real work
        polygonOffsetUnits: -1,
      });
    }
    attachP5Texture();
  });

  // Frame the camera on the model
  const cameraOnModelBox = new THREE.Box3().setFromObject(root);
  const center = cameraOnModelBox.getCenter(new THREE.Vector3());
  const size = cameraOnModelBox.getSize(new THREE.Vector3());
  const threeDist = size.length() * 1.2;

  // Scale the press depth to the model's size
  pressDepth = size.length() * 0.004;

  threeCamera.position.set(
    center.x,
    center.y + threeDist * 0.4,
    center.z + threeDist,
  );
  controls.target.copy(center);
  controls.update();

  // Button handlers (must be set after the model has loaded)
  // Volume buttons: fixed press direction, so side clicks press the same way as top clicks
  setPress(
    plus_vol_button,
    () => {
      // console.log("Volume +");
      onVolumeUp();
    },
    {
      fixedDirection: true,
      modelCenter: center,
    },
  );
  setPress(
    minus_vol_button,
    () => {
      // console.log("Volume -");
      onVolumeDown();
    },
    {
      fixedDirection: true,
      modelCenter: center,
    },
  );

  setPress(forward_button, () => {
    // console.log("Forward");
    onConfirmEmotion();
    return;
  });

  setPress(backward_button, () => {
    // console.log("Backward");
    onUndoEmotion();
  });

  setPress(ai_assistant_button, () => {
    // console.log("AI assistant");
    playVoiceToggle();
    switchScreenMode();
  });

  // icons for buttons for clarity
  addIcon(forward_button, makeIconTexture(drawTick), center, {
    scale: 0.2,
    offset: [0.1, -0.25],
    spin: 180,
  });
  addIcon(backward_button, makeIconTexture(drawUndo), center, {
    scale: 0.25,
    offset: [-0.05, -0.25],
    spin: 210,
  });
  addIcon(ai_assistant_button, makeIconTexture(drawMic), center, {
    scale: 0.3,
    offset: [0, -0.15],
    spin: 180,
  });
});

// --- Pointer helpers ---
const raycaster = new THREE.Raycaster();
const pointer = new THREE.Vector2();

function setPointerFromEvent(e) {
  const threeRect = renderer.domElement.getBoundingClientRect();
  pointer.set(
    ((e.clientX - threeRect.left) / threeRect.width) * 2 - 1,
    -((e.clientY - threeRect.top) / threeRect.height) * 2 + 1,
  );
  raycaster.setFromCamera(pointer, threeCamera);
}

function isInside(obj, root) {
  for (let o = obj; o; o = o.parent) if (o === root) return true;
  return false;
}

// --- Button press / release ---
function pressButton(btn, hitInfo) {
  if (btn.userData.worldInward) {
    // Fixed direction (volume buttons)
    btn
      .getWorldPosition(_p)
      .addScaledVector(btn.userData.worldInward, pressDepth);
  } else {
    // Direction from the clicked face's normal
    if (!hitInfo.face) return;
    _n.copy(hitInfo.face.normal).transformDirection(hitInfo.object.matrixWorld);
    btn.getWorldPosition(_p).addScaledVector(_n, -pressDepth);
  }

  btn.userData.targetPos.copy(btn.parent.worldToLocal(_p));
  activeButton = btn;
}

function releaseButton() {
  if (!activeButton) return;
  activeButton.userData.targetPos.copy(activeButton.userData.restPos);
  activeButton = null;
}

// --- Drag the dial ---
// The dial spins around its parent's Y axis (i.e. dial.rotation.y).
// If your model spins around a different axis, change SPIN_AXIS and
// the rotation property used in the pointermove handler.
const SPIN_AXIS = new THREE.Vector3(0, 1, 0);
const SIGN = 1; // flip to -1 if the dial turns the wrong way

const threePlane = new THREE.Plane();
const worldAxis = new THREE.Vector3();
const worldCenter = new THREE.Vector3();
const hit = new THREE.Vector3();

let dragging = false;

// Angle of the pointer around the dial's spin axis, measured in the dial's
// PARENT space (so it doesn't change as the dial itself rotates).
// Returns null if the ray can't hit the plane (e.g. camera exactly edge-on).
function getPlaneAngle(e) {
  setPointerFromEvent(e);

  const parent = dial.parent;
  parent.updateWorldMatrix(true, false);

  // Plane through the dial's pivot, with its normal along the spin axis
  worldAxis.copy(SPIN_AXIS).transformDirection(parent.matrixWorld);
  worldCenter.copy(dial.position).applyMatrix4(parent.matrixWorld);
  threePlane.setFromNormalAndCoplanarPoint(worldAxis, worldCenter);

  if (!raycaster.ray.intersectPlane(threePlane, hit)) return null;

  // Hit point relative to the pivot, in parent space
  parent.worldToLocal(hit);
  const dx = hit.x - dial.position.x;
  const dz = hit.z - dial.position.z;

  // For Y-axis spin: a +θ rotation about Y increases atan2(x, z) by θ
  return Math.atan2(dx, dz);
}

// Capture phase so this runs before OrbitControls and can disable it
renderer.domElement.addEventListener(
  "pointerdown",
  (e) => {
    setPointerFromEvent(e);
    const hits = raycaster.intersectObject(scene, true);
    if (!hits.length) return;
    const top = hits[0].object;

    updateLastInteraction();

    // Buttons: first ancestor with an onPress handler
    for (let o = top; o; o = o.parent) {
      if (o.userData.onPress) {
        pressButton(o, hits[0]);
        o.userData.onPress();
        controls.enabled = false;
        renderer.domElement.setPointerCapture(e.pointerId);
        return;
      }
    }

    // Dial
    if (dial && isInside(top, dial)) {
      const angle = getPlaneAngle(e);
      if (angle === null) return;
      dragging = true;
      lastPointerAngle = angle;
      setLastAngle(dial.rotation.y);
      controls.enabled = false;
      renderer.domElement.setPointerCapture(e.pointerId);
    }
  },
  true,
);

// render phrase slider
createPhaseSlider(() => {});

// checkbox to demo when user adds emotion everyday
createCheckbox({
  label: "DEMO FILL",
  title:
    "Fill every ring with colours (one per day) to preview the finished artwork",
  onChange: setDemoFill,
});

renderer.domElement.addEventListener("pointermove", (e) => {
  if (!dragging) return;

  const angle = getPlaneAngle(e);
  if (angle === null) return;

  let delta = angle - lastPointerAngle;

  // Handle wrap-around at ±π
  if (delta > Math.PI) delta -= Math.PI * 2;
  if (delta < -Math.PI) delta += Math.PI * 2;

  dial.rotation.y += SIGN * delta;
  lastPointerAngle = angle;
  setLastAngle(dial.rotation.y);

  updateLastInteraction();

  // --- fidget-spinner click ticks ---
  ringClickAccum += Math.abs(delta);
  const speed = Math.abs(delta);
  while (ringClickAccum >= RING_CLICK_STEP) {
    ringClickAccum -= RING_CLICK_STEP;
    playRingClick(speed);
  }
});

function stopDrag(e) {
  releaseButton();
  dragging = false;
  controls.enabled = true;

  if (e && renderer.domElement.hasPointerCapture(e.pointerId)) {
    renderer.domElement.releasePointerCapture(e.pointerId);
  }
}
renderer.domElement.addEventListener("pointerup", stopDrag);
renderer.domElement.addEventListener("pointercancel", stopDrag);

// --- Resize ---
window.addEventListener("resize", () => {
  threeCamera.aspect = window.innerWidth / window.innerHeight;
  threeCamera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

// --- Render loop ---
renderer.setAnimationLoop((timestamp) => {
  timer.update(timestamp);
  const dt = Math.min(timer.getDelta(), 0.1); // clamp so a tab switch doesn't cause a jump
  const k = 1 - Math.exp(-dt * 30); // higher = snappier

  for (const b of pressables) {
    b.position.lerp(b.userData.targetPos, k);
  }

  redrawP5(); // 1. p5 draws ONE complete frame
  if (p5Texture) p5Texture.needsUpdate = true; // 2. No Flicker: Three.js to re-upload the canvas texture every frame.
  controls.update();

  renderer.render(scene, threeCamera); // 3. then render
});
