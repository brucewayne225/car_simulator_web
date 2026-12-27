import * as THREE from 'three';
import { isOffRoadPos } from './world.js';

function createRoundedBox(w, h, d, r = 0.14, segments = 3) {
  const shape = new THREE.Shape();
  const hw = w / 2 - r;
  const hh = h / 2 - r;
  shape.moveTo(-hw, -h / 2);
  shape.lineTo(hw, -h / 2);
  shape.quadraticCurveTo(w / 2, -h / 2, w / 2, -hh);
  shape.lineTo(w / 2, hh);
  shape.quadraticCurveTo(w / 2, h / 2, hw, h / 2);
  shape.lineTo(-hw, h / 2);
  shape.quadraticCurveTo(-w / 2, h / 2, -w / 2, hh);
  shape.lineTo(-w / 2, -hh);
  shape.quadraticCurveTo(-w / 2, -h / 2, -hw, -h / 2);

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: Math.max(0.01, d - r * 2),
    bevelEnabled: true,
    bevelSegments: segments,
    steps: 1,
    bevelSize: r,
    bevelThickness: r,
  });
  geo.center();
  return geo;
}

export function createCarMesh({
  color = 0xe11d48,
  isPolice = false,
  isPlayer = false,
} = {}) {
  const root = new THREE.Group();
  const bodyTilt = new THREE.Group(); // Handles pitch & roll suspension
  root.add(bodyTilt);

  const paintMat = new THREE.MeshStandardMaterial({
    color,
    roughness: 0.28,
    metalness: 0.48,
  });
  const darkMat = new THREE.MeshStandardMaterial({
    color: 0x18181b,
    roughness: 0.65,
    metalness: 0.25,
  });
  const glassMat = new THREE.MeshStandardMaterial({
    color: 0x0f172a,
    roughness: 0.12,
    metalness: 0.88,
  });

  // Lower chassis (smooth rounded edges)
  const chassis = new THREE.Mesh(createRoundedBox(2.05, 0.58, 4.4, 0.16, 4), paintMat);
  chassis.position.y = 0.58;
  chassis.castShadow = true;
  chassis.receiveShadow = true;
  bodyTilt.add(chassis);

  // Police white doors/roof accent
  if (isPolice) {
    const doorBand = new THREE.Mesh(
      createRoundedBox(2.08, 0.54, 1.9, 0.12, 3),
      new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.35 })
    );
    doorBand.position.set(0, 0.58, 0.05);
    bodyTilt.add(doorBand);
  }

  // Cabin (smooth rounded edges)
  const cabin = new THREE.Mesh(createRoundedBox(1.72, 0.52, 2.2, 0.16, 4), glassMat);
  cabin.position.set(0, 1.08, 0.15);
  cabin.castShadow = true;
  bodyTilt.add(cabin);

  // Roof cap
  const roof = new THREE.Mesh(
    createRoundedBox(1.64, 0.1, 1.65, 0.04, 2),
    isPolice ? new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.35 }) : paintMat
  );
  roof.position.set(0, 1.35, 0.18);
  bodyTilt.add(roof);

  // Sports spoiler for player
  if (isPlayer) {
    const spoilerWing = new THREE.Mesh(createRoundedBox(1.9, 0.08, 0.32, 0.03, 2), darkMat);
    spoilerWing.position.set(0, 1.08, 2.02);
    bodyTilt.add(spoilerWing);

    const strutGeo = new THREE.BoxGeometry(0.08, 0.22, 0.16);
    for (const sx of [-0.65, 0.65]) {
      const strut = new THREE.Mesh(strutGeo, darkMat);
      strut.position.set(sx, 0.94, 2.02);
      bodyTilt.add(strut);
    }
  }

  // Police lightbar
  let sirenRed = null;
  let sirenBlue = null;
  if (isPolice) {
    const barBase = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.1, 0.28), darkMat);
    barBase.position.set(0, 1.44, 0.15);
    bodyTilt.add(barBase);

    sirenRed = new THREE.Mesh(
      new THREE.BoxGeometry(0.5, 0.12, 0.26),
      new THREE.MeshBasicMaterial({ color: 0xef4444 })
    );
    sirenRed.position.set(-0.32, 1.47, 0.15);
    bodyTilt.add(sirenRed);

    sirenBlue = new THREE.Mesh(
      new THREE.BoxGeometry(0.5, 0.12, 0.26),
      new THREE.MeshBasicMaterial({ color: 0x3b82f6 })
    );
    sirenBlue.position.set(0.32, 1.47, 0.15);
    bodyTilt.add(sirenBlue);
  }

  // Headlights (front is -Z)
  const headMat = new THREE.MeshBasicMaterial({ color: 0xfef9c3 });
  const headGeo = new THREE.BoxGeometry(0.38, 0.14, 0.08);
  for (const sx of [-0.68, 0.68]) {
    const hl = new THREE.Mesh(headGeo, headMat);
    hl.position.set(sx, 0.62, -2.2);
    bodyTilt.add(hl);
  }

  // Brake lights (rear is +Z)
  const tailMat = new THREE.MeshBasicMaterial({ color: 0x7f1d1d });
  const tailGeo = new THREE.BoxGeometry(0.42, 0.14, 0.08);
  for (const sx of [-0.68, 0.68]) {
    const tl = new THREE.Mesh(tailGeo, tailMat);
    tl.position.set(sx, 0.64, 2.2);
    bodyTilt.add(tl);
  }

  // Optional real SpotLight for player headlights
  let headlightBeam = null;
  if (isPlayer) {
    headlightBeam = new THREE.SpotLight(0xfffbeb, 0, 55, Math.PI / 4.2, 0.45, 1.2);
    headlightBeam.position.set(0, 0.85, -2.1);
    const target = new THREE.Object3D();
    target.position.set(0, 0.1, -18);
    bodyTilt.add(target);
    headlightBeam.target = target;
    bodyTilt.add(headlightBeam);
  }

  // Wheels (smooth 24-segment cylinders)
  const wheelGeo = new THREE.CylinderGeometry(0.36, 0.36, 0.28, 24);
  wheelGeo.rotateZ(Math.PI / 2);
  const wheelMat = new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.85 });
  const rimGeo = new THREE.CylinderGeometry(0.2, 0.2, 0.3, 12);
  rimGeo.rotateZ(Math.PI / 2);
  const rimMat = new THREE.MeshStandardMaterial({ color: 0x9ca3af, metalness: 0.7, roughness: 0.3 });

  const wheelPositions = [
    { name: 'fl', x: -0.98, z: -1.35, front: true },
    { name: 'fr', x: 0.98, z: -1.35, front: true },
    { name: 'rl', x: -0.98, z: 1.35, front: false },
    { name: 'rr', x: 0.98, z: 1.35, front: false },
  ];

  const wheels = [];
  const frontPivots = [];

  for (const wp of wheelPositions) {
    const pivot = new THREE.Group();
    pivot.position.set(wp.x, 0.36, wp.z);

    const tire = new THREE.Mesh(wheelGeo, wheelMat);
    tire.castShadow = true;
    const rim = new THREE.Mesh(rimGeo, rimMat);
    tire.add(rim);

    pivot.add(tire);
    root.add(pivot);

    wheels.push(tire);
    if (wp.front) frontPivots.push(pivot);
  }

  // Ground contact shadow
  const shadowPlane = new THREE.Mesh(
    new THREE.PlaneGeometry(2.5, 4.9),
    new THREE.MeshBasicMaterial({
      color: 0x000000,
      transparent: true,
      opacity: 0.32,
      depthWrite: false,
    })
  );
  shadowPlane.rotation.x = -Math.PI / 2;
  shadowPlane.position.y = 0.03;
  root.add(shadowPlane);

  return {
    root,
    bodyTilt,
    chassis,
    cabin,
    paintMat,
    baseColor: color,
    wheels,
    frontPivots,
    tailMat,
    headMat,
    headlightBeam,
    sirenRed,
    sirenBlue,
    shadowPlane,
  };
}

export class CarPhysics {
  constructor(meshParts, startX = 0, startZ = 30, startYaw = 0) {
    this.mesh = meshParts;
    this.x = startX;
    this.y = 0;
    this.z = startZ;
    this.vx = 0;
    this.vy = 0;
    this.vz = 0;
    this.yaw = startYaw; // 0 = facing -Z
    this.steerAngle = 0;
    this.boost = 1.0; // 0..1
    this.isAirborne = false;
    this.isDrifting = false;
    this.isOffRoad = false;
    this.headlightsOn = false;
    this.health = 100;
    this.wrecked = false;
    this.airPitch = 0;
    this.airRoll = 0;
    this.suspOffset = 0;
    this.suspVel = 0;
    this.prevGroundH = 0;
    this.wasOnRamp = false;

    // Tuning (GTA V arcade-sim feel, 400 MPH top speed)
    this.maxSpeed = 178.81; // ~400 MPH (178.81 m/s * 2.237 = 400)
    this.accel = 68;
    this.reverseAccel = 26;
    this.brakeDecel = 72;
    this.turnRate = 2.6;
    this.radius = 1.55;

    this.mesh.root.position.set(this.x, this.y, this.z);
    this.mesh.root.rotation.y = this.yaw;
  }

  reset(x = 0, z = 30, yaw = 0) {
    this.x = x;
    this.y = 0;
    this.z = z;
    this.vx = 0;
    this.vy = 0;
    this.vz = 0;
    this.yaw = yaw;
    this.steerAngle = 0;
    this.isAirborne = false;
    this.isDrifting = false;
    this.isOffRoad = false;
    this.health = 100;
    this.wrecked = false;
    this.airPitch = 0;
    this.airRoll = 0;
    this.suspOffset = 0;
    this.suspVel = 0;
    this.prevGroundH = 0;
    this.wasOnRamp = false;
    this.mesh.chassis.scale.set(1, 1, 1);
    this.mesh.cabin.scale.set(1, 1, 1);
    this.mesh.chassis.rotation.set(0, 0, 0);
    this.mesh.paintMat.color.setHex(this.mesh.baseColor);
  }

  takeDamage(amount) {
    if (this.wrecked || amount <= 0) return;
    this.health = Math.max(0, this.health - amount);
    const dmgRatio = 1 - this.health / 100;

    // Visual denting & paint scuffing
    this.mesh.chassis.scale.set(
      1 + dmgRatio * 0.04,
      1 - dmgRatio * 0.08,
      1 - dmgRatio * 0.11
    );
    this.mesh.cabin.scale.set(1, 1 - dmgRatio * 0.08, 1 - dmgRatio * 0.05);
    this.mesh.chassis.rotation.z = Math.sin(dmgRatio * 12) * dmgRatio * 0.06;

    const base = new THREE.Color(this.mesh.baseColor);
    const charred = new THREE.Color(0x27272a);
    this.mesh.paintMat.color.copy(base).lerp(charred, dmgRatio * 0.65);

    if (this.health <= 0) {
      this.wrecked = true;
    }
  }

  update(dt, input, getGroundHeight) {
    const forwardX = -Math.sin(this.yaw);
    const forwardZ = -Math.cos(this.yaw);
    const rightX = Math.cos(this.yaw);
    const rightZ = -Math.sin(this.yaw);

    // Decompose velocity into forward and lateral components
    let forwardSpeed = this.vx * forwardX + this.vz * forwardZ;
    let lateralSpeed = this.vx * rightX + this.vz * rightZ;

    const throttle = this.wrecked ? 0 : (input.up ? 1 : 0) - (input.down ? 1 : 0);
    const steerInput = this.wrecked ? 0 : (input.left ? 1 : 0) - (input.right ? 1 : 0);
    const handbrake = this.wrecked || !!input.handbrake;
    const usingBoost = !this.wrecked && !!input.boost && this.boost > 0.02 && input.up && !this.isAirborne;

    if (usingBoost) {
      this.boost = Math.max(0, this.boost - dt * 0.35);
    } else {
      this.boost = Math.min(1, this.boost + dt * 0.12);
    }

    const groundH = getGroundHeight(this.x, this.z);
    const wasAirborne = this.isAirborne;
    const onGround = this.y <= groundH + 0.14 && this.vy <= 1.5;
    this.isAirborne = !onGround;
    this.isOffRoad = onGround && isOffRoadPos(this.x, this.z);

    if (onGround) {
      // Landing suspension compression & hard-landing damage
      if (wasAirborne && this.vy < -3) {
        const impactVy = -this.vy;
        this.suspVel -= Math.min(4.5, impactVy * 0.28);
        if (impactVy > 18) {
          this.takeDamage(Math.min(35, (impactVy - 16) * 1.4));
        }
      }

      // Longitudinal acceleration / braking
      if (throttle > 0) {
        if (forwardSpeed < -1) {
          forwardSpeed += this.brakeDecel * dt;
        } else {
          const boostMult = usingBoost ? 1.75 : 1.0;
          const offroadCap = this.isOffRoad ? 0.72 : 1.0;
          forwardSpeed += this.accel * boostMult * dt;
          if (forwardSpeed > this.maxSpeed * offroadCap) {
            forwardSpeed = this.maxSpeed * offroadCap;
          }
        }
      } else if (throttle < 0) {
        if (forwardSpeed > 1) {
          forwardSpeed -= this.brakeDecel * dt;
        } else {
          forwardSpeed -= this.reverseAccel * dt;
          if (forwardSpeed < -18) forwardSpeed = -18;
        }
      } else {
        // Rolling resistance (higher on dirt/sand)
        const drag = this.isOffRoad ? 1.75 : 1.15;
        forwardSpeed *= Math.max(0, 1 - drag * dt);
      }

      if (handbrake) {
        forwardSpeed *= Math.max(0, 1 - 1.8 * dt);
      }

      // Steering (smooth damping at high speeds)
      const speedFactor = Math.min(1, Math.abs(forwardSpeed) / 8);
      const steerDir = forwardSpeed >= -0.5 ? 1 : -1;
      const driftTurnBonus = handbrake ? 1.35 : 1.0;
      const highSpeedDamp = 1 - 0.55 * Math.min(1, Math.abs(forwardSpeed) / this.maxSpeed);

      this.yaw += steerInput * this.turnRate * driftTurnBonus * highSpeedDamp * speedFactor * steerDir * dt;

      // Lateral grip (lower on dirt/off-road and when handbraking => drift!)
      const lateralGrip = handbrake ? 1.9 : this.isOffRoad ? 5.2 : 9.5;
      lateralSpeed *= Math.max(0, 1 - lateralGrip * dt);

      this.isDrifting =
        (handbrake && Math.abs(forwardSpeed) > 8) ||
        (Math.abs(lateralSpeed) > 4.5 && Math.abs(forwardSpeed) > 10);

      // Reconstruct world velocity
      this.vx = forwardX * forwardSpeed + rightX * lateralSpeed;
      this.vz = forwardZ * forwardSpeed + rightZ * lateralSpeed;

      // True slope-based ramp & hill launch physics
      const horizSpeed = Math.hypot(this.vx, this.vz);
      const nextX = this.x + this.vx * dt;
      const nextZ = this.z + this.vz * dt;
      const nextGroundH = getGroundHeight(nextX, nextZ);
      const dGround = nextGroundH - groundH;

      this.y = groundH;

      if (horizSpeed > 6 && dGround > 0.002) {
        // Climbing a ramp or hill: vertical velocity matches terrain slope
        const slopeVy = dGround / dt;
        // Clamp to physically plausible launch (max ~35 deg ramp angle)
        this.vy = Math.min(horizSpeed * 0.65, slopeVy);
      } else if (horizSpeed > 10 && dGround < -0.15 && (groundH - nextGroundH) > 0.5 * 16.5 * dt * dt + 0.12) {
        // Cresting a ramp lip or sharp hill drop-off: detach cleanly into air!
        const prevSlopeVy = Math.max(0, (groundH - this.prevGroundH) / dt);
        this.vy = Math.min(horizSpeed * 0.65, Math.max(prevSlopeVy, horizSpeed * 0.22));
      } else {
        this.vy = 0;
      }

      this.prevGroundH = groundH;
    } else {
      // Airborne gravity (realistic arcade-sim arc)
      this.vy -= 16.5 * dt;
      this.isDrifting = false;
      // Slight aerodynamic drag
      this.vx *= Math.max(0, 1 - 0.08 * dt);
      this.vz *= Math.max(0, 1 - 0.08 * dt);

      // Subtle GTA V-style mid-air pitch & roll control
      if (!this.wrecked) {
        this.airPitch += throttle * 0.85 * dt;
        this.airRoll += steerInput * 0.65 * dt;
        this.airPitch = Math.max(-0.55, Math.min(0.55, this.airPitch));
        this.airRoll = Math.max(-0.45, Math.min(0.45, this.airRoll));
      }
    }

    // Spring-damper suspension update
    const suspStiffness = 110;
    const suspDamping = 14;
    const suspAccel = -suspStiffness * this.suspOffset - suspDamping * this.suspVel;
    this.suspVel += suspAccel * dt;
    this.suspOffset = Math.max(-0.28, Math.min(0.22, this.suspOffset + this.suspVel * dt));

    // Integrate position
    this.x += this.vx * dt;
    this.z += this.vz * dt;
    this.y += this.vy * dt;

    const newGroundH = getGroundHeight(this.x, this.z);
    if (this.y <= newGroundH) {
      if (this.isAirborne && this.vy < -3) {
        const impactVy = -this.vy;
        this.suspVel -= Math.min(4.5, impactVy * 0.28);
        if (impactVy > 18) {
          this.takeDamage(Math.min(35, (impactVy - 16) * 1.4));
        }
      }
      this.y = newGroundH;
      if (this.vy < 0) this.vy = 0;
      this.airPitch *= Math.max(0, 1 - 8 * dt);
      this.airRoll *= Math.max(0, 1 - 8 * dt);
    }

    // Visual updates: steering, wheel spin, body roll/pitch, brake lights
    const targetSteer = steerInput * 0.42;
    this.steerAngle += (targetSteer - this.steerAngle) * Math.min(1, 14 * dt);
    for (const p of this.mesh.frontPivots) {
      p.rotation.y = this.steerAngle;
    }

    const wheelSpin = (forwardSpeed * dt) / 0.36;
    for (const w of this.mesh.wheels) {
      w.rotation.x -= wheelSpin;
    }

    // Terrain/ramp slope + airborne trajectory + suspension roll & pitch
    let targetPitch = throttle * 0.035;
    let targetRoll = -steerInput * Math.min(1, Math.abs(forwardSpeed) / 22) * 0.07;

    if (this.y <= newGroundH + 0.14) {
      const hFront = getGroundHeight(this.x + forwardX * 2.0, this.z + forwardZ * 2.0);
      const hBack = getGroundHeight(this.x - forwardX * 2.0, this.z - forwardZ * 2.0);
      const hRight = getGroundHeight(this.x + rightX * 1.2, this.z + rightZ * 1.2);
      const hLeft = getGroundHeight(this.x - rightX * 1.2, this.z - rightZ * 1.2);
      targetPitch += Math.atan2(hFront - hBack, 4.0);
      targetRoll += Math.atan2(hLeft - hRight, 2.4);
    } else {
      const horizSpd = Math.max(4, Math.hypot(this.vx, this.vz));
      const flightPitch = Math.atan2(this.vy, horizSpd);
      targetPitch = Math.max(-0.6, Math.min(0.6, flightPitch + this.airPitch));
      targetRoll = this.airRoll;
    }

    this.mesh.bodyTilt.position.y = this.suspOffset;
    this.mesh.bodyTilt.rotation.z += (targetRoll - this.mesh.bodyTilt.rotation.z) * Math.min(1, 10 * dt);
    this.mesh.bodyTilt.rotation.x += (targetPitch - this.mesh.bodyTilt.rotation.x) * Math.min(1, 10 * dt);

    // Brake / reverse tail light glow
    const braking = (throttle < 0 && forwardSpeed > 1) || handbrake || (throttle < 0 && forwardSpeed <= 1);
    this.mesh.tailMat.color.setHex(braking ? 0xff2222 : 0x7f1d1d);

    // Sync Three.js transform
    this.mesh.root.position.set(this.x, this.y, this.z);
    this.mesh.root.rotation.y = this.yaw;

    // Keep contact shadow on the ground beneath the car
    this.mesh.shadowPlane.position.y = Math.max(0.03, newGroundH - this.y + 0.03);
    const heightFade = Math.max(0.08, 0.32 - (this.y - newGroundH) * 0.04);
    this.mesh.shadowPlane.material.opacity = heightFade;
  }

  getSpeedMph() {
    return Math.round(Math.hypot(this.vx, this.vz) * 2.237);
  }
}
