import {
  Building,
  BuildingTileType,
  Citizen,
  CitizenGodAction,
  CitizenMood,
  CityEvent,
  CityEventType,
  CityStats,
  GRID_H,
  GRID_W,
  GridPoint,
  IconKey,
  IllnessType,
  Incident,
  IncidentType,
  InspectorPersonLink,
  InspectorSnapshot,
  Particle,
  PoliticalOrientation,
  PowerEdge,
  RUMOR_CATALOG,
  RumorType,
  SEASON_LABELS_DE,
  SeasonType,
  SelectionTarget,
  SewageEdge,
  SoundCue,
  TILE_SIZE,
  Tile,
  TileType,
  ToolMode,
  Vehicle,
  VehicleKind,
  WEEKDAYS_DE,
  WeatherType,
  WorldState,
} from './types';
import {
  DISTRICT_LABELS,
  MAYOR_CANDIDATES,
  createRng,
  nameForTile,
  recalcRoadIntersections,
} from './cityGenerator';
import {
  findNearestRoad,
  findNearestWalkable,
  findRoadPath,
  findWalkPath,
  inBounds,
  isDrivableTile,
  tileIndex,
} from './pathfinding';
import { generateNewspaperEdition } from './newspaper';

export function formatClock(timeOfDay: number): string {
  const wrapped = ((timeOfDay % 24) + 24) % 24;
  const h = Math.floor(wrapped);
  const m = Math.floor((wrapped - h) * 60);
  return `${h.toString().padStart(2, '0')}:${m.toString().padStart(2, '0')}`;
}

export function getDayPhaseLabel(timeOfDay: number): string {
  if (timeOfDay < 5.5) return 'Nacht';
  if (timeOfDay < 8.5) return 'Morgen';
  if (timeOfDay < 12) return 'Vormittag';
  if (timeOfDay < 14.5) return 'Mittag';
  if (timeOfDay < 18) return 'Nachmittag';
  if (timeOfDay < 21) return 'Abenddämmerung';
  return 'Nacht';
}

export function getWeekdayLabel(day: number): string {
  return WEEKDAYS_DE[(Math.max(1, day) - 1) % 7];
}

export function isWeekendDay(day: number): boolean {
  const idx = (Math.max(1, day) - 1) % 7;
  return idx === 5 || idx === 6;
}

export function pushSound(world: WorldState, cue: SoundCue): void {
  if (world.soundQueue.length < 14) {
    world.soundQueue.push(cue);
  }
}

export function pushEvent(
  world: WorldState,
  text: string,
  severity: 'info' | 'warning' | 'alert' | 'positive' = 'info',
  tileX?: number,
  tileY?: number
): void {
  world.events.unshift({
    id: `ev-${world.nextId++}`,
    timeLabel: formatClock(world.timeOfDay),
    text,
    severity,
    tileX,
    tileY,
  });
  if (world.events.length > 48) {
    world.events.length = 48;
  }
}

export function pushHeadline(world: WorldState, headline: string): void {
  world.recentHeadlines.unshift(headline);
  if (world.recentHeadlines.length > 10) world.recentHeadlines.length = 10;
}

export function spawnParticle(
  world: WorldState,
  kind: Particle['kind'],
  x: number,
  y: number,
  vx: number,
  vy: number,
  size: number,
  life: number,
  color: string
): void {
  if (world.particles.length > 320) return;
  world.particles.push({ x, y, vx, vy, size, life, maxLife: life, color, kind });
}

function getTile(world: WorldState, x: number, y: number): Tile | null {
  return inBounds(x, y) ? world.tiles[tileIndex(x, y)] : null;
}

function tilePowerConsumption(tile: Tile, weather: WeatherType): number {
  let base = 0;
  switch (tile.type) {
    case 'residential':
      base = tile.tier === 'luxus' ? 2.1 : 1.3;
      break;
    case 'office':
      base = 2.8;
      break;
    case 'cafe':
    case 'shop':
    case 'pharmacy':
    case 'doctor':
      base = 1.6;
      break;
    case 'market':
    case 'hotel':
    case 'casino':
    case 'gym':
      base = 2.6;
      break;
    case 'hospital':
    case 'rehab':
    case 'police_station':
    case 'prison':
    case 'airport':
      base = 3.2;
      break;
    case 'school':
    case 'kindergarten':
    case 'culture':
    case 'parking_garage':
    case 'subway_station':
      base = 1.8;
      break;
    case 'factory':
      base = 4.2;
      break;
    case 'fire_station':
    case 'landmark':
      base = 1.6;
      break;
    case 'farm':
      base = 0.9;
      break;
    case 'road':
      base = tile.hasSignal ? 0.45 : 0;
      break;
    default:
      base = 0;
  }
  if (base === 0) return 0;
  if (weather === 'heatwave') return base * 1.52;
  if (weather === 'snow') return base * 1.24;
  if (weather === 'rain' || weather === 'storm') return base * 1.1;
  return base;
}

function isRuralDistrict(d: Tile['district']): boolean {
  return d === 'umland_west' || d === 'umland_ost' || d === 'flughafen_areal' || d === 'stadtwald' || d === 'isarauen';
}

function tileSewageDemand(t: Tile): number {
  switch (t.type) {
    case 'residential':
      return 3.4;
    case 'office':
    case 'hotel':
      return 4.2;
    case 'hospital':
    case 'school':
    case 'market':
    case 'casino':
    case 'gym':
    case 'car_dealership':
      return 4.5;
    case 'factory':
    case 'coal_plant':
      return 6.2;
    case 'cafe':
    case 'shop':
    case 'doctor':
    case 'pharmacy':
    case 'kindergarten':
    case 'police_station':
    case 'fire_station':
    case 'prison':
    case 'rehab':
    case 'culture':
    case 'farm':
      return 2.6;
    default:
      return 0;
  }
}

/**
 * Complete Sewage Network BFS (Klärwerke, Pumpwerke & Abwasserkanäle).
 */
export function recalculateSewageGrid(world: WorldState): void {
  const tiles = world.tiles;
  const dist = new Int16Array(tiles.length);
  dist.fill(-1);
  const parent = new Int32Array(tiles.length);
  parent.fill(-1);

  const queue: number[] = [];
  let totalCapacity = 0;

  for (let i = 0; i < tiles.length; i++) {
    const t = tiles[i];
    t.sewageConnected = false;
    t.sewageLoad = 0;
    t.sewageOverflow = 0;

    if (t.type === 'sewage_plant' && t.fire < 50) {
      totalCapacity += 460;
      dist[i] = 0;
      t.sewageConnected = true;
      queue.push(i);
    } else if (t.type === 'pump_station' && t.fire < 50) {
      totalCapacity += 160;
    }
  }

  let head = 0;
  const dirs = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ];
  while (head < queue.length) {
    const currIdx = queue[head++];
    const cx = currIdx % GRID_W;
    const cy = (currIdx - cx) / GRID_W;
    const nextDist = dist[currIdx] + 1;

    for (let d = 0; d < 4; d++) {
      const nx = cx + dirs[d][0];
      const ny = cy + dirs[d][1];
      if (!inBounds(nx, ny)) continue;
      const nIdx = tileIndex(nx, ny);
      if (dist[nIdx] !== -1) continue;
      const nt = tiles[nIdx];
      const conducts =
        nt.hasSewagePipe ||
        nt.type === 'road' ||
        nt.type === 'bridge' ||
        nt.type === 'plaza' ||
        nt.type === 'sewage_plant' ||
        nt.type === 'pump_station' ||
        nt.buildingId !== null;
      if (!conducts) continue;
      dist[nIdx] = nextDist;
      parent[nIdx] = currIdx;
      nt.sewageConnected = true;
      queue.push(nIdx);
    }
  }

  // Local 2-tile lateral house connections to nearby sewer mains
  if (totalCapacity > 0) {
    for (let i = 0; i < tiles.length; i++) {
      const t = tiles[i];
      if (t.sewageConnected || tileSewageDemand(t) <= 0) continue;
      let bestParent = -1;
      let bestDist = 9999;
      for (let dy = -2; dy <= 2; dy++) {
        for (let dx = -2; dx <= 2; dx++) {
          if (dx === 0 && dy === 0) continue;
          const nx = t.x + dx;
          const ny = t.y + dy;
          if (!inBounds(nx, ny)) continue;
          const nIdx = tileIndex(nx, ny);
          if (dist[nIdx] >= 0 && dist[nIdx] + 2 < bestDist) {
            bestDist = dist[nIdx] + 2;
            bestParent = nIdx;
          }
        }
      }
      if (bestParent !== -1) {
        t.sewageConnected = true;
        dist[i] = bestDist;
        parent[i] = bestParent;
      }
    }
  }

  let totalDemand = 0;
  let unserviced = 0;
  for (let i = 0; i < tiles.length; i++) {
    const t = tiles[i];
    const dem = tileSewageDemand(t);
    totalDemand += dem;
    if (dem > 0 && !t.sewageConnected) {
      unserviced++;
      t.sewageOverflow = 0.7;
    }
  }

  const ratio = totalCapacity > 0 ? totalDemand / totalCapacity : 2.0;
  const childCount = new Int32Array(tiles.length);
  for (let i = queue.length - 1; i >= 0; i--) {
    const idx = queue[i];
    const pIdx = parent[idx];
    if (pIdx !== -1) childCount[pIdx] += 1 + childCount[idx];
  }

  const edges: SewageEdge[] = [];
  for (let i = 0; i < tiles.length; i++) {
    const t = tiles[i];
    if (t.sewageConnected) {
      t.sewageLoad = Math.min(1.5, Math.max(0.12, ratio * (0.85 + Math.min(0.3, Math.max(0, dist[i]) * 0.005))));
      if (ratio > 1.05 && tileSewageDemand(t) > 0) {
        t.sewageOverflow = Math.min(1, (ratio - 1.0) * 1.4);
      }
    }
    const pIdx = parent[i];
    if (
      pIdx !== -1 &&
      (t.hasSewagePipe || t.type === 'road' || t.type === 'bridge' || t.type === 'sewage_plant' || t.type === 'pump_station')
    ) {
      const px = pIdx % GRID_W;
      const py = (pIdx - px) / GRID_W;
      edges.push({
        x1: (px + 0.5) * TILE_SIZE,
        y1: (py + 0.5) * TILE_SIZE,
        x2: (t.x + 0.5) * TILE_SIZE,
        y2: (t.y + 0.5) * TILE_SIZE,
        load: t.sewageLoad,
        connected: t.sewageConnected,
        isMain: childCount[i] >= 16 || t.type === 'sewage_plant' || t.type === 'pump_station',
      });
    }
  }

  for (const b of world.buildings) {
    b.sewageConnected = b.cells.some((c) => tiles[tileIndex(c.x, c.y)].sewageConnected);
  }

  world.sewageCapacity = Math.round(totalCapacity);
  world.sewageDemand = Math.round(totalDemand);
  world.sewageUsagePct = totalCapacity > 0 ? Math.min(150, Math.round((totalDemand / totalCapacity) * 100)) : 100;
  world.unservicedSewageTiles = unserviced;
  world.sewageEdges = edges;
}

/**
 * Power Grid BFS supporting Mixed Energy (Power Plant, Solar Park, Coal Plant, Nuclear Plant, Wind Turbine, Substation)
 * with underground urban cables and overhead rural high-voltage power lines.
 */
export function recalculatePowerGrid(world: WorldState): void {
  const tiles = world.tiles;
  const dist = new Int16Array(tiles.length);
  dist.fill(-1);
  const parent = new Int32Array(tiles.length);
  parent.fill(-1);

  const queue: number[] = [];
  let totalCapacity = 0;
  const isDay = world.timeOfDay >= 6.5 && world.timeOfDay <= 19.5;
  const solarMult = !isDay ? 0.14 : world.weather === 'sun' || world.weather === 'heatwave' ? 1.15 : world.weather === 'cloudy' ? 0.65 : 0.35;

  for (let i = 0; i < tiles.length; i++) {
    const t = tiles[i];
    t.powered = false;
    t.powerDistance = -1;
    t.powerLoad = 0;

    if (
      (t.type === 'power_plant' ||
        t.type === 'coal_plant' ||
        t.type === 'nuclear_plant' ||
        t.type === 'solar_park' ||
        t.type === 'wind_turbine') &&
      !t.powerLineCut &&
      t.fire < 45
    ) {
      let cap = 210;
      if (t.type === 'coal_plant') cap = 295;
      else if (t.type === 'nuclear_plant') cap = 510;
      else if (t.type === 'solar_park') cap = Math.round(145 * solarMult * (world.settings.laws?.greenEnergySubsidy ? 1.25 : 1));
      else if (t.type === 'wind_turbine') cap = Math.round((world.weather === 'storm' || world.weather === 'rain' ? 132 : 98) * (world.settings.laws?.greenEnergySubsidy ? 1.25 : 1));

      totalCapacity += cap;
      dist[i] = 0;
      t.powered = true;
      t.powerDistance = 0;
      queue.push(i);
    }
  }

  let head = 0;
  const dirs = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
    [1, 1],
    [1, -1],
    [-1, 1],
    [-1, -1],
  ];
  while (head < queue.length) {
    const currIdx = queue[head++];
    const cx = currIdx % GRID_W;
    const cy = (currIdx - cx) / GRID_W;
    const currTile = tiles[currIdx];
    const nextDist = dist[currIdx] + 1;

    for (let d = 0; d < dirs.length; d++) {
      const isDiag = d >= 4;
      if (
        isDiag &&
        currTile.type !== 'road' &&
        currTile.type !== 'bridge' &&
        currTile.type !== 'plaza' &&
        currTile.type !== 'power_plant' &&
        currTile.type !== 'coal_plant' &&
        currTile.type !== 'nuclear_plant' &&
        currTile.type !== 'solar_park' &&
        currTile.type !== 'wind_turbine'
      ) {
        continue;
      }
      const nx = cx + dirs[d][0];
      const ny = cy + dirs[d][1];
      if (!inBounds(nx, ny)) continue;
      const nIdx = tileIndex(nx, ny);
      if (dist[nIdx] !== -1) continue;
      const nt = tiles[nIdx];
      if (nt.powerLineCut) continue;
      if ((nt.type === 'grass' || nt.type === 'forest' || nt.type === 'river') && !nt.hasPowerLine) continue;
      if (isDiag) {
        const s1 = tiles[tileIndex(cx + dirs[d][0], cy)];
        const s2 = tiles[tileIndex(cx, cy + dirs[d][1])];
        if (s1.powerLineCut || s2.powerLineCut) continue;
      }
      dist[nIdx] = nextDist;
      parent[nIdx] = currIdx;
      nt.powerDistance = nextDist;
      nt.powered = true;
      queue.push(nIdx);
    }
  }

  // Local underground service drops (Hausanschluss) bridging 1-2 tile garden/farm setbacks cleanly
  if (totalCapacity > 0) {
    for (let pass = 0; pass < 3; pass++) {
      let changed = false;
      for (let i = 0; i < tiles.length; i++) {
        const t = tiles[i];
        if (t.powered || t.powerLineCut) continue;
        if (t.type === 'grass' || t.type === 'forest' || t.type === 'river' || t.type === 'road' || t.type === 'bridge' || t.type === 'plaza') {
          continue;
        }
        let bestDist = 9999;
        let bestParent = -1;
        const rad = t.type === 'farm' || t.type === 'solar_park' ? 4 : 2;
        for (let dy = -rad; dy <= rad; dy++) {
          for (let dx = -rad; dx <= rad; dx++) {
            if (dx === 0 && dy === 0) continue;
            if (Math.abs(dx) + Math.abs(dy) > rad + 1) continue;
            const nx = t.x + dx;
            const ny = t.y + dy;
            if (!inBounds(nx, ny)) continue;
            const nIdx = tileIndex(nx, ny);
            const nt = tiles[nIdx];
            if (!nt.powered || nt.powerLineCut || dist[nIdx] < 0) continue;
            const mx = t.x + Math.trunc(dx / 2);
            const my = t.y + Math.trunc(dy / 2);
            const mt = tiles[tileIndex(mx, my)];
            if (mt.type === 'river' || mt.powerLineCut) continue;
            if (dist[nIdx] + 2 < bestDist) {
              bestDist = dist[nIdx] + 2;
              bestParent = nIdx;
            }
          }
        }
        if (bestParent !== -1) {
          t.powered = true;
          t.powerDistance = bestDist;
          dist[i] = bestDist;
          parent[i] = bestParent;
          changed = true;
        }
      }
      if (!changed) break;
    }
  }

  let connectedDemand = 0;
  let totalCityDemand = 0;
  const connectedConsumers: Tile[] = [];

  for (let i = 0; i < tiles.length; i++) {
    const t = tiles[i];
    const demand = tilePowerConsumption(t, world.weather);
    totalCityDemand += demand;
    if (t.powered && demand > 0) {
      connectedDemand += demand;
      connectedConsumers.push(t);
    }
  }

  const usageRatio = totalCapacity > 0 ? totalCityDemand / totalCapacity : 2.0;

  if (connectedDemand > totalCapacity && connectedConsumers.length > 0) {
    connectedConsumers.sort((a, b) => b.powerDistance - a.powerDistance);
    let excess = connectedDemand - totalCapacity;
    for (const t of connectedConsumers) {
      if (excess <= 0) break;
      const d = tilePowerConsumption(t, world.weather);
      t.powered = false;
      t.powerLoad = 1.38;
      excess -= d;
    }
  }

  const childCount = new Int32Array(tiles.length);
  for (let i = queue.length - 1; i >= 0; i--) {
    const idx = queue[i];
    const pIdx = parent[idx];
    if (pIdx !== -1) childCount[pIdx] += 1 + childCount[idx];
  }

  let blackoutCount = 0;
  const edges: PowerEdge[] = [];
  for (let i = 0; i < tiles.length; i++) {
    const t = tiles[i];
    const isConsumer = tilePowerConsumption(t, 'sun') > 0;
    if (isConsumer && !t.powered) {
      blackoutCount++;
      t.powerLoad = 0;
    } else if (t.powered) {
      t.powerLoad = Math.min(1.4, Math.max(0.15, usageRatio * (0.85 + Math.min(0.32, t.powerDistance * 0.006))));
    }

    const pIdx = parent[i];
    if (
      pIdx !== -1 &&
      (t.hasPowerLine ||
        t.type === 'road' ||
        t.type === 'bridge' ||
        t.type === 'plaza' ||
        t.type === 'power_plant' ||
        t.type === 'coal_plant' ||
        t.type === 'nuclear_plant' ||
        t.type === 'solar_park' ||
        t.type === 'wind_turbine' ||
        t.type === 'substation' ||
        t.isSubstation)
    ) {
      const px = pIdx % GRID_W;
      const py = (pIdx - px) / GRID_W;
      const pt = tiles[pIdx];
      const isTrunk =
        childCount[i] >= 18 ||
        t.isSubstation ||
        t.type === 'substation' ||
        t.type === 'power_plant' ||
        t.type === 'coal_plant' ||
        t.type === 'nuclear_plant' ||
        t.type === 'bridge';
      const lineKind: 'underground' | 'overhead' =
        t.powerLineType === 'overhead' ||
        pt.powerLineType === 'overhead' ||
        isRuralDistrict(t.district) ||
        isRuralDistrict(pt.district)
          ? 'overhead'
          : 'underground';
      edges.push({
        x1: (px + 0.5) * TILE_SIZE,
        y1: (py + 0.5) * TILE_SIZE,
        x2: (t.x + 0.5) * TILE_SIZE,
        y2: (t.y + 0.5) * TILE_SIZE,
        load: t.powerLoad,
        energized: t.powered,
        isTrunk,
        lineKind,
      });
    }
  }

  for (const b of world.buildings) {
    let anyPowered = false;
    let maxFire = 0;
    for (const c of b.cells) {
      const ct = tiles[tileIndex(c.x, c.y)];
      if (ct.powered) anyPowered = true;
      if (ct.fire > maxFire) maxFire = ct.fire;
    }
    b.powered = anyPowered;
    b.fire = maxFire;
  }

  world.powerCapacityMW = Math.round(totalCapacity * (world.research?.fusionGridUnlocked ? 1.2 : 1));
  world.powerDemandMW = Math.round(totalCityDemand);
  world.powerUsagePct = totalCapacity > 0 ? Math.min(150, Math.round((totalCityDemand / totalCapacity) * 100)) : 100;
  world.blackoutTiles = blackoutCount;
  world.powerEdges = edges;
  recalculateSewageGrid(world);
}

/**
 * Economy, Gradual Building Weathering, Monthly Payday, Entrepreneurship/Monopolies,
 * Poverty/Homelessness, and Dynamic Construction Sites (Baustellen).
 */
const _landBonusField = new Float32Array(GRID_W * GRID_H);

export function updateEconomy(world: WorldState, dt: number, silent = false): void {
  const tiles = world.tiles;
  _landBonusField.fill(0);

  const splat = (cx: number, cy: number, weight: number, radius: number) => {
    const r = Math.ceil(radius);
    const minY = Math.max(0, cy - r);
    const maxY = Math.min(GRID_H - 1, cy + r);
    const minX = Math.max(0, cx - r);
    const maxX = Math.min(GRID_W - 1, cx + r);
    for (let y = minY; y <= maxY; y++) {
      const dy = y - cy;
      const rowOff = y * GRID_W;
      for (let x = minX; x <= maxX; x++) {
        const dx = x - cx;
        const d = Math.hypot(dx, dy);
        if (d < radius) _landBonusField[rowOff + x] += weight * (1 - d / radius);
      }
    }
  };

  for (let i = 0; i < tiles.length; i++) {
    const t = tiles[i];
    if (t.type === 'park') splat(t.x, t.y, 7.5, 4.0);
    else if (t.type === 'river') splat(t.x, t.y, 4.5, 3.4);
    else if (t.type === 'forest') splat(t.x, t.y, 4.0, 3.2);
    else if (t.type === 'cafe' || t.type === 'shop') splat(t.x, t.y, 5.5, 3.0);
    else if (t.type === 'market' || t.type === 'hospital' || t.type === 'school') splat(t.x, t.y, 7.5, 4.2);
    else if (t.type === 'culture' || t.type === 'landmark') splat(t.x, t.y, 14, 5.0);
    else if (t.type === 'factory' || t.type === 'coal_plant') splat(t.x, t.y, -16, 5.2);
    else if (t.type === 'prison' || t.type === 'nuclear_plant') splat(t.x, t.y, -11, 4.5);
    else if (t.type === 'power_plant') splat(t.x, t.y, -8, 3.8);
    if (t.fire > 0) splat(t.x, t.y, -26, 4.5);
    if (t.radiation > 10) splat(t.x, t.y, -40, 6.0);
  }

  let taxIncome = 0;
  const taxRate = world.settings.taxRate;
  const taxFactor = taxRate / 100;
  const speedNoiseFactor = 0.52 + (world.settings.speedLimit / 50) * 0.78;
  const speedBaselineNoise = Math.max(0, (world.settings.speedLimit - 45) * 0.42);
  const monopolySurcharge = world.monopolyOwnerName ? 1.12 : 1.0;

  for (let i = 0; i < tiles.length; i++) {
    const t = tiles[i];
    if (t.constructionTimer > 0) {
      t.constructionTimer = Math.max(0, t.constructionTimer - dt);
      if (t.constructionTimer === 0) {
        t.condition = 98;
        world.terrainDirty = true;
      }
    }
    if (t.radiation > 0) {
      t.radiation = Math.max(0, t.radiation - dt * 0.18);
    }

    if (t.type === 'road' || t.type === 'bridge') {
      t.noise = Math.round(
        Math.min(100, 12 + t.trafficDensity * 64 * speedNoiseFactor + speedBaselineNoise * 1.15)
      );
      continue;
    }
    if (t.type === 'grass' || t.type === 'plaza' || t.type === 'river' || t.type === 'forest') {
      continue;
    }

    let targetVal =
      (t.district === 'altstadt'
        ? 60
        : t.district === 'werksviertel'
          ? 28
          : t.district === 'umland_west' || t.district === 'umland_ost'
            ? 38
            : 46) + _landBonusField[i];

    let adjTraffic = 0;
    let touchesRoad = false;
    const adj = [[1, 0], [-1, 0], [0, 1], [0, -1]];
    for (const [dx, dy] of adj) {
      const nt = getTile(world, t.x + dx, t.y + dy);
      if (nt && (nt.type === 'road' || nt.type === 'bridge')) {
        touchesRoad = true;
        adjTraffic = Math.max(adjTraffic, nt.trafficDensity);
      }
    }
    const roadNoise = touchesRoad ? adjTraffic * 66 * speedNoiseFactor + speedBaselineNoise : adjTraffic * 24;
    t.noise = Math.round(Math.min(100, roadNoise + (t.type === 'factory' || t.type === 'coal_plant' || t.type === 'airport' ? 46 : 6)));
    targetVal -= adjTraffic * 14 * speedNoiseFactor;
    if (t.type === 'residential' && t.noise > 48) targetVal -= (t.noise - 48) * 0.25;

    if (taxRate <= 10) targetVal += (10 - taxRate) * 0.7;
    else if (taxRate >= 22) targetVal -= (taxRate - 22) * 0.85;
    if (!t.powered && t.type !== 'park') targetVal -= 16;

    targetVal = Math.max(8, Math.min(98, targetVal));
    t.landValue += (targetVal - t.landValue) * Math.min(1, dt * 0.22);

    // Gradual realistic weathering (so terracotta roofs fade smoothly over time instead of snapping!)
    let condDelta = -0.18;
    if (t.fire > 0) condDelta -= 15;
    else if (t.waterFlood > 0.2) condDelta -= 4.5;
    else if (!t.powered && t.type !== 'park') condDelta -= 2.2;
    else if (t.landValue > 72 && taxRate <= 20) condDelta += 0.95;
    else if (t.landValue < 34 || taxRate >= 28) condDelta -= 1.25;
    else condDelta += taxRate <= 10 ? 0.45 : 0.05;

    t.condition = Math.max(8, Math.min(100, t.condition + condDelta * dt * 0.35));

    if (t.type === 'residential' || t.type === 'office' || t.type === 'cafe' || t.type === 'shop' || t.type === 'hotel' || t.type === 'market') {
      if (t.landValue >= 77 && t.condition >= 80 && t.powered && taxRate <= 24) t.tier = 'luxus';
      else if (t.condition <= 32) t.tier = 'verfallen';
      else t.tier = 'standard';
    }

    const tierMult = t.tier === 'luxus' ? 1.42 : t.tier === 'verfallen' ? 0.65 : 1.0;
    t.rent = Math.round((340 + t.landValue * 14.5) * tierMult * monopolySurcharge);
    taxIncome += t.rent * taxFactor * 0.0012;
  }

  // Sync Building aggregates & advance ongoing Baustellen
  for (const b of world.buildings) {
    if (b.cells.length === 0) continue;
    if (b.constructionProgress < 1) {
      b.constructionProgress = Math.min(1, b.constructionProgress + dt * 0.045);
      if (b.constructionProgress >= 1) {
        for (const c of b.cells) tiles[tileIndex(c.x, c.y)].condition = 98;
        if (!silent) pushEvent(world, `Neubau ${b.name} fertiggestellt!`, 'positive', b.x, b.y);
      }
    }
    let lv = 0, cond = 0, rent = 0;
    for (const c of b.cells) {
      const ct = tiles[tileIndex(c.x, c.y)];
      lv += ct.landValue;
      cond += ct.condition;
      rent += ct.rent;
    }
    const n = b.cells.length;
    b.landValue = lv / n;
    b.condition = cond / n;
    b.rent = Math.round(rent / n);
    b.tier =
      b.landValue >= 77 && b.condition >= 80 && b.powered && taxRate <= 24
        ? 'luxus'
        : b.condition <= 32
          ? 'verfallen'
          : 'standard';
  }

  const upkeep = (world.settings.emergencyBudget / 100) * 135;
  world.treasury = Math.round(world.treasury + (taxIncome - upkeep) * dt);

  // Update citizen happiness, crisis/suizidgefahr, homelessness, and business monopoly check
  const hospitalBonus = world.buildings.some((b) => b.type === 'hospital' && b.powered) ? 4 : -4;
  const speedStress = Math.max(0, (world.settings.speedLimit - 65) * 0.34);

  let topOwner: Citizen | null = null;
  for (let i = 0; i < world.citizens.length; i++) {
    const c = world.citizens[i];
    if (c.ownedBusinessIds.length >= 3 && (!topOwner || c.ownedBusinessIds.length > topOwner.ownedBusinessIds.length)) {
      topOwner = c;
    }

    const home = getTile(world, c.homeTile.x, c.homeTile.y);
    let targetHappy = 84 - taxRate * 1.55 + hospitalBonus;
    if (c.homeless) targetHappy -= 34;
    if (c.prisonTimer > 0) targetHappy -= 26;
    if (c.bulliedTimer > 0) targetHappy -= 24;
    if (c.addiction > 45) targetHappy -= 18;
    if (home && !home.powered && !c.homeless) targetHappy -= c.traits.aggression > 65 ? 30 : 22;
    if (home && home.tier === 'luxus' && !c.homeless) targetHappy += 8;
    if (home && home.condition < 34 && !c.homeless) targetHappy -= 14;
    if (home && home.noise > 52) targetHappy -= Math.min(14, (home.noise - 52) * 0.3);
    if (speedStress > 0) targetHappy -= c.traits.caution > 55 ? speedStress * 1.3 : speedStress * 0.65;
    if (c.illness !== 'none') targetHappy -= 22 + c.illnessSeverity * 0.2;
    if (c.hunger > 78) targetHappy -= 10;
    if (c.energy < 22) targetHappy -= 10;
    if (c.partnerId) targetHappy += 7;
    if (c.fitness >= 70) targetHappy += 5;
    if (world.weather === 'rain' && !c.insideBuilding) targetHappy -= 7;
    if (world.weather === 'storm' && !c.insideBuilding) targetHappy -= 12;
    if (world.weather === 'heatwave') targetHappy -= 7;
    if (world.activeCityEvent && !world.activeCityEvent.isCrisis && c.traits.extroversion > 38) targetHappy += 10;
    if (c.fleeingFire) targetHappy -= 28;
    if (c.rumor === 'park_party' || c.rumor === 'everyone_dance' || c.rumor === 'free_cake') targetHappy += 15;
    if (c.rumor === 'market_crash' || c.rumor === 'blackout_panic') targetHappy -= 20;

    targetHappy = Math.max(4, Math.min(100, targetHappy));
    c.happiness += (targetHappy - c.happiness) * Math.min(1, dt * 0.25);

    // Critical mental crisis (Suizidgefahr) if happiness stays below 14 -> urgent emergency care!
    if (c.happiness < 14 && c.ageGroup === 'adult' && c.prisonTimer <= 0) {
      c.crisisTimer += dt;
      if (c.crisisTimer > 12 && c.crisisTimer < 14) {
        c.thought = 'Schwere Lebenskrise – dringende Hilfe benötigt!';
        c.thoughtIcon = 'alert';
        createIncident(world, 'medical', Math.floor(c.x / TILE_SIZE), Math.floor(c.y / TILE_SIZE), c.id);
      }
      if (c.crisisTimer > 55 && Math.random() < 0.08) {
        killCitizen(world, c, 'verlor tragisch den Kampf gegen eine schwere Lebenskrise');
        i--;
        continue;
      }
    } else {
      c.crisisTimer = Math.max(0, c.crisisTimer - dt * 2);
    }

    if (!c.rumor && !c.fleeingFire) {
      if (c.illness !== 'none' || c.crisisTimer > 5) c.mood = 'stressed';
      else if (c.happiness >= 72) c.mood = 'happy';
      else if (c.happiness >= 48) c.mood = 'neutral';
      else if (c.happiness >= 26) c.mood = 'stressed';
      else c.mood = 'angry';
    }

    // Entrepreneurial expansion: wealthy adults open/acquire shops, cafés, gyms, or casinos!
    if (
      !silent &&
      c.ageGroup === 'adult' &&
      c.role === 'citizen' &&
      c.money >= 14500 &&
      c.ownedBusinessIds.length < 5 &&
      Math.random() < 0.015
    ) {
      const targetBiz = world.buildings.find(
        (b) =>
          (b.type === 'shop' || b.type === 'cafe' || b.type === 'gym' || b.type === 'casino' || b.type === 'office') &&
          b.ownerCitizenId === null
      );
      if (targetBiz) {
        c.money -= 9500;
        targetBiz.ownerCitizenId = c.id;
        c.ownedBusinessIds.push(targetBiz.id);
        c.job = c.ownedBusinessIds.length >= 3 ? 'Monopol-Unternehmer' : 'Geschäftsinhaber';
        c.monthlySalary = Math.max(c.monthlySalary, 5800 + c.ownedBusinessIds.length * 1400);
        pushEvent(world, `${c.name} übernimmt ${targetBiz.name} (${c.ownedBusinessIds.length} Betriebe).`, 'positive', targetBiz.x, targetBiz.y);
        if (c.ownedBusinessIds.length === 3) {
          world.monopolyOwnerName = c.name;
          pushHeadline(world, `Monopol-Alarm: ${c.name} kontrolliert bereits ${c.ownedBusinessIds.length} Betriebe!`);
        }
      }
    }
  }

  world.monopolyOwnerName = topOwner ? topOwner.name : null;

  // Dynamic Urban Renewal (Baustellen): demolish & rebuild severely decayed buildings + periodic road repairs
  if (!silent) {
    world.renewalTimer += dt;
    if (world.renewalTimer >= 16) {
      world.renewalTimer = 0;
      const decayed = world.buildings.find(
        (b) =>
          b.condition < 24 &&
          b.constructionProgress >= 1 &&
          (b.type === 'residential' || b.type === 'office' || b.type === 'shop')
      );
      if (decayed) {
        decayed.constructionProgress = 0.05;
        decayed.condition = 55;
        for (const c of decayed.cells) {
          tiles[tileIndex(c.x, c.y)].constructionTimer = 28;
        }
        // Block adjacent sidewalk/road briefly for scaffolding
        const adjRoad = findNearestRoad(world, { x: decayed.x, y: decayed.y }, 2);
        if (adjRoad) {
          tiles[tileIndex(adjRoad.x, adjRoad.y)].constructionTimer = 18;
        }
        world.terrainDirty = true;
        pushEvent(world, `Sanierungs-Baustelle: ${decayed.name} wird abgerissen und neu errichtet.`, 'info', decayed.x, decayed.y);
      } else if (Math.random() < 0.25) {
        const busyRoad = tiles.find((t) => t.type === 'road' && !t.hasSignal && t.constructionTimer === 0 && t.trafficDensity > 0.15);
        if (busyRoad) {
          busyRoad.constructionTimer = 24;
          world.terrainDirty = true;
          pushEvent(world, `Straßenbaustelle im ${DISTRICT_LABELS[busyRoad.district]} – Verkehr weicht aus.`, 'info', busyRoad.x, busyRoad.y);
        }
      }
    }
  }
}

/** Monthly salary payday (every 5 simulated days) + rent deduction + poverty/homelessness check */
function runMonthlyPayroll(world: WorldState): void {
  const taxFactor = world.settings.taxRate / 100;
  let homelessAdded = 0;
  for (const c of world.citizens) {
    if (c.ageGroup !== 'adult' || c.role === 'tourist') continue;
    const netSalary = c.prisonTimer > 0 ? 0 : Math.round(c.monthlySalary * (1 - taxFactor * 1.15));
    const bizBonus = c.ownedBusinessIds.length * 1650;
    const home = getTile(world, c.homeTile.x, c.homeTile.y);
    const rent = c.homeless ? 0 : home ? Math.round(home.rent * 0.72) : 650;

    c.money = c.money + netSalary + bizBonus - rent;
    if (c.money < 0) {
      c.money = 0;
      if (!c.homeless && c.prisonTimer <= 0 && c.ownedBusinessIds.length === 0) {
        c.homeless = true;
        c.happiness = Math.max(8, c.happiness - 24);
        c.thought = 'Miete nicht mehr bezahlbar – lebe jetzt auf der Straße.';
        c.thoughtIcon = 'alert';
        homelessAdded++;
      }
    } else if (c.homeless && c.money >= 1400) {
      c.homeless = false;
      c.thought = 'Endlich wieder eine eigene Wohnung gefunden!';
      c.thoughtIcon = 'home';
    }

    // Poverty increases vulnerability to addiction
    if ((c.homeless || c.money < 350) && c.addiction < 40 && Math.random() < 0.14) {
      c.addiction = Math.min(100, c.addiction + 24);
    }
  }
  pushEvent(
    world,
    `Gehaltstag & Mietabrechnung: Löhne ausgezahlt${homelessAdded > 0 ? `, ${homelessAdded} Bürger von Armut betroffen` : ''}.`,
    homelessAdded > 0 ? 'warning' : 'info'
  );
  pushSound(world, 'coin');
}

/** Politics & Elections Every 10 In-Game Days + Mayor Energy & Policy Influence */
export function updateVoteProjection(world: WorldState): void {
  let l = 0, c = 0, r = 0;
  for (const cit of world.citizens) {
    if (cit.ageGroup !== 'adult' || cit.role === 'tourist') continue;
    if (cit.political === 'left') l++;
    else if (cit.political === 'right') r++;
    else c++;
  }
  const total = Math.max(1, l + c + r);
  world.politics.voteProjection = {
    left: Math.round((l / total) * 100),
    center: Math.round((c / total) * 100),
    right: Math.max(0, 100 - Math.round((l / total) * 100) - Math.round((c / total) * 100)),
  };
  const avgHappy =
    world.citizens.length > 0
      ? Math.round(world.citizens.reduce((s, x) => s + x.happiness, 0) / world.citizens.length)
      : 65;
  world.politics.mayor.approval = Math.max(15, Math.min(95, Math.round(avgHappy * 0.85 + 10)));
}

export function runMayorElection(world: WorldState): void {
  updateVoteProjection(world);
  const incumbent = world.politics.mayor;
  const proj = world.politics.voteProjection;

  // Dissatisfied voters swing away from incumbent!
  const scores: Record<PoliticalOrientation, number> = {
    left: proj.left + (Math.random() - 0.5) * 14,
    center: proj.center + (Math.random() - 0.5) * 14,
    right: proj.right + (Math.random() - 0.5) * 14,
  };
  if (incumbent.approval >= 62) scores[incumbent.orientation] += 14;
  else if (incumbent.approval <= 45) scores[incumbent.orientation] -= 18;

  const sorted = (Object.entries(scores) as [PoliticalOrientation, number][]).sort((a, b) => b[1] - a[1]);
  const winnerOrientation = sorted[0][0];
  const totalScore = Math.max(1, sorted[0][1] + sorted[1][1] + sorted[2][1]);
  const voteShare = Math.min(68, Math.max(34, Math.round((sorted[0][1] / totalScore) * 100)));

  let newMayor = incumbent;
  if (winnerOrientation === incumbent.orientation && incumbent.approval >= 52) {
    newMayor = { ...incumbent, electedDay: world.day };
  } else {
    const pool = MAYOR_CANDIDATES[winnerOrientation];
    const picked = pool[Math.floor(Math.random() * pool.length)];
    newMayor = {
      name: picked.name,
      party: picked.party,
      orientation: winnerOrientation,
      electedDay: world.day,
      approval: Math.max(55, incumbent.approval),
      agenda: picked.agenda,
    };
  }

  world.politics.mayor = newMayor;
  world.politics.nextElectionDay = world.day + 10;
  world.politics.electionHistory.unshift({
    day: world.day,
    winner: newMayor.name,
    party: newMayor.party,
    voteShare,
  });
  if (world.politics.electionHistory.length > 6) world.politics.electionHistory.length = 6;

  // Apply Mayor's Political Direction & Energy Investment!
  if (winnerOrientation === 'left') {
    world.settings.taxRate = Math.min(24, Math.max(16, world.settings.taxRate + 3));
    world.settings.speedLimit = Math.min(45, world.settings.speedLimit);
    world.politics.lastPolicyNote = `${newMayor.name} fördert Solar- & Windkraft sowie verkehrsberuhigte Straßen.`;
    autoBuildPoliticalEnergy(world, 'solar_park');
  } else if (winnerOrientation === 'right') {
    world.settings.taxRate = Math.max(7, Math.min(11, world.settings.taxRate - 3));
    world.settings.speedLimit = Math.max(60, world.settings.speedLimit);
    world.settings.emergencyBudget = Math.min(140, world.settings.emergencyBudget + 15);
    world.politics.lastPolicyNote = `${newMayor.name} senkt Steuern, stärkt die Polizei und baut Grundlast-Kraftwerke aus.`;
    autoBuildPoliticalEnergy(world, Math.random() < 0.45 ? 'nuclear_plant' : 'coal_plant');
  } else {
    world.settings.taxRate = 13;
    world.settings.speedLimit = 50;
    world.politics.lastPolicyNote = `${newMayor.name} setzt auf einen stabilen Mittelweg bei Steuern und Energiemix.`;
    autoBuildPoliticalEnergy(world, 'wind_turbine');
  }

  pushSound(world, 'election');
  const msg = `Wahl-Ergebnis: ${newMayor.name} (${newMayor.party}) gewinnt mit ${voteShare}%!`;
  pushEvent(world, msg, 'positive');
  pushHeadline(world, msg);
  world.newspaper = generateNewspaperEdition(world);
}

function autoBuildPoliticalEnergy(world: WorldState, type: 'solar_park' | 'coal_plant' | 'nuclear_plant' | 'wind_turbine'): void {
  const spots = world.tiles.filter(
    (t) => t.type === 'grass' && (t.district === 'umland_west' || t.district === 'umland_ost' || t.district === 'werksviertel')
  );
  if (spots.length === 0) return;
  const spot = spots[Math.floor(Math.random() * spots.length)];
  if (type === 'wind_turbine') {
    spot.type = 'wind_turbine';
    spot.name = `Windkraftanlage ${world.nextId++}`;
  } else {
    mergeOrCreateBuildingAt(world, type, spot.x, spot.y, false);
  }
  world.terrainDirty = true;
  recalculatePowerGrid(world);
}

/**
 * Nuclear Meltdown (1% daily chance per active Nuclear Power Plant!):
 * Blasts radius into ruins, spreads radiation, triggers citywide evacuation!
 */
export function triggerNuclearMeltdown(world: WorldState, plantTile: Tile): void {
  pushSound(world, 'meltdown');
  world.evacuationTimer = 140;
  const cx = plantTile.x;
  const cy = plantTile.y;

  // Massive Exclusion / Hazard Zone (24-tile radius!)
  for (let dy = -24; dy <= 24; dy++) {
    for (let dx = -24; dx <= 24; dx++) {
      const d = Math.hypot(dx, dy);
      if (d > 24.5) continue;
      const t = getTile(world, cx + dx, cy + dy);
      if (!t) continue;
      t.radiation = Math.max(t.radiation, Math.round(100 * (1 - d / 26)));
      if (d <= 8.5 && t.type !== 'river') {
        if (t.buildingId) removeBuildingAtTile(world, t.x, t.y);
        t.type = 'grass';
        t.fire = Math.max(t.fire, 95);
        t.condition = 8;
        t.powerLineCut = true;
      } else if (d <= 15.0) {
        t.condition = Math.max(10, t.condition - 55);
        t.fire = Math.max(t.fire, 65);
        if (d <= 11.5) t.powerLineCut = true;
      } else {
        t.condition = Math.max(18, t.condition - 22);
      }
    }
  }

  for (let k = 0; k < 70; k++) {
    const a = Math.random() * Math.PI * 2;
    const sp = 40 + Math.random() * 220;
    spawnParticle(
      world,
      k % 2 === 0 ? 'fire' : 'smoke',
      (cx + 0.5) * TILE_SIZE,
      (cy + 0.5) * TILE_SIZE,
      Math.cos(a) * sp,
      Math.sin(a) * sp,
      10 + Math.random() * 14,
      2.8,
      k % 3 === 0 ? '#a3e635' : '#f97316'
    );
  }

  createIncident(world, 'meltdown', cx, cy);
  world.terrainDirty = true;
  recalculatePowerGrid(world);

  // Evacuate citizens away from massive blast/radiation zone!
  for (const c of world.citizens) {
    const d = Math.hypot(c.x - cx * TILE_SIZE, c.y - cy * TILE_SIZE);
    if (d < 1100) {
      c.fleeingFire = true;
      c.insideBuilding = false;
      c.currentBuildingId = null;
      c.happiness = Math.max(5, c.happiness - 45);
      c.thought = 'KERNSCHMELZE! Sofort raus aus der Sperrzone!';
      c.thoughtIcon = 'radiation';
      const safeX = Math.max(4, Math.min(GRID_W - 5, cx < GRID_W / 2 ? GRID_W - 10 : 10));
      const safeY = Math.max(4, Math.min(GRID_H - 5, cy < GRID_H / 2 ? GRID_H - 10 : 10));
      const safe = findNearestWalkable(world, { x: safeX, y: safeY }, 8);
      if (safe) {
        c.targetTile = safe;
        c.path = findWalkPath(world, { x: Math.floor(c.x / TILE_SIZE), y: Math.floor(c.y / TILE_SIZE) }, safe, 1200);
        c.pathIndex = 0;
      }
    }
  }

  const msg = `KATASTROPHE: Kernschmelze im ${plantTile.name}! Evakuierung ausgelöst!`;
  pushEvent(world, msg, 'alert', cx, cy);
  pushHeadline(world, msg);
  world.newspaper = generateNewspaperEdition(world);
}

/** Disease System (5 distinct diseases with unique contagiousness & mortality) */
export const ILLNESS_META: Record<
  Exclude<IllnessType, 'none'>,
  { label: string; spreadChance: number; mortalityChance: number; baseDuration: number; baseSeverity: number }
> = {
  cold: { label: 'Erkältung', spreadChance: 0.24, mortalityChance: 0.002, baseDuration: 32, baseSeverity: 25 },
  flu: { label: 'Grippe', spreadChance: 0.18, mortalityChance: 0.025, baseDuration: 46, baseSeverity: 52 },
  stomach_bug: { label: 'Magen-Darm', spreadChance: 0.14, mortalityChance: 0.015, baseDuration: 38, baseSeverity: 46 },
  pneumonia: { label: 'Lungenentzündung', spreadChance: 0.06, mortalityChance: 0.12, baseDuration: 62, baseSeverity: 76 },
  cancer: { label: 'Krebserkrankung', spreadChance: 0.0, mortalityChance: 0.24, baseDuration: 110, baseSeverity: 82 },
};

export function infectCitizen(
  world: WorldState,
  c: Citizen,
  illness: Exclude<IllnessType, 'none'>
): boolean {
  if (c.illness !== 'none') return false;
  if (illness !== 'cancer' && c.immunityTimer > 0) return false;
  const meta = ILLNESS_META[illness];
  c.illness = illness;
  c.illnessSeverity = Math.min(98, meta.baseSeverity + (Math.random() - 0.3) * 26);
  c.illnessTimer = meta.baseDuration + Math.random() * 20;
  c.hasPrescription = false;
  c.mood = 'stressed';
  c.thought =
    illness === 'cancer'
      ? 'Schwere Diagnose (Krebs) – ich brauche dringend ärztliche Behandlung.'
      : `Krank (${meta.label}) – ab zur Arztpraxis und Apotheke!`;
  c.thoughtIcon = 'biohazard';
  spawnParticle(world, 'infection', c.x, c.y, (Math.random() - 0.5) * 14, -10, 4.2, 0.9, '#a3e635');
  return true;
}

export function triggerEpidemicAt(
  world: WorldState,
  worldX: number,
  worldY: number,
  radius = 150
): number {
  const pool: Exclude<IllnessType, 'none'>[] = ['flu', 'flu', 'cold', 'stomach_bug', 'pneumonia'];
  const illness = pool[Math.floor(Math.random() * pool.length)];
  let infected = 0;
  let nearest: Citizen | null = null;
  let nearestD = 1e9;

  for (const c of world.citizens) {
    const d = Math.hypot(c.x - worldX, c.y - worldY);
    if (d < nearestD) {
      nearestD = d;
      nearest = c;
    }
    if (d <= radius && infectCitizen(world, c, illness)) infected++;
  }
  if (infected === 0 && nearest) {
    nearest.immunityTimer = 0;
    if (infectCitizen(world, nearest, illness)) infected = 1;
  }
  if (infected > 0) {
    pushSound(world, 'epidemic');
    pushEvent(
      world,
      `Krankheitsherd (${ILLNESS_META[illness].label}): ${infected} Bürger infiziert.`,
      'warning',
      Math.floor(worldX / TILE_SIZE),
      Math.floor(worldY / TILE_SIZE)
    );
  }
  return infected;
}

export function killCitizen(world: WorldState, c: Citizen, reason: string): void {
  const idx = world.citizens.findIndex((x) => x.id === c.id);
  if (idx === -1) return;
  world.citizens.splice(idx, 1);
  world.deathsCount++;

  // Free owned vehicle / partner link cleanly
  if (c.partnerId) {
    const p = world.citizens.find((x) => x.id === c.partnerId);
    if (p) {
      p.partnerId = null;
      p.happiness = Math.max(8, p.happiness - 32);
      p.thought = `Tiefe Trauer um ${c.name}.`;
    }
  }
  if (c.inVehicleId) {
    const v = world.vehicles.find((x) => x.id === c.inVehicleId);
    if (v && v.driverCitizenId === c.id) v.driverCitizenId = null;
  }
  for (const b of world.buildings) {
    if (b.ownerCitizenId === c.id) b.ownerCitizenId = null;
    const oIdx = b.occupantIds.indexOf(c.id);
    if (oIdx !== -1) b.occupantIds.splice(oIdx, 1);
  }

  // Dispatch Hearse (Leichenwagen) + Create Grave at Cemetery + Gather Family/Friends for Funeral!
  const deathTx = Math.floor(c.x / TILE_SIZE);
  const deathTy = Math.floor(c.y / TILE_SIZE);
  const cemetery = world.buildings.find((b) => b.type === 'cemetery');
  const mournerIds = [c.partnerId, ...c.childIds, ...c.parentIds, ...c.friendIds].filter((id): id is string => Boolean(id));
  if (cemetery) {
    world.graves.push({
      id: `grave-${world.nextId++}`,
      citizenName: c.name,
      ageAtDeath: c.age,
      cause: reason,
      dayOfDeath: world.day,
      cemeteryBuildingId: cemetery.id,
      tileX: cemetery.x,
      tileY: cemetery.y,
      mournerIds,
    });
    const hearse = world.vehicles.find((v) => v.kind === 'hearse' && v.state === 'parked');
    const roadNearDeath = findNearestRoad(world, { x: deathTx, y: deathTy }, 6);
    if (hearse && roadNearDeath) {
      const rp = findRoadPath(
        world,
        { x: Math.floor(hearse.x / TILE_SIZE), y: Math.floor(hearse.y / TILE_SIZE) },
        roadNearDeath,
        { maxSteps: 1800 }
      );
      if (rp.length >= 2) {
        hearse.path = rp;
        hearse.pathIndex = 0;
        hearse.state = 'driving';
        hearse.destinationTile = roadNearDeath;
        hearse.destinationLabel = `Überführung: ${c.name} → ${cemetery.name}`;
      }
    }
    for (const mId of mournerIds.slice(0, 6)) {
      const mourner = world.citizens.find((m) => m.id === mId && !m.inVehicleId && m.prisonTimer <= 0);
      if (mourner) {
        routeCitizenToDestination(
          world,
          mourner,
          cemetery.cells[0],
          cemetery.name,
          'funeral',
          'Auf Beerdigung',
          `Nimmt Abschied von ${c.name} auf dem ${cemetery.name}.`,
          'heart'
        );
      }
    }
  }

  pushEvent(world, `${c.name} (${c.age}) ${reason}. Leichenwagen & Beerdigung eingeleitet.`, 'alert', deathTx, deathTy);
  pushHeadline(world, `Trauer in der Stadt: ${c.name} ${reason}.`);
}

/** God-Mode Individual Citizen Manipulation Actions! */
export function applyCitizenGodAction(
  world: WorldState,
  citizenId: string,
  action: CitizenGodAction
): { acted: boolean; removed?: boolean } {
  const c = world.citizens.find((x) => x.id === citizenId);
  if (!c) return { acted: false };
  const tx = Math.floor(c.x / TILE_SIZE);
  const ty = Math.floor(c.y / TILE_SIZE);

  switch (action) {
    case 'make_sick': {
      c.immunityTimer = 0;
      const pickIll: Exclude<IllnessType, 'none'> =
        c.illness === 'none' ? (Math.random() < 0.25 ? 'pneumonia' : Math.random() < 0.18 ? 'cancer' : 'flu') : 'pneumonia';
      c.illness = 'none';
      infectCitizen(world, c, pickIll);
      c.illnessSeverity = Math.max(c.illnessSeverity, 74);
      pushSound(world, 'epidemic');
      pushEvent(world, `God-Mode: ${c.name} mit ${ILLNESS_META[pickIll].label} infiziert.`, 'warning', tx, ty);
      return { acted: true };
    }
    case 'heal': {
      c.illness = 'none';
      c.illnessSeverity = 0;
      c.addiction = 0;
      c.crisisTimer = 0;
      c.immunityTimer = 60;
      c.happiness = Math.min(100, c.happiness + 18);
      c.thought = 'Fühle mich wie neugeboren!';
      c.thoughtIcon = 'sparkles';
      pushSound(world, 'festival');
      return { acted: true };
    }
    case 'make_unhappy': {
      c.happiness = 6;
      c.crisisTimer = 10;
      c.mood = 'angry';
      c.thought = 'Alles bricht über mir zusammen...';
      c.thoughtIcon = 'alert';
      pushSound(world, 'rumor');
      pushEvent(world, `God-Mode: ${c.name} in schwere Krise gestürzt.`, 'warning', tx, ty);
      return { acted: true };
    }
    case 'make_happy': {
      c.happiness = 98;
      c.crisisTimer = 0;
      c.bulliedTimer = 0;
      c.mood = 'happy';
      c.thought = 'Heute ist der beste Tag überhaupt – ab zu Freunden!';
      c.thoughtIcon = 'heart';
      spawnParticle(world, 'heart', c.x, c.y - 8, 0, -18, 4.5, 1.2, '#f472b6');
      pushSound(world, 'festival');
      return { acted: true };
    }
    case 'give_money': {
      c.money += 10000;
      c.homeless = false;
      c.happiness = Math.min(100, c.happiness + 16);
      c.thought = '10.000 € erhalten – ich kann ein eigenes Geschäft eröffnen!';
      c.thoughtIcon = 'sparkles';
      spawnParticle(world, 'coin', c.x, c.y - 8, 0, -20, 4, 1.0, '#facc15');
      pushSound(world, 'coin');
      return { acted: true };
    }
    case 'make_poor': {
      c.money = 0;
      c.homeless = true;
      c.happiness = Math.max(10, c.happiness - 25);
      c.thought = 'Alles verloren – jetzt obdachlos.';
      c.thoughtIcon = 'alert';
      pushSound(world, 'demolish');
      return { acted: true };
    }
    case 'arrest': {
      c.wantedLevel = Math.max(2, c.wantedLevel);
      createIncident(world, 'crime', tx, ty, null, c.id);
      pushSound(world, 'police');
      pushEvent(world, `Polizei-Fahndung nach ${c.name} eingeleitet!`, 'alert', tx, ty);
      return { acted: true };
    }
    case 'kill': {
      killCitizen(world, c, 'verstarb plötzlich (God-Mode)');
      pushSound(world, 'demolish');
      return { acted: true, removed: true };
    }
  }
}

/**
 * 12 City Events (Triggered automatically on a lively cadence OR manually by player!)
 */
export function triggerCityEvent(world: WorldState, forcedType?: CityEventType): CityEvent | null {
  const plazas = world.tiles.filter((t) => t.type === 'plaza' && !t.isCourtyard);
  const parks = world.tiles.filter((t) => t.type === 'park');
  const riverBanks = world.tiles.filter(
    (t) => t.type === 'road' && (t.district === 'isarauen' || world.tiles.some((r) => r.type === 'river' && Math.abs(r.x - t.x) + Math.abs(r.y - t.y) <= 2))
  );
  const busyRoads = world.tiles.filter((t) => t.type === 'road' && t.hasSignal);

  const centerTile = plazas[Math.floor(Math.random() * Math.max(1, plazas.length))] ?? world.tiles[tileIndex(Math.floor(GRID_W / 2), Math.floor(GRID_H / 2))];
  const parkTile = parks[Math.floor(Math.random() * Math.max(1, parks.length))] ?? centerTile;
  const riverTile = riverBanks[Math.floor(Math.random() * Math.max(1, riverBanks.length))] ?? centerTile;
  const roadTile = busyRoads[Math.floor(Math.random() * Math.max(1, busyRoads.length))] ?? centerTile;

  const autoPool: CityEventType[] = [
    'christmas_market',
    'band_festival',
    'street_market',
    'open_air_cinema',
    'city_marathon',
    'river_festival',
    'flu_outbreak',
    'transit_protest',
    'new_years_eve',
    'river_flood',
    'klimakleber_action',
    'police_raid',
  ];
  const type: CityEventType = forcedType ?? autoPool[Math.floor(Math.random() * autoPool.length)];

  let ev: CityEvent;
  switch (type) {
    case 'christmas_market':
      ev = {
        id: `cev-${world.nextId++}`,
        type,
        title: 'Weihnachtsmarkt am Marienplatz',
        description: 'Holzbuden, Glühwein und Lichterglanz beleben die Altstadt!',
        tileX: centerTile.x,
        tileY: centerTile.y,
        duration: 85,
        remaining: 85,
      };
      pushSound(world, 'festival');
      break;
    case 'band_festival':
      ev = {
        id: `cev-${world.nextId++}`,
        type,
        title: 'Open-Air Band-Festival',
        description: 'Live-Bühne im Englischen Garten zieht hunderte Musikfans an.',
        tileX: parkTile.x,
        tileY: parkTile.y,
        duration: 85,
        remaining: 85,
      };
      pushSound(world, 'festival');
      break;
    case 'street_market':
      ev = {
        id: `cev-${world.nextId++}`,
        type,
        title: 'Großer Straßen- & Wochenmarkt',
        description: 'Regionale Höfe verkaufen frische Waren auf den Plätzen.',
        tileX: centerTile.x,
        tileY: centerTile.y,
        duration: 80,
        remaining: 80,
      };
      pushSound(world, 'festival');
      break;
    case 'open_air_cinema':
      ev = {
        id: `cev-${world.nextId++}`,
        type,
        title: 'Sommernachts-Open-Air-Kino',
        description: 'Großleinwand im Park sorgt für entspannte Stimmung.',
        tileX: parkTile.x,
        tileY: parkTile.y,
        duration: 75,
        remaining: 75,
      };
      pushSound(world, 'festival');
      break;
    case 'city_marathon':
      ev = {
        id: `cev-${world.nextId++}`,
        type,
        title: 'Internationaler Stadtmarathon',
        description: 'Läufer und Zuschauer feiern Fitness-Spirit in den Straßen!',
        tileX: centerTile.x,
        tileY: centerTile.y,
        duration: 80,
        remaining: 80,
      };
      pushSound(world, 'festival');
      break;
    case 'river_festival':
      ev = {
        id: `cev-${world.nextId++}`,
        type,
        title: 'Isar-Flussfest & Lampionnacht',
        description: 'Lichter und Straßenmusik säumen die Flussbrücken.',
        tileX: riverTile.x,
        tileY: riverTile.y,
        duration: 80,
        remaining: 80,
      };
      pushSound(world, 'festival');
      break;
    case 'new_years_eve':
      ev = {
        id: `cev-${world.nextId++}`,
        type,
        title: 'Silvester-Feuerwerk & Stadtfest',
        description: 'Funkelndes Feuerwerk erleuchtet den Nachthimmel über der Altstadt!',
        tileX: centerTile.x,
        tileY: centerTile.y,
        duration: 70,
        remaining: 70,
      };
      pushSound(world, 'firework');
      break;
    case 'flu_outbreak':
      ev = {
        id: `cev-${world.nextId++}`,
        type,
        title: 'Saisonale Grippewelle',
        description: 'Ansteckende Grippe breitet sich aus – Arztpraxen, Apotheken & Kliniken im Dauereinsatz!',
        tileX: centerTile.x,
        tileY: centerTile.y,
        duration: 95,
        remaining: 95,
        isCrisis: true,
      };
      triggerEpidemicAt(world, (centerTile.x + 0.5) * TILE_SIZE, (centerTile.y + 0.5) * TILE_SIZE, 380);
      break;
    case 'river_flood': {
      ev = {
        id: `cev-${world.nextId++}`,
        type,
        title: 'Isar-Hochwasser',
        description: 'Starkregen lässt den Fluss über die Ufer treten – Feuerwehr pumpt Straßen leer!',
        tileX: riverTile.x,
        tileY: riverTile.y,
        duration: 85,
        remaining: 85,
        isCrisis: true,
      };
      let flooded = 0;
      for (const rt of riverBanks) {
        if (Math.hypot(rt.x - riverTile.x, rt.y - riverTile.y) <= 8 && flooded < 7) {
          rt.waterFlood = 1.0;
          createIncident(world, 'flood', rt.x, rt.y);
          flooded++;
        }
      }
      pushSound(world, 'water');
      break;
    }
    case 'klimakleber_action': {
      ev = {
        id: `cev-${world.nextId++}`,
        type,
        title: 'Klimakleber-Straßenblockade',
        description: 'Aktivisten kleben sich auf eine Hauptkreuzung – Polizei muss sie lösen, Autos weichen aus.',
        tileX: roadTile.x,
        tileY: roadTile.y,
        duration: 60,
        remaining: 60,
        isCrisis: true,
      };
      createIncident(world, 'klimakleber', roadTile.x, roadTile.y);
      pushSound(world, 'police');
      break;
    }
    case 'police_raid': {
      const suspect =
        world.citizens.find((c) => c.role === 'dealer' || c.role === 'thief' || c.wantedLevel >= 1) ??
        world.citizens[0];
      const rx = suspect ? Math.floor(suspect.x / TILE_SIZE) : centerTile.x;
      const ry = suspect ? Math.floor(suspect.y / TILE_SIZE) : centerTile.y;
      if (suspect) suspect.wantedLevel = 3;
      ev = {
        id: `cev-${world.nextId++}`,
        type,
        title: 'Polizei-Großrazzia',
        description: `Mehrere Streifenwagen umstellen ein Versteck wegen schwerem Tatverdacht!`,
        tileX: rx,
        tileY: ry,
        duration: 55,
        remaining: 55,
        isCrisis: true,
      };
      createIncident(world, 'raid', rx, ry, null, suspect?.id ?? null);
      pushSound(world, 'police');
      break;
    }
    case 'transit_protest':
    default:
      ev = {
        id: `cev-${world.nextId++}`,
        type: 'transit_protest',
        title: 'Großdemonstration am Marienplatz',
        description: 'Unzufriedene Bürger mit gemeinsamer politischer Haltung ziehen mit Plakaten vors Rathaus.',
        tileX: centerTile.x,
        tileY: centerTile.y,
        duration: 75,
        remaining: 75,
        isCrisis: true,
      };
      pushSound(world, 'rumor');
      break;
  }

  world.activeCityEvent = ev;
  world.cityEventCooldown = 52 + Math.random() * 35;
  pushEvent(world, `${ev.title}: ${ev.description}`, ev.isCrisis ? 'warning' : 'positive', ev.tileX, ev.tileY);
  pushHeadline(world, `${ev.title} – ${ev.description}`);

  // Route citizens organically to festivals/demos
  if (!ev.isCrisis || type === 'transit_protest') {
    for (const c of world.citizens) {
      if (c.ageGroup === 'baby' || c.prisonTimer > 0 || c.inRehabTimer > 0 || c.illness !== 'none' || c.inVehicleId) continue;
      const chance =
        type === 'transit_protest'
          ? c.happiness < 55 ? 0.52 : 0.12
          : c.traits.extroversion > 55 ? 0.45 : 0.18;
      if (Math.random() < chance) {
        routeCitizenToDestination(
          world,
          c,
          { x: ev.tileX, y: ev.tileY },
          ev.title,
          type === 'transit_protest' ? 'protest' : 'event',
          type === 'transit_protest' ? 'Demonstriert' : ev.title.slice(0, 18),
          type === 'transit_protest' ? 'Demonstriert für politischen Wandel!' : `Besucht ${ev.title}.`,
          type === 'transit_protest' ? 'megaphone' : 'star'
        );
      }
    }
  }
  return ev;
}

export function createIncident(
  world: WorldState,
  type: IncidentType,
  tileX: number,
  tileY: number,
  patientCitizenId?: string | null,
  suspectCitizenId?: string | null
): Incident | null {
  const tile = getTile(world, tileX, tileY);
  if (!tile) return null;
  if (type === 'fire' && (tile.type === 'river' || tile.type === 'bridge')) return null;

  const existing = world.incidents.find(
    (inc) => !inc.resolved && inc.tileX === tileX && inc.tileY === tileY && inc.type === type
  );
  if (existing) return existing;

  let reported = true;
  let reportTimer = 0;

  if (type === 'fire') {
    tile.fire = Math.max(tile.fire, 64);
    pushSound(world, 'fire');
    reported = false;
    const fireStations = world.tiles.filter((t) => t.type === 'fire_station');
    let distToStation = 24;
    for (const fs of fireStations) {
      distToStation = Math.min(distToStation, Math.hypot(fs.x - tileX, fs.y - tileY));
    }
    reportTimer = Math.max(2.8, Math.min(12.0, 2.4 + distToStation * 0.12));
    pushEvent(world, `Feuer ausgebrochen bei ${tile.name} (wird gemeldet)`, 'warning', tileX, tileY);
  } else if (type === 'power_cut') {
    tile.powerLineCut = true;
    recalculatePowerGrid(world);
    pushSound(world, 'zap');
    pushEvent(world, `Stromleitung gekappt bei ${tile.name}`, 'alert', tileX, tileY);
  } else if (type === 'water_burst' || type === 'flood') {
    tile.waterFlood = 1.0;
    pushSound(world, 'water');
    if (type === 'water_burst') pushEvent(world, `Wasserrohrbruch bei ${tile.name}`, 'warning', tileX, tileY);
  } else if (type === 'accident') {
    pushSound(world, 'crash');
    pushEvent(world, `Verkehrsunfall im ${DISTRICT_LABELS[tile.district]}`, 'alert', tileX, tileY);
  } else if (type === 'medical') {
    pushEvent(world, `Medizinischer Notfall im ${DISTRICT_LABELS[tile.district]} – RTW alarmiert`, 'warning', tileX, tileY);
  } else if (type === 'crime' || type === 'drug_deal' || type === 'bullying' || type === 'raid') {
    pushSound(world, 'police');
    const lbl =
      type === 'raid'
        ? 'Polizei-Razzia'
        : type === 'drug_deal'
          ? 'Drogenhandel gemeldet'
          : type === 'bullying'
            ? 'Mobbing-Anzeige erstattet'
            : 'Diebstahl/Einbruch gemeldet';
    pushEvent(world, `${lbl} im ${DISTRICT_LABELS[tile.district]}`, 'warning', tileX, tileY);
  } else if (type === 'klimakleber') {
    pushSound(world, 'police');
    pushEvent(world, `Klimakleber blockieren Straße im ${DISTRICT_LABELS[tile.district]} – Polizei gerufen`, 'warning', tileX, tileY);
  }

  const incident: Incident = {
    id: `inc-${world.nextId++}`,
    type,
    tileX,
    tileY,
    severity: type === 'raid' || type === 'meltdown' ? 100 : type === 'klimakleber' ? 75 : 65,
    createdAt: world.elapsedRealSeconds,
    reported,
    reportTimer,
    witnessedBy: null,
    assignedVehicleId: null,
    resolved: false,
    patientCitizenId: patientCitizenId ?? null,
    suspectCitizenId: suspectCitizenId ?? null,
  };
  world.incidents.push(incident);
  return incident;
}

/** Dispatch Fire Trucks, Police Cars (incl. multi-car Raids!), Ambulances & Utility Trucks */
export function updateIncidentsAndEmergency(world: WorldState, dt: number): void {
  const budgetFactor = world.settings.emergencyBudget / 100;
  const maxUnitsPerType = Math.max(2, Math.round(3 * budgetFactor));

  for (let i = world.incidents.length - 1; i >= 0; i--) {
    const inc = world.incidents[i];
    if (inc.resolved) {
      world.incidents.splice(i, 1);
      continue;
    }

    const tile = getTile(world, inc.tileX, inc.tileY);
    if (!tile) {
      inc.resolved = true;
      continue;
    }

    if (inc.type === 'fire') {
      if (!inc.reported) {
        // Any nearby citizen sees & reports the fire faster
        for (const c of world.citizens) {
          if (c.insideBuilding || c.inVehicleId) continue;
          const d = Math.hypot(c.x - (inc.tileX + 0.5) * TILE_SIZE, c.y - (inc.tileY + 0.5) * TILE_SIZE);
          if (d < TILE_SIZE * 5.2) {
            if (!inc.witnessedBy) inc.witnessedBy = c.name;
            c.fleeingFire = true;
            c.thought = 'FEUER! Ich rufe sofort die Feuerwehr!';
            c.thoughtIcon = 'flame';
            inc.reportTimer -= dt * 1.4;
          }
        }
        inc.reportTimer -= dt * 0.45;
        if (inc.reportTimer <= 0) {
          inc.reported = true;
          pushEvent(world, `Brand bei ${tile.name} gemeldet – Feuerwehr rückt aus!`, 'alert', inc.tileX, inc.tileY);
          pushSound(world, 'siren');
        }
      }

      if (tile.fire > 0) {
        tile.fire = Math.min(100, tile.fire + dt * (world.weather === 'rain' || world.weather === 'storm' ? -4.5 : 1.4));
        if (Math.random() < dt * 1.4) {
          spawnParticle(
            world,
            'fire',
            (inc.tileX + 0.3 + Math.random() * 0.4) * TILE_SIZE,
            (inc.tileY + 0.3 + Math.random() * 0.4) * TILE_SIZE,
            (Math.random() - 0.5) * 10,
            -18 - Math.random() * 14,
            4 + Math.random() * 3,
            0.7,
            '#f97316'
          );
        }
        // Realistic fire spread to adjacent flammable buildings
        if (tile.fire > 76 && world.weather !== 'rain' && Math.random() < dt * 0.045) {
          const nb = getTile(world, inc.tileX + (Math.random() < 0.5 ? 1 : -1), inc.tileY);
          if (nb && nb.fire === 0 && nb.type !== 'river' && nb.type !== 'bridge' && nb.type !== 'road' && nb.type !== 'plaza') {
            createIncident(world, 'fire', nb.x, nb.y);
          }
        }
      } else {
        inc.resolved = true;
        continue;
      }
    }

    if (!inc.reported) continue;

    // Assign / dispatch appropriate emergency unit
    const assigned = inc.assignedVehicleId ? world.vehicles.find((v) => v.id === inc.assignedVehicleId) : null;
    if (!assigned) {
      let neededKind: VehicleKind = 'fire_truck';
      let stationType: BuildingTileType = 'fire_station';
      if (inc.type === 'power_cut' || inc.type === 'water_burst') {
        neededKind = 'utility_truck';
        stationType = 'power_plant';
      } else if (inc.type === 'medical') {
        neededKind = 'ambulance';
        stationType = 'hospital';
      } else if (inc.type === 'crime' || inc.type === 'drug_deal' || inc.type === 'bullying' || inc.type === 'raid' || inc.type === 'klimakleber') {
        neededKind = 'police_car';
        stationType = 'police_station';
      }

      // First try idle patrolling unit of that kind (e.g., patrolling police car!)
      let unit = world.vehicles.find((v) => v.kind === neededKind && !v.assignedIncidentId && v.state !== 'crashed');
      const activeOfKind = world.vehicles.filter((v) => v.kind === neededKind && v.assignedIncidentId).length;

      if (!unit && activeOfKind < (inc.type === 'raid' ? maxUnitsPerType + 2 : maxUnitsPerType)) {
        const stations = world.buildings.filter((b) => b.type === stationType);
        const st =
          stations.sort((a, b) => Math.hypot(a.x - inc.tileX, a.y - inc.tileY) - Math.hypot(b.x - inc.tileX, b.y - inc.tileY))[0];
        const spawnTile = st
          ? findNearestRoad(world, { x: st.x, y: st.y }, 6)
          : findNearestRoad(world, { x: Math.floor(GRID_W / 2), y: Math.floor(GRID_H / 2) }, 8);
        if (spawnTile) {
          unit = {
            id: `emg-${world.nextId++}`,
            kind: neededKind,
            color:
              neededKind === 'fire_truck'
                ? '#dc2626'
                : neededKind === 'police_car'
                  ? '#1d4ed8'
                  : neededKind === 'ambulance'
                    ? '#f8fafc'
                    : '#d97706',
            x: (spawnTile.x + 0.5) * TILE_SIZE,
            y: (spawnTile.y + 0.5) * TILE_SIZE,
            angle: 0,
            speed: 0,
            maxSpeed: 108,
            path: [],
            pathIndex: 0,
            state: 'driving',
            stateTimer: 0,
            sirenOn: true,
            assignedIncidentId: inc.id,
            originTile: spawnTile,
            destinationLabel: 'Notfalleinsatz',
            destinationTile: null,
            ownerCitizenId: null,
            driverCitizenId: null,
            passengerIds: [],
            stuckTimer: 0,
          };
          world.vehicles.push(unit);
        }
      }

      if (unit) {
        const targetRoad = findNearestRoad(world, { x: inc.tileX, y: inc.tileY }, 6);
        if (targetRoad) {
          const p = findRoadPath(
            world,
            { x: Math.floor(unit.x / TILE_SIZE), y: Math.floor(unit.y / TILE_SIZE) },
            targetRoad,
            { isEmergency: true, maxSteps: 3600 }
          );
          unit.assignedIncidentId = inc.id;
          unit.sirenOn = true;
          unit.state = 'driving';
          unit.path = p.length > 0 ? p : [targetRoad];
          unit.pathIndex = 0;
          unit.destinationTile = targetRoad;
          unit.destinationLabel =
            neededKind === 'police_car'
              ? inc.type === 'klimakleber'
                ? 'Einsatz: Klimakleber lösen'
                : inc.type === 'raid'
                  ? 'Einsatz: Polizei-Razzia'
                  : 'Polizeieinsatz'
              : neededKind === 'ambulance'
                ? 'Notarzt-Einsatz'
                : neededKind === 'fire_truck'
                  ? inc.type === 'flood'
                    ? 'Hochwasser-Pumpeinsatz'
                    : 'Brandeinsatz'
                  : 'Netz-Entstörung';
          inc.assignedVehicleId = unit.id;
          pushSound(world, neededKind === 'police_car' ? 'police' : 'siren');
        }
      }
    }

    // Timeout safety so no incident hangs forever
    if (world.elapsedRealSeconds - inc.createdAt > 140) {
      if (tile.fire > 0) tile.fire = 0;
      tile.waterFlood = 0;
      inc.resolved = true;
    }
  }
}

/** Resolve an incident when the emergency vehicle finishes working on scene */
function completeIncidentWork(world: WorldState, inc: Incident): void {
  const tile = getTile(world, inc.tileX, inc.tileY);
  if (tile) {
    if (inc.type === 'fire' || inc.type === 'meltdown') tile.fire = 0;
    if (inc.type === 'power_cut') {
      tile.powerLineCut = false;
      recalculatePowerGrid(world);
    }
    if (inc.type === 'water_burst' || inc.type === 'flood') tile.waterFlood = 0;
  }

  if (inc.type === 'medical' && inc.patientCitizenId) {
    const patient = world.citizens.find((c) => c.id === inc.patientCitizenId);
    if (patient) {
      patient.illnessSeverity = Math.max(0, patient.illnessSeverity - 50);
      if (patient.illnessSeverity < 20 && patient.illness !== 'cancer') patient.illness = 'none';
      patient.crisisTimer = 0;
      patient.happiness = Math.max(patient.happiness, 45);
      patient.thought = 'Vom Rettungsdienst im Klinikum stabilisiert!';
      patient.thoughtIcon = 'hospital';
      const hosp = world.buildings.find((b) => b.type === 'hospital');
      if (hosp) {
        patient.x = (hosp.x + 0.5) * TILE_SIZE;
        patient.y = (hosp.y + 0.5) * TILE_SIZE;
        patient.insideBuilding = true;
        patient.stateTimer = 14;
      }
    }
  }

  if ((inc.type === 'crime' || inc.type === 'drug_deal' || inc.type === 'bullying' || inc.type === 'raid') && inc.suspectCitizenId) {
    const suspect = world.citizens.find((c) => c.id === inc.suspectCitizenId);
    const prison = world.buildings.find((b) => b.type === 'prison');
    const rehab = world.buildings.find((b) => b.type === 'rehab');
    if (suspect) {
      if (suspect.addiction >= 45 && suspect.role !== 'dealer' && rehab) {
        suspect.inRehabTimer = 48;
        suspect.addiction = Math.max(0, suspect.addiction - 45);
        suspect.activity = 'rehab';
        suspect.shortActivity = 'In Entzugsklinik';
        suspect.x = (rehab.x + 0.5) * TILE_SIZE;
        suspect.y = (rehab.y + 0.5) * TILE_SIZE;
        suspect.insideBuilding = true;
        pushEvent(world, `${suspect.name} in die ${rehab.name} eingewiesen.`, 'info', rehab.x, rehab.y);
      } else {
        suspect.prisonTimer = inc.type === 'raid' || suspect.role === 'dealer' ? 68 : 42;
        suspect.wantedLevel = 0;
        suspect.activity = 'prison';
        suspect.shortActivity = 'Im Gefängnis';
        world.arrestsCount++;
        if (prison) {
          suspect.x = (prison.x + 0.5) * TILE_SIZE;
          suspect.y = (prison.y + 0.5) * TILE_SIZE;
          suspect.insideBuilding = true;
        }
        pushEvent(world, `Polizei nimmt ${suspect.name} fest – ab in die JVA!`, 'positive', prison?.x ?? inc.tileX, prison?.y ?? inc.tileY);
      }
    }
  }

  if (inc.type === 'klimakleber') {
    world.arrestsCount++;
    pushEvent(world, 'Polizei hat Klimakleber gelöst – Straße wieder frei!', 'positive', inc.tileX, inc.tileY);
  }

  inc.resolved = true;
}

/**
 * Traffic & Transit System:
 * - Rush-hour Buses + infrequent Rural Buses + Freight LKW Supply Chain + Motorcycles + Taxis + Police Patrols
 * - Parking Garage management (cars circle if full)
 * - Pedestrian strikes (Angefahren -> RTW) & Jaywalking fines when Police Patrol nearby!
 * - Dynamic Baustellen & Klimakleber rerouting!
 */
export function updateTraffic(world: WorldState, dt: number): void {
  const tiles = world.tiles;
  const speedLimitFactor = Math.max(0.45, Math.min(2.1, world.settings.speedLimit / 50));
  const isRushHour =
    !isWeekendDay(world.day) &&
    ((world.timeOfDay >= 7.0 && world.timeOfDay <= 9.5) || (world.timeOfDay >= 16.5 && world.timeOfDay <= 18.8));

  // Animate U-Bahn lines smoothly
  for (const line of world.subwayLines) {
    line.trainProgress = (line.trainProgress + dt * (isRushHour ? 0.085 : 0.055)) % 1;
  }

  // Update Airport Airplanes & Tourist Arrivals!
  if (world.airportTile) {
    const ax = world.airportTile.x * TILE_SIZE;
    const ay = (world.airportTile.y - 2) * TILE_SIZE;
    for (const plane of world.airplanes) {
      plane.timer -= dt;
      if (plane.phase === 'landing') {
        plane.x += dt * 115;
        plane.altitude = Math.max(0, plane.altitude - dt * 0.25);
        if (plane.x >= ax) {
          plane.phase = 'taxiing';
          plane.altitude = 0;
          plane.timer = 18;
          spawnAirportTourists(world);
        }
      } else if (plane.phase === 'taxiing') {
        if (plane.timer <= 0) {
          plane.phase = 'takeoff';
          plane.timer = 14;
        }
      } else {
        plane.x += dt * 135;
        plane.altitude = Math.min(1, plane.altitude + dt * 0.22);
        if (plane.timer <= 0) {
          plane.phase = 'landing';
          plane.x = ax - TILE_SIZE * 14;
          plane.y = ay;
          plane.altitude = 1;
          plane.timer = 14;
        }
      }
    }
  }

  // Decay tile traffic density & advance traffic signals
  for (let i = 0; i < tiles.length; i++) {
    const t = tiles[i];
    if (t.trafficDensity > 0) t.trafficDensity = Math.max(0, t.trafficDensity - dt * 0.4);
    if (t.hasSignal && t.powered) {
      t.signalTimer += dt;
      if (t.signalTimer >= 7.5) {
        t.signalTimer = 0;
        t.signalState = t.signalState === 'ns' ? 'ew' : 'ns';
      }
    }
  }

  // Fast spatial lookup for vehicles by tile (eliminates O(V²) loops!)
  const vehByTile = new Map<number, Vehicle[]>();
  for (const v of world.vehicles) {
    if (v.state === 'parked') continue;
    const tx = Math.floor(v.x / TILE_SIZE);
    const ty = Math.floor(v.y / TILE_SIZE);
    if (!inBounds(tx, ty)) continue;
    const idx = tileIndex(tx, ty);
    let arr = vehByTile.get(idx);
    if (!arr) {
      arr = [];
      vehByTile.set(idx, arr);
    }
    arr.push(v);
  }

  const shopsAndCafes = world.buildings.filter((b) => b.type === 'shop' || b.type === 'cafe' || b.type === 'market');
  const suppliers = world.buildings.filter((b) => b.type === 'factory' || b.type === 'farm');
  const garages = world.buildings.filter((b) => b.type === 'parking_garage');
  let activeCrashes = world.vehicles.filter((v) => v.state === 'crashed').length;
  let vehicleBfsBudget = 8;
  const urbanRoads: Tile[] = [];
  const ruralRoads: Tile[] = [];
  for (let i = 0; i < tiles.length; i++) {
    const t = tiles[i];
    if (t.type !== 'road') continue;
    if (t.district === 'umland_west' || t.district === 'umland_ost' || t.district === 'flughafen_areal') {
      ruralRoads.push(t);
    } else {
      urbanRoads.push(t);
      if (t.district === 'altstadt') ruralRoads.push(t);
    }
  }

  for (let i = world.vehicles.length - 1; i >= 0; i--) {
    const v = world.vehicles[i];
    if (v.state === 'parked') continue;

    if (v.state === 'crashed') {
      v.stateTimer -= dt;
      if (v.stateTimer <= 0) {
        v.state = 'driving';
        v.stuckTimer = 0;
      }
      continue;
    }

    if (v.state === 'working') {
      v.stateTimer -= dt;
      if (v.stateTimer <= 0) {
        const inc = v.assignedIncidentId ? world.incidents.find((x) => x.id === v.assignedIncidentId) : null;
        if (inc && !inc.resolved) completeIncidentWork(world, inc);
        v.assignedIncidentId = null;
        v.sirenOn = false;
        // Emergency dispatched extras return/despawn cleanly; base police patrols continue patrolling!
        if (v.id.startsWith('emg-')) {
          world.vehicles.splice(i, 1);
          continue;
        }
        v.state = 'driving';
        v.path = [];
      }
      continue;
    }

    // Assign new route if path finished
    if (v.path.length === 0 || v.pathIndex >= v.path.length) {
      if (v.assignedIncidentId) {
        const inc = world.incidents.find((x) => x.id === v.assignedIncidentId);
        if (inc && !inc.resolved) {
          v.state = 'working';
          // Klimakleber take realistically longer for police to detach!
          v.stateTimer = inc.type === 'klimakleber' ? 11.5 : inc.type === 'raid' ? 8.5 : 5.5;
          continue;
        }
        v.assignedIncidentId = null;
        v.sirenOn = false;
      }

      // Personal car arrived -> check parking garage or park & disembark driver!
      if (v.ownerCitizenId && v.driverCitizenId) {
        const driver = world.citizens.find((c) => c.id === v.driverCitizenId);
        const nearbyGarage = garages.find((g) => Math.hypot(g.x * TILE_SIZE - v.x, g.y * TILE_SIZE - v.y) < TILE_SIZE * 7 && g.parkedCount < g.parkingCapacity);
        if (nearbyGarage) nearbyGarage.parkedCount++;

        v.state = 'parked';
        v.speed = 0;
        v.path = [];
        if (driver) {
          driver.inVehicleId = null;
          driver.x = v.x + 8;
          driver.y = v.y + 8;
          driver.stateTimer = 0.2;
        }
        v.driverCitizenId = null;
        continue;
      }

      // LKW Freight Supply Chain: refill shop/cafe/market stock, then shuttle back to factory/farm!
      if (v.kind === 'truck' && shopsAndCafes.length > 0 && suppliers.length > 0) {
        if (vehicleBfsBudget <= 0) continue;
        vehicleBfsBudget--;
        if (v.cargoTargetBuildingId) {
          const delivered = world.buildings.find((b) => b.id === v.cargoTargetBuildingId);
          if (delivered) delivered.stock = 100;
          v.cargoTargetBuildingId = null;
          const sup = suppliers[Math.floor(Math.random() * suppliers.length)];
          const destR = findNearestRoad(world, { x: sup.x, y: sup.y }, 6);
          if (destR) {
            v.path = findRoadPath(world, { x: Math.floor(v.x / TILE_SIZE), y: Math.floor(v.y / TILE_SIZE) }, destR, { maxSteps: 1800 });
            v.pathIndex = 0;
            v.destinationLabel = `Abholung: ${sup.name}`;
          }
        } else {
          const lowStock = shopsAndCafes.sort((a, b) => a.stock - b.stock)[0];
          const destR = findNearestRoad(world, { x: lowStock.x, y: lowStock.y }, 6);
          if (destR) {
            v.cargoTargetBuildingId = lowStock.id;
            v.path = findRoadPath(world, { x: Math.floor(v.x / TILE_SIZE), y: Math.floor(v.y / TILE_SIZE) }, destR, { maxSteps: 1800 });
            v.pathIndex = 0;
            v.destinationLabel = `Lieferung: ${lowStock.name}`;
          }
        }
        continue;
      }

      // Buses: rural buses wait longer between trips; urban buses slow down late at night!
      if (v.kind === 'bus') {
        if (v.stateTimer > 0) {
          v.stateTimer -= dt;
          continue;
        }
        if (vehicleBfsBudget <= 0) continue;
        vehicleBfsBudget--;
        const nightPause = !isRushHour && (world.timeOfDay >= 21 || world.timeOfDay <= 5.5);
        v.stateTimer = v.isRuralBus ? 14 : nightPause ? 9 : isRushHour ? 1.5 : 4.5;
        const pool = v.isRuralBus ? ruralRoads : urbanRoads;
        if (pool.length > 0) {
          const dest = pool[Math.floor(Math.random() * pool.length)];
          v.path = findRoadPath(world, { x: Math.floor(v.x / TILE_SIZE), y: Math.floor(v.y / TILE_SIZE) }, { x: dest.x, y: dest.y }, { maxSteps: 1800 });
          v.pathIndex = 0;
          v.destinationLabel = v.isRuralBus ? `Regionalbus ${DISTRICT_LABELS[dest.district]}` : `Linienbus ${DISTRICT_LABELS[dest.district]}`;
        }
        continue;
      }

      // Police patrol / taxi / van: pick next lively street!
      if (vehicleBfsBudget <= 0) continue;
      vehicleBfsBudget--;
      if (urbanRoads.length > 0) {
        const dest = urbanRoads[Math.floor(Math.random() * urbanRoads.length)];
        v.path = findRoadPath(world, { x: Math.floor(v.x / TILE_SIZE), y: Math.floor(v.y / TILE_SIZE) }, { x: dest.x, y: dest.y }, { maxSteps: 1600 });
        v.pathIndex = 0;
        v.destinationLabel = v.kind === 'police_car' ? `Streife: ${DISTRICT_LABELS[dest.district]}` : DISTRICT_LABELS[dest.district];
      }
      continue;
    }

    // Move along path
    const nextPt = v.path[v.pathIndex];
    const nextTile = getTile(world, nextPt.x, nextPt.y);
    const isEmergency = v.sirenOn;

    // Smart detour if a Klimakleber or Baustelle suddenly blocks the next tile!
    if (
      !isEmergency &&
      nextTile &&
      (nextTile.constructionTimer > 0 ||
        world.incidents.some((inc) => !inc.resolved && inc.type === 'klimakleber' && inc.tileX === nextPt.x && inc.tileY === nextPt.y))
    ) {
      v.stuckTimer += dt;
      if (v.stuckTimer > 2.2 && v.destinationTile) {
        // Smart drivers reroute around the blockade!
        const reroute = findRoadPath(
          world,
          { x: Math.floor(v.x / TILE_SIZE), y: Math.floor(v.y / TILE_SIZE) },
          v.destinationTile,
          { avoidBlocked: true, maxSteps: 1800 }
        );
        if (reroute.length >= 2) {
          v.path = reroute;
          v.pathIndex = 0;
          v.stuckTimer = 0;
        }
      }
      v.state = 'waiting_car';
      v.speed = 0;
      continue;
    }

    const txWorld = (nextPt.x + 0.5) * TILE_SIZE;
    const tyWorld = (nextPt.y + 0.5) * TILE_SIZE;
    const dx = txWorld - v.x;
    const dy = tyWorld - v.y;
    const dist = Math.hypot(dx, dy);

    // Prevent cars from ever orbiting/spinning in place around a waypoint!
    if (dist < 11) {
      v.pathIndex++;
      continue;
    }

    // Compute stable segment heading so right-hand lane offset never causes circular spinning
    const prevPt = v.pathIndex > 0 ? v.path[v.pathIndex - 1] : null;
    const segAngle = prevPt
      ? Math.atan2((nextPt.y - prevPt.y) * TILE_SIZE, (nextPt.x - prevPt.x) * TILE_SIZE)
      : Math.atan2(dy, dx);
    const laneOffset = 4.5;
    const targetX = txWorld - Math.sin(segAngle) * laneOffset;
    const targetY = tyWorld + Math.cos(segAngle) * laneOffset;
    const ldx = targetX - v.x;
    const ldy = targetY - v.y;
    const lDist = Math.hypot(ldx, ldy);
    if (lDist < 6) {
      v.pathIndex++;
      continue;
    }
    const desiredHeading = Math.atan2(ldy, ldx);
    let aDiff = desiredHeading - v.angle;
    while (aDiff > Math.PI) aDiff -= Math.PI * 2;
    while (aDiff < -Math.PI) aDiff += Math.PI * 2;
    v.angle += aDiff * Math.min(1, dt * 12);

    // Respect traffic lights (unless emergency siren!)
    if (!isEmergency && nextTile && nextTile.hasSignal && nextTile.powered && dist < TILE_SIZE * 0.72) {
      const movingNS = Math.abs(dy) > Math.abs(dx);
      if ((movingNS && nextTile.signalState === 'ew') || (!movingNS && nextTile.signalState === 'ns')) {
        v.state = 'waiting_signal';
        v.speed = 0;
        continue;
      }
    }

    // Check nearby car ahead in same/next tile (safe headway, rare crashes only at excessive speedLimit)
    let blockedAhead = false;
    const curIdx = tileIndex(Math.floor(v.x / TILE_SIZE), Math.floor(v.y / TILE_SIZE));
    const checkTiles = [curIdx, tileIndex(nextPt.x, nextPt.y)];
    for (const cIdx of checkTiles) {
      const bucket = vehByTile.get(cIdx);
      if (!bucket) continue;
      for (const other of bucket) {
        if (other.id === v.id) continue;
        const odx = other.x - v.x;
        const ody = other.y - v.y;
        const od = Math.hypot(odx, ody);
        if (od < 19 && od > 0.1) {
          const dot = (odx * Math.cos(v.angle) + ody * Math.sin(v.angle)) / od;
          if (dot > 0.45) {
            blockedAhead = true;
            if (
              !isEmergency &&
              world.settings.speedLimit >= 78 &&
              activeCrashes < 2 &&
              v.speed > 75 &&
              Math.random() < dt * 0.008 * (world.settings.speedLimit - 70)
            ) {
              v.state = 'crashed';
              v.stateTimer = 14;
              activeCrashes++;
              createIncident(world, 'accident', nextPt.x, nextPt.y);
            }
            break;
          }
        }
      }
      if (blockedAhead) break;
    }

    if (blockedAhead) {
      v.state = 'waiting_car';
      v.speed = Math.max(0, v.speed - dt * 120);
      v.stuckTimer += dt;
      if (v.stuckTimer > 5.5) {
        v.stuckTimer = 0;
        v.pathIndex++;
      }
      continue;
    }

    v.stuckTimer = 0;
    v.state = 'driving';
    const weatherSlow = world.weather === 'snow' ? 0.68 : world.weather === 'storm' || world.weather === 'fog' ? 0.78 : world.weather === 'rain' ? 0.88 : 1.0;
    const targetSpd = v.maxSpeed * (isEmergency ? 1.28 : speedLimitFactor * weatherSlow);
    v.speed += (targetSpd - v.speed) * Math.min(1, dt * 4.5);

    v.x += (ldx / lDist) * v.speed * dt;
    v.y += (ldy / lDist) * v.speed * dt;

    const nowTile = getTile(world, Math.floor(v.x / TILE_SIZE), Math.floor(v.y / TILE_SIZE));
    if (nowTile) {
      nowTile.trafficDensity = Math.min(1, nowTile.trafficDensity + dt * 0.65);
    }

    // Keep driver synced inside vehicle
    if (v.driverCitizenId) {
      const drv = world.citizens.find((c) => c.id === v.driverCitizenId);
      if (drv) {
        drv.x = v.x;
        drv.y = v.y;
      }
    }
  }
}

function spawnAirportTourists(world: WorldState): void {
  const existingTourists = world.citizens.filter((c) => c.role === 'tourist').length;
  if (existingTourists >= 18 || !world.airportTile) return;
  const hotels = world.buildings.filter((b) => b.type === 'hotel');
  if (hotels.length === 0) return;

  const spawnWalk = findNearestWalkable(world, world.airportTile, 6) ?? world.airportTile;
  const count = 2;
  for (let k = 0; k < count; k++) {
    const hotel = hotels[Math.floor(Math.random() * hotels.length)];
    const tId = `cit-${world.nextId++}`;
    const tourist: Citizen = {
      id: tId,
      name: `Gast ${['Lena', 'Marco', 'Yuki', 'Sofia', 'Liam', 'Chloe'][Math.floor(Math.random() * 6)]} ${['V.', 'K.', 'M.', 'B.'][Math.floor(Math.random() * 4)]}`,
      age: 24 + Math.floor(Math.random() * 35),
      ageGroup: 'adult',
      role: 'tourist',
      job: 'Urlaubsgast',
      monthlySalary: 0,
      archetype: 'creative_cafe',
      traits: { extroversion: 72, aggression: 18, caution: 60, curiosity: 88, gambling: 45, chronotype: 'balanced', labels: ['Neugierig', 'Urlaubsgast'] },
      appearance: { skinColor: '#e8c19e', hairColor: '#4d3625', pantsColor: '#3a424d', heightScale: 1, widthScale: 1, hasBag: true },
      schedule: [],
      money: 2200,
      homeless: false,
      happiness: 84,
      crisisTimer: 0,
      energy: 82,
      hunger: 25,
      fitness: 60,
      bodyMass: 'average',
      political: 'center',
      mood: 'happy',
      illness: 'none',
      illnessSeverity: 0,
      illnessTimer: 0,
      hasPrescription: false,
      medicatedTimer: 0,
      immunityTimer: 40,
      addiction: 0,
      inRehabTimer: 0,
      prisonTimer: 0,
      wantedLevel: 0,
      bulliedTimer: 0,
      ownedBusinessIds: [],
      homeTile: hotel.cells[0],
      homeBuildingId: hotel.id,
      workTile: hotel.cells[0],
      workBuildingId: hotel.id,
      partnerId: null,
      relationshipDays: 0,
      pregnantTimer: 0,
      parentIds: [],
      childIds: [],
      friendIds: [],
      ownedVehicleId: null,
      inVehicleId: null,
      ridingBicycle: false,
      ridingSubwayTimer: 0,
      x: (spawnWalk.x + 0.5) * TILE_SIZE,
      y: (spawnWalk.y + 0.5) * TILE_SIZE,
      vx: 0,
      vy: 0,
      speed: 34,
      targetTile: hotel.cells[0],
      targetLabel: hotel.name,
      path: [],
      pathIndex: 0,
      jaywalking: false,
      activity: 'leisure',
      activityLabel: `Gerade am Flughafen gelandet – auf dem Weg zu ${hotel.name}`,
      shortActivity: 'Tourismus',
      thought: 'Endlich gelandet! Zeit für Sightseeing & Markthalle.',
      thoughtIcon: 'plane',
      rumor: null,
      rumorTimer: 0,
      rumorCooldown: 0,
      hasHat: true,
      hatColor: '#b45309',
      shirtColor: '#f59e0b',
      umbrellaColor: '#386f7d',
      stateTimer: 1,
      insideBuilding: false,
      shelteringFromRain: false,
      fleeingFire: false,
      dancePhase: 0,
      touristStayTimer: 120,
    };
    world.citizens.push(tourist);
    routeCitizenToDestination(world, tourist, hotel.cells[0], hotel.name, 'leisure', 'Check-in Hotel', `Fährt vom Flughafen zum ${hotel.name}.`, 'plane');
  }
  pushEvent(world, 'Flugzeug gelandet: Neue Urlaubsgäste am Flughafen eingetroffen.', 'info', world.airportTile.x, world.airportTile.y);
}

/** Rumor Injection & Spreading */
export function injectRumorAtWorldPos(
  world: WorldState,
  worldX: number,
  worldY: number,
  rumor: RumorType,
  radius = 120
): number {
  let count = 0;
  for (const c of world.citizens) {
    if (Math.hypot(c.x - worldX, c.y - worldY) <= radius) {
      applyRumorToCitizen(world, c, rumor);
      count++;
    }
  }
  if (count > 0) {
    pushSound(world, 'rumor');
    pushEvent(
      world,
      `Trend "${RUMOR_CATALOG[rumor].label}" erreicht ${count} Bürger.`,
      'info',
      Math.floor(worldX / TILE_SIZE),
      Math.floor(worldY / TILE_SIZE)
    );
  }
  return count;
}

export function applyRumorToCitizen(world: WorldState, c: Citizen, rumor: RumorType): void {
  const meta = RUMOR_CATALOG[rumor];
  c.rumor = rumor;
  c.rumorTimer = 34 + Math.random() * 18;
  c.rumorCooldown = 14;
  c.thought = meta.thought;
  c.thoughtIcon = meta.icon;
  if (rumor === 'hat_trend') c.hasHat = true;
  if (rumor === 'bike_wave') c.ridingBicycle = true;
  if (rumor === 'market_crash' || rumor === 'blackout_panic' || rumor === 'flu_fear') {
    c.mood = 'stressed';
  } else {
    c.mood = 'curious';
  }
  spawnParticle(world, 'rumor', c.x, c.y - 10, (Math.random() - 0.5) * 14, -16, 4, 0.9, meta.color);
}

function enRouteShortActivity(activity: Citizen['activity'], fallback: string): string {
  switch (activity) {
    case 'school':
      return 'Auf dem Weg zur Schule';
    case 'kindergarten':
      return 'Auf dem Weg zur Kita';
    case 'work':
      return 'Auf dem Weg zur Arbeit';
    case 'sleep':
    case 'home':
      return 'Auf dem Weg nach Hause';
    case 'doctor':
      return 'Auf dem Weg zum Arzt';
    case 'pharmacy':
      return 'Auf dem Weg zur Apotheke';
    case 'shopping':
      return 'Auf dem Weg zum Einkaufen';
    case 'car_dealership':
      return 'Auf dem Weg zum Autohaus';
    case 'cemetery_visit':
      return 'Auf dem Weg zum Friedhof';
    case 'funeral':
      return 'Auf dem Weg zur Beerdigung';
    case 'bus_wait':
      return 'Auf dem Weg zur Bushaltestelle';
    case 'wedding':
      return 'Auf dem Weg zur Hochzeit';
    case 'dog_walk':
      return 'Geht mit Hund Gassi';
    case 'stadium_match':
      return 'Auf dem Weg ins Stadion';
    case 'university_study':
      return 'Auf dem Weg zur Uni';
    case 'court_trial':
      return 'Auf dem Weg zum Gericht';
    case 'gym':
      return 'Auf dem Weg ins Gym';
    case 'casino':
      return 'Auf dem Weg ins Casino';
    case 'lunch':
      return 'Auf dem Weg zum Essen';
    case 'leisure':
      return 'Unterwegs (Freizeit)';
    case 'shelter':
      return 'Sucht Schutz vor Regen';
    case 'protest':
      return 'Auf dem Weg zur Demo';
    default:
      return fallback;
  }
}

function routeCitizenToDestination(
  world: WorldState,
  c: Citizen,
  destTile: GridPoint,
  destLabel: string,
  activity: Citizen['activity'],
  shortActivity: string,
  thought: string,
  thoughtIcon: IconKey
): void {
  const startTile = { x: Math.floor(c.x / TILE_SIZE), y: Math.floor(c.y / TILE_SIZE) };
  const distTiles = Math.hypot(destTile.x - startTile.x, destTile.y - startTile.y);
  c.insideBuilding = false;
  c.currentBuildingId = null;
  c.activity = activity;
  c.arrivalShortActivity = shortActivity;
  const walkingLabel = enRouteShortActivity(activity, shortActivity);
  c.shortActivity = walkingLabel;
  c.activityLabel = `${walkingLabel} · ${destLabel}`;
  c.targetTile = destTile;
  c.targetLabel = destLabel;
  c.thought = thought;
  c.thoughtIcon = thoughtIcon;

  // Urban U-Bahn fast transit when traveling far inside urban core (NEVER in rural districts!)
  const startT = getTile(world, startTile.x, startTile.y);
  const destT = getTile(world, destTile.x, destTile.y);
  const bothUrban =
    startT &&
    destT &&
    startT.district !== 'umland_west' &&
    startT.district !== 'umland_ost' &&
    destT.district !== 'umland_west' &&
    destT.district !== 'umland_ost';

  if (bothUrban && distTiles > 20 && world.subwayLines.length > 0 && Math.random() < 0.42) {
    const stations = world.subwayLines.flatMap((l) => l.stationTiles);
    if (stations.length >= 2) {
      const nearDestSt = stations.sort(
        (a, b) => Math.hypot(a.x - destTile.x, a.y - destTile.y) - Math.hypot(b.x - destTile.x, b.y - destTile.y)
      )[0];
      if (Math.hypot(nearDestSt.x - destTile.x, nearDestSt.y - destTile.y) < distTiles * 0.65) {
        c.ridingSubwayTimer = 2.8;
        c.x = (nearDestSt.x + 0.5) * TILE_SIZE;
        c.y = (nearDestSt.y + 0.5) * TILE_SIZE;
        c.thought = `Nimmt die U-Bahn Richtung ${destLabel}.`;
        c.thoughtIcon = 'train';
        const walkGoal = findNearestWalkable(world, destTile, 4) ?? destTile;
        c.path = findWalkPath(world, nearDestSt, walkGoal, 1400);
        c.pathIndex = 0;
        return;
      }
    }
  }

  // Personal car boarding for longer trips if citizen owns a parked car
  if (c.ownedVehicleId && distTiles > 14 && c.ageGroup === 'adult') {
    const car = world.vehicles.find((v) => v.id === c.ownedVehicleId && v.state === 'parked');
    if (car && Math.hypot(car.x - c.x, car.y - c.y) < TILE_SIZE * 9) {
      const roadGoal = findNearestRoad(world, destTile, 6);
      if (roadGoal) {
        const rp = findRoadPath(
          world,
          { x: Math.floor(car.x / TILE_SIZE), y: Math.floor(car.y / TILE_SIZE) },
          roadGoal,
          { maxSteps: 2200 }
        );
        if (rp.length >= 2) {
          car.driverCitizenId = c.id;
          car.state = 'driving';
          car.path = rp;
          car.pathIndex = 0;
          car.destinationTile = roadGoal;
          car.destinationLabel = destLabel;
          c.inVehicleId = car.id;
          c.x = car.x;
          c.y = car.y;
          c.ridingBicycle = false;
          c.thought = `Fährt mit dem eigenen Fahrzeug zu ${destLabel}.`;
          c.thoughtIcon = 'car';
          return;
        }
      }
    }
  }

  // Bicycle use in good weather when route touches bike lanes or fitness/trend is high
  c.ridingBicycle =
    c.ageGroup !== 'toddler' &&
    c.ageGroup !== 'baby' &&
    world.weather !== 'snow' &&
    world.weather !== 'storm' &&
    distTiles > 8 &&
    (c.rumor === 'bike_wave' || c.fitness > 62 || Boolean(startT?.hasBikeLane));

  if (_citizenBfsBudget <= 0) {
    c.stateTimer = Math.max(c.stateTimer, 0.2 + Math.random() * 0.4);
    return;
  }
  _citizenBfsBudget--;
  const walkGoal = findNearestWalkable(world, destTile, 4) ?? destTile;
  c.path = findWalkPath(world, startTile, walkGoal, 1400);
  c.pathIndex = 0;
}

let _citizenBfsBudget = 16;
const _tileListCache = new WeakMap<WorldState, { parks: Tile[]; plazas: Tile[]; tick: number }>();

/**
 * Complete Citizen AI Loop:
 * - Properly enters workplaces/schools/kindergartens/gyms/casinos/doctors/pharmacies (`insideBuilding = true`)!
 * - Sidewalk walking + Crosswalk crossing + Jaywalking & Police Fines + Car Strikes (`Angefahren`)
 * - Doctor -> Pharmacy -> Medicine loop + Household Accidents + Cancer + Mortality
 * - Addiction -> Dealer -> Rehab -> Overdose
 * - Bullying (Mobbing) -> Police report
 * - Couples -> Pregnancy -> Hospital Birth -> Babies/Kindergarten/School
 * - Casino gambling, Gym workouts & Dating, Shopping (consumes shop stock!), Weekend leisure!
 */
export function updateCitizens(world: WorldState, dt: number): void {
  _citizenBfsBudget = 14;
  const weekend = isWeekendDay(world.day);
  const hospitals = world.buildings.filter((b) => b.type === 'hospital');
  const doctors = world.buildings.filter((b) => b.type === 'doctor');
  const pharmacies = world.buildings.filter((b) => b.type === 'pharmacy');
  const schools = world.buildings.filter((b) => b.type === 'school');
  const kindergartens = world.buildings.filter((b) => b.type === 'kindergarten');
  const gyms = world.buildings.filter((b) => b.type === 'gym');
  const casinos = world.buildings.filter((b) => b.type === 'casino');
  const shops = world.buildings.filter((b) => b.type === 'shop' || b.type === 'market');
  const cafes = world.buildings.filter((b) => b.type === 'cafe');
  const dealerships = world.buildings.filter((b) => b.type === 'car_dealership');

  let cachedTiles = _tileListCache.get(world);
  if (!cachedTiles || cachedTiles.tick <= 0 || world.terrainDirty) {
    cachedTiles = {
      parks: world.tiles.filter((t) => t.type === 'park'),
      plazas: world.tiles.filter((t) => t.type === 'plaza' && !t.isCourtyard),
      tick: 90,
    };
    _tileListCache.set(world, cachedTiles);
  } else {
    cachedTiles.tick--;
  }
  const parks = cachedTiles.parks;
  const plazas = cachedTiles.plazas;

  // Spatial hash bucket (2x2 tile cells) for O(1) social, contagion, bullying & dealer interactions!
  const buckets = new Map<number, Citizen[]>();
  for (const c of world.citizens) {
    if (c.insideBuilding || c.inVehicleId || c.prisonTimer > 0) continue;
    const bx = Math.floor(c.x / (TILE_SIZE * 2));
    const by = Math.floor(c.y / (TILE_SIZE * 2));
    const key = by * 1000 + bx;
    let arr = buckets.get(key);
    if (!arr) {
      arr = [];
      buckets.set(key, arr);
    }
    arr.push(c);
  }

  for (let i = world.citizens.length - 1; i >= 0; i--) {
    const c = world.citizens[i];
    if (c.inVehicleId) continue;

    if (c.ridingSubwayTimer > 0) {
      c.ridingSubwayTimer = Math.max(0, c.ridingSubwayTimer - dt);
      continue;
    }

    // Tourist stay expiration
    if (c.role === 'tourist') {
      c.touristStayTimer -= dt;
      if (c.touristStayTimer <= 0) {
        world.citizens.splice(i, 1);
        continue;
      }
    }

    // Prison & Rehab timers
    if (c.prisonTimer > 0) {
      c.prisonTimer = Math.max(0, c.prisonTimer - dt);
      c.insideBuilding = true;
      if (c.prisonTimer === 0) {
        c.insideBuilding = false;
        c.thought = 'Aus der JVA entlassen – Zeit für einen Neustart.';
      }
      continue;
    }
    if (c.inRehabTimer > 0) {
      c.inRehabTimer = Math.max(0, c.inRehabTimer - dt);
      c.addiction = Math.max(0, c.addiction - dt * 1.4);
      c.insideBuilding = true;
      if (c.inRehabTimer === 0) {
        c.insideBuilding = false;
        c.thought = 'Entzug erfolgreich abgeschlossen!';
        c.thoughtIcon = 'sparkles';
      }
      continue;
    }

    // Basic needs & timers
    c.hunger = Math.min(100, c.hunger + dt * 0.45);
    c.energy = c.activity === 'sleep' ? Math.min(100, c.energy + dt * 3.5) : Math.max(5, c.energy - dt * 0.3);
    if (c.bulliedTimer > 0) c.bulliedTimer = Math.max(0, c.bulliedTimer - dt);
    if (c.immunityTimer > 0) c.immunityTimer = Math.max(0, c.immunityTimer - dt);
    if (c.medicatedTimer > 0) c.medicatedTimer = Math.max(0, c.medicatedTimer - dt);
    if (c.rumorCooldown > 0) c.rumorCooldown = Math.max(0, c.rumorCooldown - dt);
    if (c.rumor) {
      c.rumorTimer -= dt;
      if (c.rumorTimer <= 0) c.rumor = null;
    }

    // Spontaneous rare Cancer onset or Household Accident at home!
    if (c.illness === 'none' && c.age > 34 && Math.random() < dt * 0.00008) {
      infectCitizen(world, c, 'cancer');
    }
    if (c.insideBuilding && c.activity === 'home' && Math.random() < dt * 0.00018) {
      c.thought = 'Haushaltsunfall! Gestürzt – Notarzt gerufen!';
      c.thoughtIcon = 'hospital';
      createIncident(world, 'medical', Math.floor(c.x / TILE_SIZE), Math.floor(c.y / TILE_SIZE), c.id);
    }

    // Illness progression, recovery, mortality, or Doctor -> Pharmacy loop
    if (c.illness !== 'none') {
      const meta = ILLNESS_META[c.illness];
      const healSpeed = c.medicatedTimer > 0 ? 2.4 : 1.0;
      c.illnessTimer -= dt * healSpeed;
      if (c.illnessSeverity > 84 && c.medicatedTimer <= 0 && Math.random() < dt * 0.025) {
        createIncident(world, 'medical', Math.floor(c.x / TILE_SIZE), Math.floor(c.y / TILE_SIZE), c.id);
      }
      if (c.illnessTimer <= 0) {
        const deathProb = meta.mortalityChance * (c.medicatedTimer > 0 ? 0.25 : 1.0) * (c.illnessSeverity / 70);
        if (Math.random() < deathProb) {
          killCitizen(world, c, `erlag einer schweren ${meta.label}`);
          continue;
        }
        c.illness = 'none';
        c.illnessSeverity = 0;
        c.hasPrescription = false;
        c.immunityTimer = 55;
        c.thought = 'Wieder vollständig genesen!';
        c.thoughtIcon = 'sparkles';
      }
    }

    // Addiction overdose check
    if (c.addiction >= 86 && Math.random() < dt * 0.015) {
      if (Math.random() < 0.28) {
        killCitizen(world, c, 'starb an einer tragischen Überdosis');
        continue;
      } else {
        c.thought = 'Überdosis! Notarzt unterwegs!';
        createIncident(world, 'medical', Math.floor(c.x / TILE_SIZE), Math.floor(c.y / TILE_SIZE), c.id);
      }
    }

    // Pregnancy countdown -> Hospital Birth!
    if (c.pregnantTimer > 0) {
      c.pregnantTimer -= dt;
      if (c.pregnantTimer <= 0) {
        spawnNewbornForParent(world, c, hospitals[0]);
      }
    }

    // Movement along path (strictly using sidewalk edge offsets on roads & crosswalk awareness!)
    if (c.path.length > 0 && c.pathIndex < c.path.length) {
      c.insideBuilding = false;
      const pt = c.path[c.pathIndex];
      const ptTile = getTile(world, pt.x, pt.y);

      // Sidewalk offset when walking along road tiles!
      let offX = 0;
      let offY = 0;
      let isJaywalk = false;
      if (ptTile && (ptTile.type === 'road' || ptTile.type === 'bridge')) {
        if (ptTile.hasCrosswalk) {
          // Cross cleanly on zebra stripes
          offX = 0;
          offY = 0;
        } else if (c.traits.caution < 34 && Math.random() < 0.04) {
          isJaywalk = true;
        } else {
          // Hug sidewalk curb edge cleanly (never walk down the middle of asphalt!)
          offX = ((parseInt(c.id.slice(4), 10) || 1) % 2 === 0 ? 1 : -1) * (TILE_SIZE * 0.39);
          offY = ((parseInt(c.id.slice(4), 10) || 1) % 3 === 0 ? 1 : -1) * (TILE_SIZE * 0.39);
        }
      }
      c.jaywalking = isJaywalk;

      const tx = (pt.x + 0.5) * TILE_SIZE + offX;
      const ty = (pt.y + 0.5) * TILE_SIZE + offY;
      const dx = tx - c.x;
      const dy = ty - c.y;
      const dist = Math.hypot(dx, dy);

      if (dist < 4.5) {
        c.pathIndex++;
        if (c.pathIndex >= c.path.length) {
          handleCitizenArrival(world, c);
        }
      } else {
        const bikeBoost = c.ridingBicycle ? 1.85 : 1.0;
        const fleeBoost = c.fleeingFire ? 1.65 : 1.0;
        const spd = c.speed * bikeBoost * fleeBoost;
        c.vx = (dx / dist) * spd;
        c.vy = (dy / dist) * spd;
        c.x += c.vx * dt;
        c.y += c.vy * dt;
      }

      // Jaywalking fine if Police Patrol nearby OR rare Pedestrian Strike ("Angefahren")!
      if (ptTile && ptTile.type === 'road' && !c.ridingBicycle) {
        const nearCar = world.vehicles.find(
          (v) => v.state === 'driving' && Math.hypot(v.x - c.x, v.y - c.y) < (v.kind === 'police_car' ? TILE_SIZE * 2.5 : 10)
        );
        if (nearCar) {
          if (nearCar.kind === 'police_car' && c.jaywalking && c.money >= 35) {
            c.money -= 35;
            world.finesCollected += 35;
            world.treasury += 35;
            c.jaywalking = false;
            c.thought = 'Erwischt! 35 € Bußgeld fürs Falschüberqueren der Straße.';
            c.thoughtIcon = 'gavel';
            pushEvent(world, `Polizei verhängt Bußgeld gegen ${c.name} (kein Zebrastreifen).`, 'info', pt.x, pt.y);
          } else if (nearCar.kind !== 'police_car' && c.jaywalking && nearCar.speed > 55 && Math.random() < dt * 0.14) {
            c.happiness = Math.max(10, c.happiness - 28);
            c.thought = 'Von einem Auto angefahren! Krankenwagen unterwegs!';
            c.thoughtIcon = 'hospital';
            createIncident(world, 'medical', pt.x, pt.y, c.id);
          }
        }
      }
      continue;
    }

    // Outdoor spatial social interactions (Contagion, Rumors, Bullying, Dating, Drug Deals)
    if (!c.insideBuilding) {
      const bx = Math.floor(c.x / (TILE_SIZE * 2));
      const by = Math.floor(c.y / (TILE_SIZE * 2));
      const neighbors = buckets.get(by * 1000 + bx);
      if (neighbors && neighbors.length > 1) {
        for (const other of neighbors) {
          if (other.id === c.id) continue;
          const d = Math.hypot(other.x - c.x, other.y - c.y);
          if (d > 26) continue;

          // 1. Rumor spread
          if (c.rumor && !other.rumor && other.rumorCooldown <= 0) {
            const spreadProb = (world.settings.talkativeness / 100) * 0.45 * dt * 8;
            if (Math.random() < spreadProb) applyRumorToCitizen(world, other, c.rumor);
          }

          // 2. Contagious illness spread
          if (c.illness !== 'none' && other.illness === 'none' && other.immunityTimer <= 0) {
            const sp = ILLNESS_META[c.illness].spreadChance * dt * 0.45;
            if (Math.random() < sp) infectCitizen(world, other, c.illness);
          }

          // 3. Bullying (Mobbing) by aggressive citizens!
          if (c.traits.aggression >= 76 && other.traits.aggression < 45 && other.bulliedTimer <= 0 && Math.random() < dt * 0.04) {
            other.bulliedTimer = 36;
            other.happiness = Math.max(8, other.happiness - 18);
            other.thought = `Wurde von ${c.name} gemobbt!`;
            other.thoughtIcon = 'alert';
            // Victims sometimes (35%) report the bully to the police!
            if (Math.random() < 0.35) {
              c.wantedLevel = Math.min(3, c.wantedLevel + 1);
              createIncident(world, 'bullying', Math.floor(c.x / TILE_SIZE), Math.floor(c.y / TILE_SIZE), null, c.id);
            }
          }

          // 4. Dating / Coupling (athletic & very happy citizens match significantly better!)
          if (
            c.ageGroup === 'adult' &&
            other.ageGroup === 'adult' &&
            !c.partnerId &&
            !other.partnerId &&
            c.happiness >= 65 &&
            other.happiness >= 65
          ) {
            const fitFactor = (c.bodyMass === 'athletic' ? 1.6 : c.bodyMass === 'heavy' ? 0.55 : 1.0) * (c.happiness >= 82 ? 1.5 : 1.0);
            if (Math.random() < dt * 0.015 * fitFactor) {
              c.partnerId = other.id;
              other.partnerId = c.id;
              c.relationshipDays = 0;
              other.relationshipDays = 0;
              c.thought = `Frisch verliebt in ${other.name}!`;
              other.thought = `Zusammen mit ${c.name}!`;
              c.thoughtIcon = 'heart';
              other.thoughtIcon = 'heart';
              spawnParticle(world, 'heart', c.x, c.y - 10, 0, -18, 4, 1.1, '#f472b6');
            }
          }

          // 5. Underground Drug Deal (Dealer <-> Addicted citizen) + small tip-off chance to Police!
          if (c.role === 'dealer' && other.addiction >= 25 && other.money >= 55 && Math.random() < dt * 0.08) {
            other.money -= 55;
            c.money += 55;
            other.addiction = Math.min(100, other.addiction + 14);
            other.thought = 'Drogen gekauft – die Sucht wird schlimmer...';
            // Small chance (7%) a bystander tips off police!
            if (Math.random() < 0.07) {
              c.wantedLevel = Math.min(3, c.wantedLevel + 2);
              createIncident(world, 'drug_deal', Math.floor(c.x / TILE_SIZE), Math.floor(c.y / TILE_SIZE), null, c.id);
            }
          }
        }
      }
    }

    // Decide next activity when stateTimer expires!
    c.stateTimer -= dt;
    if (c.stateTimer > 0) continue;
    c.stateTimer = 6 + Math.random() * 10;
    c.fleeingFire = false;

    // Rain/Storm shelter seeking
    if ((world.weather === 'rain' || world.weather === 'storm') && !c.insideBuilding && !c.homeless) {
      c.shelteringFromRain = true;
      const shelterB = cafes[0] ?? null;
      const target = Math.random() < 0.4 && shelterB ? shelterB.cells[0] : c.homeTile;
      routeCitizenToDestination(world, c, target, 'Unterstand', 'shelter', 'Sucht Schutz', 'Starker Regen – schnell ins Trockene!', 'cloud_rain');
      continue;
    }
    c.shelteringFromRain = false;

    // Priority 1: Sick -> Doctor -> Pharmacy loop!
    if (c.illness !== 'none' && !c.hasPrescription && doctors.length > 0 && Math.random() < 0.65) {
      const doc = doctors[Math.floor(Math.random() * doctors.length)];
      routeCitizenToDestination(world, c, doc.cells[0], doc.name, 'doctor', 'Arztbesuch', `Geht wegen ${ILLNESS_META[c.illness].label} zur ${doc.name}.`, 'hospital');
      continue;
    }
    if (c.hasPrescription && pharmacies.length > 0 && c.money >= 38) {
      const ph = pharmacies[Math.floor(Math.random() * pharmacies.length)];
      routeCitizenToDestination(world, c, ph.cells[0], ph.name, 'pharmacy', 'Apotheke', 'Holt verschriebene Medikamente in der Apotheke ab.', 'pill');
      continue;
    }

    // Priority 2: Addiction -> seek dealer
    if (c.addiction >= 35 && c.money >= 55 && Math.random() < 0.35) {
      const dealer = world.citizens.find((d) => d.role === 'dealer' && d.prisonTimer <= 0);
      if (dealer) {
        routeCitizenToDestination(
          world,
          c,
          { x: Math.floor(dealer.x / TILE_SIZE), y: Math.floor(dealer.y / TILE_SIZE) },
          'Hinterhof',
          'drug_buy',
          'Sucht Dealer',
          'Sucht nach Stoff...',
          'alert'
        );
        continue;
      }
    }

    // Priority 3: Thieves commit occasional burglary/pickpocketing -> Police respond!
    if (c.role === 'thief' && Math.random() < 0.08 && shops.length > 0) {
      const targetShop = shops[Math.floor(Math.random() * shops.length)];
      c.wantedLevel = Math.min(3, c.wantedLevel + 1);
      c.money += 180;
      createIncident(world, c.wantedLevel >= 2 ? 'raid' : 'crime', targetShop.x, targetShop.y, null, c.id);
      continue;
    }

    // Priority 4: Toddlers escorted to Kindergarten; School kids walk to Schule on weekdays!
    if (!weekend && world.timeOfDay >= 7.5 && world.timeOfDay <= 13.5) {
      if (c.ageGroup === 'toddler' && kindergartens.length > 0) {
        const kg = kindergartens[Math.floor(Math.random() * kindergartens.length)];
        routeCitizenToDestination(world, c, kg.cells[0], kg.name, 'kindergarten', 'Im Kindergarten', `Von den Eltern in die ${kg.name} gebracht.`, 'baby');
        continue;
      }
      if (c.ageGroup === 'child' && schools.length > 0) {
        const sc = schools[Math.floor(Math.random() * schools.length)];
        routeCitizenToDestination(world, c, sc.cells[0], sc.name, 'school', 'In der Schule', `Geht selbstständig zur ${sc.name}.`, 'graduation');
        continue;
      }
    }

    // Priority 5: Homeless citizens rest in parks/plazas
    if (c.homeless) {
      const spot = parks[Math.floor(Math.random() * Math.max(1, parks.length))] ?? plazas[0];
      if (spot) {
        routeCitizenToDestination(world, c, { x: spot.x, y: spot.y }, 'Parkbank', 'homeless', 'Obdachlos', 'Sucht eine ruhige Parkbank.', 'alert');
      }
      continue;
    }

    // Priority 6: Unhappy politically aligned citizens gather on Marienplatz to demonstrate!
    if (c.ageGroup === 'adult' && c.happiness < 28 && plazas.length > 0 && Math.random() < 0.25) {
      const pl = plazas[Math.floor(Math.random() * plazas.length)];
      routeCitizenToDestination(world, c, { x: pl.x, y: pl.y }, 'Marienplatz', 'protest', 'Demonstration', 'Demonstriert gegen die aktuelle Stadtpolitik!', 'megaphone');
      continue;
    }

    // Priority 7: Standard Weekday vs Weekend Daily Rhythm!
    const h = world.timeOfDay;
    if (h < 6.4 || h >= 22.4) {
      routeCitizenToDestination(world, c, c.homeTile, 'Zuhause', 'sleep', 'Schläft', 'Nachtruhe zu Hause.', 'moon');
      continue;
    }

    if (!weekend && c.ageGroup === 'adult' && c.role !== 'tourist' && ((h >= 7.8 && h < 12.2) || (h >= 13.4 && h < 17.2))) {
      const wb = world.buildings.find((b) => b.id === c.workBuildingId);
      routeCitizenToDestination(world, c, c.workTile, wb?.name ?? 'Arbeitsplatz', 'work', 'Arbeitet', `Arbeitet als ${c.job}.`, 'briefcase');
      continue;
    }

    // Dynamic Epidemic Caution: cautious citizens avoid crowds during flu outbreaks, while careless ones still go out!
    const fluWaveActive = world.activeCityEvent?.type === 'flu_outbreak' || world.citizens.filter((x) => x.illness !== 'none').length >= 16;
    if (fluWaveActive && c.traits.caution >= 48 && !c.homeless && Math.random() < 0.6) {
      routeCitizenToDestination(world, c, c.homeTile, 'Zuhause', 'home', 'Bleibt vorsichtig zuhause', 'Grippewelle! Ich meide lieber Menschenmengen.', 'biohazard');
      continue;
    }

    // Night Curfew Law (Nächtliche Ausgangssperre)
    if (world.settings.laws?.nightCurfew && (world.timeOfDay >= 21.5 || world.timeOfDay < 6.0) && !c.homeless) {
      routeCitizenToDestination(world, c, c.homeTile, 'Zuhause', 'sleep', 'Zuhause (Ausgangssperre)', 'Nächtliche Ausgangssperre – ab nach Hause.', 'moon');
      continue;
    }

    // Periodic Cemetery Grave Visit by family & close friends!
    if (world.graves.length > 0 && Math.random() < 0.06) {
      const lovedGrave = world.graves.find((g) => g.mournerIds.includes(c.id));
      if (lovedGrave) {
        routeCitizenToDestination(
          world,
          c,
          { x: lovedGrave.tileX, y: lovedGrave.tileY },
          'Friedhof',
          'cemetery_visit',
          'Besucht Grab',
          `Besucht das Grab von ${lovedGrave.citizenName} auf dem Friedhof.`,
          'heart'
        );
        continue;
      }
    }

    // Dog Walk in Park / Pet Adoption from Animal Shelter!
    if (c.hasDog && parks.length > 0 && Math.random() < 0.08) {
      const pk = parks[Math.floor(Math.random() * parks.length)];
      routeCitizenToDestination(world, c, { x: pk.x, y: pk.y }, pk.name, 'dog_walk', 'Gassi mit Hund', 'Spaziergang mit dem Hund im Park!', 'tree');
      continue;
    }

    // Leisure / Weekend / Errand choices: Car Dealership, Casino, Gym, Shopping, Café, Socializing, Park!
    const roll = Math.random();
    if (c.ageGroup === 'adult' && !c.ownedVehicleId && dealerships.length > 0 && c.money >= 2600 && roll < 0.14) {
      const dl = dealerships[Math.floor(Math.random() * dealerships.length)];
      routeCitizenToDestination(world, c, dl.cells[0], dl.name, 'car_dealership', 'Schaut Autos an', `Möchte ein Auto im ${dl.name} kaufen!`, 'car');
    } else if (c.ageGroup === 'adult' && casinos.length > 0 && (c.traits.gambling >= 66 || c.rumor === 'casino_fever') && c.money >= 120 && roll < 0.24) {
      const cas = casinos[Math.floor(Math.random() * casinos.length)];
      routeCitizenToDestination(world, c, cas.cells[0], cas.name, 'casino', 'Im Casino', 'Versucht sein Glück im Grand Casino!', 'dice');
    } else if (c.ageGroup === 'adult' && gyms.length > 0 && (c.bodyMass === 'heavy' || c.rumor === 'fitness_boom' || c.fitness < 55) && roll < 0.42) {
      const gm = gyms[Math.floor(Math.random() * gyms.length)];
      routeCitizenToDestination(world, c, gm.cells[0], gm.name, 'gym', 'Im Gym', 'Trainiert im Fitnessstudio für Gesundheit & Ausstrahlung!', 'dumbbell');
    } else if (shops.length > 0 && c.money >= 45 && roll < 0.62) {
      const sh = shops[Math.floor(Math.random() * shops.length)];
      routeCitizenToDestination(world, c, sh.cells[0], sh.name, 'shopping', 'Einkaufen', `Kauft im ${sh.name} ein.`, 'store');
    } else if (cafes.length > 0 && (c.happiness >= 80 || h >= 12 && h <= 13.6) && c.money >= 15 && roll < 0.8) {
      const cf = cafes[Math.floor(Math.random() * cafes.length)];
      routeCitizenToDestination(world, c, cf.cells[0], cf.name, 'leisure', 'Im Café', c.happiness >= 80 ? 'Super gelaunt – trifft Freunde im Café!' : `Kaffeepause im ${cf.name}.`, 'coffee');
    } else if (parks.length > 0 && (c.traits.extroversion > 42 || weekend || c.happiness >= 80)) {
      const pk = parks[Math.floor(Math.random() * parks.length)];
      routeCitizenToDestination(world, c, { x: pk.x, y: pk.y }, pk.name, 'leisure', 'Im Park', 'Genießt die frische Luft im Park.', 'tree');
    } else {
      routeCitizenToDestination(world, c, c.homeTile, 'Zuhause', 'home', 'Zuhause', 'Entspannt zu Hause.', 'home');
    }
  }
}

/** Handles entering buildings cleanly (FIXES NPCs standing outside offices!) + spending/gym/casino/meds! */
function handleCitizenArrival(world: WorldState, c: Citizen): void {
  c.path = [];
  c.pathIndex = 0;
  c.ridingBicycle = false;
  c.jaywalking = false;

  const insideActivities = new Set<Citizen['activity']>([
    'sleep',
    'home',
    'work',
    'school',
    'kindergarten',
    'gym',
    'casino',
    'doctor',
    'pharmacy',
    'clinic',
    'shopping',
    'car_dealership',
    'lunch',
    'shelter',
  ]);
  if (c.arrivalShortActivity) {
    c.shortActivity = c.arrivalShortActivity;
    c.activityLabel = `${c.arrivalShortActivity} · ${c.targetLabel}`;
  }
  if (insideActivities.has(c.activity) && !c.homeless) {
    c.insideBuilding = true;
    c.x = (c.targetTile.x + 0.5) * TILE_SIZE;
    c.y = (c.targetTile.y + 0.5) * TILE_SIZE;
    const destTile = getTile(world, c.targetTile.x, c.targetTile.y);
    c.currentBuildingId = destTile?.buildingId ?? null;
  }

  // Real financial & gameplay effects on arrival!
  if (c.activity === 'car_dealership' && !c.ownedVehicleId && c.money >= 2600) {
    c.money -= 2600;
    c.happiness = Math.min(100, c.happiness + 16);
    c.shortActivity = 'Kauft ein Auto';
    c.thought = 'Endlich ein eigenes Auto im Autohaus gekauft!';
    c.thoughtIcon = 'car';
    const roadNear = findNearestRoad(world, c.targetTile, 6);
    if (roadNear) {
      const carPalette = ['#ef4444', '#3b82f6', '#10b981', '#f59e0b', '#e2e8f0', '#6366f1', '#14b8a6'];
      const vId = `veh-${world.nextId++}`;
      const newCar: Vehicle = {
        id: vId,
        kind: Math.random() < 0.55 ? 'sedan' : 'compact',
        color: carPalette[world.nextId % carPalette.length],
        x: (roadNear.x + 0.5) * TILE_SIZE,
        y: (roadNear.y + 0.5) * TILE_SIZE,
        angle: 0,
        speed: 0,
        maxSpeed: 76,
        path: [],
        pathIndex: 0,
        state: 'parked',
        stateTimer: 4,
        sirenOn: false,
        assignedIncidentId: null,
        originTile: { x: roadNear.x, y: roadNear.y },
        destinationLabel: 'Neuwagen',
        destinationTile: null,
        ownerCitizenId: c.id,
        driverCitizenId: null,
        passengerIds: [],
        stuckTimer: 0,
      };
      world.vehicles.push(newCar);
      c.ownedVehicleId = vId;
      pushSound(world, 'coin');
      pushEvent(world, `${c.name} hat ein neues Auto im ${c.targetLabel} gekauft!`, 'positive', c.targetTile.x, c.targetTile.y);
    }
  } else if (c.activity === 'work' && c.job === 'Freelancer') {
    c.money += 120; // Auftragsarbeit payout!
  } else if (c.activity === 'shopping') {
    const sh = world.buildings.find((b) => b.x <= c.targetTile.x && c.targetTile.x < b.x + b.w && b.y <= c.targetTile.y && c.targetTile.y < b.y + b.h);
    if (sh && sh.stock > 0 && c.money >= 45) {
      c.money -= 45;
      sh.stock = Math.max(0, sh.stock - 6);
      c.hunger = Math.max(0, c.hunger - 30);
      if (sh.ownerCitizenId) {
        const owner = world.citizens.find((o) => o.id === sh.ownerCitizenId);
        if (owner) owner.money += 38;
      }
    }
  } else if (c.activity === 'leisure' || c.activity === 'lunch') {
    const cf = world.buildings.find((b) => b.type === 'cafe' && Math.abs(b.x - c.targetTile.x) <= 2 && Math.abs(b.y - c.targetTile.y) <= 2);
    if (cf && c.money >= 14) {
      c.money -= 14;
      c.hunger = Math.max(0, c.hunger - 45);
      c.happiness = Math.min(100, c.happiness + 6);
      if (cf.ownerCitizenId) {
        const owner = world.citizens.find((o) => o.id === cf.ownerCitizenId);
        if (owner) owner.money += 12;
      }
    }
  } else if (c.activity === 'gym') {
    c.money = Math.max(0, c.money - 25);
    c.fitness = Math.min(100, c.fitness + 9);
    c.bodyMass = c.fitness >= 68 ? 'athletic' : c.fitness <= 36 ? 'heavy' : 'average';
    c.appearance.widthScale = c.bodyMass === 'heavy' ? 1.24 : c.bodyMass === 'athletic' ? 0.88 : 1.0;
    c.happiness = Math.min(100, c.happiness + 7);
    c.thought = 'Starkes Workout im Gym absolviert!';
  } else if (c.activity === 'casino' && c.money >= 80) {
    const wager = Math.min(c.money, 120 + Math.floor(Math.random() * 240));
    const winRoll = Math.random();
    if (winRoll < 0.31) {
      const win = Math.round(wager * (1.8 + Math.random() * 2.2));
      c.money += win;
      c.happiness = Math.min(100, c.happiness + 18);
      c.thought = `JACKPOT im Casino! +${win} € gewonnen!`;
      pushSound(world, 'coin');
    } else {
      c.money = Math.max(0, c.money - wager);
      c.happiness = Math.max(10, c.happiness - 14);
      c.thought = `Im Casino ${wager} € verspielt...`;
      if (c.money === 0) c.homeless = true;
    }
  } else if (c.activity === 'doctor') {
    c.hasPrescription = true;
    c.thought = 'Rezept vom Arzt erhalten – jetzt zur Apotheke!';
    c.thoughtIcon = 'pill';
    c.stateTimer = 4;
  } else if (c.activity === 'pharmacy' && c.hasPrescription && c.money >= 38) {
    c.money -= 38;
    c.hasPrescription = false;
    c.medicatedTimer = 60;
    c.illnessSeverity = Math.max(10, c.illnessSeverity - 32);
    c.thought = 'Medikamente in der Apotheke bezahlt – bald wieder fit!';
    c.thoughtIcon = 'pill';
  }
}

function spawnNewbornForParent(world: WorldState, parent: Citizen, hospital?: Building): void {
  if (world.citizens.length >= 340) return;
  const partner = parent.partnerId ? world.citizens.find((x) => x.id === parent.partnerId) : null;
  const hTile = hospital ? hospital.cells[0] : parent.homeTile;
  const bId = `cit-${world.nextId++}`;
  const baby: Citizen = {
    id: bId,
    name: `${['Emil', 'Lotta', 'Theo', 'Mila', 'Leo', 'Mina'][Math.floor(Math.random() * 6)]} ${parent.name.split(' ')[1] ?? 'Weber'}`,
    age: 0,
    ageGroup: 'toddler',
    role: 'citizen',
    job: 'Kindergartenkind',
    monthlySalary: 0,
    archetype: 'student',
    traits: { extroversion: 60, aggression: 20, caution: 55, curiosity: 85, gambling: 15, chronotype: 'early', labels: ['Neugeboren', 'Neugierig'] },
    appearance: { skinColor: parent.appearance.skinColor, hairColor: parent.appearance.hairColor, pantsColor: '#3b82f6', heightScale: 0.56, widthScale: 0.9, hasBag: false },
    schedule: [],
    money: 0,
    homeless: false,
    happiness: 90,
    crisisTimer: 0,
    energy: 90,
    hunger: 20,
    fitness: 70,
    bodyMass: 'average',
    political: parent.political,
    mood: 'happy',
    illness: 'none',
    illnessSeverity: 0,
    illnessTimer: 0,
    hasPrescription: false,
    medicatedTimer: 0,
    immunityTimer: 60,
    addiction: 0,
    inRehabTimer: 0,
    prisonTimer: 0,
    wantedLevel: 0,
    bulliedTimer: 0,
    ownedBusinessIds: [],
    homeTile: { ...parent.homeTile },
    homeBuildingId: parent.homeBuildingId,
    workTile: { ...parent.homeTile },
    workBuildingId: parent.homeBuildingId,
    partnerId: null,
    relationshipDays: 0,
    pregnantTimer: 0,
    parentIds: partner ? [parent.id, partner.id] : [parent.id],
    childIds: [],
    friendIds: [],
    ownedVehicleId: null,
    inVehicleId: null,
    ridingBicycle: false,
    ridingSubwayTimer: 0,
    x: (hTile.x + 0.5) * TILE_SIZE,
    y: (hTile.y + 0.5) * TILE_SIZE,
    vx: 0,
    vy: 0,
    speed: 20,
    targetTile: parent.homeTile,
    targetLabel: 'Zuhause',
    path: [],
    pathIndex: 0,
    jaywalking: false,
    activity: 'home',
    activityLabel: 'Gerade im Klinikum geboren!',
    shortActivity: 'Baby',
    thought: 'Willkommen auf der Welt!',
    thoughtIcon: 'baby',
    rumor: null,
    rumorTimer: 0,
    rumorCooldown: 0,
    hasHat: false,
    hatColor: '#f472b6',
    shirtColor: '#60a5fa',
    umbrellaColor: '#386f7d',
    stateTimer: 5,
    insideBuilding: false,
    shelteringFromRain: false,
    fleeingFire: false,
    dancePhase: 0,
    touristStayTimer: 0,
  };
  world.citizens.push(baby);
  parent.childIds.push(bId);
  if (partner) partner.childIds.push(bId);
  world.birthsCount++;
  pushEvent(world, `Geburt im Klinikum: ${parent.name} begrüßt Baby ${baby.name}!`, 'positive', hTile.x, hTile.y);
  pushHeadline(world, `Babyglück im Klinikum: Familie ${parent.name.split(' ')[1] ?? ''} feiert Nachwuchs!`);
  routeCitizenToDestination(world, baby, parent.homeTile, 'Zuhause', 'home', 'Heimfahrt', 'Kommt mit den Eltern aus dem Klinikum nach Hause!', 'baby');
}

export function updateParticles(world: WorldState, dt: number): void {
  for (let i = world.particles.length - 1; i >= 0; i--) {
    const p = world.particles[i];
    p.life -= dt;
    if (p.life <= 0) {
      world.particles.splice(i, 1);
      continue;
    }
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    if (p.kind === 'firework') p.vy += 38 * dt;
  }
}

export function recordHistoryPoint(world: WorldState): void {
  const pop = world.citizens.length;
  const avgHappy = pop > 0 ? Math.round(world.citizens.reduce((s, c) => s + c.happiness, 0) / pop) : 0;
  const sickCount = world.citizens.filter((c) => c.illness !== 'none').length;
  world.history.push({
    time: world.day * 24 + world.timeOfDay,
    population: pop,
    happiness: avgHappy,
    powerPct: world.powerUsagePct,
    sickCount,
  });
  if (world.history.length > 60) world.history.shift();
}

/**
 * Main World Simulation Step (1x = 1 in-game minute per real second; supports 1x, 5x, 15x, 30x smoothly!)
 */
export function stepWorld(world: WorldState, rawDt: number): void {
  const realDt = Math.min(0.06, Math.max(0, rawDt));
  world.elapsedRealSeconds += realDt;

  if (world.lightningFlash > 0) {
    world.lightningFlash = Math.max(0, world.lightningFlash - realDt * 3.2);
  }

  if (world.speedMultiplier === 0) {
    updateParticles(world, realDt * 0.25);
    return;
  }

  // Exact clock calibration: 1x = 1 in-game minute per real second (1/60 hour per second)
  const simSeconds = realDt * world.speedMultiplier;
  const prevDay = world.day;
  world.timeOfDay += simSeconds / 60;
  while (world.timeOfDay >= 24) {
    world.timeOfDay -= 24;
    world.day++;
  }

  // Daily rollover: Seasons, Birthdays, Elections every 10 days, Payroll every 5 days, 1% Nuclear Meltdown check, Couple Pregnancy & Newspaper!
  if (world.day > prevDay) {
    const dayOfMonth = ((world.day - 1) % 28) + 1;
    let bdayCount = 0;
    for (const c of world.citizens) {
      if (c.birthdayDay === dayOfMonth) {
        c.age++;
        c.happiness = Math.min(100, c.happiness + 14);
        c.thought = `Alles Gute zum ${c.age}. Geburtstag!`;
        c.thoughtIcon = 'sparkles';
        spawnParticle(world, 'confetti', c.x, c.y - 10, (Math.random() - 0.5) * 30, -28, 4, 1.3, '#f59e0b');
        if (bdayCount < 2) {
          pushEvent(world, `Geburtstag: ${c.name} wird heute ${c.age} Jahre alt!`, 'positive', Math.floor(c.x / TILE_SIZE), Math.floor(c.y / TILE_SIZE));
          bdayCount++;
        }
      }
    }
    const seasons: SeasonType[] = ['spring', 'summer', 'autumn', 'winter'];
    const newSeason = seasons[Math.floor(((world.day - 1) / 10) % 4)];
    if (newSeason !== world.season) {
      world.season = newSeason;
      world.terrainDirty = true;
      pushEvent(world, `Jahreszeitenwechsel: Der ${SEASON_LABELS_DE[newSeason]} beginnt!`, 'info');
    }

    if (world.day % 5 === 0) runMonthlyPayroll(world);
    if (world.day >= world.politics.nextElectionDay) runMayorElection(world);

    // 1% daily chance of nuclear meltdown per active nuclear power plant!
    const nuclearPlants = world.buildings.filter((b) => b.type === 'nuclear_plant' && b.powered);
    for (const np of nuclearPlants) {
      if (Math.random() < 0.01) {
        triggerNuclearMeltdown(world, world.tiles[tileIndex(np.x, np.y)]);
        break;
      }
    }

    // Couples relationship progression, Weddings (#17), Divorces (#17) & Pregnancy!
    for (const c of world.citizens) {
      if (c.partnerId && c.ageGroup === 'adult') {
        c.relationshipDays++;
        const partner = world.citizens.find((p) => p.id === c.partnerId);
        if (partner && !c.married && c.relationshipDays >= 5 && c.happiness >= 68 && Math.random() < 0.14) {
          c.married = true;
          partner.married = true;
          world.weddingsCount++;
          c.happiness = Math.min(100, c.happiness + 18);
          partner.happiness = Math.min(100, partner.happiness + 18);
          c.thought = `Frisch verheiratet mit ${partner.name}!`;
          c.thoughtIcon = 'heart';
          spawnParticle(world, 'confetti', c.x, c.y - 12, 0, -25, 5, 1.5, '#f472b6');
          pushEvent(world, `Hochzeit: ${c.name} & ${partner.name} haben geheiratet!`, 'positive', Math.floor(c.x / TILE_SIZE), Math.floor(c.y / TILE_SIZE));
        } else if (partner && c.married && c.happiness < 28 && c.money < 400 && Math.random() < 0.08) {
          c.partnerId = null;
          partner.partnerId = null;
          c.married = false;
          partner.married = false;
          world.divorcesCount++;
          c.thought = `Scheidung von ${partner.name}...`;
          pushEvent(world, `Scheidung: ${c.name} & ${partner.name} gehen getrennte Wege.`, 'info');
        } else if (c.relationshipDays >= 3 && c.pregnantTimer <= 0 && c.childIds.length < 2 && Math.random() < 0.08) {
          c.pregnantTimer = 42;
          c.thought = 'Freudige Nachricht: Nachwuchs unterwegs!';
          c.thoughtIcon = 'baby';
        }
      }
    }

    // #3 University Research Progression
    const uniCount = world.buildings.filter((b) => b.type === 'university' && b.powered).length;
    if (uniCount > 0) {
      world.research.points += uniCount * 8;
      if (world.research.points >= 30 && !world.research.fusionGridUnlocked) {
        world.research.fusionGridUnlocked = true;
        recalculatePowerGrid(world);
        pushEvent(world, 'Uni-Forschung: Fusions-Netz freigeschaltet (+20% Stromkapazität)!', 'positive');
      }
      if (world.research.points >= 65 && !world.research.eMobilityUnlocked) {
        world.research.eMobilityUnlocked = true;
        pushEvent(world, 'Uni-Forschung: E-Mobilität freigeschaltet (-30% Stadtlärm)!', 'positive');
      }
      if (world.research.points >= 100 && !world.research.medBreakthroughUnlocked) {
        world.research.medBreakthroughUnlocked = true;
        pushEvent(world, 'Uni-Forschung: Medizin-Durchbruch freigeschaltet (schnellere Heilung)!', 'positive');
      }
    }

    // #8 Real Estate Market & Gentrification
    const wealthy = world.citizens.find((c) => c.money >= 8500 && c.ownedBusinessIds.length < 4);
    const stdRes = world.buildings.find((b) => b.type === 'residential' && b.tier === 'standard' && !b.ownerCitizenId);
    if (wealthy && stdRes && Math.random() < 0.28) {
      wealthy.money -= 4200;
      stdRes.ownerCitizenId = wealthy.id;
      stdRes.tier = 'luxus';
      stdRes.rent = Math.round(stdRes.rent * 1.32);
      stdRes.condition = 100;
      wealthy.ownedBusinessIds.push(stdRes.id);
      world.gentrifiedCount++;
      pushEvent(world, `Gentrifizierung: ${wealthy.name} saniert ${stdRes.name} zum Luxus-Objekt (+32% Miete).`, 'warning', stdRes.x, stdRes.y);
    }

    // #9 Courthouse Trials & Verdicts
    const court = world.buildings.find((b) => b.type === 'courthouse');
    const accused = world.citizens.find((c) => c.wantedLevel >= 2 && c.prisonTimer <= 0);
    if (court && accused) {
      world.trialsCount++;
      accused.wantedLevel = 0;
      if (Math.random() < 0.55) {
        accused.prisonTimer = 60;
        pushEvent(world, `Amtsgericht verurteilt ${accused.name} zu Haftstrafe in der JVA.`, 'info', court.x, court.y);
      } else {
        const fine = Math.min(accused.money, 450);
        accused.money -= fine;
        world.treasury += fine;
        pushEvent(world, `Amtsgericht: Bewährungsstrafe & ${fine} € Bußgeld für ${accused.name}.`, 'info', court.x, court.y);
      }
    }

    // #5 Weekend Stadium Football Match & #7 Wednesday/Saturday Weekly Market!
    const wd = (world.day - 1) % 7;
    if ((wd === 5 || wd === 6) && !world.activeCityEvent) {
      const stadium = world.buildings.find((b) => b.type === 'stadium');
      if (stadium) {
        world.activeCityEvent = {
          id: `ev-${world.nextId++}`,
          type: 'football_match',
          title: 'Bundesliga-Derby im Stadion!',
          description: 'Tausende Fans strömen ins Metropol-Stadion – Jubel & Verkehrsansturm!',
          tileX: stadium.x,
          tileY: stadium.y,
          duration: 50,
          remaining: 50,
        };
        pushEvent(world, 'Live-Fußballspiel im Metropol-Stadion gestartet!', 'positive', stadium.x, stadium.y);
      }
    } else if ((wd === 2 || wd === 5) && !world.activeCityEvent) {
      const plaza = world.tiles.find((t) => t.type === 'plaza' && !t.isCourtyard);
      if (plaza) {
        world.activeCityEvent = {
          id: `ev-${world.nextId++}`,
          type: 'weekly_market',
          title: 'Wochenmarkt & Foodtrucks',
          description: 'Frische Produkte aus dem Umland und Streetfood am Marienplatz!',
          tileX: plaza.x,
          tileY: plaza.y,
          duration: 45,
          remaining: 45,
        };
        pushEvent(world, 'Wochenmarkt & Foodtrucks am Marienplatz eröffnet!', 'positive', plaza.x, plaza.y);
      }
    }

    // #16 Occasional Union Strike when happiness < 54
    if (world.activeStrike === 'none' && Math.random() < 0.14) {
      const avgH = world.citizens.reduce((s, c) => s + c.happiness, 0) / Math.max(1, world.citizens.length);
      if (avgH < 56) {
        const types: ('transit' | 'garbage' | 'utilities')[] = ['transit', 'garbage', 'utilities'];
        world.activeStrike = types[Math.floor(Math.random() * types.length)];
        world.strikeTimer = 75;
        pushEvent(world, `Gewerkschaftsstreik (${world.activeStrike === 'transit' ? 'ÖPNV' : world.activeStrike === 'garbage' ? 'Müllabfuhr' : 'Stadtwerke'})! Kann in der Seitenleiste beigelegt werden.`, 'alert');
      }
    }

    // #11 Pet Adoption from Animal Shelter
    if (world.buildings.some((b) => b.type === 'animal_shelter')) {
      const adopter = world.citizens.find((c) => !c.hasDog && c.ageGroup === 'adult' && c.happiness >= 55);
      if (adopter && Math.random() < 0.35) {
        adopter.hasDog = true;
        adopter.dogColor = '#a16207';
        adopter.happiness = Math.min(100, adopter.happiness + 10);
        adopter.thought = 'Einen süßen Hund aus dem Tierheim adoptiert!';
      }
    }

    updateVoteProjection(world);
    world.newspaper = generateNewspaperEdition(world);
  }

  // Sub-step physics at high speeds (15x/30x) while keeping CPU load low for school laptops!
  const stepDt = Math.min(0.28, realDt * Math.min(5.5, Math.sqrt(world.speedMultiplier) * 1.4));

  // Natural Weather Cycling (7 weather types adapted to season) + Lightning & Thunder
  world.weatherTimer -= realDt;
  if (world.weatherTimer <= 0) {
    world.weatherTimer = 65 + Math.random() * 55;
    const pool: WeatherType[] =
      world.season === 'winter'
        ? ['snow', 'snow', 'cloudy', 'fog', 'sun']
        : world.season === 'summer'
          ? ['sun', 'sun', 'heatwave', 'storm', 'cloudy']
          : world.season === 'autumn'
            ? ['cloudy', 'rain', 'fog', 'storm', 'sun']
            : ['sun', 'cloudy', 'rain', 'sun'];
    const nextW = pool[Math.floor(Math.random() * pool.length)];
    if (nextW !== world.weather) {
      world.weather = nextW;
      recalculatePowerGrid(world);
    }
  }
  if (world.weather === 'storm' && Math.random() < realDt * 0.14) {
    world.lightningFlash = 1.0;
    pushSound(world, 'thunder');
  }

  // Active city event countdown & Silvester fireworks
  if (world.activeCityEvent) {
    world.activeCityEvent.remaining -= stepDt;
    if (world.activeCityEvent.type === 'new_years_eve' && Math.random() < realDt * 2.5) {
      const fx = (world.activeCityEvent.tileX + (Math.random() - 0.5) * 10) * TILE_SIZE;
      const fy = (world.activeCityEvent.tileY + (Math.random() - 0.5) * 8) * TILE_SIZE;
      const col = ['#f59e0b', '#ec4899', '#38bdf8', '#a3e635', '#f43f5e'][Math.floor(Math.random() * 5)];
      for (let k = 0; k < 10; k++) {
        const a = (k / 10) * Math.PI * 2;
        spawnParticle(world, 'firework', fx, fy, Math.cos(a) * 55, Math.sin(a) * 55 - 20, 3.2, 1.1, col);
      }
      pushSound(world, 'firework');
    }
    if (world.activeCityEvent.remaining <= 0) {
      world.activeCityEvent = null;
    }
  } else {
    // AUTOMATIC random events so the city constantly surprises the player without manual clicks!
    world.cityEventCooldown -= stepDt;
    if (world.cityEventCooldown <= 0 && world.settings.disasterRate > 0) {
      triggerCityEvent(world);
    }
  }

  if (world.evacuationTimer > 0) {
    world.evacuationTimer = Math.max(0, world.evacuationTimer - stepDt);
  }

  // Throttled Economy & Ambient Incidents
  world.economyTimer += stepDt;
  if (world.economyTimer >= 2.5) {
    updateEconomy(world, world.economyTimer);
    updateVoteProjection(world);
    world.economyTimer = 0;
  }

  world.incidentTimer += stepDt;
  if (world.incidentTimer >= 18) {
    world.incidentTimer = 0;
    if (world.settings.disasterRate > 0 && Math.random() < (world.settings.disasterRate / 100) * 0.42) {
      const r = Math.random();
      if (r < 0.3) {
        const b = world.buildings[Math.floor(Math.random() * world.buildings.length)];
        if (b) createIncident(world, 'fire', b.x, b.y);
      } else if (r < 0.55) {
        const road = world.tiles.find((t) => t.type === 'road' && t.hasSignal);
        if (road) createIncident(world, 'klimakleber', road.x, road.y);
      } else if (r < 0.8) {
        const road = world.tiles.find((t) => t.type === 'road');
        if (road) createIncident(world, 'water_burst', road.x, road.y);
      } else {
        const c = world.citizens[Math.floor(Math.random() * world.citizens.length)];
        if (c) triggerEpidemicAt(world, c.x, c.y, 120);
      }
    }
  }

  updateIncidentsAndEmergency(world, stepDt);
  updateTraffic(world, stepDt);
  updateHelicopters(world, stepDt);
  updateNewCitySystems(world, stepDt);
  updateCitizens(world, stepDt);
  updateParticles(world, realDt);

  world.historyTimer += realDt;
  if (world.historyTimer >= 4.0) {
    world.historyTimer = 0;
    recordHistoryPoint(world);
  }
}

/** Exported helper to resolve an active union strike from Sidebar UI */
export function resolveActiveStrike(world: WorldState): boolean {
  if (world.activeStrike === 'none') return false;
  world.treasury = Math.max(0, world.treasury - 3500);
  world.activeStrike = 'none';
  world.strikeTimer = 0;
  for (const c of world.citizens) c.happiness = Math.min(100, c.happiness + 6);
  pushSound(world, 'coin');
  pushEvent(world, 'Tarifeinigung erzielt! Der Gewerkschaftsstreik ist beendet (-3.500 €).', 'positive');
  return true;
}

/** Spawns a moving 3D Tornado disaster (#10) */
export function spawnTornado(world: WorldState, wx: number, wy: number): void {
  const ang = Math.random() * Math.PI * 2;
  world.tornado = {
    active: true,
    x: wx,
    y: wy,
    vx: Math.cos(ang) * 58,
    vy: Math.sin(ang) * 58,
    remaining: 24,
    radius: TILE_SIZE * 2.8,
  };
  pushSound(world, 'thunder');
  pushEvent(world, 'TORNADO-WARNUNG! Wirbelsturm zieht über die Stadt!', 'alert', Math.floor(wx / TILE_SIZE), Math.floor(wy / TILE_SIZE));
}

/** Advances #1 Garbage, #2 Winter Snow/Heatwave Wildfires, #10 Tornado, #16 Strike timer & #19 Construction Cranes */
function updateNewCitySystems(world: WorldState, dt: number): void {
  // #19 Building Construction Phases (newly built buildings grow from 0.08 -> 1.0 with 3D crane!)
  for (const b of world.buildings) {
    if (b.constructionProgress < 1) {
      b.constructionProgress = Math.min(1, b.constructionProgress + dt * 0.075);
    }
  }

  // #16 Strike countdown
  if (world.activeStrike !== 'none') {
    world.strikeTimer -= dt;
    if (world.strikeTimer <= 0) {
      world.activeStrike = 'none';
      pushEvent(world, 'Der Gewerkschaftsstreik wurde beendet.', 'info');
    }
  }

  // #1 Garbage accumulation & collection by Garbage Trucks
  const hasRecycling = world.buildings.some((b) => b.type === 'recycling_center');
  const accumRate = (world.activeStrike === 'garbage' ? 2.4 : hasRecycling ? 0.28 : 0.65) * dt;
  for (let i = 0; i < world.buildings.length; i += 4) {
    const b = world.buildings[i];
    const t = world.tiles[tileIndex(b.x, b.y)];
    t.garbageLevel = Math.min(100, (t.garbageLevel ?? 0) + accumRate);
  }
  for (const v of world.vehicles) {
    if (v.kind === 'garbage_truck' && world.activeStrike !== 'garbage') {
      const vx = Math.floor(v.x / TILE_SIZE);
      const vy = Math.floor(v.y / TILE_SIZE);
      for (let dy = -2; dy <= 2; dy++) {
        for (let dx = -2; dx <= 2; dx++) {
          const nt = getTile(world, vx + dx, vy + dy);
          if (nt && (nt.garbageLevel ?? 0) > 0) nt.garbageLevel = Math.max(0, (nt.garbageLevel ?? 0) - 35);
        }
      }
    } else if (v.kind === 'snowplow') {
      if (world.season === 'winter' || world.weather === 'snow') {
        if (v.state === 'parked') v.state = 'driving';
        const vx = Math.floor(v.x / TILE_SIZE);
        const vy = Math.floor(v.y / TILE_SIZE);
        const nt = getTile(world, vx, vy);
        if (nt) nt.snowDepth = 0;
      } else {
        v.state = 'parked';
      }
    }
  }

  // #6 Heatwave Wildfires in Forests!
  if (world.weather === 'heatwave' && Math.random() < dt * 0.04) {
    const forest = world.tiles.find((t) => t.type === 'forest' && t.fire === 0);
    if (forest) {
      createIncident(world, 'fire', forest.x, forest.y);
      pushEvent(world, 'Waldbrand durch Hitzewelle! Löschhubschrauber wird alarmiert!', 'alert', forest.x, forest.y);
    }
  }

  // #10 Active Tornado Movement & Damage
  if (world.tornado && world.tornado.active) {
    const tor = world.tornado;
    tor.remaining -= dt;
    tor.x = Math.max(TILE_SIZE * 2, Math.min((GRID_W - 2) * TILE_SIZE, tor.x + tor.vx * dt));
    tor.y = Math.max(TILE_SIZE * 2, Math.min((GRID_H - 2) * TILE_SIZE, tor.y + tor.vy * dt));
    const tx = Math.floor(tor.x / TILE_SIZE);
    const ty = Math.floor(tor.y / TILE_SIZE);
    const t = getTile(world, tx, ty);
    if (t) {
      t.condition = Math.max(15, t.condition - 18 * dt);
      if (t.type === 'forest' && Math.random() < dt * 1.5) {
        t.type = 'grass';
        world.terrainDirty = true;
      }
    }
    if (Math.random() < 0.7) {
      spawnParticle(world, 'smoke', tor.x + (Math.random() - 0.5) * 28, tor.y + (Math.random() - 0.5) * 28, (Math.random() - 0.5) * 40, -35, 8, 1.1, '#94a3b8');
    }
    if (tor.remaining <= 0) {
      world.tornado = null;
      pushEvent(world, 'Der Tornado hat sich aufgelöst.', 'info');
    }
  }
}

/** Rescue Helicopters (ADAC / Christoph) & Firefighting Helicopters (Löschhubschrauber)! */
function updateHelicopters(world: WorldState, dt: number): void {
  for (const h of world.helicopters) {
    const isFireHeli = h.kind === 'firefighting';
    if (h.phase === 'idle') {
      h.altitude = Math.max(0, h.altitude - dt * 0.6);
      const urgent = world.incidents.find(
        (inc) =>
          !inc.resolved &&
          (isFireHeli
            ? inc.type === 'fire'
            : inc.type === 'medical' || inc.type === 'accident' || inc.type === 'meltdown') &&
          !world.helicopters.some((other) => other.assignedIncidentId === inc.id)
      );
      if (urgent) {
        h.assignedIncidentId = urgent.id;
        h.targetTile = { x: urgent.tileX, y: urgent.tileY };
        h.phase = 'flying_to';
        h.timer = 0;
        pushEvent(
          world,
          isFireHeli ? 'Löschhubschrauber startet zum Brandherd!' : 'Rettungshelikopter (Christoph) hebt zum Notfalleinsatz ab!',
          'info',
          urgent.tileX,
          urgent.tileY
        );
      }
      continue;
    }

    h.rotorPhase += dt * 28;

    if (h.phase === 'flying_to' && h.targetTile) {
      h.altitude = Math.min(1, h.altitude + dt * 0.7);
      const tx = (h.targetTile.x + 0.5) * TILE_SIZE;
      const ty = (h.targetTile.y + 0.5) * TILE_SIZE;
      const dx = tx - h.x;
      const dy = ty - h.y;
      const d = Math.hypot(dx, dy);
      if (d < 16) {
        h.phase = 'hovering';
        h.timer = 5.5;
      } else {
        h.angle = Math.atan2(dy, dx);
        const spd = 195;
        h.x += (dx / d) * spd * dt;
        h.y += (dy / d) * spd * dt;
      }
    } else if (h.phase === 'hovering') {
      h.altitude = Math.max(0.28, h.altitude - dt * 0.4);
      h.timer -= dt;
      if (isFireHeli && Math.random() < 0.65) {
        spawnParticle(world, 'water', h.x + (Math.random() - 0.5) * 14, h.y + (Math.random() - 0.5) * 14, 0, 22, 5, 0.8, '#38bdf8');
      }
      if (h.timer <= 0) {
        if (h.assignedIncidentId) {
          const inc = world.incidents.find((x) => x.id === h.assignedIncidentId);
          if (inc && !inc.resolved) {
            inc.resolved = true;
            if (isFireHeli) {
              const ft = getTile(world, inc.tileX, inc.tileY);
              if (ft) ft.fire = 0;
            } else if (inc.patientCitizenId) {
              const pat = world.citizens.find((c) => c.id === inc.patientCitizenId);
              if (pat) {
                pat.illness = 'none';
                pat.illnessSeverity = 0;
                pat.happiness = Math.min(100, pat.happiness + 15);
                pat.thought = 'Vom Rettungshelikopter gerettet!';
              }
            }
          }
        }
        h.assignedIncidentId = null;
        h.phase = 'returning';
      }
    } else if (h.phase === 'returning') {
      h.altitude = Math.min(1, h.altitude + dt * 0.6);
      const hx = (h.homeTile.x + 0.5) * TILE_SIZE;
      const hy = (h.homeTile.y + 0.5) * TILE_SIZE;
      const dx = hx - h.x;
      const dy = hy - h.y;
      const d = Math.hypot(dx, dy);
      if (d < 14) {
        h.x = hx;
        h.y = hy;
        h.phase = 'idle';
      } else {
        h.angle = Math.atan2(dy, dx);
        const spd = 185;
        h.x += (dx / d) * spd * dt;
        h.y += (dy / d) * spd * dt;
      }
    }
  }
}

/** Auto-Merging Building Creation (fuses adjacent same-type player-drawn tiles into ONE complex!) */
const MERGEABLE_TYPES = new Set<BuildingTileType>([
  'residential',
  'office',
  'cafe',
  'shop',
  'hospital',
  'doctor',
  'pharmacy',
  'school',
  'kindergarten',
  'market',
  'gym',
  'parking_garage',
  'solar_park',
]);

function recomputeBuildingBounds(b: Building): void {
  let minX = GRID_W, minY = GRID_H, maxX = 0, maxY = 0;
  for (const c of b.cells) {
    if (c.x < minX) minX = c.x;
    if (c.y < minY) minY = c.y;
    if (c.x > maxX) maxX = c.x;
    if (c.y > maxY) maxY = c.y;
  }
  b.x = minX;
  b.y = minY;
  b.w = maxX - minX + 1;
  b.h = maxY - minY + 1;
}

function removeBuildingAtTile(world: WorldState, tx: number, ty: number): void {
  const tile = getTile(world, tx, ty);
  if (!tile || !tile.buildingId) return;
  const bIdx = world.buildings.findIndex((b) => b.id === tile.buildingId);
  tile.buildingId = null;
  if (bIdx === -1) return;
  const b = world.buildings[bIdx];
  b.cells = b.cells.filter((c) => !(c.x === tx && c.y === ty));
  if (b.cells.length === 0) {
    world.buildings.splice(bIdx, 1);
  } else {
    recomputeBuildingBounds(b);
  }
}

function mergeOrCreateBuildingAt(
  world: WorldState,
  bType: BuildingTileType,
  tx: number,
  ty: number,
  emitSound = true
): { merged: boolean } {
  const tile = getTile(world, tx, ty);
  if (!tile) return { merged: false };
  if (tile.buildingId) removeBuildingAtTile(world, tx, ty);

  const rng = createRng(world.seed + tx * 31 + ty * 97 + world.nextId);
  const adjacentSame: Building[] = [];
  if (MERGEABLE_TYPES.has(bType)) {
    const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]];
    for (const [dx, dy] of dirs) {
      const nb = getTile(world, tx + dx, ty + dy);
      if (nb && nb.type === bType && nb.buildingId) {
        const b = world.buildings.find((x) => x.id === nb.buildingId);
        if (b && !adjacentSame.includes(b)) adjacentSame.push(b);
      }
    }
  }

  tile.type = bType;
  tile.condition = 98;
  tile.fire = 0;

  if (adjacentSame.length > 0) {
    const primary = adjacentSame[0];
    primary.cells.push({ x: tx, y: ty });
    tile.buildingId = primary.id;
    tile.name = primary.name;

    // If bridging two separate complexes of the same type, fuse them cleanly into ONE!
    for (let k = 1; k < adjacentSame.length; k++) {
      const other = adjacentSame[k];
      for (const oc of other.cells) {
        primary.cells.push(oc);
        const ot = world.tiles[tileIndex(oc.x, oc.y)];
        ot.buildingId = primary.id;
        ot.name = primary.name;
      }
      const oIdx = world.buildings.indexOf(other);
      if (oIdx !== -1) world.buildings.splice(oIdx, 1);
    }

    primary.shape = 'merged';
    recomputeBuildingBounds(primary);
    if (emitSound) pushSound(world, 'merge');
    return { merged: true };
  }

  const bId = `b-${world.nextId++}`;
  const bName = nameForTile(bType, rng, world.nextId);
  tile.buildingId = bId;
  tile.name = bName;

  const newB: Building = {
    id: bId,
    type: bType,
    district: tile.district,
    name: bName,
    x: tx,
    y: ty,
    w: 1,
    h: 1,
    cells: [{ x: tx, y: ty }],
    courtyardCells: [],
    shape: 'rect',
    roofStyle:
      bType === 'hospital'
        ? 'hospital_cross'
        : bType === 'solar_park'
          ? 'solar_array'
          : bType === 'nuclear_plant'
            ? 'nuclear_dome'
            : bType === 'car_dealership'
              ? 'car_showroom'
              : bType === 'substation'
                ? 'substation_yard'
                : bType === 'sewage_plant' || bType === 'pump_station'
                  ? 'sewage_basins'
                  : bType === 'prison'
              ? 'prison_yard'
              : bType === 'casino'
                ? 'casino_neon'
                : bType === 'market'
                  ? 'glass_atrium'
                  : bType === 'office' || bType === 'parking_garage' || bType === 'gym'
                    ? 'flat_office'
                    : 'gable_terracotta',
    roofColor:
      bType === 'hospital' || bType === 'doctor' || bType === 'rehab'
        ? '#d9e2ec'
        : bType === 'pharmacy'
          ? '#2e7d5b'
          : bType === 'police_station'
            ? '#2c4c7c'
            : bType === 'prison'
              ? '#4b5563'
              : bType === 'casino'
                ? '#7a2e4d'
                : bType === 'solar_park'
                  ? '#1e3a5f'
                  : bType === 'nuclear_plant'
                    ? '#94a3b8'
                    : bType === 'car_dealership'
                      ? '#1e40af'
                      : bType === 'substation'
                        ? '#64748b'
                        : bType === 'sewage_plant' || bType === 'pump_station'
                          ? '#0f766e'
                          : bType === 'coal_plant'
                      ? '#3b3f47'
                      : bType === 'subway_station'
                        ? '#1d4ed8'
                        : bType === 'office' || bType === 'parking_garage'
                          ? '#576170'
                          : '#b85239',
    facadeColor: bType === 'office' || bType === 'hospital' ? '#b8c1cc' : '#d8d0c3',
    height:
      bType === 'nuclear_plant'
        ? 5.2
        : bType === 'car_dealership'
          ? 1.9
          : bType === 'substation'
            ? 1.35
            : bType === 'sewage_plant'
              ? 1.45
              : bType === 'pump_station'
                ? 1.25
                : bType === 'office' || bType === 'hospital' || bType === 'casino'
                  ? 2.8
                  : bType === 'solar_park' || bType === 'subway_station'
                    ? 1.0
                    : 2.0,
    tier: 'standard',
    landValue: 55,
    rent: 950,
    condition: 98,
    powered: true,
    sewageConnected: true,
    fire: 0,
    ownerCitizenId: null,
    stock: 90,
    parkingCapacity: bType === 'parking_garage' ? 28 : 0,
    parkedCount: 0,
    constructionProgress: 0.08, // Starts as active construction site with 3D crane (#19)!
    occupantIds: [],
  };
  world.buildings.push(newB);
  if (bType === 'subway_station' && world.subwayLines.length > 0 && tile.district !== 'umland_west' && tile.district !== 'umland_ost') {
    world.subwayLines[0].stationTiles.push({ x: tx, y: ty });
  }
  if (emitSound) pushSound(world, 'build');
  return { merged: false };
}

/** God-Mode Map Editor & Tools */
export function applyGodTool(
  world: WorldState,
  tool: ToolMode,
  worldX: number,
  worldY: number,
  activeRumor: RumorType
): { acted: boolean } {
  const tx = Math.floor(worldX / TILE_SIZE);
  const ty = Math.floor(worldY / TILE_SIZE);
  const tile = getTile(world, tx, ty);
  if (!tile) return { acted: false };
  const rng = createRng(world.seed + tx * 17 + ty * 53 + world.nextId);

  if (tool === 'rumor') {
    const count = injectRumorAtWorldPos(world, worldX, worldY, activeRumor, 140);
    return { acted: count > 0 };
  }
  if (tool === 'epidemic') {
    const count = triggerEpidemicAt(world, worldX, worldY, 150);
    return { acted: count > 0 };
  }
  if (tool === 'klimakleber') {
    if (tile.type !== 'road' && tile.type !== 'bridge') return { acted: false };
    createIncident(world, 'klimakleber', tx, ty);
    return { acted: true };
  }
  if (tool === 'money_rain') {
    world.treasury += 5000;
    for (const c of world.citizens) {
      if (Math.hypot(c.x - worldX, c.y - worldY) < 160) {
        c.money += 600;
        c.homeless = false;
        c.happiness = Math.min(100, c.happiness + 18);
      }
    }
    for (let k = 0; k < 12; k++) {
      spawnParticle(world, 'coin', worldX + (Math.random() - 0.5) * 80, worldY - 20, (Math.random() - 0.5) * 30, 30, 4, 1.0, '#facc15');
    }
    pushSound(world, 'coin');
    return { acted: true };
  }
  if (tool === 'fire') {
    return { acted: Boolean(createIncident(world, 'fire', tx, ty)) };
  }
  if (tool === 'cut_power') {
    return { acted: Boolean(createIncident(world, 'power_cut', tx, ty)) };
  }
  if (tool === 'water_burst') {
    return { acted: Boolean(createIncident(world, 'water_burst', tx, ty)) };
  }
  if (tool === 'bike_lane') {
    if (tile.type !== 'road' && tile.type !== 'bridge') return { acted: false };
    tile.hasBikeLane = !tile.hasBikeLane;
    world.terrainDirty = true;
    pushSound(world, 'build');
    return { acted: true };
  }
  if (tool === 'crosswalk') {
    if (tile.type !== 'road') return { acted: false };
    tile.hasCrosswalk = !tile.hasCrosswalk;
    world.terrainDirty = true;
    pushSound(world, 'build');
    return { acted: true };
  }
  if (tool === 'signal') {
    if (tile.type !== 'road') return { acted: false };
    tile.isRoundabout = !tile.isRoundabout;
    tile.hasSignal = !tile.isRoundabout;
    world.terrainDirty = true;
    pushSound(world, 'build');
    return { acted: true };
  }
  if (tool === 'demolish') {
    if (tile.type === 'bridge') {
      tile.type = 'river';
      tile.name = 'Flusslauf';
      tile.hasBikeLane = false;
      recalcRoadIntersections(world);
      recalculatePowerGrid(world);
      world.terrainDirty = true;
      pushSound(world, 'demolish');
      return { acted: true };
    }
    if (tile.type === 'grass' || tile.type === 'river') return { acted: false };
    removeBuildingAtTile(world, tx, ty);
    tile.type = 'grass';
    tile.name = 'Grünfläche';
    tile.fire = 0;
    tile.powerLineCut = false;
    tile.hasBikeLane = false;
    tile.hasCrosswalk = false;
    recalcRoadIntersections(world);
    recalculatePowerGrid(world);
    world.terrainDirty = true;
    pushSound(world, 'demolish');
    return { acted: true };
  }
  if (tool === 'road') {
    if (tile.buildingId) removeBuildingAtTile(world, tx, ty);
    tile.type = tile.type === 'river' || tile.type === 'bridge' ? 'bridge' : 'road';
    tile.name = tile.type === 'bridge' ? 'Flussbrücke' : 'Stadtstraße';
    recalcRoadIntersections(world);
    recalculatePowerGrid(world);
    world.terrainDirty = true;
    pushSound(world, 'build');
    return { acted: true };
  }
  if (tool === 'river') {
    if (tile.buildingId) removeBuildingAtTile(world, tx, ty);
    tile.type = tile.type === 'road' || tile.type === 'bridge' ? 'bridge' : 'river';
    tile.name = tile.type === 'bridge' ? 'Flussbrücke' : 'Flusslauf';
    recalcRoadIntersections(world);
    recalculatePowerGrid(world);
    world.terrainDirty = true;
    pushSound(world, 'water');
    return { acted: true };
  }
  if (tool === 'power_line') {
    if (tile.type === 'river') return { acted: false };
    tile.hasPowerLine = true;
    tile.powerLineCut = false;
    tile.powerLineType = isRuralDistrict(tile.district) ? 'overhead' : 'underground';
    recalculatePowerGrid(world);
    world.terrainDirty = true;
    pushSound(world, 'build');
    return { acted: true };
  }
  if (tool === 'sewage_pipe') {
    tile.hasSewagePipe = true;
    recalculateSewageGrid(world);
    world.terrainDirty = true;
    pushSound(world, 'water');
    return { acted: true };
  }
  if (tool === 'tornado') {
    spawnTornado(world, worldX, worldY);
    return { acted: true };
  }
  if (tool === 'bus_stop') {
    if (tile.type !== 'road') return { acted: false };
    tile.hasBusStop = !tile.hasBusStop;
    if (tile.hasBusStop && world.busLines.length > 0) {
      world.busLines[0].stopTiles.push({ x: tx, y: ty });
    }
    world.terrainDirty = true;
    pushSound(world, 'build');
    return { acted: true };
  }
  if (tool === 'crop_field') {
    if (tile.type === 'river') return { acted: false };
    if (tile.buildingId) removeBuildingAtTile(world, tx, ty);
    tile.type = 'crop_field';
    tile.name = 'Weizenfeld';
    world.terrainDirty = true;
    pushSound(world, 'build');
    return { acted: true };
  }
  if (
    tool === 'cemetery' ||
    tool === 'animal_farm' ||
    tool === 'recycling_center' ||
    tool === 'university' ||
    tool === 'stadium' ||
    tool === 'courthouse' ||
    tool === 'animal_shelter' ||
    tool === 'outdoor_pool'
  ) {
    const fw = tool === 'stadium' ? 4 : tool === 'cemetery' || tool === 'university' || tool === 'outdoor_pool' ? 3 : 2;
    const fh = tool === 'stadium' ? 3 : tool === 'animal_shelter' ? 1 : 2;
    const cells: GridPoint[] = [];
    for (let dy = 0; dy < fh; dy++) {
      for (let dx = 0; dx < fw; dx++) {
        const ct = getTile(world, tx + dx, ty + dy);
        if (!ct || ct.type === 'river') return { acted: false };
        cells.push({ x: tx + dx, y: ty + dy });
      }
    }
    for (const c of cells) {
      const ct = world.tiles[tileIndex(c.x, c.y)];
      if (ct.buildingId) removeBuildingAtTile(world, c.x, c.y);
      ct.type = tool;
    }
    const bId = `b-${world.nextId++}`;
    const bName = nameForTile(tool, rng, world.nextId);
    const b: Building = {
      id: bId,
      type: tool,
      district: tile.district,
      name: bName,
      x: tx,
      y: ty,
      w: fw,
      h: fh,
      cells,
      courtyardCells: [],
      shape: 'rect',
      roofStyle:
        tool === 'cemetery'
          ? 'cemetery_chapel'
          : tool === 'stadium'
            ? 'stadium_bowl'
            : tool === 'university'
              ? 'university_dome'
              : tool === 'outdoor_pool'
                ? 'pool_deck'
                : 'farm_barn',
      roofColor:
        tool === 'cemetery'
          ? '#4b5e4c'
          : tool === 'stadium'
            ? '#e2e8f0'
            : tool === 'university'
              ? '#92400e'
              : tool === 'outdoor_pool'
                ? '#0284c7'
                : '#64748b',
      facadeColor: '#d6d3d1',
      height: tool === 'stadium' || tool === 'university' ? 2.8 : tool === 'courthouse' ? 2.4 : 1.4,
      tier: 'standard',
      landValue: tool === 'stadium' || tool === 'university' ? 76 : 58,
      rent: 0,
      condition: 98,
      powered: true,
      sewageConnected: true,
      fire: 0,
      ownerCitizenId: null,
      stock: 100,
      parkingCapacity: 0,
      parkedCount: 0,
      constructionProgress: 0.08,
      occupantIds: [],
    };
    for (const c of cells) {
      const ct = world.tiles[tileIndex(c.x, c.y)];
      ct.buildingId = bId;
      ct.name = bName;
    }
    world.buildings.push(b);
    world.terrainDirty = true;
    pushSound(world, 'build');
    return { acted: true };
  }
  if (tool === 'park' || tool === 'forest' || tool === 'power') {
    if (tile.type === 'river') return { acted: false };
    if (tile.buildingId) removeBuildingAtTile(world, tx, ty);
    const newType: TileType = tool === 'power' ? 'wind_turbine' : tool;
    tile.type = newType;
    tile.name = nameForTile(newType, rng, world.nextId++);
    recalcRoadIntersections(world);
    recalculatePowerGrid(world);
    world.terrainDirty = true;
    pushSound(world, 'build');
    return { acted: true };
  }

  // Large multi-tile footprints for realistic scale (Nuclear Plant 4x4, Sewage Plant 3x2, Car Dealership 2x2, Substation 2x1)
  if (tool === 'nuclear_plant' || tool === 'sewage_plant' || tool === 'car_dealership' || tool === 'substation') {
    const fw = tool === 'nuclear_plant' ? 4 : tool === 'sewage_plant' ? 3 : 2;
    const fh = tool === 'nuclear_plant' ? 4 : tool === 'substation' ? 1 : 2;
    const cells: GridPoint[] = [];
    for (let dy = 0; dy < fh; dy++) {
      for (let dx = 0; dx < fw; dx++) {
        const ct = getTile(world, tx + dx, ty + dy);
        if (!ct || ct.type === 'river') return { acted: false };
        cells.push({ x: tx + dx, y: ty + dy });
      }
    }
    for (const c of cells) {
      const ct = world.tiles[tileIndex(c.x, c.y)];
      if (ct.buildingId) removeBuildingAtTile(world, c.x, c.y);
      ct.type = tool as BuildingTileType;
      ct.hasPowerLine = true;
      ct.powerLineType = isRuralDistrict(ct.district) ? 'overhead' : 'underground';
      ct.hasSewagePipe = true;
      if (tool === 'substation') {
        ct.isSubstation = true;
        world.substationTiles.push({ x: c.x, y: c.y });
      }
    }
    const bId = `b-${world.nextId++}`;
    const bName = nameForTile(tool as TileType, rng, world.nextId);
    const b: Building = {
      id: bId,
      type: tool as BuildingTileType,
      district: tile.district,
      name: bName,
      x: tx,
      y: ty,
      w: fw,
      h: fh,
      cells,
      courtyardCells: [],
      shape: 'rect',
      roofStyle:
        tool === 'nuclear_plant'
          ? 'nuclear_dome'
          : tool === 'sewage_plant'
            ? 'sewage_basins'
            : tool === 'car_dealership'
              ? 'car_showroom'
              : 'substation_yard',
      roofColor:
        tool === 'nuclear_plant'
          ? '#94a3b8'
          : tool === 'sewage_plant'
            ? '#0f766e'
            : tool === 'car_dealership'
              ? '#1e40af'
              : '#64748b',
      facadeColor: tool === 'car_dealership' ? '#cbd5e1' : '#9aa4b2',
      height: tool === 'nuclear_plant' ? 5.2 : tool === 'car_dealership' ? 1.9 : tool === 'sewage_plant' ? 1.45 : 1.35,
      tier: 'standard',
      landValue: tool === 'car_dealership' ? 68 : 44,
      rent: tool === 'car_dealership' ? 1200 : 0,
      condition: 98,
      powered: true,
      sewageConnected: true,
      fire: 0,
      ownerCitizenId: null,
      stock: 100,
      parkingCapacity: tool === 'car_dealership' ? 12 : 0,
      parkedCount: 0,
      constructionProgress: 1,
      occupantIds: [],
    };
    for (const c of cells) {
      const ct = world.tiles[tileIndex(c.x, c.y)];
      ct.buildingId = bId;
      ct.name = bName;
    }
    world.buildings.push(b);
    recalcRoadIntersections(world);
    recalculatePowerGrid(world);
    world.terrainDirty = true;
    pushSound(world, 'build');
    return { acted: true };
  }

  // All building placement tools -> auto-merge when placed adjacent to same type!
  const buildingTools = new Set<ToolMode>([
    'residential',
    'office',
    'cafe',
    'shop',
    'hospital',
    'doctor',
    'pharmacy',
    'rehab',
    'police_station',
    'prison',
    'school',
    'kindergarten',
    'market',
    'casino',
    'gym',
    'parking_garage',
    'subway_station',
    'solar_park',
    'coal_plant',
    'power_plant',
    'pump_station',
  ]);
  if (buildingTools.has(tool)) {
    if (tile.type === 'river') return { acted: false };
    if (tool === 'subway_station' && (tile.district === 'umland_west' || tile.district === 'umland_ost')) {
      pushEvent(world, 'U-Bahn-Stationen können nur im Stadtgebiet gebaut werden (Umland nutzt Busse).', 'warning', tx, ty);
      return { acted: false };
    }
    mergeOrCreateBuildingAt(world, tool as BuildingTileType, tx, ty, true);
    recalcRoadIntersections(world);
    recalculatePowerGrid(world);
    world.terrainDirty = true;
    return { acted: true };
  }

  return { acted: false };
}

export function computeCityStats(world: WorldState): CityStats {
  const pop = world.citizens.length;
  let happySum = 0;
  let sickCitizens = 0;
  let homelessCitizens = 0;
  let addictedCitizens = 0;
  let prisonersCount = 0;
  let touristsCount = 0;
  let activeRumors = 0;

  for (const c of world.citizens) {
    happySum += c.happiness;
    if (c.illness !== 'none') sickCitizens++;
    if (c.homeless) homelessCitizens++;
    if (c.addiction >= 35) addictedCitizens++;
    if (c.prisonTimer > 0) prisonersCount++;
    if (c.role === 'tourist') touristsCount++;
    if (c.rumor) activeRumors++;
  }

  let rentSum = 0, lvSum = 0, bCount = 0, hospitalCount = 0, policeCount = 0, subwayStations = 0, sewagePlantCount = 0, carDealershipCount = 0, cemeteryCount = 0, farmFoodSources = 0;
  for (const b of world.buildings) {
    if (b.type === 'hospital') hospitalCount++;
    if (b.type === 'police_station') policeCount++;
    if (b.type === 'subway_station') subwayStations++;
    if (b.type === 'sewage_plant') sewagePlantCount++;
    if (b.type === 'car_dealership') carDealershipCount++;
    if (b.type === 'cemetery') cemeteryCount++;
    if (b.type === 'farm' || b.type === 'animal_farm') farmFoodSources += 24;
    if (b.type === 'residential' || b.type === 'office' || b.type === 'cafe' || b.type === 'shop' || b.type === 'hotel' || b.type === 'market') {
      rentSum += b.rent;
      lvSum += b.landValue;
      bCount++;
    }
  }

  let noiseSum = 0, noiseCount = 0, taxBase = 0;
  for (const t of world.tiles) {
    if (t.buildingId) {
      noiseSum += t.noise;
      noiseCount++;
      taxBase += t.rent;
    }
  }
  const dailyTaxIncome = Math.round(taxBase * (world.settings.taxRate / 100) * 0.0012 * 12);
  const emergencyUpkeep = Math.round((world.settings.emergencyBudget / 100) * 135 * 12);
  const activeIncidents = world.incidents.filter((i) => !i.resolved);

  return {
    day: world.day,
    weekdayLabel: getWeekdayLabel(world.day),
    isWeekend: isWeekendDay(world.day),
    season: world.season,
    seasonLabel: SEASON_LABELS_DE[world.season],
    timeOfDay: world.timeOfDay,
    timeLabel: formatClock(world.timeOfDay),
    phaseLabel: getDayPhaseLabel(world.timeOfDay),
    population: pop,
    sickCitizens,
    homelessCitizens,
    addictedCitizens,
    prisonersCount,
    touristsCount,
    avgHappiness: pop > 0 ? Math.round(happySum / pop) : 0,
    avgRent: bCount > 0 ? Math.round(rentSum / bCount) : 0,
    avgLandValue: bCount > 0 ? Math.round(lvSum / bCount) : 0,
    avgNoise: noiseCount > 0 ? Math.round(noiseSum / noiseCount) : 0,
    powerDemandMW: world.powerDemandMW,
    powerCapacityMW: world.powerCapacityMW,
    powerUsagePct: world.powerUsagePct,
    blackoutTiles: world.blackoutTiles,
    substationCount: world.substationTiles.length,
    sewageDemand: world.sewageDemand,
    sewageCapacity: world.sewageCapacity,
    sewageUsagePct: world.sewageUsagePct,
    unservicedSewageTiles: world.unservicedSewageTiles,
    sewagePlantCount,
    carDealershipCount,
    cemeteryCount,
    gravesCount: world.graves.length,
    foodSupplyPct: Math.min(100, Math.round(((farmFoodSources + world.tiles.filter((t) => t.type === 'crop_field').length * 0.4) / Math.max(40, pop * 0.7)) * 100)),
    avgGarbage: Math.round(
      world.buildings.reduce((sum, b) => sum + (world.tiles[tileIndex(b.x, b.y)].garbageLevel ?? 0), 0) /
        Math.max(1, world.buildings.length)
    ),
    activeStrike: world.activeStrike,
    researchPoints: world.research.points,
    dogsCount: world.citizens.filter((c) => c.hasDog).length,
    weddingsCount: world.weddingsCount,
    activeVehicles: world.vehicles.length,
    drivingVehicles: world.vehicles.filter((v) => v.state !== 'parked').length,
    activeIncidents: activeIncidents.length,
    unreportedFires: activeIncidents.filter((i) => i.type === 'fire' && !i.reported).length,
    activeRumors,
    treasury: world.treasury,
    dailyTaxIncome,
    emergencyUpkeep,
    buildingCount: world.buildings.length,
    hospitalCount,
    policeCount,
    subwayStations,
    riverCount: world.riverCount,
    mayor: world.politics.mayor,
    nextElectionDay: world.politics.nextElectionDay,
    voteProjection: world.politics.voteProjection,
    monopolyOwnerName: world.monopolyOwnerName,
    birthsCount: world.birthsCount,
    deathsCount: world.deathsCount,
    arrestsCount: world.arrestsCount,
    evacuationActive: world.evacuationTimer > 0,
    activeCityEvent: world.activeCityEvent,
  };
}

const MOOD_LABEL_DE: Record<CitizenMood, string> = {
  happy: 'Glücklich',
  neutral: 'Ausgeglichen',
  stressed: 'Gestresst',
  angry: 'Wütend',
  curious: 'Neugierig',
};

const VEHICLE_KIND_DE: Record<VehicleKind, string> = {
  sedan: 'Limousine (3D)',
  compact: 'Kleinwagen (3D)',
  motorcycle: 'Motorrad (3D)',
  van: 'Lieferwagen (3D)',
  truck: 'Schwerlast-LKW (3D)',
  bus: 'Linienbus (3D)',
  taxi: 'Stadttaxi (3D)',
  bicycle: 'Fahrrad',
  police_car: 'Polizei-Streifenwagen',
  fire_truck: 'Feuerwehr-Löschzug',
  utility_truck: 'Stadtwerke-Fahrzeug',
  ambulance: 'Rettungswagen (RTW)',
  hearse: 'Leichenwagen (Bestattung)',
  garbage_truck: 'Müllwagen (Stadtreinigung)',
  snowplow: 'Winterdienst-Schneepflug',
};

const POL_DE: Record<PoliticalOrientation, string> = {
  left: 'Links-Grün',
  center: 'Mitte',
  right: 'Konservativ-Wirtschaft',
};

const BODY_DE = {
  athletic: 'Sportlich / Fit',
  average: 'Durchschnittlich',
  heavy: 'Trainingsbedarf (Gym)',
};

export function getInspectorSnapshot(
  world: WorldState,
  target: SelectionTarget | null
): InspectorSnapshot | null {
  if (!target) return null;

  if (target.kind === 'citizen') {
    const c = world.citizens.find((x) => x.id === target.id);
    if (!c) return null;
    const peopleLinks: InspectorPersonLink[] = [];
    if (c.partnerId) {
      const p = world.citizens.find((x) => x.id === c.partnerId);
      if (p) peopleLinks.push({ id: p.id, name: p.name, relation: `Partner (${c.relationshipDays} T.)` });
    }
    for (const cid of c.childIds.slice(0, 2)) {
      const ch = world.citizens.find((x) => x.id === cid);
      if (ch) peopleLinks.push({ id: ch.id, name: ch.name, relation: 'Kind' });
    }
    for (const fid of c.friendIds.slice(0, 2)) {
      const fr = world.citizens.find((x) => x.id === fid);
      if (fr) peopleLinks.push({ id: fr.id, name: fr.name, relation: 'Freund/in' });
    }

    const healthStatus =
      c.illness !== 'none'
        ? {
            label: `${ILLNESS_META[c.illness].label} (${Math.round(c.illnessSeverity)}%)${c.medicatedTimer > 0 ? ' · Medikation aktiv' : ''}`,
            color: c.illness === 'cancer' ? '#ef4444' : '#84cc16',
          }
        : c.crisisTimer > 4
          ? { label: 'Akute Lebenskrise (Suizidgefahr)', color: '#ef4444' }
          : c.addiction >= 35
            ? { label: `Suchtgefährdet (${Math.round(c.addiction)}%)`, color: '#f59e0b' }
            : { label: 'Gesund', color: '#4ade80' };

    const citizenBadges: InspectorSnapshot['citizenBadges'] = [];
    if (c.homeless) citizenBadges.push({ label: 'Obdachlos', tone: 'danger' });
    if (c.prisonTimer > 0) citizenBadges.push({ label: 'In Haft (JVA)', tone: 'danger' });
    if (c.inRehabTimer > 0) citizenBadges.push({ label: 'Entzugsklinik', tone: 'warn' });
    if (c.pregnantTimer > 0) citizenBadges.push({ label: 'Schwanger', tone: 'good' });
    if (c.bulliedTimer > 0) citizenBadges.push({ label: 'Mobbingopfer', tone: 'danger' });
    if (c.role === 'dealer') citizenBadges.push({ label: 'Untergrund-Dealer', tone: 'danger' });
    if (c.role === 'thief') citizenBadges.push({ label: 'Polizeibekannt', tone: 'danger' });
    if (c.role === 'tourist') citizenBadges.push({ label: 'Urlaubsgast', tone: 'good' });
    if (c.ownedBusinessIds.length > 0) {
      citizenBadges.push({
        label: c.ownedBusinessIds.length >= 3 ? `Monopol (${c.ownedBusinessIds.length} Betriebe)` : `${c.ownedBusinessIds.length} Geschäft(e)`,
        tone: 'good',
      });
    }

    const fluActive = world.activeCityEvent?.type === 'flu_outbreak' || world.citizens.filter((x) => x.illness !== 'none').length >= 16;
    const isWet = world.weather === 'rain' || world.weather === 'storm' || world.weather === 'snow';
    const schedule = c.schedule.map((slot) => {
      let dynamicNote: string | undefined;
      if (slot.kind === 'leisure_park' && isWet) {
        dynamicNote = 'Wetter: Zuhause/Café statt Park';
      } else if (fluActive && (slot.kind === 'leisure_cafe' || slot.kind === 'leisure_park' || slot.kind === 'errand')) {
        dynamicNote = c.traits.caution >= 48 ? 'Grippewelle: Meidet Kontakte' : 'Grippewelle: Egal, geht raus';
      } else if (world.settings.laws?.nightCurfew && slot.startHour >= 21) {
        dynamicNote = 'Gesetz: Ausgangssperre aktiv';
      }
      return {
        range: `${Math.floor(slot.startHour).toString().padStart(2, '0')}–${Math.floor(slot.endHour).toString().padStart(2, '0')}`,
        label: slot.label,
        active: world.timeOfDay >= slot.startHour && world.timeOfDay < slot.endHour,
        dynamicNote,
      };
    });

    return {
      kind: 'citizen',
      id: c.id,
      title: c.name,
      subtitle: `${c.job} · ${c.age} J. · ${POL_DE[c.political]}`,
      thoughtIcon: c.thoughtIcon,
      thought: c.thought,
      followable: true,
      traits: c.traits.labels,
      healthStatus,
      citizenBadges,
      bars: [
        { label: 'Zufriedenheit', value: Math.round(c.happiness), color: c.happiness > 60 ? '#4ade80' : c.happiness > 30 ? '#f59e0b' : '#ef4444' },
        { label: 'Fitness', value: Math.round(c.fitness), color: '#38bdf8' },
        { label: 'Energie', value: Math.round(c.energy), color: '#a78bfa' },
      ],
      schedule,
      peopleLinks,
      rows: [
        { label: 'Vermögen', value: `${Math.round(c.money).toLocaleString('de-DE')} €`, accent: c.homeless ? '#ef4444' : '#e0a230' },
        { label: 'Monatsgehalt', value: c.monthlySalary > 0 ? `${c.monthlySalary.toLocaleString('de-DE')} €/Monat` : 'Kein Einkommen' },
        { label: 'Stimmung', value: MOOD_LABEL_DE[c.mood] },
        { label: 'Statur', value: BODY_DE[c.bodyMass] },
        { label: 'Aktivität', value: c.insideBuilding ? `${c.activityLabel} (Im Gebäude)` : c.activityLabel },
      ],
    };
  }

  if (target.kind === 'vehicle') {
    const v = world.vehicles.find((x) => x.id === target.id);
    if (!v) return null;
    const driver = v.driverCitizenId ? world.citizens.find((c) => c.id === v.driverCitizenId) : null;
    const busLine = v.busLineId ? world.busLines.find((bl) => bl.id === v.busLineId) : null;
    const peopleLinks: InspectorPersonLink[] = [];
    if (driver) {
      peopleLinks.push({ id: driver.id, name: driver.name, relation: `Fahrer/in (${driver.job})` });
    }
    const rows: InspectorSnapshot['rows'] = [
      { label: 'Tempo', value: `${Math.round(v.speed * 0.72)} km/h` },
      { label: 'Status', value: v.state === 'parked' ? 'Geparkt' : v.state === 'working' ? 'Im Einsatz' : v.state === 'crashed' ? 'Unfall' : 'In Fahrt' },
      { label: 'Ziel', value: v.destinationLabel },
    ];
    if (busLine) {
      rows.unshift({ label: 'Buslinie', value: `${busLine.name} (${busLine.stopTiles.length} Haltestellen)`, accent: busLine.color });
    }
    return {
      kind: 'vehicle',
      id: v.id,
      title: VEHICLE_KIND_DE[v.kind] ?? v.kind,
      subtitle: v.sirenOn ? 'Sondereinsatz mit Blaulicht' : busLine ? busLine.name : v.destinationLabel,
      followable: true,
      peopleLinks: peopleLinks.length > 0 ? peopleLinks : undefined,
      rows,
    };
  }

  const [txStr, tyStr] = target.id.split(',');
  const tile = getTile(world, Number(txStr), Number(tyStr));
  if (!tile) return null;
  const b = tile.buildingId ? world.buildings.find((x) => x.id === tile.buildingId) : null;
  const owner = b?.ownerCitizenId ? world.citizens.find((c) => c.id === b.ownerCitizenId) : null;

  const rows: InspectorSnapshot['rows'] = [
    { label: 'Stadtteil', value: DISTRICT_LABELS[tile.district] },
    { label: 'Zustand', value: `${Math.round(tile.condition)}%` },
    { label: 'Lärmpegel', value: `${tile.noise} dB` },
    {
      label: 'Stromnetz',
      value: tile.powered
        ? tile.powerLineType === 'overhead'
          ? 'Versorgt (Freileitung)'
          : 'Versorgt (Erdkabel)'
        : 'Stromausfall',
      accent: tile.powered ? '#4ade80' : '#ef4444',
    },
    {
      label: 'Abwasser',
      value: tile.sewageOverflow > 0.1
        ? 'Überlastet / Rückstau'
        : tile.sewageConnected
          ? 'Angeschlossen'
          : 'Kein Kanalanschluss',
      accent: tile.sewageOverflow > 0.1 ? '#f59e0b' : tile.sewageConnected ? '#14b8a6' : '#ef4444',
    },
  ];
  const peopleLinks: InspectorPersonLink[] = [];
  if (b) {
    const insideCitizens = world.citizens.filter(
      (c) =>
        c.insideBuilding &&
        (c.currentBuildingId === b.id ||
          (Math.floor(c.x / TILE_SIZE) >= b.x &&
            Math.floor(c.x / TILE_SIZE) < b.x + b.w &&
            Math.floor(c.y / TILE_SIZE) >= b.y &&
            Math.floor(c.y / TILE_SIZE) < b.y + b.h))
    );
    rows.unshift({
      label: 'Personen im Gebäude',
      value: `${insideCitizens.length} anwesend (Dach transparent)`,
      accent: insideCitizens.length > 0 ? '#38bdf8' : undefined,
    });
    for (const ic of insideCitizens.slice(0, 8)) {
      peopleLinks.push({ id: ic.id, name: ic.name, relation: ic.shortActivity });
    }
    rows.unshift({ label: 'Parzellen', value: b.cells.length > 1 ? `${b.cells.length} (Komplex)` : '1 Parzelle' });
    if (b.rent > 0) rows.push({ label: 'Miete', value: `${b.rent.toLocaleString('de-DE')} €` });
    if (owner) rows.push({ label: 'Eigentümer', value: owner.name, accent: '#e0a230' });
    if (b.type === 'shop' || b.type === 'cafe' || b.type === 'market') {
      rows.push({ label: 'Warenbestand', value: `${Math.round(b.stock)}%` });
    }
    if (b.type === 'car_dealership') {
      rows.push({ label: 'Autohaus', value: 'Neuwagen & Gebrauchtwagen (2.600 €)', accent: '#38bdf8' });
    }
    if (b.type === 'substation') {
      rows.push({ label: 'Umspannwerk', value: 'Transformiert Freileitung ↔ Erdkabel', accent: '#facc15' });
    }
    if (b.type === 'sewage_plant') {
      rows.push({ label: 'Klärwerk', value: `Auslastung ${world.sewageUsagePct}%`, accent: '#14b8a6' });
    }
    if (b.parkingCapacity > 0) {
      rows.push({ label: 'Parkplätze', value: `${b.parkedCount} / ${b.parkingCapacity} belegt` });
    }
    if (b.type === 'nuclear_plant') {
      rows.push({ label: 'Reaktor-Risiko', value: '1% Kernschmelze / Tag (24-Kachel-Sperrzone)', accent: '#f59e0b' });
    }
  }
  if (tile.radiation > 0) {
    rows.push({ label: 'Strahlung', value: `${Math.round(tile.radiation)} mSv (Sperrzone!)`, accent: '#a3e635' });
  }
  if (tile.constructionTimer > 0) {
    rows.push({ label: 'Baustelle', value: `Aktiv (${Math.ceil(tile.constructionTimer)}s)`, accent: '#f59e0b' });
  }
  if (tile.hasBikeLane) rows.push({ label: 'Infrastruktur', value: 'Radweg aktiv', accent: '#38bdf8' });
  if (tile.hasCrosswalk) rows.push({ label: 'Übergang', value: 'Zebrastreifen' });

  return {
    kind: 'tile',
    id: target.id,
    title: b ? b.name : tile.name,
    subtitle: b && b.shape === 'merged' ? 'Zusammengebauter Gebäudekomplex' : DISTRICT_LABELS[tile.district],
    peopleLinks: peopleLinks.length > 0 ? peopleLinks : undefined,
    rows,
  };
}
