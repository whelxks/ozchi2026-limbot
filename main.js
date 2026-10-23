import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";

// --- Setup ---
const scene = new THREE.Scene();
scene.background = new THREE.Color(0xf0f0f0);

const camera = new THREE.PerspectiveCamera(
  45,
  window.innerWidth / window.innerHeight,
  0.01,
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

const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;

// --- Model objects (assigned once the GLB has loaded) ---
let dial = null;

let plus_vol_button = null;
let minus_vol_button = null;

let forward_button = null;
let backward_button = null;
let ai_assistant_button = null;


const find = (root, name) => {
  const o = root.getObjectByName(name);
  if (!o) console.warn(`${name} not found`);
  return o;
};

const setPress = (obj, fn) => {
  if (obj) obj.userData.onPress = fn;
};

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

  dial = find(root, "EMOTION_DIAL_MASTER");

  plus_vol_button = find(root, "Volume_Plus_Raised_Horizontal");
  minus_vol_button = find(root, "Volume_Minus_Raised");
  backward_button = find(root, "Bottom_Button_Left_Small_Oval");
  forward_button = find(root, "Bottom_Button_Right_Small_Oval");
  ai_assistant_button = find(root, "Bottom_Button_Centre_Large_Oval");

  // Button handlers (must be set after the model has loaded)
  setPress(plus_vol_button, () => console.log("Volume +"));
  setPress(minus_vol_button, () => console.log("Volume -"));
  setPress(forward_button, () => console.log("Forward"));
  setPress(backward_button, () => console.log("Backward"));
  setPress(ai_assistant_button, () => console.log("AI assistant"));

  // Frame the camera on the model
  const box = new THREE.Box3().setFromObject(root);
  const center = box.getCenter(new THREE.Vector3());
  const dist = box.getSize(new THREE.Vector3()).length() * 1.2;

  camera.position.set(center.x, center.y + dist * 0.4, center.z + dist);
  controls.target.copy(center);
  controls.update();
});

// --- Drag the dial ---
// The dial spins around its parent's Y axis (i.e. dial.rotation.y).
// If your model spins around a different axis, change SPIN_AXIS and
// the rotation property used in the pointermove handler.
const SPIN_AXIS = new THREE.Vector3(0, 1, 0);
const SIGN = 1; // flip to -1 if the dial turns the wrong way

const raycaster = new THREE.Raycaster();
const pointer = new THREE.Vector2();
const plane = new THREE.Plane();
const worldAxis = new THREE.Vector3();
const worldCenter = new THREE.Vector3();
const hit = new THREE.Vector3();

let dragging = false;
let lastAngle = 0;

function setPointerFromEvent(e) {
  const rect = renderer.domElement.getBoundingClientRect();
  pointer.set(
    ((e.clientX - rect.left) / rect.width) * 2 - 1,
    -((e.clientY - rect.top) / rect.height) * 2 + 1,
  );
  raycaster.setFromCamera(pointer, camera);
}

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
  plane.setFromNormalAndCoplanarPoint(worldAxis, worldCenter);

  if (!raycaster.ray.intersectPlane(plane, hit)) return null;

  // Hit point relative to the pivot, in parent space
  parent.worldToLocal(hit);
  const dx = hit.x - dial.position.x;
  const dz = hit.z - dial.position.z;

  // For Y-axis spin: a +θ rotation about Y increases atan2(x, z) by θ
  return Math.atan2(dx, dz);
}

function isInside(obj, root) {
  for (let o = obj; o; o = o.parent) if (o === root) return true;
  return false;
}

// Capture phase so this runs before OrbitControls and can disable it
renderer.domElement.addEventListener(
  "pointerdown",
  (e) => {
    setPointerFromEvent(e);
    const hits = raycaster.intersectObject(scene, true);
    if (!hits.length) return;
    const top = hits[0].object;

    // Buttons: first ancestor with an onPress handler
    for (let o = top; o; o = o.parent) {
      if (o.userData.onPress) {
        o.userData.onPress();
        return;
      }
    }

    // Dial
    if (dial && isInside(top, dial)) {
      const angle = getPlaneAngle(e);
      if (angle === null) return;
      dragging = true;
      lastAngle = angle;
      controls.enabled = false;
      renderer.domElement.setPointerCapture(e.pointerId);
    }
  },
  true,
);

renderer.domElement.addEventListener("pointermove", (e) => {
  if (!dragging) return;

  const angle = getPlaneAngle(e);
  if (angle === null) return;

  let delta = angle - lastAngle;

  // Handle wrap-around at ±π
  if (delta > Math.PI) delta -= Math.PI * 2;
  if (delta < -Math.PI) delta += Math.PI * 2;

  dial.rotation.y += SIGN * delta;
  lastAngle = angle;
});

function stopDrag(e) {
  if (!dragging) return;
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
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

// --- Render loop ---
renderer.setAnimationLoop(() => {
  controls.update();
  renderer.render(scene, camera);
});
