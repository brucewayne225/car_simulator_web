import { CITY_LIMIT } from './world.js';

export class SoundEngine {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.started = false;
    this.engineOsc = null;
    this.engineGain = null;
    this.skidGain = null;
    this.hornOsc = null;
    this.hornGain = null;
  }

  init() {
    if (this.started) return;
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;

    this.ctx = new AudioCtx();
    this.started = true;

    // Engine hum (sawtooth through lowpass)
    this.engineOsc = this.ctx.createOscillator();
    this.engineOsc.type = 'sawtooth';
    this.engineOsc.frequency.value = 55;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 240;

    this.engineGain = this.ctx.createGain();
    this.engineGain.gain.value = 0.04;

    this.engineOsc.connect(filter);
    filter.connect(this.engineGain);
    this.engineGain.connect(this.ctx.destination);
    this.engineOsc.start();

    // Tire screech noise
    const bufferSize = this.ctx.sampleRate;
    const noiseBuffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
    const data = noiseBuffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    const noise = this.ctx.createBufferSource();
    noise.buffer = noiseBuffer;
    noise.loop = true;

    const band = this.ctx.createBiquadFilter();
    band.type = 'bandpass';
    band.frequency.value = 1350;
    band.Q.value = 3.5;

    this.skidGain = this.ctx.createGain();
    this.skidGain.gain.value = 0;

    noise.connect(band);
    band.connect(this.skidGain);
    this.skidGain.connect(this.ctx.destination);
    noise.start();

    // Horn
    this.hornOsc = this.ctx.createOscillator();
    this.hornOsc.type = 'triangle';
    this.hornOsc.frequency.value = 340;
    this.hornGain = this.ctx.createGain();
    this.hornGain.gain.value = 0;
    this.hornOsc.connect(this.hornGain);
    this.hornGain.connect(this.ctx.destination);
    this.hornOsc.start();

    this._updateStatusLabel();
  }

  toggleMute() {
    this.muted = !this.muted;
    this._updateStatusLabel();
  }

  _updateStatusLabel() {
    const el = document.getElementById('audio-status');
    if (!el) return;
    if (!this.started) {
      el.textContent = 'SOUND: OFF (PRESS KEY)';
    } else {
      el.textContent = this.muted ? 'SOUND: MUTED' : 'SOUND: ON';
    }
  }

  update(speedMph, isDrifting, hornPressed) {
    if (!this.started || !this.ctx) return;
    const now = this.ctx.currentTime;

    if (this.muted) {
      this.engineGain.gain.setTargetAtTime(0, now, 0.05);
      this.skidGain.gain.setTargetAtTime(0, now, 0.05);
      this.hornGain.gain.setTargetAtTime(0, now, 0.02);
      return;
    }

    const rpmFreq = 48 + Math.min(130, speedMph * 1.45);
    this.engineOsc.frequency.setTargetAtTime(rpmFreq, now, 0.06);
    this.engineGain.gain.setTargetAtTime(0.035 + Math.min(0.04, speedMph * 0.0004), now, 0.08);

    this.skidGain.gain.setTargetAtTime(isDrifting ? 0.045 : 0, now, 0.04);
    this.hornGain.gain.setTargetAtTime(hornPressed ? 0.07 : 0, now, 0.02);
  }

  playImpact() {
    if (!this.started || !this.ctx || this.muted) return;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(110, this.ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(32, this.ctx.currentTime + 0.14);
    gain.gain.setValueAtTime(0.08, this.ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, this.ctx.currentTime + 0.15);
    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start();
    osc.stop(this.ctx.currentTime + 0.16);
  }
}

export class HUD {
  constructor() {
    this.speedEl = document.getElementById('speed-value');
    this.gearEl = document.getElementById('gear-value');
    this.healthEl = document.getElementById('health-bar-fill');
    this.healthValEl = document.getElementById('health-value');
    this.boostEl = document.getElementById('boost-bar-fill');
    this.airtimeEl = document.getElementById('airtime-badge');
    this.offroadEl = document.getElementById('offroad-badge');
    this.wreckedEl = document.getElementById('wrecked-banner');
    this.camEl = document.getElementById('cam-label');
    this.wantedStatusEl = document.getElementById('wanted-status');
    this.stars = Array.from(document.querySelectorAll('#wanted-stars .star'));

    this.minimapCanvas = document.getElementById('minimap');
    this.ctx = this.minimapCanvas.getContext('2d');
  }

  setCameraLabel(label) {
    this.camEl.textContent = `CAM: ${label}`;
  }

  update(player, world, traffic, wantedLevel, timeSec) {
    const mph = player.getSpeedMph();
    this.speedEl.textContent = mph;

    // Gear calculation
    const forwardSpeed =
      player.vx * -Math.sin(player.yaw) + player.vz * -Math.cos(player.yaw);
    if (mph < 2) {
      this.gearEl.textContent = 'N';
    } else if (forwardSpeed < -1) {
      this.gearEl.textContent = 'R';
    } else {
      const gear = Math.min(6, Math.max(1, Math.ceil(mph / 67)));
      this.gearEl.textContent = String(gear);
    }

    this.boostEl.style.width = `${Math.round(player.boost * 100)}%`;
    const hp = Math.round(player.health);
    this.healthEl.style.width = `${hp}%`;
    this.healthEl.style.backgroundColor = hp > 55 ? '#4ade80' : hp > 25 ? '#facc15' : '#ef4444';
    this.healthValEl.textContent = `${hp}%`;

    this.airtimeEl.classList.toggle('hidden', !player.isAirborne);
    this.offroadEl.classList.toggle('hidden', !player.isOffRoad);
    this.wreckedEl.classList.toggle('hidden', !player.wrecked);

    // Wanted stars
    const flash = wantedLevel > 0 && Math.floor(timeSec * 4) % 2 === 0;
    this.stars.forEach((star, idx) => {
      const active = idx < wantedLevel;
      star.classList.toggle('active', active);
      star.classList.toggle('flash', active && flash);
    });
    this.wantedStatusEl.classList.toggle('hidden', wantedLevel === 0);

    this._drawMinimap(player, world, traffic);
  }

  _drawMinimap(player, world, traffic) {
    const ctx = this.ctx;
    const size = this.minimapCanvas.width;
    const half = size / 2;
    const scale = 0.45; // zoomed slightly wider for larger map

    ctx.clearRect(0, 0, size, size);
    // Off-road desert background
    ctx.fillStyle = '#786244';
    ctx.fillRect(0, 0, size, size);

    ctx.save();
    ctx.translate(half, half);
    // Rotate minimap with player heading (GTA V style)
    ctx.rotate(player.yaw);

    // City asphalt core
    ctx.fillStyle = '#1f2937';
    const cOffX = (-CITY_LIMIT - player.x) * scale;
    const cOffZ = (-CITY_LIMIT - player.z) * scale;
    ctx.fillRect(cOffX, cOffZ, CITY_LIMIT * 2 * scale, CITY_LIMIT * 2 * scale);

    // Draw roads
    ctx.fillStyle = '#374151';
    for (const r of world.roadCoords) {
      const rx = (r - player.x) * scale;
      ctx.fillRect(rx - 8 * scale, cOffZ, 16 * scale, CITY_LIMIT * 2 * scale);
      const rz = (r - player.z) * scale;
      ctx.fillRect(cOffX, rz - 8 * scale, CITY_LIMIT * 2 * scale, 16 * scale);
    }

    // Draw buildings
    ctx.fillStyle = '#64748b';
    for (const b of world.minimapBuildings) {
      const bx = (b.x - player.x) * scale;
      const bz = (b.z - player.z) * scale;
      const bw = b.w * scale;
      const bd = b.d * scale;
      ctx.fillRect(bx - bw / 2, bz - bd / 2, bw, bd);
    }

    // Draw off-road boulders
    ctx.fillStyle = '#44403c';
    for (const rock of world.minimapBoulders) {
      const rx = (rock.x - player.x) * scale;
      const rz = (rock.z - player.z) * scale;
      ctx.beginPath();
      ctx.arc(rx, rz, Math.max(1.5, rock.r * scale), 0, Math.PI * 2);
      ctx.fill();
    }

    // Draw ramps
    ctx.fillStyle = '#f59e0b';
    for (const ramp of world.ramps) {
      const rx = (ramp.x - player.x) * scale;
      const rz = (ramp.z - player.z) * scale;
      ctx.fillRect(rx - ramp.halfW * scale, rz - ramp.halfL * scale, ramp.halfW * 2 * scale, ramp.halfL * 2 * scale);
    }

    // Draw traffic dots
    ctx.fillStyle = '#93c5fd';
    for (const car of traffic.cars) {
      const cx = (car.x - player.x) * scale;
      const cz = (car.z - player.z) * scale;
      ctx.beginPath();
      ctx.arc(cx, cz, 2.3, 0, Math.PI * 2);
      ctx.fill();
    }

    // Draw active police blips (red/blue)
    for (const cop of traffic.police) {
      if (!cop.active) continue;
      const cx = (cop.x - player.x) * scale;
      const cz = (cop.z - player.z) * scale;
      ctx.fillStyle = Math.sin(cop.sirenPhase) > 0 ? '#ef4444' : '#3b82f6';
      ctx.beginPath();
      ctx.arc(cx, cz, 3.6, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();

    // Player arrow in center (always pointing up)
    ctx.save();
    ctx.translate(half, half);
    ctx.fillStyle = '#4ade80';
    ctx.strokeStyle = '#052e16';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(0, -7);
    ctx.lineTo(5, 6);
    ctx.lineTo(0, 3);
    ctx.lineTo(-5, 6);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }
}
