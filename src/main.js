import * as THREE from 'three';
import { createWorld } from './world.js';
import { createCarMesh, CarPhysics } from './car.js';
import { TrafficManager } from './traffic.js';
import { HUD, SoundEngine } from './hud.js';

const CAMERA_MODES = ['CHASE', 'CLOSE', 'HOOD', 'TOP-DOWN'];

// Scene & Renderer
const container = document.getElementById('game-container');
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x87ceeb);
scene.fog = new THREE.FogExp2(0x9bd4eb, 0.0038);

const camera = new THREE.PerspectiveCamera(
  62,
  window.innerWidth / window.innerHeight,
  0.2,
  550
);

const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
container.appendChild(renderer.domElement);

// Lighting (California sun + sky hemisphere)
const hemiLight = new THREE.HemisphereLight(0xdbeafe, 0x3f3f46, 0.75);
scene.add(hemiLight);

const sunLight = new THREE.DirectionalLight(0xfff7ed, 1.45);
sunLight.position.set(80, 130, 60);
sunLight.castShadow = true;
sunLight.shadow.mapSize.set(2048, 2048);
sunLight.shadow.camera.near = 10;
sunLight.shadow.camera.far = 360;
const d = 140;
sunLight.shadow.camera.left = -d;
sunLight.shadow.camera.right = d;
sunLight.shadow.camera.top = d;
sunLight.shadow.camera.bottom = -d;
scene.add(sunLight);
scene.add(sunLight.target);

// Build City, Player Car, Traffic, HUD, Sound
const world = createWorld(scene);
const playerMesh = createCarMesh({ color: 0xef4444, isPlayer: true });
scene.add(playerMesh.root);

const player = new CarPhysics(playerMesh, 0, 30, 0);
const traffic = new TrafficManager(scene, world.roadCoords);
const hud = new HUD();
const sound = new SoundEngine();

// Smoke / Dust / Engine Damage particle pool
const smokeParticles = [];
const smokeGeo = new THREE.SphereGeometry(0.32, 6, 6);

function spawnParticle(x, y, z, colorHex, opacity = 0.45) {
  if (smokeParticles.length > 85) return;
  const mat = new THREE.MeshBasicMaterial({
    color: colorHex,
    transparent: true,
    opacity,
  });
  const mesh = new THREE.Mesh(smokeGeo, mat);
  mesh.position.set(x, y, z);
  scene.add(mesh);
  smokeParticles.push({ mesh, life: 0.48 });
}

function spawnWheelParticles() {
  const cos = Math.cos(player.yaw);
  const sin = Math.sin(player.yaw);
  const color = player.isOffRoad ? 0xc29b61 : 0xd1d5db;
  for (const sx of [-0.9, 0.9]) {
    spawnParticle(
      player.x + sx * cos + 1.35 * sin,
      player.y + 0.25,
      player.z - sx * sin + 1.35 * cos,
      color,
      0.42
    );
  }
}

function spawnEngineDamageSmoke() {
  const fx = -Math.sin(player.yaw);
  const fz = -Math.cos(player.yaw);
  const color = player.wrecked
    ? Math.random() < 0.35 ? 0xf97316 : 0x1f2937
    : 0x4b5563;
  spawnParticle(
    player.x + fx * 1.6 + (Math.random() - 0.5) * 0.4,
    player.y + 1.05,
    player.z + fz * 1.6 + (Math.random() - 0.5) * 0.4,
    color,
    player.wrecked ? 0.72 : 0.45
  );
}

// Input state
const keys = {};
let camModeIdx = 0;
let wantedLevel = 0;
let wantedCooldown = 0;

window.addEventListener('keydown', (e) => {
  sound.init();
  const code = e.code;
  keys[code] = true;

  if (code === 'KeyC') {
    camModeIdx = (camModeIdx + 1) % CAMERA_MODES.length;
    hud.setCameraLabel(CAMERA_MODES[camModeIdx]);
  } else if (code === 'KeyL') {
    player.headlightsOn = !player.headlightsOn;
    if (player.mesh.headlightBeam) {
      player.mesh.headlightBeam.intensity = player.headlightsOn ? 3.5 : 0;
    }
  } else if (code === 'KeyR') {
    player.reset(0, 30, 0);
    wantedLevel = 0;
    wantedCooldown = 0;
  } else if (code === 'KeyM') {
    sound.toggleMute();
  }
});

window.addEventListener('keyup', (e) => {
  keys[e.code] = false;
});

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

// Building AABB vs circle collision
function resolveBuildingCollision(entity, isPlayer = false) {
  let hit = false;
  for (const b of world.colliders) {
    if (entity.y > b.height + 0.5) continue;
    const closestX = Math.max(b.minX, Math.min(entity.x, b.maxX));
    const closestZ = Math.max(b.minZ, Math.min(entity.z, b.maxZ));
    const dx = entity.x - closestX;
    const dz = entity.z - closestZ;
    const distSq = dx * dx + dz * dz;

    if (distSq < entity.radius * entity.radius) {
      const dist = Math.sqrt(distSq) || 0.001;
      const nx = dx / dist;
      const nz = dz / dist;
      const overlap = entity.radius - dist;

      entity.x += nx * overlap;
      entity.z += nz * overlap;

      const vn = entity.vx * nx + entity.vz * nz;
      if (vn < 0) {
        entity.vx -= 1.45 * vn * nx;
        entity.vz -= 1.45 * vn * nz;
        entity.vx *= 0.72;
        entity.vz *= 0.72;
        if (isPlayer && Math.abs(vn) > 7) {
          hit = true;
          player.takeDamage(Math.min(45, (Math.abs(vn) - 5) * 0.55));
        }
      }
    }
  }
  if (hit) {
    sound.playImpact();
  }
}

// Car-vs-Car collisions
function resolveCarCollisions() {
  const allOthers = [...traffic.cars, ...traffic.police.filter((p) => p.active)];
  for (const other of allOthers) {
    const dx = player.x - other.x;
    const dz = player.z - other.z;
    const minDist = player.radius + other.radius;
    const distSq = dx * dx + dz * dz;

    if (distSq < minDist * minDist && player.y < 1.8) {
      const dist = Math.sqrt(distSq) || 0.001;
      const nx = dx / dist;
      const nz = dz / dist;
      const overlap = (minDist - dist) * 0.5;

      player.x += nx * overlap;
      player.z += nz * overlap;
      other.x -= nx * overlap;
      other.z -= nz * overlap;

      const relVx = player.vx - other.vx;
      const relVz = player.vz - other.vz;
      const impact = relVx * nx + relVz * nz;

      if (impact < 0) {
        player.vx -= 0.75 * impact * nx;
        player.vz -= 0.75 * impact * nz;
        other.vx += 0.9 * impact * nx;
        other.vz += 0.9 * impact * nz;
        if ('stunTimer' in other) {
          other.stunTimer = 1.6;
        }

        if (Math.abs(impact) > 7) {
          sound.playImpact();
          player.takeDamage(Math.min(35, (Math.abs(impact) - 5) * 0.45));
          if (wantedLevel < 5) {
            wantedLevel = Math.min(5, wantedLevel + 1);
          }
          wantedCooldown = 14;
        }
      }
    }
  }
}

// Camera smoothing state
const camPos = new THREE.Vector3(0, 8, 42);
const camLook = new THREE.Vector3(0, 1, 30);

function updateCamera(dt) {
  const mode = CAMERA_MODES[camModeIdx];
  const fx = -Math.sin(player.yaw);
  const fz = -Math.cos(player.yaw);
  const speedRatio = Math.min(1, player.getSpeedMph() / 400);

  if (mode === 'HOOD') {
    camera.fov = 70 + speedRatio * 10;
    camera.updateProjectionMatrix();
    camera.position.set(
      player.x + fx * 0.45,
      player.y + 1.55,
      player.z + fz * 0.45
    );
    camera.lookAt(player.x + fx * 25, player.y + 1.2, player.z + fz * 25);
    return;
  }

  let dist = 9.5;
  let height = 4.2;
  if (mode === 'CLOSE') {
    dist = 6.2;
    height = 2.8;
  } else if (mode === 'TOP-DOWN') {
    dist = 6.0;
    height = 38;
  }

  const targetFov = mode === 'TOP-DOWN' ? 55 : 62 + speedRatio * 14;
  camera.fov += (targetFov - camera.fov) * Math.min(1, 6 * dt);
  camera.updateProjectionMatrix();

  const desiredPos = new THREE.Vector3(
    player.x - fx * (dist + speedRatio * 1.8),
    player.y + height,
    player.z - fz * (dist + speedRatio * 1.8)
  );
  const desiredLook = new THREE.Vector3(
    player.x + fx * 5,
    player.y + 1.2,
    player.z + fz * 5
  );

  const smooth = mode === 'TOP-DOWN' ? 8 : 7.5;
  camPos.lerp(desiredPos, Math.min(1, smooth * dt));
  camLook.lerp(desiredLook, Math.min(1, 10 * dt));

  camera.position.copy(camPos);
  camera.lookAt(camLook);
}

// Main Loop
let lastTime = performance.now();
let smokeTimer = 0;

function animate(now) {
  requestAnimationFrame(animate);
  const dt = Math.min(0.05, (now - lastTime) / 1000);
  lastTime = now;
  const timeSec = now / 1000;

  const input = {
    up: keys.KeyW || keys.ArrowUp,
    down: keys.KeyS || keys.ArrowDown,
    left: keys.KeyA || keys.ArrowLeft,
    right: keys.KeyD || keys.ArrowRight,
    handbrake: keys.Space,
    boost: keys.ShiftLeft || keys.ShiftRight,
    horn: keys.KeyH,
  };

  // Substep player physics + building collision to prevent tunneling at 400 MPH
  const substeps = 3;
  const subDt = dt / substeps;
  for (let s = 0; s < substeps; s++) {
    player.update(subDt, input, world.getGroundHeight);
    resolveBuildingCollision(player, true);
  }
  traffic.update(dt, player, wantedLevel, resolveBuildingCollision);
  resolveCarCollisions();

  // Wanted level decay if player evades police
  if (wantedLevel > 0) {
    const anyCopClose = traffic.police.some(
      (c) => c.active && Math.hypot(c.x - player.x, c.z - player.z) < 55
    );
    if (!anyCopClose) {
      wantedCooldown -= dt;
      if (wantedCooldown <= 0) {
        wantedLevel = Math.max(0, wantedLevel - 1);
        wantedCooldown = 10;
      }
    } else {
      wantedCooldown = Math.max(wantedCooldown, 8);
    }
  }

  // Wheel drift / off-road dust & engine damage smoke
  const speedMph = player.getSpeedMph();
  if (player.isDrifting || (player.isOffRoad && speedMph > 12)) {
    smokeTimer -= dt;
    if (smokeTimer <= 0) {
      spawnWheelParticles();
      smokeTimer = 0.045;
    }
  }
  if (player.health < 55 && Math.random() < (player.wrecked ? 0.55 : 0.25)) {
    spawnEngineDamageSmoke();
  }
  for (let i = smokeParticles.length - 1; i >= 0; i--) {
    const p = smokeParticles[i];
    p.life -= dt;
    p.mesh.position.y += dt * 1.4;
    p.mesh.scale.addScalar(dt * 2.2);
    p.mesh.material.opacity = Math.max(0, p.life);
    if (p.life <= 0) {
      scene.remove(p.mesh);
      p.mesh.material.dispose();
      smokeParticles.splice(i, 1);
    }
  }

  // Keep directional shadow frustum centered near player
  sunLight.position.set(player.x + 80, 130, player.z + 60);
  sunLight.target.position.set(player.x, 0, player.z);

  updateCamera(dt);
  hud.update(player, world, traffic, wantedLevel, timeSec);
  sound.update(player.getSpeedMph(), player.isDrifting, input.horn);

  renderer.render(scene, camera);
}

requestAnimationFrame(animate);
