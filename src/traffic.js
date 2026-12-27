import { createCarMesh } from './car.js';
import { CITY_LIMIT, WORLD_LIMIT } from './world.js';

const TRAFFIC_COLORS = [0x3b82f6, 0x10b981, 0xf59e0b, 0x8b5cf6, 0xe5e7eb, 0xec4899];

export class TrafficManager {
  constructor(scene, roadCoords) {
    this.scene = scene;
    this.roadCoords = roadCoords;
    this.cars = [];
    this.police = [];

    this._spawnTraffic(10);
    this._spawnPolice(2);
  }

  _spawnTraffic(count) {
    for (let i = 0; i < count; i++) {
      const color = TRAFFIC_COLORS[i % TRAFFIC_COLORS.length];
      const mesh = createCarMesh({ color });
      this.scene.add(mesh.root);

      const axis = i % 2 === 0 ? 'z' : 'x';
      const dir = i % 4 < 2 ? 1 : -1;
      const road = this.roadCoords[Math.floor(Math.random() * this.roadCoords.length)];
      const laneOffset = 3.8;

      let x, z, yaw;
      if (axis === 'z') {
        x = road + (dir === 1 ? -laneOffset : laneOffset);
        z = (Math.random() * 2 - 1) * (WORLD_LIMIT - 30);
        yaw = dir === -1 ? 0 : Math.PI;
      } else {
        z = road + (dir === 1 ? laneOffset : -laneOffset);
        x = (Math.random() * 2 - 1) * (WORLD_LIMIT - 30);
        yaw = dir === 1 ? -Math.PI / 2 : Math.PI / 2;
      }

      mesh.root.position.set(x, 0, z);
      mesh.root.rotation.y = yaw;

      this.cars.push({
        mesh,
        x,
        z,
        vx: 0,
        vz: 0,
        yaw,
        speed: 13 + Math.random() * 6,
        radius: 1.55,
        stunTimer: 0,
        turnCooldown: 0,
      });
    }
  }

  _spawnPolice(count) {
    for (let i = 0; i < count; i++) {
      const mesh = createCarMesh({ color: 0x111827, isPolice: true });
      mesh.root.visible = false;
      this.scene.add(mesh.root);
      this.police.push({
        mesh,
        active: false,
        x: 180,
        z: 180,
        vx: 0,
        vz: 0,
        yaw: 0,
        speed: 0,
        radius: 1.6,
        sirenPhase: i * Math.PI,
      });
    }
  }

  update(dt, player, wantedLevel, resolveBuildingCollision) {
    // Update civilian traffic
    for (const car of this.cars) {
      if (car.stunTimer > 0) {
        car.stunTimer -= dt;
        car.x += car.vx * dt;
        car.z += car.vz * dt;
        car.vx *= Math.max(0, 1 - 3 * dt);
        car.vz *= Math.max(0, 1 - 3 * dt);
      } else {
        const fx = -Math.sin(car.yaw);
        const fz = -Math.cos(car.yaw);
        car.vx = fx * car.speed;
        car.vz = fz * car.speed;
        car.x += car.vx * dt;
        car.z += car.vz * dt;

        // Wrap around city edges
        if (car.x > CITY_LIMIT - 10) car.x = -CITY_LIMIT + 12;
        if (car.x < -CITY_LIMIT + 10) car.x = CITY_LIMIT - 12;
        if (car.z > CITY_LIMIT - 10) car.z = -CITY_LIMIT + 12;
        if (car.z < -CITY_LIMIT + 10) car.z = CITY_LIMIT - 12;

        // Occasional intersection turns
        car.turnCooldown -= dt;
        if (car.turnCooldown <= 0) {
          const nearX = this.roadCoords.some((r) => Math.abs(car.x - r) < 1.2);
          const nearZ = this.roadCoords.some((r) => Math.abs(car.z - r) < 1.2);
          if (nearX && nearZ && Math.random() < 0.35) {
            car.yaw += (Math.random() < 0.5 ? 1 : -1) * (Math.PI / 2);
            car.turnCooldown = 2.5;
          }
        }
      }

      resolveBuildingCollision(car);

      car.mesh.root.position.set(car.x, 0, car.z);
      car.mesh.root.rotation.y = car.yaw;
      for (const w of car.mesh.wheels) {
        w.rotation.x -= (car.speed * dt) / 0.36;
      }
    }

    // Update police cruisers
    const desiredPolice = wantedLevel >= 3 ? 2 : wantedLevel >= 1 ? 1 : 0;
    for (let i = 0; i < this.police.length; i++) {
      const cop = this.police[i];
      if (i < desiredPolice) {
        if (!cop.active) {
          // Spawn at a road intersection ~85m away from player
          const angle = Math.random() * Math.PI * 2;
          cop.x = Math.max(-WORLD_LIMIT + 20, Math.min(WORLD_LIMIT - 20, player.x + Math.cos(angle) * 85));
          cop.z = Math.max(-WORLD_LIMIT + 20, Math.min(WORLD_LIMIT - 20, player.z + Math.sin(angle) * 85));
          cop.vx = 0;
          cop.vz = 0;
          cop.speed = 20;
          cop.active = true;
          cop.mesh.root.visible = true;
        }

        // Steer toward player
        const dx = player.x - cop.x;
        const dz = player.z - cop.z;
        const targetYaw = Math.atan2(-dx, -dz);
        let diff = targetYaw - cop.yaw;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;

        cop.yaw += Math.max(-2.6 * dt, Math.min(2.6 * dt, diff * 3.0 * dt));

        const targetSpeed = Math.min(44, 28 + wantedLevel * 3.5);
        cop.speed += (targetSpeed - cop.speed) * Math.min(1, 2.2 * dt);

        cop.vx = -Math.sin(cop.yaw) * cop.speed;
        cop.vz = -Math.cos(cop.yaw) * cop.speed;
        cop.x += cop.vx * dt;
        cop.z += cop.vz * dt;

        resolveBuildingCollision(cop);

        cop.mesh.root.position.set(cop.x, 0, cop.z);
        cop.mesh.root.rotation.y = cop.yaw;
        for (const w of cop.mesh.wheels) {
          w.rotation.x -= (cop.speed * dt) / 0.36;
        }

        // Flash red & blue lightbar
        cop.sirenPhase += dt * 14;
        const redOn = Math.sin(cop.sirenPhase) > 0;
        cop.mesh.sirenRed.material.color.setHex(redOn ? 0xff2222 : 0x450a0a);
        cop.mesh.sirenBlue.material.color.setHex(!redOn ? 0x3b82f6 : 0x172554);
      } else {
        cop.active = false;
        cop.mesh.root.visible = false;
      }
    }
  }
}
