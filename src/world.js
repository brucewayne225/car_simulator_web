import * as THREE from 'three';

export const ROAD_WIDTH = 16;
export const BLOCK_SIZE = 44;
export const CELL_SIZE = ROAD_WIDTH + BLOCK_SIZE; // 60
export const GRID_HALF = 4; // Roads at -240, -180, -120, -60, 0, 60, 120, 180, 240
export const CITY_LIMIT = GRID_HALF * CELL_SIZE + ROAD_WIDTH * 0.5 + 14; // 262
export const WORLD_LIMIT = 520; // 1040m x 1040m total playable area

function mulberry32(seed) {
  let a = seed;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function smoothstep(edge0, edge1, x) {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

export function isOffRoadPos(x, z) {
  return Math.abs(x) > CITY_LIMIT || Math.abs(z) > CITY_LIMIT;
}

function getOffroadTerrainHeight(x, z) {
  const distOut = Math.max(Math.abs(x) - CITY_LIMIT, Math.abs(z) - CITY_LIMIT);
  if (distOut <= 0) return 0;
  const blend = smoothstep(0, 38, distOut);
  const h =
    Math.sin(x * 0.024) * Math.cos(z * 0.024) * 7.5 +
    Math.sin(x * 0.055 + 1.3) * Math.sin(z * 0.048 - 0.7) * 3.2 +
    Math.cos((x + z) * 0.015) * 3.0 +
    2.2;
  return Math.max(0, h) * blend;
}

export function createWorld(scene) {
  const rand = mulberry32(42077);
  const colliders = []; // { minX, maxX, minZ, maxZ, height }
  const minimapBuildings = []; // { x, z, w, d, color }
  const minimapBoulders = []; // { x, z, r }
  const ramps = [];
  const roadCoords = [];
  for (let i = -GRID_HALF; i <= GRID_HALF; i++) {
    roadCoords.push(i * CELL_SIZE);
  }

  // City asphalt base
  const citySize = CITY_LIMIT * 2;
  const asphaltGeo = new THREE.PlaneGeometry(citySize, citySize);
  const asphaltMat = new THREE.MeshStandardMaterial({
    color: 0x262930,
    roughness: 0.92,
    metalness: 0.05,
  });
  const asphalt = new THREE.Mesh(asphaltGeo, asphaltMat);
  asphalt.rotation.x = -Math.PI / 2;
  asphalt.receiveShadow = true;
  scene.add(asphalt);

  // Off-road rolling terrain (covers full world + margin)
  const terrainSize = WORLD_LIMIT * 2 + 120;
  const terrainSegs = 128;
  const terrainGeo = new THREE.PlaneGeometry(terrainSize, terrainSize, terrainSegs, terrainSegs);
  terrainGeo.rotateX(-Math.PI / 2);

  const posAttr = terrainGeo.attributes.position;
  const colors = new Float32Array(posAttr.count * 3);
  const cSand = new THREE.Color(0xc29b61);
  const cDirt = new THREE.Color(0x8c6d46);
  const cSage = new THREE.Color(0x738254);

  for (let i = 0; i < posAttr.count; i++) {
    const vx = posAttr.getX(i);
    const vz = posAttr.getZ(i);
    const distOut = Math.max(Math.abs(vx) - CITY_LIMIT, Math.abs(vz) - CITY_LIMIT);

    if (distOut <= -2) {
      // Keep slightly below city asphalt
      posAttr.setY(i, -0.08);
    } else {
      const h = getOffroadTerrainHeight(vx, vz);
      posAttr.setY(i, h);
    }

    const col = new THREE.Color();
    const hVal = Math.max(0, posAttr.getY(i));
    if (hVal < 3.5) {
      col.copy(cDirt).lerp(cSand, hVal / 3.5);
    } else {
      col.copy(cSand).lerp(cSage, Math.min(1, (hVal - 3.5) / 8));
    }
    colors[i * 3] = col.r;
    colors[i * 3 + 1] = col.g;
    colors[i * 3 + 2] = col.b;
  }
  terrainGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  terrainGeo.computeVertexNormals();

  const terrainMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.95,
    metalness: 0.02,
  });
  const terrain = new THREE.Mesh(terrainGeo, terrainMat);
  terrain.receiveShadow = true;
  scene.add(terrain);

  // Dashed lane lines on city roads
  const lineMat = new THREE.MeshBasicMaterial({ color: 0xe5c158 });
  const dashGeo = new THREE.PlaneGeometry(0.35, 3.5);
  const dashMatrices = [];
  const dummy = new THREE.Object3D();

  for (const r of roadCoords) {
    for (let z = -CITY_LIMIT + 10; z <= CITY_LIMIT - 10; z += 9) {
      const nearCross = roadCoords.some((c) => Math.abs(z - c) < ROAD_WIDTH * 0.55);
      if (nearCross) continue;
      dummy.position.set(r, 0.02, z);
      dummy.rotation.set(-Math.PI / 2, 0, 0);
      dummy.updateMatrix();
      dashMatrices.push(dummy.matrix.clone());
    }
    for (let x = -CITY_LIMIT + 10; x <= CITY_LIMIT - 10; x += 9) {
      const nearCross = roadCoords.some((c) => Math.abs(x - c) < ROAD_WIDTH * 0.55);
      if (nearCross) continue;
      dummy.position.set(x, 0.02, r);
      dummy.rotation.set(-Math.PI / 2, 0, Math.PI / 2);
      dummy.updateMatrix();
      dashMatrices.push(dummy.matrix.clone());
    }
  }

  const dashInstanced = new THREE.InstancedMesh(dashGeo, lineMat, dashMatrices.length);
  dashMatrices.forEach((m, idx) => dashInstanced.setMatrixAt(idx, m));
  scene.add(dashInstanced);

  // City blocks (smooth rounded sidewalk + buildings + palm trees)
  const swShape = new THREE.Shape();
  const swHalf = BLOCK_SIZE / 2;
  const swR = 3.2;
  swShape.moveTo(-swHalf + swR, -swHalf);
  swShape.lineTo(swHalf - swR, -swHalf);
  swShape.quadraticCurveTo(swHalf, -swHalf, swHalf, -swHalf + swR);
  swShape.lineTo(swHalf, swHalf - swR);
  swShape.quadraticCurveTo(swHalf, swHalf, swHalf - swR, swHalf);
  swShape.lineTo(-swHalf + swR, swHalf);
  swShape.quadraticCurveTo(-swHalf, swHalf, -swHalf, swHalf - swR);
  swShape.lineTo(-swHalf, -swHalf + swR);
  swShape.quadraticCurveTo(-swHalf, -swHalf, -swHalf + swR, -swHalf);
  const sidewalkGeo = new THREE.ExtrudeGeometry(swShape, {
    depth: 0.24,
    bevelEnabled: true,
    bevelSegments: 2,
    bevelSize: 0.08,
    bevelThickness: 0.06,
  });
  sidewalkGeo.rotateX(-Math.PI / 2);
  const sidewalkMat = new THREE.MeshStandardMaterial({ color: 0x4b5563, roughness: 0.9 });

  const buildingPalette = [0xd1d5db, 0x94a3b8, 0xe2d5c3, 0x64748b, 0xcbd5e1, 0x78716c];
  const buildingGeo = new THREE.BoxGeometry(1, 1, 1);
  const trunkGeo = new THREE.CylinderGeometry(0.22, 0.34, 5.2, 12);
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x6b4f3a, roughness: 0.9 });
  const frondGeo = new THREE.ConeGeometry(2.1, 1.4, 12);
  const frondMat = new THREE.MeshStandardMaterial({ color: 0x2e7d32, roughness: 0.8 });

  const lampPoleGeo = new THREE.CylinderGeometry(0.09, 0.12, 4.5, 6);
  const lampPoleMat = new THREE.MeshStandardMaterial({ color: 0x374151, metalness: 0.5 });
  const lampBulbGeo = new THREE.BoxGeometry(0.5, 0.18, 0.3);
  const lampBulbMat = new THREE.MeshBasicMaterial({ color: 0xfef08a });

  for (let gx = -GRID_HALF; gx < GRID_HALF; gx++) {
    for (let gz = -GRID_HALF; gz < GRID_HALF; gz++) {
      const bx = (gx + 0.5) * CELL_SIZE;
      const bz = (gz + 0.5) * CELL_SIZE;

      const sw = new THREE.Mesh(sidewalkGeo, sidewalkMat);
      sw.position.set(bx, 0.06, bz);
      sw.receiveShadow = true;
      scene.add(sw);

      if (gx === 0 && gz === 0) {
        addPalmTree(bx - 16, bz - 16);
        addPalmTree(bx + 16, bz - 16);
        addPalmTree(bx - 16, bz + 16);
        addPalmTree(bx + 16, bz + 16);
        continue;
      }

      const split = rand() > 0.45;
      if (split) {
        const subW = BLOCK_SIZE * 0.38;
        const subD = BLOCK_SIZE * 0.72;
        for (const side of [-1, 1]) {
          const h = 10 + rand() * 36;
          const cx = bx + side * (BLOCK_SIZE * 0.23);
          const cz = bz + (rand() - 0.5) * 4;
          addBuilding(cx, cz, subW, subD, h);
        }
      } else {
        const w = BLOCK_SIZE * (0.58 + rand() * 0.16);
        const d = BLOCK_SIZE * (0.58 + rand() * 0.16);
        const h = 14 + rand() * 46;
        addBuilding(bx, bz, w, d, h);
      }

      if (rand() > 0.3) addPalmTree(bx - BLOCK_SIZE * 0.43, bz - BLOCK_SIZE * 0.43);
      if (rand() > 0.3) addPalmTree(bx + BLOCK_SIZE * 0.43, bz + BLOCK_SIZE * 0.43);
      addLamp(bx - BLOCK_SIZE * 0.45, bz);
      addLamp(bx + BLOCK_SIZE * 0.45, bz);
    }
  }

  // City + Off-road stunt ramps
  addRamp(0, -30, 5.5, 11, 2.8, -1);
  addRamp(60, 30, 5.5, 11, 3.0, 1);
  addRamp(-60, -90, 5.5, 11, 3.2, -1);
  addRamp(0, -310, 7.5, 14, 4.2, -1); // Off-road desert mega-ramp (North)
  addRamp(310, 0, 7.5, 14, 4.2, 1);   // Off-road desert mega-ramp (East)

  // Off-road boulders & desert cacti/scrub
  const boulderGeo = new THREE.DodecahedronGeometry(1, 1);
  const boulderMat = new THREE.MeshStandardMaterial({ color: 0x6b6257, roughness: 0.92 });
  const cactusMat = new THREE.MeshStandardMaterial({ color: 0x3f7d3a, roughness: 0.85 });
  const cactusGeo = new THREE.CylinderGeometry(0.32, 0.38, 3.4, 8);

  for (let i = 0; i < 65; i++) {
    let rx = (rand() * 2 - 1) * (WORLD_LIMIT - 25);
    let rz = (rand() * 2 - 1) * (WORLD_LIMIT - 25);
    // Only place in off-road area
    if (Math.abs(rx) < CITY_LIMIT + 18 && Math.abs(rz) < CITY_LIMIT + 18) {
      if (Math.abs(rx) > Math.abs(rz)) {
        rx = Math.sign(rx || 1) * (CITY_LIMIT + 22 + rand() * (WORLD_LIMIT - CITY_LIMIT - 45));
      } else {
        rz = Math.sign(rz || 1) * (CITY_LIMIT + 22 + rand() * (WORLD_LIMIT - CITY_LIMIT - 45));
      }
    }

    const groundY = getOffroadTerrainHeight(rx, rz);
    if (i % 3 === 0) {
      // Boulder with collider
      const scale = 1.6 + rand() * 2.4;
      const rock = new THREE.Mesh(boulderGeo, boulderMat);
      rock.scale.set(scale * 1.1, scale * 0.78, scale);
      rock.position.set(rx, groundY + scale * 0.35, rz);
      rock.rotation.set(rand() * 2, rand() * 2, rand() * 2);
      rock.castShadow = true;
      rock.receiveShadow = true;
      scene.add(rock);

      colliders.push({
        minX: rx - scale * 0.85,
        maxX: rx + scale * 0.85,
        minZ: rz - scale * 0.85,
        maxZ: rz + scale * 0.85,
        height: groundY + scale * 1.2,
      });
      minimapBoulders.push({ x: rx, z: rz, r: scale });
    } else {
      // Desert cactus / scrub
      const cactus = new THREE.Mesh(cactusGeo, cactusMat);
      cactus.position.set(rx, groundY + 1.6, rz);
      cactus.castShadow = true;
      scene.add(cactus);
    }
  }

  // Outer perimeter low walls around the 1040m x 1040m world
  const wallHeight = 3.0;
  const wallThickness = 3;
  const wallLen = WORLD_LIMIT * 2 + wallThickness;
  const wallMat = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.85 });

  const walls = [
    { x: 0, z: -WORLD_LIMIT, w: wallLen, d: wallThickness },
    { x: 0, z: WORLD_LIMIT, w: wallLen, d: wallThickness },
    { x: -WORLD_LIMIT, z: 0, w: wallThickness, d: wallLen },
    { x: WORLD_LIMIT, z: 0, w: wallThickness, d: wallLen },
  ];

  for (const w of walls) {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w.w, wallHeight, w.d), wallMat);
    mesh.position.set(w.x, wallHeight / 2, w.z);
    mesh.receiveShadow = true;
    scene.add(mesh);
    colliders.push({
      minX: w.x - w.w / 2,
      maxX: w.x + w.w / 2,
      minZ: w.z - w.d / 2,
      maxZ: w.z + w.d / 2,
      height: wallHeight + 20,
    });
  }

  function addBuilding(x, z, w, d, h) {
    const color = buildingPalette[Math.floor(rand() * buildingPalette.length)];
    const mat = new THREE.MeshStandardMaterial({
      color,
      roughness: 0.78,
      metalness: 0.1,
    });
    const mesh = new THREE.Mesh(buildingGeo, mat);
    mesh.scale.set(w, h, d);
    mesh.position.set(x, h / 2 + 0.3, z);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    scene.add(mesh);

    if (h > 26) {
      const cap = new THREE.Mesh(
        buildingGeo,
        new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.85 })
      );
      cap.scale.set(w * 0.7, 1.4, d * 0.7);
      cap.position.set(x, h + 0.3 + 0.7, z);
      scene.add(cap);
    }

    colliders.push({
      minX: x - w / 2,
      maxX: x + w / 2,
      minZ: z - d / 2,
      maxZ: z + d / 2,
      height: h,
    });
    minimapBuildings.push({ x, z, w, d, color: '#' + color.toString(16).padStart(6, '0') });
  }

  function addPalmTree(x, z) {
    const group = new THREE.Group();
    group.position.set(x, 0.3, z);
    const trunk = new THREE.Mesh(trunkGeo, trunkMat);
    trunk.position.y = 2.6;
    trunk.castShadow = true;
    group.add(trunk);

    const frond = new THREE.Mesh(frondGeo, frondMat);
    frond.position.y = 5.4;
    frond.castShadow = true;
    group.add(frond);
    scene.add(group);
  }

  function addLamp(x, z) {
    const pole = new THREE.Mesh(lampPoleGeo, lampPoleMat);
    pole.position.set(x, 0.3 + 2.25, z);
    scene.add(pole);

    const bulb = new THREE.Mesh(lampBulbGeo, lampBulbMat);
    bulb.position.set(x, 0.3 + 4.5, z);
    scene.add(bulb);
  }

  function addRamp(x, z, width, length, height, dirZ) {
    const baseH = getOffroadTerrainHeight(x, z);
    const shape = new THREE.Shape();
    shape.moveTo(0, 0);
    shape.lineTo(length, 0);
    shape.lineTo(length, height);
    shape.closePath();

    const geo = new THREE.ExtrudeGeometry(shape, { depth: width, bevelEnabled: false });
    geo.translate(-length / 2, 0, -width / 2);
    const mat = new THREE.MeshStandardMaterial({
      color: 0xf59e0b,
      roughness: 0.65,
      metalness: 0.15,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(x, baseH, z);
    mesh.rotation.y = dirZ === -1 ? Math.PI / 2 : -Math.PI / 2;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    scene.add(mesh);

    ramps.push({
      x,
      z,
      baseH,
      halfW: width / 2,
      halfL: length / 2,
      height,
      dirZ,
    });
  }

  function getGroundHeight(x, z) {
    let h = getOffroadTerrainHeight(x, z);
    for (const r of ramps) {
      if (Math.abs(x - r.x) <= r.halfW && Math.abs(z - r.z) <= r.halfL) {
        const localZ = z - r.z;
        const t =
          r.dirZ === -1
            ? (r.halfL - localZ) / (r.halfL * 2)
            : (localZ + r.halfL) / (r.halfL * 2);
        const rampH = r.baseH + Math.max(0, Math.min(1, t)) * r.height;
        if (rampH > h) h = rampH;
      }
    }
    return h;
  }

  return {
    colliders,
    minimapBuildings,
    minimapBoulders,
    roadCoords,
    ramps,
    getGroundHeight,
  };
}
