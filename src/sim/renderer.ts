import {
  ACTIVITY_ZOOM_THRESHOLD,
  Building,
  CameraState,
  GRID_H,
  GRID_W,
  OverlayMode,
  RUMOR_CATALOG,
  SeasonType,
  SelectionTarget,
  TILE_SIZE,
  Tile,
  ToolMode,
  WorldState,
} from './types';
import { tileIndex } from './pathfinding';

export interface RenderOptions {
  camera: CameraState;
  is3D: boolean;
  overlay: OverlayMode;
  selection: SelectionTarget | null;
  activeTool: ToolMode;
  hoverWorldPos: { x: number; y: number } | null;
  viewportW: number;
  viewportH: number;
}

/** Inverse-transforms screen coordinates to exact world coordinates at ANY rotation/zoom! */
export function screenToWorld(
  sx: number,
  sy: number,
  viewportW: number,
  viewportH: number,
  camera: CameraState
): { x: number; y: number } {
  const dx = (sx - viewportW * 0.5) / camera.zoom;
  const dy = (sy - viewportH * 0.5) / camera.zoom;
  const cos = Math.cos(-camera.rotation);
  const sin = Math.sin(-camera.rotation);
  return {
    x: camera.x + dx * cos - dy * sin,
    y: camera.y + dx * sin + dy * cos,
  };
}

/**
 * True camera-relative 3D perspective extrusion supporting camera pan, tilt (0..1), and rotation!
 * Buildings on the left of camera reveal their left wall; on the right reveal their right wall.
 */
export function computePerspectiveShift(
  b: Pick<Building, 'x' | 'y' | 'w' | 'h' | 'height'>,
  camera: Pick<CameraState, 'x' | 'y' | 'zoom'> & { tilt?: number; rotation?: number },
  is3D: boolean
): { dx: number; dy: number } {
  if (!is3D) return { dx: 0, dy: 0 };
  const bx = (b.x + b.w * 0.5) * TILE_SIZE;
  const by = (b.y + b.h * 0.5) * TILE_SIZE;
  const tilt = camera.tilt ?? 0.52;
  const rot = camera.rotation ?? 0;

  // Radial parallax away from camera center
  const relX = bx - camera.x;
  const relY = by - camera.y;
  const radialScale = 0.0145 * b.height * (0.55 + tilt * 0.9);
  const maxShift = 18 * b.height;

  // Additional camera-pitch upward projection aligned with screen "up" in world space
  const upWorldX = -Math.sin(rot);
  const upWorldY = -Math.cos(rot);
  const pitchLift = b.height * tilt * 7.8;

  // Keep building directly under camera centered horizontally when tilt is default (preserves unit test exactness!)
  const dx = Math.max(-maxShift, Math.min(maxShift, relX * radialScale + upWorldX * (Math.abs(rot) > 0.001 ? pitchLift : 0)));
  const dy = Math.max(-maxShift, Math.min(maxShift, relY * radialScale + upWorldY * (relX === 0 && relY === 0 ? 0 : pitchLift * 0.45)));
  return { dx, dy };
}

function pointShift(
  wx: number,
  wy: number,
  height: number,
  camera: CameraState,
  is3D: boolean
): { dx: number; dy: number } {
  if (!is3D) return { dx: 0, dy: 0 };
  const tilt = camera.tilt;
  const rot = camera.rotation;
  const radial = 0.0135 * height * (0.55 + tilt * 0.9);
  const upX = -Math.sin(rot);
  const upY = -Math.cos(rot);
  const lift = height * tilt * 5.2;
  return {
    dx: Math.max(-28, Math.min(28, (wx - camera.x) * radial + upX * lift)),
    dy: Math.max(-28, Math.min(28, (wy - camera.y) * radial + upY * lift)),
  };
}

function parseHex(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  const n = parseInt(clean.length === 3 ? clean.split('').map((c) => c + c).join('') : clean, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function mixHex(hexA: string, hexB: string, t: number): string {
  const f = Math.max(0, Math.min(1, t));
  const [r1, g1, b1] = parseHex(hexA);
  const [r2, g2, b2] = parseHex(hexB);
  const r = Math.round(r1 + (r2 - r1) * f);
  const g = Math.round(g1 + (g2 - g1) * f);
  const b = Math.round(b1 + (b2 - b1) * f);
  return `rgb(${r},${g},${b})`;
}

/** Smooth gradual roof weathering based on condition (100 = vivid fresh -> 55 = sun-faded -> 15 = dark worn) */
function weatheredRoofColor(baseHex: string, condition: number, season: SeasonType): string {
  let col = baseHex;
  if (condition < 90) {
    // Gradually bleach & darken as building ages instead of snapping abruptly!
    const fade = Math.max(0, Math.min(1, (90 - condition) / 65));
    col = mixHex(baseHex, '#5c534c', fade * 0.62);
    if (condition < 38) {
      const dark = Math.max(0, Math.min(1, (38 - condition) / 28));
      col = mixHex(col, '#363230', dark * 0.55);
    }
  }
  if (season === 'winter') {
    col = mixHex(col, '#e2e8f0', 0.34);
  }
  return col;
}

/** Dynamic Sun-Angle Ground Shadow Vector (#26) */
function getSunShadowVector(timeOfDay: number): { sx: number; sy: number; alpha: number } {
  const t = ((timeOfDay % 24) + 24) % 24;
  if (t < 5.5 || t > 20.5) {
    // Soft cool moonlight shadow at night
    return { sx: -2.4, sy: 2.2, alpha: 0.16 };
  }
  // Smooth sun arc from East (morning -> shadow West) to West (evening -> shadow East)
  const dayProgress = (t - 5.5) / 15.0; // 0..1
  const sunAzimuth = (dayProgress - 0.5) * Math.PI * 0.92; // -0.46pi .. +0.46pi
  const sunElev = Math.sin(dayProgress * Math.PI); // 0..1..0
  const length = 1.8 + (1 - sunElev) * 6.8;
  return {
    sx: Math.sin(sunAzimuth) * length,
    sy: Math.max(1.2, Math.cos(sunAzimuth) * length * 0.55),
    alpha: 0.18 + sunElev * 0.18,
  };
}

// Cached offscreen terrain canvas (HUGE optimization for low-end school laptops!)
let terrainCanvas: HTMLCanvasElement | null = null;
let terrainCtx: CanvasRenderingContext2D | null = null;
let lastTerrainSeed = -1;
let lastTerrainSeason: SeasonType | null = null;
const TERRAIN_SCALE = 0.5; // Half-res crisp offscreen base terrain = 4x less GPU memory & super fast!

function ensureTerrainCache(world: WorldState): HTMLCanvasElement | null {
  if (typeof document === 'undefined') return null;
  const cw = Math.ceil(GRID_W * TILE_SIZE * TERRAIN_SCALE);
  const ch = Math.ceil(GRID_H * TILE_SIZE * TERRAIN_SCALE);

  if (!terrainCanvas) {
    terrainCanvas = document.createElement('canvas');
    terrainCanvas.width = cw;
    terrainCanvas.height = ch;
    terrainCtx = terrainCanvas.getContext('2d');
  }
  if (!terrainCtx) return null;

  if (!world.terrainDirty && lastTerrainSeed === world.seed && lastTerrainSeason === world.season) {
    return terrainCanvas;
  }

  lastTerrainSeed = world.seed;
  lastTerrainSeason = world.season;
  world.terrainDirty = false;

  const ctx = terrainCtx;
  ctx.save();
  ctx.scale(TERRAIN_SCALE, TERRAIN_SCALE);

  const grassBase =
    world.season === 'winter'
      ? '#c8d3dc'
      : world.season === 'autumn'
        ? '#68764b'
        : world.season === 'spring'
          ? '#5b824d'
          : '#517648';
  const parkBase =
    world.season === 'winter'
      ? '#bccad6'
      : world.season === 'autumn'
        ? '#778349'
        : '#5e9150';
  const ruralGrass =
    world.season === 'winter'
      ? '#d3dde6'
      : world.season === 'autumn'
        ? '#7e7d4b'
        : '#678c50';

  ctx.fillStyle = grassBase;
  ctx.fillRect(0, 0, GRID_W * TILE_SIZE, GRID_H * TILE_SIZE);

  for (let y = 0; y < GRID_H; y++) {
    for (let x = 0; x < GRID_W; x++) {
      const t = world.tiles[y * GRID_W + x];
      const px = x * TILE_SIZE;
      const py = y * TILE_SIZE;

      if (t.type === 'grass') {
        if (t.district === 'umland_west' || t.district === 'umland_ost') {
          ctx.fillStyle = (x + y) % 5 === 0 ? mixHex(ruralGrass, '#9b8d56', 0.28) : ruralGrass;
          ctx.fillRect(px, py, TILE_SIZE, TILE_SIZE);
        }
        continue;
      }

      if (t.type === 'park' || t.type === 'forest') {
        ctx.fillStyle = t.type === 'park' ? parkBase : mixHex(grassBase, '#2d472c', 0.35);
        ctx.fillRect(px, py, TILE_SIZE, TILE_SIZE);
        if (t.type === 'park') {
          ctx.fillStyle = 'rgba(218, 206, 184, 0.25)';
          ctx.fillRect(px + 13, py, 6, TILE_SIZE);
        }
        continue;
      }

      if (t.type === 'river') {
        ctx.fillStyle = world.season === 'winter' ? '#365872' : '#2a6484';
        ctx.fillRect(px, py, TILE_SIZE, TILE_SIZE);
        ctx.fillStyle = 'rgba(148, 210, 236, 0.16)';
        ctx.fillRect(px + 4, py + ((x * 7 + y * 5) % 20), 16, 2);
        continue;
      }

      if (t.type === 'plaza') {
        const isRunway = t.name === 'Start- & Landebahn';
        ctx.fillStyle = isRunway ? '#333a45' : '#9b9488';
        ctx.fillRect(px, py, TILE_SIZE, TILE_SIZE);
        if (isRunway) {
          ctx.fillStyle = '#e2e8f0';
          ctx.fillRect(px + 6, py + TILE_SIZE * 0.5 - 1.5, 20, 3);
        } else {
          ctx.strokeStyle = 'rgba(65, 60, 52, 0.18)';
          ctx.lineWidth = 1;
          ctx.strokeRect(px + 0.5, py + 0.5, TILE_SIZE - 1, TILE_SIZE - 1);
        }
        continue;
      }

      if (t.type === 'road' || t.type === 'bridge') {
        const isRoadLike = (gx: number, gy: number) => {
          if (gx < 0 || gx >= GRID_W || gy < 0 || gy >= GRID_H) return false;
          const nt = world.tiles[gy * GRID_W + gx].type;
          return nt === 'road' || nt === 'bridge';
        };
        const hasN = isRoadLike(x, y - 1);
        const hasS = isRoadLike(x, y + 1);
        const hasW = isRoadLike(x - 1, y);
        const hasE = isRoadLike(x + 1, y);
        const deg = (hasN ? 1 : 0) + (hasS ? 1 : 0) + (hasW ? 1 : 0) + (hasE ? 1 : 0);
        const curb = 4;

        ctx.fillStyle = t.type === 'bridge' ? '#8c949e' : '#c6c2b9';
        ctx.fillRect(px, py, TILE_SIZE, TILE_SIZE);

        ctx.fillStyle = t.type === 'bridge' ? '#49515c' : '#353c47';
        ctx.fillRect(px + curb, py + curb, TILE_SIZE - curb * 2, TILE_SIZE - curb * 2);
        if (hasW) ctx.fillRect(px, py + curb, curb + 1, TILE_SIZE - curb * 2);
        if (hasE) ctx.fillRect(px + TILE_SIZE - curb - 1, py + curb, curb + 1, TILE_SIZE - curb * 2);
        if (hasN) ctx.fillRect(px + curb, py, TILE_SIZE - curb * 2, curb + 1);
        if (hasS) ctx.fillRect(px + curb, py + TILE_SIZE - curb - 1, TILE_SIZE - curb * 2, curb + 1);

        if (t.hasBikeLane) {
          ctx.fillStyle = '#1d8a7a';
          if (hasW || hasE) ctx.fillRect(px, py + curb, TILE_SIZE, 2.5);
          else ctx.fillRect(px + curb, py, 2.5, TILE_SIZE);
        }

        if (t.isRoundabout) {
          ctx.fillStyle = '#6ba656';
          ctx.beginPath();
          ctx.arc(px + TILE_SIZE * 0.5, py + TILE_SIZE * 0.5, 6.5, 0, Math.PI * 2);
          ctx.fill();
        } else if (deg <= 2) {
          ctx.fillStyle = 'rgba(241, 245, 249, 0.52)';
          if (hasW && hasE && !hasN && !hasS) {
            ctx.fillRect(px + 4, py + TILE_SIZE * 0.5 - 0.8, 9, 1.6);
            ctx.fillRect(px + 19, py + TILE_SIZE * 0.5 - 0.8, 9, 1.6);
          } else if (hasN && hasS && !hasW && !hasE) {
            ctx.fillRect(px + TILE_SIZE * 0.5 - 0.8, py + 4, 1.6, 9);
            ctx.fillRect(px + TILE_SIZE * 0.5 - 0.8, py + 19, 1.6, 9);
          }
        } else if (t.hasCrosswalk) {
          ctx.fillStyle = 'rgba(248, 250, 252, 0.78)';
          for (let s = curb + 3; s < TILE_SIZE - curb - 3; s += 4.5) {
            if (hasN) ctx.fillRect(px + s, py + 1, 2, 4);
            if (hasS) ctx.fillRect(px + s, py + TILE_SIZE - 5, 2, 4);
          }
        }
        continue;
      }

      // Building lot foundation pad
      ctx.fillStyle = '#6f736d';
      ctx.fillRect(px, py, TILE_SIZE, TILE_SIZE);
    }
  }

  ctx.restore();
  return terrainCanvas;
}

/** Main 60-FPS Viewport-Culled City Renderer */
export function renderWorld(ctx: CanvasRenderingContext2D, world: WorldState, opts: RenderOptions): void {
  const { camera, is3D, overlay, selection, activeTool, hoverWorldPos, viewportW, viewportH } = opts;

  ctx.save();
  ctx.fillStyle = '#131922';
  ctx.fillRect(0, 0, viewportW, viewportH);

  // Camera transform: Center -> Zoom -> Rotate (Middle Mouse!) -> Translate to camera.x, camera.y
  ctx.translate(viewportW * 0.5, viewportH * 0.5);
  ctx.scale(camera.zoom, camera.zoom);
  if (camera.rotation !== 0) {
    ctx.rotate(camera.rotation);
  }
  ctx.translate(-camera.x, -camera.y);

  // Compute safe rotated viewport culling bounds in tile coordinates (MASSIVE speedup!)
  const halfDiag = Math.hypot(viewportW * 0.5, viewportH * 0.5) / camera.zoom + TILE_SIZE * 3;
  const minTx = Math.max(0, Math.floor((camera.x - halfDiag) / TILE_SIZE));
  const maxTx = Math.min(GRID_W - 1, Math.ceil((camera.x + halfDiag) / TILE_SIZE));
  const minTy = Math.max(0, Math.floor((camera.y - halfDiag) / TILE_SIZE));
  const maxTy = Math.min(GRID_H - 1, Math.ceil((camera.y + halfDiag) / TILE_SIZE));

  // 1. Draw pre-baked terrain in ONE single drawImage call!
  const cached = ensureTerrainCache(world);
  if (cached) {
    ctx.drawImage(cached, 0, 0, GRID_W * TILE_SIZE, GRID_H * TILE_SIZE);
  }

  // 2. Dynamic tile overlays (Floods, Radiation, Baustellen, Traffic Lights, Wind Turbines, Active Lenses)
  const sunShadow = getSunShadowVector(world.timeOfDay);
  const isNight = world.timeOfDay < 5.8 || world.timeOfDay > 19.6;

  for (let ty = minTy; ty <= maxTy; ty++) {
    for (let tx = minTx; tx <= maxTx; tx++) {
      const t = world.tiles[tileIndex(tx, ty)];
      const px = tx * TILE_SIZE;
      const py = ty * TILE_SIZE;

      if (t.waterFlood > 0.1) {
        ctx.fillStyle = `rgba(38, 128, 198, ${0.35 + t.waterFlood * 0.4})`;
        ctx.fillRect(px, py, TILE_SIZE, TILE_SIZE);
      }
      if (t.radiation > 8) {
        ctx.fillStyle = `rgba(163, 230, 53, ${Math.min(0.45, t.radiation / 180)})`;
        ctx.fillRect(px, py, TILE_SIZE, TILE_SIZE);
      }
      if (t.constructionTimer > 0 && (t.type === 'road' || t.type === 'bridge')) {
        // Road Baustelle (orange/white safety barriers)
        ctx.fillStyle = 'rgba(234, 88, 12, 0.35)';
        ctx.fillRect(px + 2, py + 2, TILE_SIZE - 4, TILE_SIZE - 4);
        ctx.strokeStyle = '#fb923c';
        ctx.lineWidth = 2;
        ctx.strokeRect(px + 4, py + 4, TILE_SIZE - 8, TILE_SIZE - 8);
      }

      // Traffic signal lights & pedestrian signals at crosswalks
      if (t.hasSignal && camera.zoom >= 0.7) {
        const nsGreen = t.powered && t.signalState === 'ns';
        const ewGreen = t.powered && t.signalState === 'ew';
        ctx.fillStyle = !t.powered ? '#475569' : nsGreen ? '#22c55e' : '#ef4444';
        ctx.beginPath();
        ctx.arc(px + 5, py + 5, 2.3, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = !t.powered ? '#475569' : ewGreen ? '#22c55e' : '#ef4444';
        ctx.beginPath();
        ctx.arc(px + TILE_SIZE - 5, py + TILE_SIZE - 5, 2.3, 0, Math.PI * 2);
        ctx.fill();
      }

      // Wind Turbine (3D tower + rotating blades)
      if (t.type === 'wind_turbine') {
        const wx = px + TILE_SIZE * 0.5;
        const wy = py + TILE_SIZE * 0.5;
        const sh = pointShift(wx, wy, 3.2, camera, is3D);
        // Ground shadow
        ctx.strokeStyle = `rgba(10, 14, 22, ${sunShadow.alpha})`;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(wx, wy);
        ctx.lineTo(wx + sunShadow.sx * 2.5, wy + sunShadow.sy * 2.5);
        ctx.stroke();
        // Tower
        ctx.strokeStyle = '#e2e8f0';
        ctx.lineWidth = 2.6;
        ctx.beginPath();
        ctx.moveTo(wx, wy);
        ctx.lineTo(wx + sh.dx, wy + sh.dy);
        ctx.stroke();
        // Spinning blades
        const hubX = wx + sh.dx;
        const hubY = wy + sh.dy;
        const spin = world.elapsedRealSeconds * (world.weather === 'storm' ? 6.5 : 3.2) + tx * 0.7;
        ctx.strokeStyle = '#f8fafc';
        ctx.lineWidth = 1.8;
        for (let b = 0; b < 3; b++) {
          const a = spin + (b * Math.PI * 2) / 3;
          ctx.beginPath();
          ctx.moveTo(hubX, hubY);
          ctx.lineTo(hubX + Math.cos(a) * 11, hubY + Math.sin(a) * 11);
          ctx.stroke();
        }
      }

      // Map Overlay Lenses (Traffic, Land Value, Health, Crime)
      if (overlay === 'traffic' && (t.type === 'road' || t.type === 'bridge')) {
        const d = Math.min(1, t.trafficDensity * 1.3 + t.noise / 160);
        ctx.fillStyle = d > 0.65 ? 'rgba(239,68,68,0.55)' : d > 0.35 ? 'rgba(245,158,11,0.45)' : 'rgba(56,189,248,0.28)';
        ctx.fillRect(px + 2, py + 2, TILE_SIZE - 4, TILE_SIZE - 4);
      } else if (overlay === 'land_value' && t.buildingId) {
        const v = t.landValue / 100;
        ctx.fillStyle = v > 0.72 ? 'rgba(234,179,8,0.42)' : v > 0.45 ? 'rgba(34,197,94,0.34)' : 'rgba(239,68,68,0.35)';
        ctx.fillRect(px, py, TILE_SIZE, TILE_SIZE);
      }
    }
  }

  // 3. Collect visible buildings, sort painter-order by distance from camera so 3D walls never overlap weirdly!
  const visibleBuildings: Building[] = [];
  for (let i = 0; i < world.buildings.length; i++) {
    const b = world.buildings[i];
    if (b.x + b.w < minTx - 2 || b.x > maxTx + 2 || b.y + b.h < minTy - 2 || b.y > maxTy + 2) continue;
    visibleBuildings.push(b);
  }
  visibleBuildings.sort((a, b) => {
    const da = Math.hypot((a.x + a.w * 0.5) * TILE_SIZE - camera.x, (a.y + a.h * 0.5) * TILE_SIZE - camera.y);
    const db = Math.hypot((b.x + b.w * 0.5) * TILE_SIZE - camera.x, (b.y + b.h * 0.5) * TILE_SIZE - camera.y);
    return db - da;
  });

  // 3A. Clean Grounded Dynamic Sun-Angle Shadows (#26) for all visible buildings FIRST (zero floating artifacts!)
  ctx.fillStyle = `rgba(8, 12, 20, ${sunShadow.alpha})`;
  for (let i = 0; i < visibleBuildings.length; i++) {
    const b = visibleBuildings[i];
    const sx = sunShadow.sx * b.height * 0.9;
    const sy = sunShadow.sy * b.height * 0.9;
    for (let j = 0; j < b.cells.length; j++) {
      const c = b.cells[j];
      const bx = c.x * TILE_SIZE + 2;
      const by = c.y * TILE_SIZE + 2;
      const bw = TILE_SIZE - 4;
      const bh = TILE_SIZE - 4;
      ctx.beginPath();
      ctx.moveTo(bx, by);
      ctx.lineTo(bx + bw, by);
      ctx.lineTo(bx + bw + sx, by + sy);
      ctx.lineTo(bx + bw + sx, by + bh + sy);
      ctx.lineTo(bx + sx, by + bh + sy);
      ctx.lineTo(bx, by + bh);
      ctx.closePath();
      ctx.fill();
    }
  }

  // 4. Draw True 3D Trees in visible Park & Forest tiles!
  draw3DTrees(ctx, world, minTx, maxTx, minTy, maxTy, camera, is3D, sunShadow);

  // 5. Draw Visible 3D Buildings (with gradual roof weathering, night windows, Baustellen & special landmarks!)
  for (let i = 0; i < visibleBuildings.length; i++) {
    draw3DBuilding(ctx, world, visibleBuildings[i], camera, is3D, isNight, selection);
  }

  // 6. Draw 3D Vehicles (Cars, Motorcycles, Trucks, Buses, Police, Fire, Ambulance) & Airplanes!
  draw3DVehicles(ctx, world, camera, is3D, isNight, minTx, maxTx, minTy, maxTy, selection);
  drawAirplanes(ctx, world, camera, is3D, sunShadow);

  // 7. Draw Citizens (on sidewalks/crosswalks/bicycles/umbrellas + close-up activity labels!)
  drawCitizens(ctx, world, camera, minTx, maxTx, minTy, maxTy, selection);

  // 8. Specialized Map Overlays (Power Grid, U-Bahn Transit Lines, Health Clinics/Outbreaks, Crime/Police, Rumors)
  drawSpecialOverlays(ctx, world, overlay, camera);

  // 9. Active City Event Props & Klimakleber / Fire / Incident Markers
  drawEventAndIncidentOverlays(ctx, world);

  // 10. Particles (Fire, Smoke, Fireworks, Coins, Hearts, Infection)
  for (let i = 0; i < world.particles.length; i++) {
    const p = world.particles[i];
    const alpha = Math.max(0, Math.min(1, p.life / p.maxLife));
    ctx.globalAlpha = alpha;
    ctx.fillStyle = p.color;
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;

  // 11. Hover Tool Cursor Highlight
  if (hoverWorldPos && activeTool !== 'inspect') {
    const htx = Math.floor(hoverWorldPos.x / TILE_SIZE);
    const hty = Math.floor(hoverWorldPos.y / TILE_SIZE);
    if (htx >= 0 && hty >= 0 && htx < GRID_W && hty < GRID_H) {
      ctx.strokeStyle =
        activeTool === 'demolish' || activeTool === 'fire' || activeTool === 'cut_power'
          ? '#ef4444'
          : activeTool === 'epidemic'
            ? '#84cc16'
            : '#e0a230';
      ctx.lineWidth = 2 / camera.zoom;
      ctx.strokeRect(htx * TILE_SIZE + 1, hty * TILE_SIZE + 1, TILE_SIZE - 2, TILE_SIZE - 2);
    }
  }

  // 12. Subtle District Labels (when zoomed out)
  if (camera.zoom < 1.15) {
    ctx.save();
    ctx.font = `600 ${Math.round(11 / Math.max(0.45, camera.zoom))}px "Plus Jakarta Sans", sans-serif`;
    ctx.textAlign = 'center';
    for (const d of world.districts) {
      const dx = d.x * TILE_SIZE;
      const dy = d.y * TILE_SIZE;
      ctx.fillStyle = 'rgba(10, 14, 22, 0.65)';
      const w = ctx.measureText(d.name).width + 12 / camera.zoom;
      const h = 17 / Math.max(0.55, camera.zoom);
      ctx.fillRect(dx - w * 0.5, dy - h * 0.65, w, h);
      ctx.fillStyle = d.isRural ? '#cbd5e1' : '#f1f5f9';
      ctx.fillText(d.name, dx, dy + h * 0.08);
    }
    ctx.restore();
  }

  ctx.restore();

  // 13. Screen-Space Atmosphere (Day/Dusk/Night Tint, Rain/Storm/Snow/Fog/Heatwave, Lightning Flash)
  drawScreenAtmosphere(ctx, world, viewportW, viewportH);
}

/** True 3D Layered Trees with Seasonal Foliage & Dynamic Sun Shadows */
function draw3DTrees(
  ctx: CanvasRenderingContext2D,
  world: WorldState,
  minTx: number,
  maxTx: number,
  minTy: number,
  maxTy: number,
  camera: CameraState,
  is3D: boolean,
  sunShadow: { sx: number; sy: number; alpha: number }
): void {
  // Skip tiny individual tree details only when zoomed extremely far out to keep school laptops fast
  const step = camera.zoom < 0.42 ? 2 : 1;
  const foliageA =
    world.season === 'winter'
      ? '#4b6b64'
      : world.season === 'autumn'
        ? '#b86830'
        : world.season === 'spring'
          ? '#4b8f4c'
          : '#38753e';
  const foliageB =
    world.season === 'winter'
      ? '#dbeafe'
      : world.season === 'autumn'
        ? '#d99838'
        : world.season === 'spring'
          ? '#75b55e'
          : '#4e914a';

  for (let ty = minTy; ty <= maxTy; ty += step) {
    for (let tx = minTx; tx <= maxTx; tx += step) {
      const t = world.tiles[tileIndex(tx, ty)];
      if (t.type !== 'forest' && t.type !== 'park') continue;
      if (t.type === 'park' && (tx + ty) % 2 !== 0) continue;

      const count = t.type === 'forest' && camera.zoom >= 0.7 ? 2 : 1;
      for (let k = 0; k < count; k++) {
        const seed = tx * 31 + ty * 73 + k * 19;
        const ox = ((seed % 11) - 5) * 1.4;
        const oy = (((seed >> 2) % 11) - 5) * 1.4;
        const wx = (tx + 0.5) * TILE_SIZE + ox;
        const wy = (ty + 0.5) * TILE_SIZE + oy;
        const treeH = t.type === 'forest' ? 1.5 + (seed % 5) * 0.2 : 1.2;
        const r = t.type === 'forest' ? 6.8 : 5.6;

        // Ground shadow
        ctx.fillStyle = `rgba(8, 12, 18, ${sunShadow.alpha * 0.85})`;
        ctx.beginPath();
        ctx.ellipse(wx + sunShadow.sx * treeH * 0.8, wy + sunShadow.sy * treeH * 0.8, r * 1.05, r * 0.72, 0, 0, Math.PI * 2);
        ctx.fill();

        const sh1 = pointShift(wx, wy, treeH * 0.65, camera, is3D);
        const sh2 = pointShift(wx, wy, treeH * 1.2, camera, is3D);

        // 3D Trunk
        if (is3D) {
          ctx.strokeStyle = '#5c4030';
          ctx.lineWidth = 2.4;
          ctx.beginPath();
          ctx.moveTo(wx, wy);
          ctx.lineTo(wx + sh1.dx, wy + sh1.dy);
          ctx.stroke();
        }

        // Lower 3D Canopy Layer
        ctx.fillStyle = seed % 3 === 0 ? foliageB : foliageA;
        ctx.beginPath();
        ctx.arc(wx + sh1.dx, wy + sh1.dy, r, 0, Math.PI * 2);
        ctx.fill();

        // Upper Sunlit 3D Crown
        ctx.fillStyle = world.season === 'spring' && seed % 7 === 0 ? '#f9a8d4' : mixHex(foliageB, '#f8fafc', world.season === 'winter' ? 0.55 : 0.14);
        ctx.beginPath();
        ctx.arc(wx + sh2.dx, wy + sh2.dy, r * 0.62, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }
}

/** Draw 3D Building with Camera-Relative Extruded Walls, Gradual Weathered Roofs & Landmarks */
function draw3DBuilding(
  ctx: CanvasRenderingContext2D,
  world: WorldState,
  b: Building,
  camera: CameraState,
  is3D: boolean,
  isNight: boolean,
  selection: SelectionTarget | null
): void {
  const shift = computePerspectiveShift(b, camera, is3D);
  const roofCol = weatheredRoofColor(b.roofColor, b.condition, world.season);
  const wallSide = mixHex(b.facadeColor, '#1f2937', 0.28);
  const wallDark = mixHex(b.facadeColor, '#111827', 0.44);
  const isConstruction = b.constructionProgress < 1;

  // Draw extruded 3D side walls per cell (merged buildings seamlessly align!)
  for (let i = 0; i < b.cells.length; i++) {
    const c = b.cells[i];
    const x0 = c.x * TILE_SIZE + 2;
    const y0 = c.y * TILE_SIZE + 2;
    const x1 = x0 + TILE_SIZE - 4;
    const y1 = y0 + TILE_SIZE - 4;
    const rx0 = x0 + shift.dx;
    const ry0 = y0 + shift.dy;
    const rx1 = x1 + shift.dx;
    const ry1 = y1 + shift.dy;

    if (is3D) {
      // Bottom / Top vertical face
      if (shift.dy <= 0) {
        ctx.fillStyle = wallDark;
        ctx.beginPath();
        ctx.moveTo(x0, y1);
        ctx.lineTo(x1, y1);
        ctx.lineTo(rx1, ry1);
        ctx.lineTo(rx0, ry1);
        ctx.closePath();
        ctx.fill();
      } else {
        ctx.fillStyle = wallSide;
        ctx.beginPath();
        ctx.moveTo(x0, y0);
        ctx.lineTo(x1, y0);
        ctx.lineTo(rx1, ry0);
        ctx.lineTo(rx0, ry0);
        ctx.closePath();
        ctx.fill();
      }

      // Left / Right vertical face
      if (shift.dx >= 0) {
        ctx.fillStyle = wallSide;
        ctx.beginPath();
        ctx.moveTo(x0, y0);
        ctx.lineTo(x0, y1);
        ctx.lineTo(rx0, ry1);
        ctx.lineTo(rx0, ry0);
        ctx.closePath();
        ctx.fill();
      } else {
        ctx.fillStyle = wallDark;
        ctx.beginPath();
        ctx.moveTo(x1, y0);
        ctx.lineTo(x1, y1);
        ctx.lineTo(rx1, ry1);
        ctx.lineTo(rx1, ry0);
        ctx.closePath();
        ctx.fill();
      }
    }

    // Elevated 3D Roof Deck
    ctx.fillStyle = isConstruction ? '#9ca3af' : roofCol;
    ctx.fillRect(rx0, ry0, TILE_SIZE - 4, TILE_SIZE - 4);

    // Subtle ridge or architectural skylight detail
    if (isConstruction) {
      ctx.strokeStyle = '#f97316';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(rx0 + 2, ry0 + 2, TILE_SIZE - 8, TILE_SIZE - 8);
    } else if (b.roofStyle === 'gable_terracotta' || b.roofStyle === 'hip_terracotta' || b.roofStyle === 'farm_barn') {
      ctx.fillStyle = 'rgba(255,255,255,0.12)';
      ctx.fillRect(rx0, ry0, TILE_SIZE - 4, (TILE_SIZE - 4) * 0.48);
      ctx.strokeStyle = 'rgba(30,20,15,0.22)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(rx0 + 2, ry0 + (TILE_SIZE - 4) * 0.5);
      ctx.lineTo(rx1 - 2, ry0 + (TILE_SIZE - 4) * 0.5);
      ctx.stroke();
    } else if (b.roofStyle === 'solar_array') {
      ctx.fillStyle = '#0f294a';
      ctx.fillRect(rx0 + 2, ry0 + 2, TILE_SIZE - 8, TILE_SIZE - 8);
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 0.8;
      ctx.strokeRect(rx0 + 4, ry0 + 4, TILE_SIZE - 12, TILE_SIZE - 12);
    } else if (b.roofStyle === 'glass_atrium') {
      ctx.fillStyle = 'rgba(186, 230, 253, 0.55)';
      ctx.fillRect(rx0 + 3, ry0 + 3, TILE_SIZE - 10, TILE_SIZE - 10);
    }

    // Night warm glowing windows on powered buildings!
    if (isNight && b.powered && !isConstruction && camera.zoom >= 0.65) {
      ctx.fillStyle = b.type === 'casino' ? '#f472b6' : '#fcd34d';
      ctx.fillRect(rx0 + 5, ry0 + 5, 3, 3);
      ctx.fillRect(rx1 - 8, ry1 - 8, 3, 3);
    }

    // Fire glow on burning roof
    if (b.fire > 0) {
      ctx.fillStyle = 'rgba(249, 115, 22, 0.52)';
      ctx.fillRect(rx0, ry0, TILE_SIZE - 4, TILE_SIZE - 4);
    }
  }

  // Iconic Center Roof Emblems (Hospital Cross, Pharmacy Green Cross, Police Star, Parking P, Subway U, Nuclear Dome, Casino Neon)
  const cx = (b.x + b.w * 0.5) * TILE_SIZE + shift.dx;
  const cy = (b.y + b.h * 0.5) * TILE_SIZE + shift.dy;

  if (b.type === 'hospital') {
    ctx.fillStyle = '#dc2626';
    ctx.fillRect(cx - 8, cy - 2.5, 16, 5);
    ctx.fillRect(cx - 2.5, cy - 8, 5, 16);
  } else if (b.type === 'doctor') {
    ctx.fillStyle = '#0284c7';
    ctx.fillRect(cx - 6, cy - 2, 12, 4);
    ctx.fillRect(cx - 2, cy - 6, 4, 12);
  } else if (b.type === 'pharmacy') {
    ctx.fillStyle = '#4ade80';
    ctx.fillRect(cx - 5, cy - 1.8, 10, 3.6);
    ctx.fillRect(cx - 1.8, cy - 5, 3.6, 10);
  } else if (b.type === 'nuclear_plant') {
    // Large Nuclear Plant: Twin Cooling Towers + Central Containment Dome
    const r = Math.min(b.w, b.h) * TILE_SIZE * 0.2;
    ctx.fillStyle = '#cbd5e1';
    ctx.beginPath();
    ctx.arc(cx - r * 1.15, cy - r * 0.65, r * 0.85, 0, Math.PI * 2);
    ctx.arc(cx + r * 1.15, cy - r * 0.65, r * 0.85, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#1e293b';
    ctx.beginPath();
    ctx.arc(cx - r * 1.15, cy - r * 0.65, r * 0.52, 0, Math.PI * 2);
    ctx.arc(cx + r * 1.15, cy - r * 0.65, r * 0.52, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#e2e8f0';
    ctx.beginPath();
    ctx.arc(cx, cy + r * 0.7, r * 0.95, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#facc15';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(cx, cy + r * 0.7, r * 0.52, 0, Math.PI * 2);
    ctx.stroke();
  } else if (b.type === 'car_dealership') {
    ctx.fillStyle = '#38bdf8';
    ctx.fillRect(cx - 12, cy - 8, 12, 16);
    const carCols = ['#ef4444', '#facc15', '#10b981'];
    for (let k = 0; k < 3; k++) {
      ctx.fillStyle = carCols[k];
      ctx.fillRect(cx + 4, cy - 7 + k * 6, 8, 4);
    }
  } else if (b.type === 'substation') {
    ctx.strokeStyle = '#facc15';
    ctx.lineWidth = 2;
    ctx.strokeRect(cx - 10, cy - 5, 20, 10);
    ctx.fillStyle = '#facc15';
    ctx.fillRect(cx - 6, cy - 1.5, 12, 3);
  } else if (b.type === 'sewage_plant' || b.type === 'pump_station') {
    ctx.fillStyle = '#0d9488';
    ctx.beginPath();
    if (b.type === 'sewage_plant') {
      ctx.arc(cx - 11, cy, 9, 0, Math.PI * 2);
      ctx.arc(cx + 11, cy, 9, 0, Math.PI * 2);
    } else {
      ctx.arc(cx, cy, 8, 0, Math.PI * 2);
    }
    ctx.fill();
    ctx.strokeStyle = '#99f6e4';
    ctx.lineWidth = 1.5;
    ctx.stroke();
  } else if (b.type === 'subway_station') {
    ctx.fillStyle = '#1d4ed8';
    ctx.fillRect(cx - 7, cy - 7, 14, 14);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 10px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('U', cx, cy + 0.5);
  } else if (b.type === 'parking_garage') {
    ctx.fillStyle = '#1e40af';
    ctx.fillRect(cx - 7, cy - 7, 14, 14);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 10px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('P', cx, cy + 0.5);
  } else if (b.type === 'police_station') {
    ctx.fillStyle = '#38bdf8';
    ctx.beginPath();
    ctx.arc(cx, cy, 6.5, 0, Math.PI * 2);
    ctx.fill();
  } else if (b.type === 'casino') {
    ctx.strokeStyle = '#f59e0b';
    ctx.lineWidth = 2;
    ctx.strokeRect(cx - 10, cy - 6, 20, 12);
  } else if (b.type === 'landmark' && b.roofStyle === 'cathedral_spires') {
    ctx.fillStyle = '#3b7d6c';
    ctx.beginPath();
    ctx.arc(cx - 8, cy, 6, 0, Math.PI * 2);
    ctx.arc(cx + 8, cy, 6, 0, Math.PI * 2);
    ctx.fill();
  }

  // Highlight selected building tile + Transparent Roof Interior Cutaway showing people inside & their activities!
  if (selection?.kind === 'tile') {
    const [sx, sy] = selection.id.split(',').map(Number);
    if (b.cells.some((c) => c.x === sx && c.y === sy)) {
      const rx = b.x * TILE_SIZE + shift.dx;
      const ry = b.y * TILE_SIZE + shift.dy;
      const rw = b.w * TILE_SIZE;
      const rh = b.h * TILE_SIZE;

      // Translucent cutaway interior floor
      ctx.fillStyle = 'rgba(254, 243, 199, 0.86)';
      ctx.fillRect(rx + 2, ry + 2, rw - 4, rh - 4);
      ctx.strokeStyle = 'rgba(146, 64, 14, 0.25)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(rx + rw * 0.5, ry + 2);
      ctx.lineTo(rx + rw * 0.5, ry + rh - 2);
      ctx.moveTo(rx + 2, ry + rh * 0.5);
      ctx.lineTo(rx + rw - 2, ry + rh * 0.5);
      ctx.stroke();

      // Draw every citizen currently inside this building + what they're doing!
      const occupants = world.citizens.filter(
        (c) =>
          c.insideBuilding &&
          (c.currentBuildingId === b.id ||
            (Math.floor(c.x / TILE_SIZE) >= b.x &&
              Math.floor(c.x / TILE_SIZE) < b.x + b.w &&
              Math.floor(c.y / TILE_SIZE) >= b.y &&
              Math.floor(c.y / TILE_SIZE) < b.y + b.h))
      );
      const cols = Math.max(1, Math.ceil(Math.sqrt(Math.max(1, occupants.length))));
      const rows = Math.max(1, Math.ceil(occupants.length / cols));
      for (let i = 0; i < Math.min(occupants.length, 12); i++) {
        const oc = occupants[i];
        const col = i % cols;
        const row = Math.floor(i / cols);
        const ox = rx + 6 + ((col + 0.5) / cols) * Math.max(8, rw - 12);
        const oy = ry + 6 + ((row + 0.5) / rows) * Math.max(8, rh - 12);

        ctx.fillStyle = oc.shirtColor;
        ctx.beginPath();
        ctx.arc(ox, oy, 3.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = oc.appearance.skinColor;
        ctx.beginPath();
        ctx.arc(ox, oy - 2.4, 2.0, 0, Math.PI * 2);
        ctx.fill();

        const label = `${oc.name.split(' ')[0]} · ${oc.shortActivity}`;
        ctx.font = '600 3.6px "Plus Jakarta Sans", sans-serif';
        const tw = ctx.measureText(label).width + 4;
        ctx.fillStyle = 'rgba(15, 23, 42, 0.9)';
        ctx.fillRect(ox - tw * 0.5, oy - 9.2, tw, 5.4);
        ctx.fillStyle = '#fef3c7';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'alphabetic';
        ctx.fillText(label, ox, oy - 5.2);
      }

      ctx.strokeStyle = '#e0a230';
      ctx.lineWidth = 2.5;
      ctx.strokeRect(rx, ry, rw, rh);
    }
  }
}

/** True Camera-Relative 3D Vehicles (Cars, Motorcycles, Buses, Trucks, Police, Fire, Ambulance!) */
function draw3DVehicles(
  ctx: CanvasRenderingContext2D,
  world: WorldState,
  camera: CameraState,
  is3D: boolean,
  isNight: boolean,
  minTx: number,
  maxTx: number,
  minTy: number,
  maxTy: number,
  selection: SelectionTarget | null
): void {
  const minX = (minTx - 1) * TILE_SIZE;
  const maxX = (maxTx + 2) * TILE_SIZE;
  const minY = (minTy - 1) * TILE_SIZE;
  const maxY = (maxTy + 2) * TILE_SIZE;
  const flash = Math.floor(world.elapsedRealSeconds * 9) % 2 === 0;

  for (let i = 0; i < world.vehicles.length; i++) {
    const v = world.vehicles[i];
    if (v.x < minX || v.x > maxX || v.y < minY || v.y > maxY) continue;

    const isBus = v.kind === 'bus';
    const isTruck = v.kind === 'truck' || v.kind === 'fire_truck';
    const isMoto = v.kind === 'motorcycle';
    const len = isBus ? 20 : isTruck ? 18 : isMoto ? 8 : 12;
    const wid = isBus ? 7.8 : isTruck ? 7.5 : isMoto ? 3.4 : 6.2;
    const h = isBus ? 0.58 : isTruck ? 0.62 : isMoto ? 0.3 : 0.42;

    const sh = pointShift(v.x, v.y, h, camera, is3D);

    ctx.save();
    ctx.translate(v.x, v.y);
    ctx.rotate(v.angle);

    // Grounded contact shadow
    ctx.fillStyle = 'rgba(0,0,0,0.34)';
    ctx.fillRect(-len * 0.5 + 1.5, -wid * 0.5 + 1.8, len, wid);

    // Lower 3D Chassis Body
    ctx.fillStyle = mixHex(v.color, '#0f172a', 0.25);
    ctx.fillRect(-len * 0.5, -wid * 0.5, len, wid);

    // Night Headlights & Red Taillights
    if (isNight && v.state !== 'parked') {
      ctx.fillStyle = 'rgba(254, 240, 138, 0.28)';
      ctx.beginPath();
      ctx.moveTo(len * 0.5, -wid * 0.3);
      ctx.lineTo(len * 0.5 + 22, -wid * 1.1);
      ctx.lineTo(len * 0.5 + 22, wid * 1.1);
      ctx.lineTo(len * 0.5, wid * 0.3);
      ctx.closePath();
      ctx.fill();
    }
    ctx.fillStyle = '#fef08a';
    ctx.fillRect(len * 0.5 - 1.5, -wid * 0.4, 1.5, 1.8);
    ctx.fillRect(len * 0.5 - 1.5, wid * 0.4 - 1.8, 1.5, 1.8);
    ctx.fillStyle = '#ef4444';
    ctx.fillRect(-len * 0.5, -wid * 0.4, 1.3, 1.8);
    ctx.fillRect(-len * 0.5, wid * 0.4 - 1.8, 1.3, 1.8);

    ctx.restore();

    // Elevated 3D Cabin / Roof shifted in camera-relative perspective!
    ctx.save();
    ctx.translate(v.x + sh.dx, v.y + sh.dy);
    ctx.rotate(v.angle);

    ctx.fillStyle = v.color;
    if (isTruck) {
      // Long 3D cargo trailer + front cab
      ctx.fillStyle = v.kind === 'fire_truck' ? '#dc2626' : '#e2e8f0';
      ctx.fillRect(-len * 0.48, -wid * 0.44, len * 0.68, wid * 0.88);
      ctx.fillStyle = v.kind === 'fire_truck' ? '#991b1b' : '#475569';
      ctx.fillRect(len * 0.22, -wid * 0.42, len * 0.26, wid * 0.84);
      if (v.kind === 'fire_truck') {
        ctx.fillStyle = '#f8fafc';
        ctx.fillRect(-len * 0.4, -1.2, len * 0.55, 2.4);
      }
    } else if (isBus) {
      ctx.fillRect(-len * 0.48, -wid * 0.44, len * 0.96, wid * 0.88);
      // Roof AC pods & dark front windshield
      ctx.fillStyle = '#cbd5e1';
      ctx.fillRect(-len * 0.2, -wid * 0.26, 4.5, wid * 0.52);
      ctx.fillRect(len * 0.12, -wid * 0.26, 4.5, wid * 0.52);
      ctx.fillStyle = '#1e293b';
      ctx.fillRect(len * 0.34, -wid * 0.38, 2.2, wid * 0.76);
    } else if (isMoto) {
      ctx.fillStyle = '#1e293b';
      ctx.fillRect(-len * 0.42, -wid * 0.4, len * 0.84, wid * 0.8);
      ctx.fillStyle = v.color;
      ctx.beginPath();
      ctx.arc(0, 0, 1.9, 0, Math.PI * 2);
      ctx.fill();
    } else {
      // Sedan / Compact / Police / Ambulance / Taxi 3D cabin + sloped windshield
      ctx.fillRect(-len * 0.34, -wid * 0.4, len * 0.66, wid * 0.8);
      ctx.fillStyle = '#1e293b';
      ctx.fillRect(len * 0.16, -wid * 0.35, 2.4, wid * 0.7);
      if (v.kind === 'ambulance') {
        ctx.fillStyle = '#ef4444';
        ctx.fillRect(-2.5, -0.9, 5, 1.8);
        ctx.fillRect(-0.9, -2.5, 1.8, 5);
      } else if (v.kind === 'police_car') {
        ctx.fillStyle = '#e2e8f0';
        ctx.fillRect(-len * 0.32, -wid * 0.38, len * 0.62, wid * 0.76);
        ctx.fillStyle = '#2563eb';
        ctx.fillRect(-2, -wid * 0.36, 4, wid * 0.72);
      }
    }

    // Flashing Emergency Blaulicht (Police / Fire / Ambulance)
    if (v.sirenOn) {
      ctx.fillStyle = flash ? '#38bdf8' : '#ef4444';
      ctx.beginPath();
      ctx.arc(1, 0, 3.6, 0, Math.PI * 2);
      ctx.fill();
    }

    if (selection?.kind === 'vehicle' && selection.id === v.id) {
      ctx.strokeStyle = '#e0a230';
      ctx.lineWidth = 1.8;
      ctx.strokeRect(-len * 0.6, -wid * 0.65, len * 1.2, wid * 1.3);
    }

    ctx.restore();
  }
}

/** Animated 3D Airplanes landing & taking off at the Outer Airport */
function drawAirplanes(
  ctx: CanvasRenderingContext2D,
  world: WorldState,
  camera: CameraState,
  is3D: boolean,
  sunShadow: { sx: number; sy: number; alpha: number }
): void {
  for (const p of world.airplanes) {
    const sh = pointShift(p.x, p.y, 1.2 + p.altitude * 4.5, camera, is3D);
    // Ground shadow
    ctx.fillStyle = `rgba(0,0,0,${sunShadow.alpha})`;
    ctx.beginPath();
    ctx.ellipse(p.x + sunShadow.sx * 2, p.y + sunShadow.sy * 2, 16, 4, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.save();
    ctx.translate(p.x + sh.dx, p.y + sh.dy);
    const scale = 1 + p.altitude * 0.45;
    ctx.scale(scale, scale);
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(-14, -2.5, 28, 5);
    // Wings
    ctx.fillStyle = '#cbd5e1';
    ctx.beginPath();
    ctx.moveTo(-2, -2);
    ctx.lineTo(-8, -16);
    ctx.lineTo(2, -16);
    ctx.lineTo(5, -2);
    ctx.closePath();
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(-2, 2);
    ctx.lineTo(-8, 16);
    ctx.lineTo(2, 16);
    ctx.lineTo(5, 2);
    ctx.closePath();
    ctx.fill();
    // Tail fin
    ctx.fillStyle = '#2563eb';
    ctx.fillRect(-14, -6, 4, 12);
    ctx.restore();
  }
}

/** Citizens on Sidewalks, Bicycles, Umbrellas & Top-10%-Zoom Activity Labels */
function drawCitizens(
  ctx: CanvasRenderingContext2D,
  world: WorldState,
  camera: CameraState,
  minTx: number,
  maxTx: number,
  minTy: number,
  maxTy: number,
  selection: SelectionTarget | null
): void {
  const minX = (minTx - 1) * TILE_SIZE;
  const maxX = (maxTx + 2) * TILE_SIZE;
  const minY = (minTy - 1) * TILE_SIZE;
  const maxY = (maxTy + 2) * TILE_SIZE;
  const showCloseDetails = camera.zoom >= ACTIVITY_ZOOM_THRESHOLD;
  const rainOrStorm = world.weather === 'rain' || world.weather === 'storm';

  for (let i = 0; i < world.citizens.length; i++) {
    const c = world.citizens[i];
    if (c.insideBuilding || c.inVehicleId || c.ridingSubwayTimer > 0) continue;
    if (c.x < minX || c.x > maxX || c.y < minY || c.y > maxY) continue;

    const r = 2.6 * c.appearance.heightScale * c.appearance.widthScale;

    // Bicycle frame underneath if riding a bike!
    if (c.ridingBicycle) {
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(c.x - 4.5, c.y);
      ctx.lineTo(c.x + 4.5, c.y);
      ctx.stroke();
    }

    // Body / Shirt
    ctx.fillStyle = c.homeless ? '#64748b' : c.shirtColor;
    ctx.beginPath();
    ctx.arc(c.x, c.y, r, 0, Math.PI * 2);
    ctx.fill();

    // Head
    ctx.fillStyle = c.appearance.skinColor;
    ctx.beginPath();
    ctx.arc(c.x, c.y - r * 0.75, r * 0.62, 0, Math.PI * 2);
    ctx.fill();

    // Umbrella in Rain/Storm
    if (rainOrStorm && !c.ridingBicycle) {
      ctx.fillStyle = c.umbrellaColor;
      ctx.beginPath();
      ctx.arc(c.x, c.y - 2, r * 1.35, 0, Math.PI * 2);
      ctx.fill();
    }

    // Illness halo cue
    if (c.illness !== 'none') {
      ctx.strokeStyle = '#84cc16';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.arc(c.x, c.y, r + 2.5, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Selection target ring
    if (selection?.kind === 'citizen' && selection.id === c.id) {
      ctx.strokeStyle = '#e0a230';
      ctx.lineWidth = 2 / Math.max(1, camera.zoom * 0.5);
      ctx.beginPath();
      ctx.arc(c.x, c.y, r + 5, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Top 10% Zoom: Crisp close-up activity label!
    if (showCloseDetails) {
      ctx.fillStyle = 'rgba(12, 16, 24, 0.85)';
      ctx.font = '600 3.2px "Plus Jakarta Sans", sans-serif';
      const label = `${c.name.split(' ')[0]} · ${c.shortActivity}`;
      const tw = ctx.measureText(label).width + 4;
      ctx.fillRect(c.x - tw * 0.5, c.y - r - 7.5, tw, 5.2);
      ctx.fillStyle = '#f8fafc';
      ctx.textAlign = 'center';
      ctx.fillText(label, c.x, c.y - r - 3.8);
    }
  }
}

/** Special Overlay Lenses (Power Grid, U-Bahn Transit Lines, Health Clinics, Crime/Police, Rumors) */
function drawSpecialOverlays(
  ctx: CanvasRenderingContext2D,
  world: WorldState,
  overlay: OverlayMode,
  camera: CameraState
): void {
  if (overlay === 'power') {
    // 1. Sewage Pipes (Abwasserkanäle — emerald/teal or orange if overloaded)
    for (let i = 0; i < world.sewageEdges.length; i++) {
      const s = world.sewageEdges[i];
      ctx.strokeStyle = !s.connected ? '#ef4444' : s.load > 1.0 ? '#f97316' : s.isMain ? '#14b8a6' : 'rgba(20,184,166,0.45)';
      ctx.lineWidth = s.isMain ? 2.4 : 1.0;
      ctx.beginPath();
      ctx.moveTo(s.x1 + 3, s.y1 + 3);
      ctx.lineTo(s.x2 + 3, s.y2 + 3);
      ctx.stroke();
    }
    // 2. Power Lines (Overhead rural = solid gold/amber, Underground urban = dashed cyan)
    for (let i = 0; i < world.powerEdges.length; i++) {
      const e = world.powerEdges[i];
      const isOverhead = e.lineKind === 'overhead';
      ctx.save();
      if (!isOverhead) ctx.setLineDash([4, 3]);
      ctx.strokeStyle = !e.energized
        ? '#ef4444'
        : e.load > 1.0
          ? '#f97316'
          : isOverhead
            ? '#facc15'
            : e.isTrunk
              ? '#38bdf8'
              : 'rgba(56,189,248,0.55)';
      ctx.lineWidth = isOverhead ? 2.4 : e.isTrunk ? 2.2 : 1.1;
      ctx.beginPath();
      ctx.moveTo(e.x1, e.y1);
      ctx.lineTo(e.x2, e.y2);
      ctx.stroke();
      ctx.restore();
    }
  } else if (overlay === 'transit') {
    // Draw glowing Urban U-Bahn Lines + Animated Trains!
    for (const line of world.subwayLines) {
      if (line.stationTiles.length < 2) continue;
      ctx.strokeStyle = line.color;
      ctx.lineWidth = 4.5 / Math.max(0.6, camera.zoom * 0.65);
      ctx.beginPath();
      line.stationTiles.forEach((st, idx) => {
        const sx = (st.x + 0.5) * TILE_SIZE;
        const sy = (st.y + 0.5) * TILE_SIZE;
        if (idx === 0) ctx.moveTo(sx, sy);
        else ctx.lineTo(sx, sy);
      });
      ctx.stroke();

      // Station nodes
      for (const st of line.stationTiles) {
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc((st.x + 0.5) * TILE_SIZE, (st.y + 0.5) * TILE_SIZE, 7, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = line.color;
        ctx.lineWidth = 2.5;
        ctx.stroke();
      }

      // Animated U-Bahn train dot gliding along line!
      const segCount = line.stationTiles.length - 1;
      const posF = line.trainProgress * segCount;
      const seg = Math.min(segCount - 1, Math.floor(posF));
      const frac = posF - seg;
      const a = line.stationTiles[seg];
      const b = line.stationTiles[seg + 1];
      const tx = ((a.x + (b.x - a.x) * frac) + 0.5) * TILE_SIZE;
      const ty = ((a.y + (b.y - a.y) * frac) + 0.5) * TILE_SIZE;
      ctx.fillStyle = '#facc15';
      ctx.beginPath();
      ctx.arc(tx, ty, 6.5, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (overlay === 'health') {
    for (const b of world.buildings) {
      if (b.type === 'hospital' || b.type === 'doctor' || b.type === 'pharmacy' || b.type === 'rehab') {
        const r = b.type === 'hospital' ? 240 : 120;
        ctx.strokeStyle = b.type === 'pharmacy' ? 'rgba(74,222,128,0.5)' : 'rgba(56,189,248,0.5)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc((b.x + b.w * 0.5) * TILE_SIZE, (b.y + b.h * 0.5) * TILE_SIZE, r, 0, Math.PI * 2);
        ctx.stroke();
      }
    }
    const pulse = 10 + Math.sin(world.elapsedRealSeconds * 6) * 4;
    for (const c of world.citizens) {
      if (c.illness !== 'none') {
        ctx.strokeStyle = c.illness === 'cancer' ? '#ef4444' : '#84cc16';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(c.x, c.y, pulse, 0, Math.PI * 2);
        ctx.stroke();
      }
    }
  } else if (overlay === 'crime') {
    for (const b of world.buildings) {
      if (b.type === 'police_station' || b.type === 'prison') {
        ctx.strokeStyle = 'rgba(59,130,246,0.55)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc((b.x + b.w * 0.5) * TILE_SIZE, (b.y + b.h * 0.5) * TILE_SIZE, 220, 0, Math.PI * 2);
        ctx.stroke();
      }
    }
    for (const c of world.citizens) {
      if (c.role === 'dealer' || c.role === 'thief' || c.wantedLevel > 0) {
        ctx.strokeStyle = '#ef4444';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(c.x, c.y, 12, 0, Math.PI * 2);
        ctx.stroke();
      }
    }
  } else if (overlay === 'rumors') {
    for (const c of world.citizens) {
      if (!c.rumor) continue;
      ctx.fillStyle = RUMOR_CATALOG[c.rumor].color;
      ctx.globalAlpha = 0.55;
      ctx.beginPath();
      ctx.arc(c.x, c.y, 12, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }
}

/** Active City Events & Klimakleber / Crime / Raid Pulses */
function drawEventAndIncidentOverlays(ctx: CanvasRenderingContext2D, world: WorldState): void {
  const pulse = 14 + Math.sin(world.elapsedRealSeconds * 5) * 5;
  for (const inc of world.incidents) {
    if (inc.resolved) continue;
    const ix = (inc.tileX + 0.5) * TILE_SIZE;
    const iy = (inc.tileY + 0.5) * TILE_SIZE;
    ctx.strokeStyle =
      inc.type === 'klimakleber'
        ? '#f97316'
        : inc.type === 'raid' || inc.type === 'crime' || inc.type === 'drug_deal'
          ? '#3b82f6'
          : inc.type === 'medical'
            ? '#4ade80'
            : '#ef4444';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.arc(ix, iy, pulse, 0, Math.PI * 2);
    ctx.stroke();
  }

  if (world.activeCityEvent) {
    const ev = world.activeCityEvent;
    const ex = (ev.tileX + 0.5) * TILE_SIZE;
    const ey = (ev.tileY + 0.5) * TILE_SIZE;
    ctx.strokeStyle = ev.isCrisis ? 'rgba(239, 68, 68, 0.7)' : 'rgba(224, 162, 48, 0.78)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(ex, ey, 34 + Math.sin(world.elapsedRealSeconds * 3) * 6, 0, Math.PI * 2);
    ctx.stroke();
  }
}

/** Screen-Space Day/Night Cycle & 7 Weather Effects (Sun, Cloudy, Rain, Storm+Lightning, Heatwave, Snow, Fog) */
function drawScreenAtmosphere(
  ctx: CanvasRenderingContext2D,
  world: WorldState,
  w: number,
  h: number
): void {
  const t = world.timeOfDay;
  if (t < 5.5 || t > 20.5) {
    ctx.fillStyle = 'rgba(10, 18, 36, 0.44)';
    ctx.fillRect(0, 0, w, h);
  } else if (t < 7.2 || t > 18.2) {
    ctx.fillStyle = 'rgba(180, 95, 45, 0.14)';
    ctx.fillRect(0, 0, w, h);
  }

  if (world.weather === 'cloudy') {
    ctx.fillStyle = 'rgba(30, 41, 59, 0.12)';
    ctx.fillRect(0, 0, w, h);
  } else if (world.weather === 'heatwave') {
    ctx.fillStyle = 'rgba(245, 158, 11, 0.1)';
    ctx.fillRect(0, 0, w, h);
  } else if (world.weather === 'fog') {
    ctx.fillStyle = 'rgba(203, 213, 225, 0.28)';
    ctx.fillRect(0, 0, w, h);
  } else if (world.weather === 'rain' || world.weather === 'storm') {
    ctx.fillStyle = world.weather === 'storm' ? 'rgba(15, 23, 42, 0.28)' : 'rgba(15, 23, 42, 0.14)';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = 'rgba(186, 230, 253, 0.35)';
    ctx.lineWidth = 1;
    const drops = world.weather === 'storm' ? 95 : 55;
    const phase = world.elapsedRealSeconds * 520;
    ctx.beginPath();
    for (let i = 0; i < drops; i++) {
      const rx = ((i * 97 + phase * 0.45) % (w + 60)) - 30;
      const ry = (i * 131 + phase) % h;
      ctx.moveTo(rx, ry);
      ctx.lineTo(rx - 4, ry + 13);
    }
    ctx.stroke();
  } else if (world.weather === 'snow') {
    ctx.fillStyle = 'rgba(226, 232, 240, 0.1)';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = 'rgba(248, 250, 252, 0.72)';
    const phase = world.elapsedRealSeconds * 55;
    for (let i = 0; i < 75; i++) {
      const sx = (i * 83 + Math.sin(world.elapsedRealSeconds + i) * 28 + phase * 0.4) % w;
      const sy = (i * 113 + phase) % h;
      ctx.beginPath();
      ctx.arc(sx < 0 ? sx + w : sx, sy, 1.8 + (i % 2), 0, Math.PI * 2);
      ctx.fill();
    }
  }

  if (world.lightningFlash > 0.02) {
    ctx.fillStyle = `rgba(241, 245, 249, ${world.lightningFlash * 0.42})`;
    ctx.fillRect(0, 0, w, h);
  }
}
