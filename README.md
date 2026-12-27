# LOS MINIMAL — 3D Open-World Car Simulation

A minimal, high-speed **GTA V-inspired 3D car simulation** built for the browser with **Three.js** (`0.170.0`) and vanilla ES Modules. Zero build tools required.

Drive up to **400 MPH** through a minimalist urban grid, launch off stunt ramps with slope-based jump physics and spring-damper suspension, evade police cruisers, or take your car off-road into the surrounding desert hills.

---

## Features

- **400 MPH Arcade-Sim Vehicle Physics** (`src/car.js`)
  - Smoothly rounded car chassis, cabin, spoiler, and 24-segment wheels.
  - Handbrake drifting (`Space`) with lateral grip modulation and rear-wheel tire smoke / off-road dirt dust.
  - Nitro boost (`Shift`) with rechargeable boost gauge and speed-reactive camera FOV.
  - 3-step physics substepping (`src/main.js`) to prevent collision tunneling at top speed.
- **Accurate Jumping & Suspension** (`src/car.js`)
  - Slope-based ramp and hill launch velocity (`dGround / dt`) with clean lip detachment.
  - Realistic `16.5 m/s²` airborne gravity, trajectory-aligned pitch, and mid-air pitch/roll control.
  - Spring-damper suspension compression on landing, plus hard-landing damage on extreme impacts.
- **Crash Damage & Wrecked State** (`src/car.js`, `src/hud.js`)
  - High-speed collisions with buildings, boulders, perimeter walls, and traffic reduce car health (`100%` → `0%`).
  - Progressive visual denting, charred paint scuffing, and hood smoke below `55%` health.
  - Reaching `0%` triggers the **WRECKED** state (engine disabled, heavy smoke/embers) until repaired with `R`.
- **1,040m × 1,040m City & Off-Road Wilderness** (`src/world.js`)
  - **City Core** (`524m × 524m` / `CITY_LIMIT = 262`): 9×9 road grid with dashed lane markings, rounded sidewalks, skyscrapers, palm trees, street lamps, and stunt ramps.
  - **Off-Road Desert Zone** (`WORLD_LIMIT = 520`): Vertex-colored rolling dunes and hills, desert mega-ramps, cacti, and collidable boulders with looser dirt/sand traction and terrain-slope tilting.
- **Ambient Traffic & Police Pursuit** (`src/traffic.js`)
  - Autonomous civilian traffic following the city road grid and turning at intersections.
  - Ramming vehicles increases your **Wanted Level** (`1–5` stars) and dispatches **Police Cruisers** with flashing red/blue lightbars that actively pursue you until evaded.
- **GTA-Style Minimal HUD & Procedural Audio** (`src/hud.js`, `index.html`, `style.css`)
  - Rotating circular minimap displaying roads, buildings, boulders, ramps, traffic, police blips, and off-road terrain.
  - Digital speedometer (MPH), 6-speed gear indicator (`R`, `N`, `1–6`), health bar, nitro bar, and `AIRTIME!` / `OFF-ROAD` status badges.
  - Zero-dependency Web Audio API synthesizer for engine RPM hum, tire screech, horn, and crash impacts.

---

## Controls

| Key | Action |
| --- | --- |
| `W` `A` `S` `D` / Arrow Keys | Drive, Brake / Reverse, Steer (also controls mid-air pitch & roll) |
| `Space` | Handbrake / Drift |
| `Shift` | Nitro Boost |
| `C` | Cycle Camera (`CHASE`, `CLOSE`, `HOOD`, `TOP-DOWN`) |
| `L` | Toggle Headlights |
| `H` | Horn |
| `M` | Mute / Unmute Audio |
| `R` | Repair & Reset Car (clears Wanted Level) |

---

## Getting Started

Because the project uses native ES Modules (`<script type="importmap">`), serve the directory over a local HTTP server rather than opening `index.html` via `file://`.

### Option 1: Python
```bash
python3 -m http.server 8765
```
Then open [http://localhost:8765](http://localhost:8765) in your browser.

### Option 2: Node.js
```bash
npx serve . -l 8765
```

---

## Project Structure

```text
car_game_web/
├── index.html          # Viewport container, Three.js importmap, and HUD markup
├── style.css           # Translucent HUD panels, circular minimap, and wrecked overlay
├── README.md           # Project documentation
└── src/
    ├── main.js         # Scene, lighting, camera controller, physics loop, and collisions
    ├── world.js        # Deterministic city grid, off-road terrain mesh, ramps, and colliders
    ├── car.js          # Rounded 3D car builder, 400 MPH physics, jumping, and crash damage
    ├── traffic.js      # Grid-following civilian traffic and police pursuit AI
    └── hud.js          # Minimap canvas renderer, HUD bindings, and Web Audio synth
```

---

## Technical Notes

- **Dependencies**: Loads `three@0.170.0` via `unpkg.com` ES module importmap in `index.html` (requires an internet connection for the initial CDN fetch).
- **World Generation**: Uses a seeded PRNG (`mulberry32`) in `src/world.js` so the city skyline, props, and off-road boulders are deterministic across reloads.
- **Browser Support**: Works in modern Chromium, Firefox, and Safari browsers with WebGL2 and Web Audio API support.
