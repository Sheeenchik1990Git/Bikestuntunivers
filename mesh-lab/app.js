import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { OBJLoader } from "three/addons/loaders/OBJLoader.js";
import { MTLLoader } from "three/addons/loaders/MTLLoader.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";

const $ = (id) => document.getElementById(id);
const viewport = $("viewport");
const canvas = $("renderCanvas");
const fileInput = $("fileInput");
const dropzone = $("dropzone");
const emptyState = $("emptyState");
const toast = $("toast");
const status = $("status");

let currentRoot = null;
let isSpinning = false;
let isWireframe = false;
let toastTimer = 0;
let activeObjectUrls = [];
let initialCameraPosition = new THREE.Vector3(4.2, 2.8, 5.2);
let materialCache = [];

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x111a22);
const camera = new THREE.PerspectiveCamera(42, 1, 0.01, 1000);
camera.position.copy(initialCameraPosition);

const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.15;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;

const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.dampingFactor = 0.07;
controls.minDistance = 1.3;
controls.maxDistance = 18;
controls.target.set(0, 0, 0);

scene.add(new THREE.HemisphereLight(0xc8e8f0, 0x18212a, 2.0));
const keyLight = new THREE.DirectionalLight(0xffffff, 3.0);
keyLight.position.set(4, 7, 5);
keyLight.castShadow = true;
keyLight.shadow.mapSize.set(1024, 1024);
scene.add(keyLight);
const fillLight = new THREE.DirectionalLight(0x8ddfc2, 1.25);
fillLight.position.set(-5, 2, -3);
scene.add(fillLight);
const rimLight = new THREE.PointLight(0x7ab5ff, 18, 12);
rimLight.position.set(0, 3, -4);
scene.add(rimLight);

const grid = new THREE.GridHelper(12, 24, 0x38504d, 0x26373e);
grid.position.y = -1.52;
grid.material.transparent = true;
grid.material.opacity = 0.36;
scene.add(grid);
const floor = new THREE.Mesh(
  new THREE.CircleGeometry(5, 64),
  new THREE.MeshStandardMaterial({ color: 0x17242b, roughness: 0.96, metalness: 0.04 })
);
floor.rotation.x = -Math.PI / 2;
floor.position.y = -1.54;
floor.receiveShadow = true;
scene.add(floor);

function resize() {
  const width = Math.max(1, viewport.clientWidth);
  const height = Math.max(1, viewport.clientHeight);
  camera.aspect = width / height;
  camera.updateProjectionMatrix();
  renderer.setSize(width, height, false);
}
new ResizeObserver(resize).observe(viewport);
resize();

function showToast(message) {
  toast.textContent = message;
  toast.classList.add("show");
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => toast.classList.remove("show"), 2800);
}
function setStatus(message, kind) {
  status.className = "stage-status" + (kind ? " " + kind : "");
  status.innerHTML = '<span class="status-dot"></span> ' + message;
}
function clearObjectUrls() {
  for (const url of activeObjectUrls) URL.revokeObjectURL(url);
  activeObjectUrls = [];
}
function disposeObject(object) {
  object.traverse((child) => {
    if (!child.isMesh) return;
    if (child.geometry) child.geometry.dispose();
    const materials = Array.isArray(child.material) ? child.material : [child.material];
    materials.forEach((material) => {
      if (!material) return;
      Object.values(material).forEach((value) => {
        if (value && value.isTexture) value.dispose();
      });
      material.dispose();
    });
  });
}
function measureObject(object) {
  let vertices = 0;
  let faces = 0;
  const materials = new Set();
  object.traverse((child) => {
    if (!child.isMesh || !child.geometry) return;
    const geometry = child.geometry;
    const position = geometry.getAttribute("position");
    if (position) vertices += position.count;
    const index = geometry.getIndex();
    faces += index ? index.count / 3 : (position ? position.count / 3 : 0);
    const list = Array.isArray(child.material) ? child.material : [child.material];
    list.forEach((material) => { if (material) materials.add(material); });
  });
  return { vertices, faces: Math.floor(faces), materials: materials.size };
}
function formatNumber(value) {
  return Number(value).toLocaleString("ru-RU");
}
function setModel(object, name) {
  if (currentRoot) {
    scene.remove(currentRoot);
    disposeObject(currentRoot);
  }
  clearObjectUrls();
  currentRoot = object;
  const box = new THREE.Box3().setFromObject(object);
  const size = box.getSize(new THREE.Vector3());
  const center = box.getCenter(new THREE.Vector3());
  const maxDimension = Math.max(size.x, size.y, size.z, 0.0001);
  const scale = 3.0 / maxDimension;
  object.scale.multiplyScalar(scale);
  object.position.copy(center).multiplyScalar(-scale);
  object.traverse((child) => {
    if (!child.isMesh) return;
    child.castShadow = true;
    child.receiveShadow = true;
    if (child.material) {
      const list = Array.isArray(child.material) ? child.material : [child.material];
      list.forEach((material) => {
        if (material && "wireframe" in material) materialCache.push({ material, wireframe: material.wireframe });
      });
    }
  });
  scene.add(object);
  controls.target.set(0, 0, 0);
  camera.position.copy(initialCameraPosition);
  controls.update();
  const stats = measureObject(object);
  $("modelName").textContent = name;
  $("viewportName").textContent = "SCENE / " + name.toUpperCase().slice(0, 28);
  $("vertexCount").textContent = formatNumber(stats.vertices);
  $("faceCount").textContent = formatNumber(stats.faces);
  $("materialCount").textContent = formatNumber(stats.materials);
  $("fileStatus").textContent = "ASSET LOADED / " + formatNumber(stats.faces) + " FACES";
  emptyState.classList.add("hidden");
  setStatus("МОДЕЛЬ ЗАГРУЖЕНА", "");
  showToast("Модель добавлена в сцену");
}
function findZipFile(entries, wantedName) {
  const clean = wantedName.replace(/^["']|["']$/g, "").replace(/\\/g, "/");
  const direct = entries.find((entry) => entry.name === clean || entry.name.endsWith("/" + clean));
  if (direct) return direct;
  const base = clean.split("/").pop().toLowerCase();
  return entries.find((entry) => entry.name.split("/").pop().toLowerCase() === base) || null;
}
async function loadZip(file) {
  if (!window.JSZip) throw new Error("Не удалось загрузить ZIP-библиотеку. Проверь подключение к интернету.");
  const zip = await window.JSZip.loadAsync(file);
  const entries = Object.values(zip.files).filter((entry) => !entry.dir);
  const objEntry = entries.find((entry) => /\.obj$/i.test(entry.name));
  if (!objEntry) throw new Error("В архиве не найден файл .obj.");
  const imageEntries = entries.filter((entry) => /\.(png|jpe?g|webp|bmp|tga)$/i.test(entry.name));
  const urlByName = new Map();
  for (const entry of imageEntries) {
    const blob = await entry.async("blob");
    const url = URL.createObjectURL(blob);
    activeObjectUrls.push(url);
    urlByName.set(entry.name, url);
    urlByName.set(entry.name.split("/").pop(), url);
  }
  const mtlEntry = entries.find((entry) => /\.mtl$/i.test(entry.name));
  let materials = null;
  if (mtlEntry) {
    let mtlText = await mtlEntry.async("text");
    mtlText = mtlText.split(/\r?\n/).map((line) => {
      const match = line.match(/^\s*(map_Kd|map_Ka|map_Ks|map_Ns|map_d|map_Bump|bump|norm|disp|decal|map_Pr|map_Pm)\s+(.+)$/i);
      if (!match) return line;
      const parts = match[2].trim().split(/\s+/);
      const filename = parts[parts.length - 1];
      const texture = findZipFile(entries, filename);
      const url = texture ? (urlByName.get(texture.name) || urlByName.get(texture.name.split("/").pop())) : null;
      return url ? match[1] + " " + url : line;
    }).join("\n");
    const creator = new MTLLoader().parse(mtlText, "");
    creator.preload();
    materials = creator;
  }
  const loader = new OBJLoader();
  if (materials) loader.setMaterials(materials);
  return loader.parse(await objEntry.async("text"));
}
async function loadSingleFile(file) {
  const extension = file.name.split(".").pop().toLowerCase();
  if (extension === "obj") return new OBJLoader().parse(await file.text());
  if (extension === "glb") {
    const buffer = await file.arrayBuffer();
    return new Promise((resolve, reject) => {
      new GLTFLoader().parse(buffer, "", (result) => resolve(result.scene), reject);
    });
  }
  throw new Error("Поддерживаются ZIP, OBJ и GLB.");
}
async function handleFile(file) {
  if (!file) return;
  setStatus("ЗАГРУЗКА МОДЕЛИ…", "loading");
  $("fileStatus").textContent = "READING / " + file.name;
  materialCache = [];
  isWireframe = false;
  $("wireBtn").classList.remove("active");
  try {
    const object = /\.zip$/i.test(file.name) ? await loadZip(file) : await loadSingleFile(file);
    setModel(object, file.name.replace(/\.[^.]+$/, ""));
  } catch (error) {
    clearObjectUrls();
    console.error(error);
    setStatus("ОШИБКА ЗАГРУЗКИ", "error");
    showToast(error && error.message ? error.message : "Не удалось открыть этот файл.");
    $("fileStatus").textContent = "IMPORT FAILED";
  }
}
fileInput.addEventListener("change", (event) => {
  const file = event.target.files && event.target.files[0];
  handleFile(file);
  event.target.value = "";
});
dropzone.addEventListener("dragover", (event) => {
  event.preventDefault();
  dropzone.classList.add("drag-over");
});
dropzone.addEventListener("dragleave", () => dropzone.classList.remove("drag-over"));
dropzone.addEventListener("drop", (event) => {
  event.preventDefault();
  dropzone.classList.remove("drag-over");
  const file = event.dataTransfer.files && event.dataTransfer.files[0];
  handleFile(file);
});
$("resetBtn").addEventListener("click", () => {
  camera.position.copy(initialCameraPosition);
  controls.target.set(0, 0, 0);
  controls.update();
  showToast("Камера сброшена");
});
$("spinBtn").addEventListener("click", () => {
  isSpinning = !isSpinning;
  $("spinBtn").classList.toggle("active", isSpinning);
  $("spinToggle").setAttribute("aria-label", isSpinning ? "Включено" : "Выключено");
  showToast(isSpinning ? "Авто вращение включено" : "Авто вращение выключено");
});
$("wireBtn").addEventListener("click", () => {
  if (!currentRoot) {
    showToast("Сначала загрузи модель");
    return;
  }
  isWireframe = !isWireframe;
  materialCache.forEach((item) => { item.material.wireframe = isWireframe; });
  $("wireBtn").classList.toggle("active", isWireframe);
  showToast(isWireframe ? "Каркасная сетка включена" : "Каркасная сетка выключена");
});
$("fullscreenBtn").addEventListener("click", async () => {
  try {
    if (!document.fullscreenElement) await viewport.requestFullscreen();
    else await document.exitFullscreen();
  } catch (_) {
    showToast("Полноэкранный режим недоступен");
  }
});
window.addEventListener("keydown", (event) => {
  if (event.target && ["INPUT", "TEXTAREA"].includes(event.target.tagName)) return;
  if (event.key.toLowerCase() === "r") $("resetBtn").click();
});
let lastTime = 0;
function animate(time) {
  requestAnimationFrame(animate);
  const delta = Math.min((time - lastTime) / 1000 || 0, 0.05);
  lastTime = time;
  if (currentRoot && isSpinning) currentRoot.rotation.y += delta * 0.35;
  controls.update();
  renderer.render(scene, camera);
}
requestAnimationFrame(animate);
window.addEventListener("beforeunload", clearObjectUrls);
setStatus("ОЖИДАНИЕ ФАЙЛА", "");
