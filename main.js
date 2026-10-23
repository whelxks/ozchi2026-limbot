import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";

// --- Core setup ---
const scene = new THREE.Scene();
scene.background = new THREE.Color(0xf0f0f0);

const camera = new THREE.PerspectiveCamera(
  45,
  window.innerWidth / window.innerHeight,
  0.01,
  10000,
);
camera.position.set(0, 2, 5);

const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
document.body.appendChild(renderer.domElement);

// --- Lights ---
scene.add(new THREE.AmbientLight(0xffffff, 0.8));
const dirLight = new THREE.DirectionalLight(0xffffff, 2);
dirLight.position.set(3, 5, 4);
scene.add(dirLight);

// --- Camera controls (rotate / zoom / pan the whole scene) ---
// Declared up here so the model loader can aim it. The dial's pointerdown
// handler below uses the capture phase, so it runs first and can disable
// these controls before they react.
const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;

// --- Load model ---
let dial = null;

new GLTFLoader().load(
  "/device.glb",
  (gltf) => {
    // Remove backdrops, render-setup leftovers, and exported cameras/lights
    const toRemove = [];
    gltf.scene.traverse((o) => {
      if (
        /backdrop|background|render/i.test(o.name) ||
        o.isCamera ||
        o.isLight
      ) {
        toRemove.push(o);
      }
    });
    toRemove.forEach((o) => o.parent && o.parent.remove(o));

    scene.add(gltf.scene);

    dial = gltf.scene.getObjectByName("EMOTION_DIAL_MASTER");
    console.log("Dial:", dial, "children:", dial ? dial.children.length : 0);
    gltf.scene.traverse((o) => console.log(o.name, o.type)); // remove once happy

    // Frame the camera on what remains
    const box = new THREE.Box3().setFromObject(gltf.scene);
    const center = box.getCenter(new THREE.Vector3());
    const size = box.getSize(new THREE.Vector3());
    console.log("Size:", size, "Center:", center);

    const dist = size.length() * 1.2;
    camera.position.set(center.x, center.y + dist * 0.4, center.z + dist);
    camera.lookAt(center);

    controls.target.copy(center);
    controls.update();
  },
  undefined,
  (err) => console.error("GLB load error:", err),
);

// --- Drag the dial to rotate it ---
const raycaster = new THREE.Raycaster();
const pointer = new THREE.Vector2();
let dragging = false;
let lastX = 0;

function updatePointer(e) {
  const r = renderer.domElement.getBoundingClientRect();
  pointer.set(
    ((e.clientX - r.left) / r.width) * 2 - 1,
    -((e.clientY - r.top) / r.height) * 2 + 1,
  );
}

function overDial(e) {
  if (!dial) return false;
  updatePointer(e);
  raycaster.setFromCamera(pointer, camera);
  return raycaster.intersectObject(dial, true).length > 0;
}

// Capture phase so this runs before OrbitControls' own pointerdown handler
renderer.domElement.addEventListener(
  "pointerdown",
  (e) => {
    if (overDial(e)) {
      dragging = true;
      controls.enabled = false; // stop the camera from orbiting while turning the dial
      lastX = e.clientX;
      renderer.domElement.setPointerCapture(e.pointerId);
      renderer.domElement.style.cursor = "grabbing";
    }
  },
  true,
);

renderer.domElement.addEventListener("pointermove", (e) => {
  if (!dragging) {
    // hover feedback
    renderer.domElement.style.cursor = overDial(e) ? "grab" : "default";
    return;
  }
  // Change .y to .x or .z if the dial spins around the wrong axis
  dial.rotation.y += (e.clientX - lastX) * 0.01;
  lastX = e.clientX;

  // Handy for driving the p5 screen later:
  // state.dialAngle = dial.rotation.y;
});

function stopDrag() {
  if (!dragging) return;
  dragging = false;
  controls.enabled = true;
  renderer.domElement.style.cursor = "default";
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
function animate() {
  requestAnimationFrame(animate);
  controls.update();
  renderer.render(scene, camera);
}
animate();
