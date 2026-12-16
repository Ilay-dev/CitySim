import {
  AirplaneEntity,
  BodyMass,
  Building,
  BuildingShape,
  BuildingTileType,
  BusLine,
  Chronotype,
  Citizen,
  CitizenAppearance,
  CitizenArchetype,
  CitizenRole,
  CitizenTraits,
  DistrictId,
  DistrictMeta,
  GRID_H,
  GRID_W,
  GraveRecord,
  GridPoint,
  HelicopterEntity,
  MayorProfile,
  PoliticalOrientation,
  RoofStyle,
  ScheduleSlot,
  SubwayLine,
  TILE_SIZE,
  Tile,
  TileType,
  Vehicle,
  VehicleKind,
  WorldState,
} from './types';
import {
  findNearestRoad,
  findNearestWalkable,
  findRoadPath,
  inBounds,
  isDrivableTile,
  tileIndex,
} from './pathfinding';
import { generateNewspaperEdition } from './newspaper';

export function createRng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const DISTRICT_LABELS: Record<DistrictId, string> = {
  altstadt: 'Altstadt & Marienplatz',
  geschaeftsviertel: 'Geschäftsviertel',
  wohnsiedlung_nord: 'Schwabing',
  wohnsiedlung_sued: 'Sendling',
  werksviertel: 'Werksviertel',
  stadtpark: 'Englischer Garten',
  isarauen: 'Isarauen',
  stadtwald: 'Stadtwald',
  umland_west: 'Westliches Umland',
  umland_ost: 'Östliches Umland',
  flughafen_areal: 'Flughafen-Areal',
};

const FIRST_NAMES = [
  'Lukas', 'Mia', 'Jonas', 'Hannah', 'Felix', 'Emma', 'Paul', 'Lina', 'Leon', 'Clara',
  'Noah', 'Sophie', 'Elias', 'Marie', 'Ben', 'Lea', 'Moritz', 'Anna', 'Julian', 'Nora',
  'Tim', 'Laura', 'David', 'Maja', 'Max', 'Frieda', 'Jakob', 'Greta', 'Nico', 'Amelie',
  'Oskar', 'Klara', 'Anton', 'Ella', 'Theo', 'Helena', 'Milan', 'Ida', 'Philipp', 'Zoe',
  'Konstantin', 'Johanna', 'Fabian', 'Theresa', 'Lenz', 'Viktoria', 'Xaver', 'Magdalena',
  'Korbinian', 'Franziska', 'Sebastian', 'Katharina', 'Matthias', 'Veronika', 'Florian', 'Miriam',
];

const LAST_NAMES = [
  'Weber', 'Müller', 'Schmidt', 'Fischer', 'Meyer', 'Wagner', 'Becker', 'Hoffmann',
  'Schäfer', 'Koch', 'Bauer', 'Richter', 'Klein', 'Wolf', 'Neumann', 'Schwarz',
  'Krüger', 'Zimmermann', 'Braun', 'Hofmann', 'Hartmann', 'Lange', 'Schmitt', 'Werner',
  'Schmitz', 'Krause', 'Meier', 'Lehmann', 'Schmid', 'Schulze', 'Maier', 'Köhler',
  'Huber', 'Gruber', 'Berger', 'Brenner', 'Steiner', 'Winkler', 'Brunner', 'Hofer',
];

const RES_ALTSTADT_NAMES = [
  'Residenz-Karree', 'Bürgerhof', 'Marien-Palais', 'Altstadt-Quartier',
  'Patrizierhaus', 'Kaufmannshof', 'Spitalgasse Hof', 'Goldener Hirsch Hof',
  'Sendlinger Karree', 'Tal-Hof', 'Maxvorstadt-Karree', 'Glockenbach-Hof',
];

const RES_SUBURB_NAMES = [
  'Lindenhaus', 'Gartenhaus', 'Ahornweg', 'Birkenzeile', 'Sonnenhang',
  'Fliederhaus', 'Kastanienhof', 'Wiesengrund', 'Eichenhaus', 'Gartenzeile',
  'Isarblick', 'Schwabinger Hof', 'Waldrandhaus', 'Bogenhausen Villa', 'Gartenpalais',
];

const OFFICE_NAMES = [
  'Kontorhaus West', 'Atrium-Zentrale', 'Stadtkontor', 'Handelsforum',
  'Bürokomplex Nord', 'Merkur-Haus', 'Werkforum', 'Zentralkontor', 'Maximilian-Tower',
  'Isar-Business-Center', 'Technopark-Haus', 'Bavaria-Quartier',
];

const CAFE_NAMES = [
  'Café Morgenrot', 'Kaffeerösterei Altstadt', 'Bistro am Platz', 'Konditorei Mild',
  'Marktcafé', 'Espressoladen', 'Bäckerei Korn', 'Weinstube & Café', 'Isar-Café',
  'Kaffeehaus Luitpold', 'Café Glockenspiel', 'Rösterei Nord',
];

const SHOP_NAMES = [
  'Feinkostladen Dallmayr', 'Modehaus Stadtkern', 'Buchhandlung Lesezeichen', 'Elektronikmarkt Mitte',
  'Biomarkt Grün', 'Sporthaus Alpin', 'Kaufhaus Maximilian', 'Boutique Marienpassage',
  'Schuhhaus Lederer', 'Haushaltswaren Krenn', 'Delikatessen Hof',
];

const FACTORY_NAMES = [
  'Maschinenwerk Ost', 'Metallbau & Logistik', 'Turbinenhalle Nord',
  'Gießerei Süd', 'Werkhalle B', 'Elektrowerk', 'Montagewerk', 'Spedition Ost',
];

const FARM_NAMES = [
  'Gutshof Lindenau', 'Bio-Bauernhof Moosfeld', 'Sonnenhof West', 'Milchhof Isarwinkel',
  'Obsthof Wiesengrund', 'Kornhof Eichenau', 'Landgut Erlenbach',
];

const HOSPITAL_NAMES = ['Städtisches Klinikum', 'Universitätsklinik Isar', 'Marien-Krankenhaus'];
const DOCTOR_NAMES = ['Arztpraxis Dr. Lindner', 'Hausarztzentrum Mitte', 'Gemeinschaftspraxis Isar', 'Facharztpraxis Nord'];
const PHARMACY_NAMES = ['Marien-Apotheke', 'Löwen-Apotheke', 'Linden-Apotheke', 'Stadt-Apotheke'];
const REHAB_NAMES = ['Fachklinik Neuanfang', 'Entzugsklinik Waldfrieden'];
const POLICE_NAMES = ['Polizeipräsidium Mitte', 'Polizeiinspektion Nord', 'Polizeiwache Süd'];
const PRISON_NAMES = ['Justizvollzugsanstalt Stadelheim', 'JVA Stadtrand'];
const SCHOOL_NAMES = ['Maximilians-Gymnasium', 'Technische Universität', 'Luitpold-Schulcampus', 'Kunstakademie'];
const KINDERGARTEN_NAMES = ['Kita Sonnenschein', 'Kindergarten Zwergenhaus', 'Waldkita Isarwiese'];
const MARKET_NAMES = ['Viktualien-Markthalle', 'Schrannenhalle', 'Großmarkthalle', 'Quartiers-Markthalle'];
const HOTEL_NAMES = ['Grand Hotel Bayerischer Hof', 'Palais-Hotel Isar', 'Hotel Königshof', 'Residenz-Hotel', 'Parkhotel'];
const CULTURE_NAMES = ['Staatsoper & Konzertsaal', 'Philharmonie am Fluss', 'Residenztheater'];
const CASINO_NAMES = ['Grand Casino Royale', 'Spielbank Residenz'];
const GYM_NAMES = ['FitWerk Studio', 'Athletik-Club Isar', 'Kraftfabrik Gym'];
const PARKING_NAMES = ['Parkhaus Altstadt', 'Tiefgarage Geschäftsviertel', 'Parkhaus Nordring'];
const PARK_NAMES = ['Englischer Garten', 'Lindenplatz', 'Hofgarten', 'Bürgerwiese', 'Brunnenpark', 'Isarpromenade'];

const TERRACOTTA_ROOFS = ['#b85239', '#c45d42', '#a64732', '#bc5f40', '#9f432f', '#c96846'];
const SLATE_ROOFS = ['#464d5c', '#3c4350', '#515868', '#424956'];
const MODERN_ROOFS = ['#576170', '#4d5866', '#626c7a', '#485260'];
const FACADE_PLASTER = ['#d8d0c3', '#cfc6b6', '#dfd8cc', '#c7bfb0', '#d4c8b8', '#e0d3be'];
const FACADE_OFFICE = ['#b8c1cc', '#aeb8c4', '#c2c9d1', '#9aa6b5'];

const SHIRT_PALETTE = [
  '#c96a4b', '#4d7ea8', '#5e915c', '#c29038', '#8d6191',
  '#488e96', '#b85460', '#6e7db5', '#ad8150', '#5c7e70',
  '#394960', '#8f5947', '#4e6f58', '#a36f3c',
];
const PANTS_PALETTE = ['#2b3440', '#3a424d', '#4b433b', '#27313d', '#49525e', '#3c352f'];
const SKIN_PALETTE = ['#f3d4b8', '#e8c19e', '#d9aa82', '#f7dec8', '#c6936c', '#9e6e4d'];
const HAIR_PALETTE = ['#2a221d', '#4d3625', '#7d5634', '#c29a58', '#8f442c', '#9ca3af', '#1e1b18'];
const UMBRELLA_PALETTE = ['#b84444', '#386f7d', '#c78f36', '#466e50', '#61527d', '#bd6544'];
const CAR_PALETTE = [
  '#c9ced6', '#4c5766', '#2b323d', '#8c3d38', '#3c5e82',
  '#4f6b56', '#a88446', '#7b6b5d', '#607385', '#99a3b0', '#5e4b56',
];

export const MAYOR_CANDIDATES: Record<PoliticalOrientation, { name: string; party: string; agenda: string }[]> = {
  left: [
    { name: 'Clara Grünwald', party: 'Bündnis Zukunft', agenda: 'Ökostrom, Radwege & bezahlbare Mieten' },
    { name: 'Jonas Bergmann', party: 'Sozial-Ökologische Liste', agenda: 'Kliniken, ÖPNV & Klimaschutz' },
  ],
  center: [
    { name: 'Dr. Markus Lindner', party: 'Bürgerliche Mitte', agenda: 'Ausgewogener Haushalt, U-Bahn & Sicherheit' },
    { name: 'Sabine Hofer', party: 'Stadtpakt Mitte', agenda: 'Solide Wirtschaft, Schulen & Energiewende' },
  ],
  right: [
    { name: 'Konrad von Berg', party: 'Wirtschafts-Union', agenda: 'Niedrige Steuern, freie Fahrt & Kernkraft/Polizei' },
    { name: 'Viktoria Stahl', party: 'Freie Leistungs-Partei', agenda: 'Unternehmensfreiheit, Parkhäuser & Ordnung' },
  ],
};

function pick<T>(rng: () => number, arr: readonly T[]): T {
  return arr[Math.floor(rng() * arr.length)];
}

function hash2D(ix: number, iy: number, seed: number): number {
  let n = Math.imul(ix, 374761393) + Math.imul(iy, 668265263) + Math.imul(seed, 1442695041);
  n = (n ^ (n >>> 13)) | 0;
  n = Math.imul(n, 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

function smoothNoise2D(x: number, y: number, seed: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);
  const a = hash2D(ix, iy, seed);
  const b = hash2D(ix + 1, iy, seed);
  const c = hash2D(ix, iy + 1, seed);
  const d = hash2D(ix + 1, iy + 1, seed);
  return a * (1 - ux) * (1 - uy) + b * ux * (1 - uy) + c * (1 - ux) * uy + d * ux * uy;
}

function makeEmptyTile(x: number, y: number, variant: number, district: DistrictId): Tile {
  return {
    x,
    y,
    type: 'grass',
    district,
    buildingId: null,
    isCourtyard: false,
    variant,
    name: 'Grünfläche',
    landValue: 48,
    rent: 0,
    condition: 96,
    tier: 'standard',
    powered: true,
    powerLineCut: false,
    hasPowerLine: false,
    powerLineType: 'none',
    powerLoad: 0.4,
    powerDistance: -1,
    isSubstation: false,
    hasSewagePipe: false,
    sewageConnected: true,
    sewageLoad: 0.35,
    sewageOverflow: 0,
    waterFlood: 0,
    fire: 0,
    trafficDensity: 0,
    noise: 10,
    isRoundabout: false,
    hasSignal: false,
    signalState: (x + y) % 2 === 0 ? 'ns' : 'ew',
    signalTimer: (x * 7 + y * 13) % 8,
    hasCrosswalk: false,
    hasBikeLane: false,
    constructionTimer: 0,
    radiation: 0,
    hasParkedCar: false,
    parkedCarColor: CAR_PALETTE[(x * 5 + y * 3) % CAR_PALETTE.length],
    occupants: 0,
  };
}

/**
 * Generates an expansive 148x108 organic European metropolis surrounded by rural countryside
 * (farms, country lanes, rare rural buses), an outer Airport, urban U-Bahn lines, bike lanes,
 * crosswalks, police/prison, doctor/pharmacy/rehab, casino, gym, kindergarten, parking garages,
 * and a mixed energy grid (Wind, Solar, Coal, Nuclear, Power Plant).
 */
export function generateCity(seedInput?: number): WorldState {
  const seed = seedInput ?? Math.floor(Math.random() * 900000) + 100000;
  const rng = createRng(seed);
  const riverCount: 1 | 2 = rng() < 0.58 ? 2 : 1;

  // Randomized urban center leaving generous rural countryside & outer airport zone
  const cx = Math.floor(GRID_W * (0.44 + rng() * 0.12));
  const cy = Math.floor(GRID_H * (0.45 + rng() * 0.1));

  const sectorRot = rng() * Math.PI * 2;
  const parkAngle = sectorRot;
  const businessAngle = sectorRot + Math.PI * (0.55 + rng() * 0.25);
  const industryAngle = sectorRot + Math.PI * (1.15 + rng() * 0.25);
  const northResAngle = sectorRot + Math.PI * 1.65;

  // Outer airport corner (chosen far from center so it's truly outside the city)
  const airportCornerRight = rng() < 0.55;
  const airportX = airportCornerRight ? GRID_W - 18 : 6;
  const airportY = rng() < 0.5 ? 7 : GRID_H - 16;

  // 1. Initialize tiles with organic noise-warped districts (Urban Core + Rural Umland + Airport)
  const tiles: Tile[] = new Array(GRID_W * GRID_H);
  for (let y = 0; y < GRID_H; y++) {
    for (let x = 0; x < GRID_W; x++) {
      const dx = x - cx;
      const dy = (y - cy) * 1.18;
      const n = (smoothNoise2D(x * 0.065, y * 0.065, seed + 19) - 0.5) * 12;
      const dist = Math.hypot(dx, dy) + n;
      const ang = Math.atan2(dy, dx);
      const angleDiff = (a: number, b: number) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));

      let district: DistrictId = 'wohnsiedlung_sued';
      const distAirport = Math.hypot(x - (airportX + 5), y - (airportY + 3));
      if (distAirport < 14) {
        district = 'flughafen_areal';
      } else if (dist > 44) {
        district = x < cx ? 'umland_west' : 'umland_ost';
      } else if (dist < 13.5) {
        district = 'altstadt';
      } else if (dist > 36 && smoothNoise2D(x * 0.09, y * 0.09, seed + 77) > 0.56) {
        district = 'stadtwald';
      } else if (angleDiff(ang, parkAngle) < 0.55 && dist < 37) {
        district = 'stadtpark';
      } else if (angleDiff(ang, businessAngle) < 0.62 && dist < 31) {
        district = 'geschaeftsviertel';
      } else if (angleDiff(ang, industryAngle) < 0.55 && dist >= 22) {
        district = 'werksviertel';
      } else if (angleDiff(ang, northResAngle) < 0.85) {
        district = 'wohnsiedlung_nord';
      } else {
        district = 'wohnsiedlung_sued';
      }

      tiles[tileIndex(x, y)] = makeEmptyTile(x, y, Math.floor(rng() * 1000), district);
    }
  }

  const getT = (x: number, y: number): Tile | null => (inBounds(x, y) ? tiles[tileIndex(x, y)] : null);

  // 2. Carve 1 or 2 organic winding rivers
  const riverTiles = new Set<number>();
  const riverHorizontal = rng() < 0.25;
  const carveRiver = (baseOffset: number, freq: number, amp: number, widthRadius: number, phase: number) => {
    if (!riverHorizontal) {
      for (let y = 0; y < GRID_H; y++) {
        const wave = Math.sin(y * freq + phase) * amp + Math.cos(y * freq * 0.45 - phase) * (amp * 0.4);
        const rx = Math.round(baseOffset + wave);
        for (let dx = -widthRadius; dx <= widthRadius; dx++) {
          const t = getT(rx + dx, y);
          if (!t) continue;
          // Keep airport dry
          if (Math.hypot(t.x - (airportX + 5), t.y - (airportY + 3)) < 13) continue;
          t.type = 'river';
          t.name = widthRadius >= 2 ? 'Isar' : 'Eisbach';
          t.landValue = 70;
          riverTiles.add(tileIndex(t.x, t.y));
        }
      }
    } else {
      for (let x = 0; x < GRID_W; x++) {
        const wave = Math.sin(x * freq + phase) * amp + Math.cos(x * freq * 0.42 + phase) * (amp * 0.42);
        const ry = Math.round(baseOffset + wave);
        for (let dy = -widthRadius; dy <= widthRadius; dy++) {
          const t = getT(x, ry + dy);
          if (!t) continue;
          if (Math.hypot(t.x - (airportX + 5), t.y - (airportY + 3)) < 13) continue;
          t.type = 'river';
          t.name = widthRadius >= 2 ? 'Isar' : 'Eisbach';
          t.landValue = 70;
          riverTiles.add(tileIndex(t.x, t.y));
        }
      }
    }
  };

  const mainRiverPos = !riverHorizontal
    ? cx + (rng() < 0.5 ? 1 : -1) * (15 + Math.floor(rng() * 14))
    : cy + (rng() < 0.5 ? 1 : -1) * (12 + Math.floor(rng() * 10));
  carveRiver(mainRiverPos, 0.055 + rng() * 0.025, 7 + rng() * 4, 2, rng() * Math.PI * 2);

  if (riverCount === 2) {
    const secondPos = !riverHorizontal
      ? cx + (mainRiverPos > cx ? -24 : 24) + Math.floor((rng() - 0.5) * 8)
      : cy + (mainRiverPos > cy ? -20 : 20) + Math.floor((rng() - 0.5) * 6);
    carveRiver(secondPos, 0.075 + rng() * 0.025, 5 + rng() * 3, 1, rng() * Math.PI * 2);
  }

  // Mark riverbanks as Isarauen inside the urban perimeter
  for (const idx of riverTiles) {
    const rx = idx % GRID_W;
    const ry = (idx - rx) / GRID_W;
    for (let dy = -3; dy <= 3; dy++) {
      for (let dx = -3; dx <= 3; dx++) {
        const t = getT(rx + dx, ry + dy);
        if (
          t &&
          t.type === 'grass' &&
          t.district !== 'altstadt' &&
          t.district !== 'flughafen_areal' &&
          t.district !== 'umland_west' &&
          t.district !== 'umland_ost' &&
          Math.hypot(dx, dy) <= 3.1
        ) {
          t.district = 'isarauen';
        }
      }
    }
  }

  // 3. Organic Road Network (Ring Roads, 8 Meandering Radials, Irregular Side Streets, Rural Lanes & Airport Highway)
  const paintRoadPoint = (x: number, y: number, withBike = false) => {
    const t = getT(x, y);
    if (!t) return;
    if (t.type === 'river') {
      t.type = 'bridge';
      t.name = 'Flussbrücke';
    } else if (t.type !== 'bridge') {
      t.type = 'road';
      t.name = 'Stadtstraße';
    }
    if (withBike && t.district !== 'umland_west' && t.district !== 'umland_ost') {
      t.hasBikeLane = true;
    }
  };

  const drawOrganicRoad = (x0: number, y0: number, x1: number, y1: number, wobble = 0, withBike = false) => {
    const steps = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0)) * 2;
    if (steps === 0) {
      paintRoadPoint(x0, y0, withBike);
      return;
    }
    const dx = x1 - x0;
    const dy = y1 - y0;
    const len = Math.hypot(dx, dy) || 1;
    const nx = -dy / len;
    const ny = dx / len;
    let prevX = Math.round(x0);
    let prevY = Math.round(y0);
    paintRoadPoint(prevX, prevY, withBike);

    for (let i = 1; i <= steps; i++) {
      const f = i / steps;
      const offset = Math.sin(f * Math.PI) * wobble;
      const tx = Math.round(x0 + dx * f + nx * offset);
      const ty = Math.round(y0 + dy * f + ny * offset);
      while (prevX !== tx || prevY !== ty) {
        if (Math.abs(tx - prevX) >= Math.abs(ty - prevY)) {
          prevX += Math.sign(tx - prevX);
        } else {
          prevY += Math.sign(ty - prevY);
        }
        paintRoadPoint(prevX, prevY, withBike);
      }
    }
  };

  const drawOrganicRing = (rx: number, ry: number, wobbleAmp: number, phase: number, withBike = false) => {
    const pts = 80;
    let prevX = -1;
    let prevY = -1;
    for (let i = 0; i <= pts; i++) {
      const a = (i / pts) * Math.PI * 2;
      const rMod = 1 + Math.sin(a * 3 + phase) * wobbleAmp + Math.cos(a * 2 - phase) * (wobbleAmp * 0.55);
      const px = Math.round(cx + Math.cos(a) * rx * rMod);
      const py = Math.round(cy + Math.sin(a) * ry * rMod);
      if (prevX !== -1) {
        drawOrganicRoad(prevX, prevY, px, py, 0, withBike);
      }
      prevX = px;
      prevY = py;
    }
  };

  // Inner Altstadt Ring, Mittlerer Ring (with bike lanes!), and Outer Rural Ring
  drawOrganicRing(10 + rng() * 2, 8 + rng() * 2, 0.1, rng() * 6, true);
  drawOrganicRing(24 + rng() * 3, 19 + rng() * 3, 0.12, rng() * 6, true);
  drawOrganicRing(38 + rng() * 3, 29 + rng() * 3, 0.13, rng() * 6, false);

  // 8 Meandering Radial Boulevards extending out into the rural countryside
  const radialCount = 8;
  for (let i = 0; i < radialCount; i++) {
    const ang = (i / radialCount) * Math.PI * 2 + (rng() - 0.5) * 0.25;
    const reachX = Math.max(4, Math.min(GRID_W - 5, Math.round(cx + Math.cos(ang) * (GRID_W * 0.49))));
    const reachY = Math.max(4, Math.min(GRID_H - 5, Math.round(cy + Math.sin(ang) * (GRID_H * 0.49))));
    drawOrganicRoad(cx, cy, reachX, reachY, (rng() - 0.5) * 7.5, i % 2 === 0);
  }

  // Dedicated Airport Expressway connecting the city center smoothly to the outer airport!
  drawOrganicRoad(cx, cy, airportX + 4, airportY + 5, (rng() - 0.5) * 5, false);

  // 78 Irregular Neighborhood & Rural Side Streets
  for (let i = 0; i < 78; i++) {
    const isRuralLane = i >= 62;
    const r = isRuralLane ? 42 + rng() * 22 : 11 + rng() * 32;
    const a = rng() * Math.PI * 2;
    const sx = Math.max(5, Math.min(GRID_W - 6, Math.round(cx + Math.cos(a) * r * 1.12)));
    const sy = Math.max(5, Math.min(GRID_H - 6, Math.round(cy + Math.sin(a) * r * 0.88)));
    const segLen = isRuralLane ? 9 + Math.floor(rng() * 14) : 6 + Math.floor(rng() * 11);
    const segAng = a + (rng() < 0.5 ? Math.PI * 0.5 : -Math.PI * 0.5) + (rng() - 0.5) * 0.65;
    const ex = Math.max(4, Math.min(GRID_W - 5, Math.round(sx + Math.cos(segAng) * segLen)));
    const ey = Math.max(4, Math.min(GRID_H - 5, Math.round(sy + Math.sin(segAng) * segLen)));
    drawOrganicRoad(sx, sy, ex, ey, (rng() - 0.5) * 2.5, !isRuralLane && rng() < 0.22);
  }

  // Altstadt Central Marienplatz Plaza
  for (let dy = -2; dy <= 2; dy++) {
    for (let dx = -3; dx <= 3; dx++) {
      const t = getT(cx + dx, cy + dy);
      if (t && t.type !== 'river' && t.type !== 'bridge') {
        t.type = 'plaza';
        t.name = 'Marienplatz';
        t.landValue = 90;
      }
    }
  }
  // Connect plaza perimeter cleanly to roads
  for (let dx = -4; dx <= 4; dx++) {
    paintRoadPoint(cx + dx, cy - 3, true);
    paintRoadPoint(cx + dx, cy + 3, true);
  }
  for (let dy = -3; dy <= 3; dy++) {
    paintRoadPoint(cx - 4, cy + dy, true);
    paintRoadPoint(cx + 4, cy + dy, true);
  }

  // Strictly enforce 1-tile-wide roads! Eliminate any 2x2 road blobs -> turn redundant tiles into parks/grass (for shops/trees)!
  const pruneRoadBlobs = () => {
    for (let pass = 0; pass < 12; pass++) {
      let fixed = 0;
      for (let y = 1; y < GRID_H - 2; y++) {
        for (let x = 1; x < GRID_W - 2; x++) {
          const a = tiles[tileIndex(x, y)];
          const b = tiles[tileIndex(x + 1, y)];
          const c = tiles[tileIndex(x, y + 1)];
          const d = tiles[tileIndex(x + 1, y + 1)];
          if (a.type === 'road' && b.type === 'road' && c.type === 'road' && d.type === 'road') {
            const corners = [a, b, c, d];
            let best = corners[0];
            let minExt = 99;
            for (const cr of corners) {
              const deg =
                (getT(cr.x + 1, cr.y)?.type === 'road' ? 1 : 0) +
                (getT(cr.x - 1, cr.y)?.type === 'road' ? 1 : 0) +
                (getT(cr.x, cr.y + 1)?.type === 'road' ? 1 : 0) +
                (getT(cr.x, cr.y - 1)?.type === 'road' ? 1 : 0);
              if (deg < minExt) {
                minExt = deg;
                best = cr;
              }
            }
            best.type = rng() < 0.45 ? 'park' : 'grass';
            best.name = best.type === 'park' ? 'Taschenpark' : 'Grünfläche';
            best.hasBikeLane = false;
            best.hasCrosswalk = false;
            best.hasSignal = false;
            fixed++;
          }
        }
      }
      if (fixed === 0) break;
    }
  };
  pruneRoadBlobs();

  // 4. Plant Dense Urban Forests & Countryside Woods + Englischer Garten Park
  for (let y = 1; y < GRID_H - 1; y++) {
    for (let x = 1; x < GRID_W - 1; x++) {
      const t = tiles[tileIndex(x, y)];
      if (t.type !== 'grass') continue;
      const fn = smoothNoise2D(x * 0.14, y * 0.14, seed + 303);
      if (t.district === 'stadtpark') {
        if (fn > 0.62) {
          t.type = 'forest';
          t.name = 'Englischer Garten Hain';
        } else if (fn > 0.34) {
          t.type = 'park';
          t.name = 'Englischer Garten';
          t.landValue = 80;
        }
      } else if (t.district === 'stadtwald' && fn > 0.42) {
        t.type = 'forest';
        t.name = 'Stadtwald';
      } else if (t.district === 'isarauen' && fn > 0.54) {
        t.type = rng() < 0.5 ? 'park' : 'forest';
        t.name = t.type === 'park' ? 'Isarpromenade' : 'Isar-Auwald';
        t.landValue = 72;
      } else if ((t.district === 'umland_west' || t.district === 'umland_ost') && fn > 0.66) {
        t.type = 'forest';
        t.name = 'Umland-Forst';
      } else if ((t.district === 'umland_west' || t.district === 'umland_ost') && fn > 0.36 && fn <= 0.56) {
        t.type = 'crop_field';
        t.name = (x + y) % 2 === 0 ? 'Weizenfeld' : 'Gemüseacker';
        t.landValue = 44;
      }
    }
  }

  // 5. Place All Buildings (Complexes, Civic, Medical, Legal, Leisure, Energy, Rural Farms & Airport!)
  const buildings: Building[] = [];
  let nextId = 1;

  const isBuildableCell = (x: number, y: number): boolean => {
    const t = getT(x, y);
    if (!t) return false;
    return t.type === 'grass' && t.buildingId === null;
  };

  const touchesRoadWithin = (cells: GridPoint[], radius = 2): boolean => {
    for (const c of cells) {
      for (let dy = -radius; dy <= radius; dy++) {
        for (let dx = -radius; dx <= radius; dx++) {
          const nt = getT(c.x + dx, c.y + dy);
          if (nt && (nt.type === 'road' || nt.type === 'bridge' || nt.type === 'plaza')) return true;
        }
      }
    }
    return false;
  };

  const commitBuilding = (
    cells: GridPoint[],
    type: BuildingTileType,
    name: string,
    opts?: {
      roofStyle?: RoofStyle;
      roofColor?: string;
      facadeColor?: string;
      height?: number;
      shape?: BuildingShape;
      courtyardCells?: GridPoint[];
      parkingCapacity?: number;
    }
  ): Building => {
    const bId = `b-${nextId++}`;
    let minX = GRID_W, minY = GRID_H, maxX = 0, maxY = 0;
    for (const c of cells) {
      if (c.x < minX) minX = c.x;
      if (c.y < minY) minY = c.y;
      if (c.x > maxX) maxX = c.x;
      if (c.y > maxY) maxY = c.y;
    }
    const firstTile = tiles[tileIndex(cells[0].x, cells[0].y)];
    const defaultRoofStyle: RoofStyle =
      type === 'hospital'
        ? 'hospital_cross'
        : type === 'culture'
          ? 'opera_house'
          : type === 'landmark'
            ? 'cathedral_spires'
            : type === 'market'
              ? 'glass_atrium'
              : type === 'solar_park'
                ? 'solar_array'
                : type === 'nuclear_plant'
                  ? 'nuclear_dome'
                  : type === 'car_dealership'
                    ? 'car_showroom'
                    : type === 'substation'
                      ? 'substation_yard'
                      : type === 'sewage_plant' || type === 'pump_station'
                        ? 'sewage_basins'
                        : type === 'cemetery'
                          ? 'cemetery_chapel'
                          : type === 'stadium'
                            ? 'stadium_bowl'
                            : type === 'university'
                              ? 'university_dome'
                              : type === 'outdoor_pool'
                                ? 'pool_deck'
                                : type === 'animal_farm'
                                  ? 'farm_barn'
                                  : type === 'prison'
                    ? 'prison_yard'
                    : type === 'casino'
                      ? 'casino_neon'
                      : type === 'airport'
                        ? 'airport_terminal'
                        : type === 'farm'
                          ? 'farm_barn'
                          : type === 'factory' || type === 'coal_plant' || type === 'power_plant'
                            ? 'industrial_sawtooth'
                            : type === 'office' || type === 'parking_garage' || type === 'gym'
                              ? 'flat_office'
                              : type === 'hotel'
                                ? 'mansard'
                                : type === 'police_station' || type === 'school' || type === 'fire_station'
                                  ? 'civic_slate'
                                  : rng() < 0.55
                                    ? 'gable_terracotta'
                                    : 'hip_terracotta';

    const roofColor =
      opts?.roofColor ??
      (type === 'hospital' || type === 'doctor' || type === 'rehab'
        ? '#d9e2ec'
        : type === 'pharmacy'
          ? '#2e7d5b'
          : type === 'police_station'
            ? '#2c4c7c'
            : type === 'prison'
              ? '#4b5563'
              : type === 'casino'
                ? '#7a2e4d'
                : type === 'gym'
                  ? '#355c7d'
                  : type === 'kindergarten'
                    ? '#d97736'
                    : type === 'solar_park'
                      ? '#1e3a5f'
                      : type === 'nuclear_plant'
                        ? '#94a3b8'
                        : type === 'car_dealership'
                          ? '#1e40af'
                          : type === 'substation'
                            ? '#64748b'
                            : type === 'sewage_plant' || type === 'pump_station'
                              ? '#0f766e'
                              : type === 'cemetery'
                                ? '#4b5e4c'
                                : type === 'stadium'
                                  ? '#e2e8f0'
                                  : type === 'university'
                                    ? '#92400e'
                                    : type === 'courthouse'
                                      ? '#57534e'
                                      : type === 'recycling_center'
                                        ? '#15803d'
                                        : type === 'animal_shelter'
                                          ? '#d97706'
                                          : type === 'outdoor_pool'
                                            ? '#0284c7'
                                            : type === 'animal_farm'
                                              ? '#9a3412'
                                              : type === 'coal_plant'
                          ? '#3b3f47'
                          : type === 'subway_station'
                            ? '#1d4ed8'
                            : type === 'airport'
                              ? '#cbd5e1'
                              : type === 'farm'
                                ? '#a4432e'
                                : type === 'office' || type === 'parking_garage'
                                  ? pick(rng, MODERN_ROOFS)
                                  : type === 'fire_station' || type === 'school'
                                    ? pick(rng, SLATE_ROOFS)
                                    : pick(rng, TERRACOTTA_ROOFS));

    const facadeColor =
      opts?.facadeColor ??
      (type === 'office' || type === 'hospital' || type === 'airport'
        ? pick(rng, FACADE_OFFICE)
        : type === 'prison' || type === 'coal_plant'
          ? '#8c929c'
          : pick(rng, FACADE_PLASTER));

    const height =
      opts?.height ??
      (type === 'landmark'
        ? 4.6
        : type === 'nuclear_plant'
          ? 5.2
          : type === 'car_dealership'
            ? 1.9
            : type === 'substation'
              ? 1.35
              : type === 'sewage_plant'
                ? 1.45
                : type === 'pump_station'
                  ? 1.25
                  : type === 'office' || type === 'hotel'
            ? 2.8 + rng() * 1.4
            : type === 'hospital' || type === 'culture' || type === 'casino'
              ? 2.8
              : type === 'parking_garage' || type === 'police_station' || type === 'school'
                ? 2.3
                : type === 'solar_park' || type === 'subway_station'
                  ? 1.0
                  : type === 'farm' || type === 'kindergarten'
                    ? 1.4
                    : 1.7 + rng() * 1.1);

    const b: Building = {
      id: bId,
      type,
      district: firstTile.district,
      name,
      x: minX,
      y: minY,
      w: maxX - minX + 1,
      h: maxY - minY + 1,
      cells,
      courtyardCells: opts?.courtyardCells ?? [],
      shape: opts?.shape ?? 'rect',
      roofStyle: opts?.roofStyle ?? defaultRoofStyle,
      roofColor,
      facadeColor,
      height,
      tier: 'standard',
      landValue: type === 'landmark' || type === 'culture' ? 88 : 54,
      rent: type === 'residential' || type === 'office' || type === 'shop' || type === 'cafe' ? 980 : 0,
      condition: 90 + Math.floor(rng() * 10),
      powered: true,
      sewageConnected: true,
      fire: 0,
      ownerCitizenId: null,
      stock: type === 'shop' || type === 'cafe' || type === 'market' || type === 'pharmacy' ? 85 : 100,
      parkingCapacity: opts?.parkingCapacity ?? (type === 'parking_garage' ? 28 : type === 'airport' ? 20 : 0),
      parkedCount: 0,
      constructionProgress: 1,
      occupantIds: [],
    };

    for (const c of cells) {
      const ct = tiles[tileIndex(c.x, c.y)];
      ct.type = type;
      ct.buildingId = bId;
      ct.name = name;
      ct.condition = b.condition;
      ct.landValue = b.landValue;
      ct.rent = b.rent;
    }
    for (const cc of b.courtyardCells) {
      const ct = tiles[tileIndex(cc.x, cc.y)];
      ct.type = 'plaza';
      ct.isCourtyard = true;
      ct.name = `${name} Innenhof`;
    }
    buildings.push(b);
    return b;
  };

  const tryPlaceRectNear = (
    targetX: number,
    targetY: number,
    w: number,
    h: number,
    type: BuildingTileType,
    name: string,
    maxRadius = 26,
    requireRoad = true,
    opts?: Parameters<typeof commitBuilding>[3]
  ): Building | null => {
    for (let r = 0; r <= maxRadius; r += 2) {
      for (let attempt = 0; attempt < Math.max(12, r * 3); attempt++) {
        const ang = (attempt / Math.max(12, r * 3)) * Math.PI * 2 + rng() * 0.4;
        const bx = Math.round(targetX + Math.cos(ang) * r);
        const by = Math.round(targetY + Math.sin(ang) * r);
        const cells: GridPoint[] = [];
        let ok = true;
        for (let dy = 0; dy < h && ok; dy++) {
          for (let dx = 0; dx < w && ok; dx++) {
            if (!isBuildableCell(bx + dx, by + dy)) ok = false;
            else cells.push({ x: bx + dx, y: by + dy });
          }
        }
        if (ok && (!requireRoad || touchesRoadWithin(cells, 2))) {
          return commitBuilding(cells, type, name, opts);
        }
      }
    }
    return null;
  };

  // 5A. Place Outer Airport (Terminal + Apron/Runway)
  let airportTile: GridPoint | null = null;
  {
    const aCells: GridPoint[] = [];
    for (let dy = 0; dy < 3; dy++) {
      for (let dx = 0; dx < 5; dx++) {
        const t = getT(airportX + dx, airportY + dy);
        if (t && t.type !== 'river') {
          t.type = 'grass';
          t.buildingId = null;
          aCells.push({ x: airportX + dx, y: airportY + dy });
        }
      }
    }
    if (aCells.length >= 6) {
      commitBuilding(aCells, 'airport', 'Flughafen München-Umland', {
        roofStyle: 'airport_terminal',
        height: 2.4,
        parkingCapacity: 24,
      });
      airportTile = { x: airportX + 2, y: airportY + 2 };
      // Carve straight runway next to terminal
      for (let rx = airportX - 2; rx <= airportX + 10; rx++) {
        const rt = getT(rx, airportY - 2);
        if (rt && rt.type !== 'river') {
          rt.type = 'plaza';
          rt.name = 'Start- & Landebahn';
        }
      }
      // Ensure road reaches terminal front
      drawOrganicRoad(airportX + 2, airportY + 4, cx, cy, 0, false);
    }
  }

  // 5B. Iconic Landmarks & Major Civic Complexes
  tryPlaceRectNear(cx - 2, cy - 6, 3, 2, 'landmark', 'Frauenkirche', 14, true, {
    roofStyle: 'cathedral_spires',
    roofColor: '#9c4530',
    height: 4.8,
  });
  tryPlaceRectNear(cx + 2, cy - 6, 3, 2, 'landmark', 'Neues Rathaus', 16, true, {
    roofStyle: 'civic_slate',
    roofColor: '#3f4754',
    height: 3.9,
  });
  tryPlaceRectNear(cx + 6, cy + 5, 3, 2, 'culture', 'Staatsoper & Konzertsaal', 18, true, {
    roofStyle: 'opera_house',
    roofColor: '#3d7c6b',
    height: 3.4,
  });

  // 2 Hospitals (Kliniken), 3 Doctor Practices, 3 Pharmacies, 1 Rehab Clinic
  tryPlaceRectNear(cx - 14, cy - 8, 3, 2, 'hospital', HOSPITAL_NAMES[0], 24, true, { height: 3.1 });
  tryPlaceRectNear(cx + 18, cy + 12, 3, 2, 'hospital', HOSPITAL_NAMES[1], 28, true, { height: 2.9 });
  for (let i = 0; i < 3; i++) {
    const ang = (i / 3) * Math.PI * 2 + 0.4;
    tryPlaceRectNear(
      Math.round(cx + Math.cos(ang) * 18),
      Math.round(cy + Math.sin(ang) * 14),
      2,
      2,
      'doctor',
      DOCTOR_NAMES[i % DOCTOR_NAMES.length],
      20,
      true
    );
    tryPlaceRectNear(
      Math.round(cx + Math.cos(ang + 0.5) * 15),
      Math.round(cy + Math.sin(ang + 0.5) * 12),
      2,
      1,
      'pharmacy',
      PHARMACY_NAMES[i % PHARMACY_NAMES.length],
      20,
      true
    );
  }
  tryPlaceRectNear(cx - 24, cy + 16, 2, 2, 'rehab', REHAB_NAMES[0], 26, true);

  // 2 Police Stations, 1 Prison (at outskirts), 2 Fire Stations
  tryPlaceRectNear(cx + 10, cy - 10, 2, 2, 'police_station', POLICE_NAMES[0], 22, true);
  tryPlaceRectNear(cx - 18, cy + 14, 2, 2, 'police_station', POLICE_NAMES[1], 26, true);
  tryPlaceRectNear(
    Math.round(cx + Math.cos(industryAngle + 0.4) * 38),
    Math.round(cy + Math.sin(industryAngle + 0.4) * 28),
    3,
    3,
    'prison',
    PRISON_NAMES[0],
    28,
    true,
    { roofStyle: 'prison_yard', height: 2.2 }
  );
  tryPlaceRectNear(cx - 12, cy + 8, 2, 2, 'fire_station', 'Hauptfeuerwache Mitte', 22, true);
  tryPlaceRectNear(cx + 22, cy - 12, 2, 2, 'fire_station', 'Feuerwache Ost', 26, true);

  // 3 Schools, 3 Kindergartens, 3 Markets, 2 Casinos, 2 Gyms, 3 Parking Garages, 5 Hotels
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2 + 0.8;
    tryPlaceRectNear(Math.round(cx + Math.cos(a) * 22), Math.round(cy + Math.sin(a) * 17), 3, 2, 'school', SCHOOL_NAMES[i], 24, true);
    tryPlaceRectNear(Math.round(cx + Math.cos(a + 0.35) * 20), Math.round(cy + Math.sin(a + 0.35) * 15), 2, 2, 'kindergarten', KINDERGARTEN_NAMES[i], 24, true);
    tryPlaceRectNear(Math.round(cx + Math.cos(a + 0.15) * 14), Math.round(cy + Math.sin(a + 0.15) * 11), 3, 2, 'market', MARKET_NAMES[i], 22, true);
    tryPlaceRectNear(Math.round(cx + Math.cos(a + 0.6) * 15), Math.round(cy + Math.sin(a + 0.6) * 12), 2, 2, 'parking_garage', PARKING_NAMES[i], 20, true, { parkingCapacity: 30 });
  }
  tryPlaceRectNear(cx + 8, cy + 10, 3, 2, 'casino', CASINO_NAMES[0], 22, true, { height: 2.9 });
  tryPlaceRectNear(cx - 15, cy - 14, 2, 2, 'gym', GYM_NAMES[0], 22, true);
  tryPlaceRectNear(cx + 16, cy + 15, 2, 2, 'gym', GYM_NAMES[1], 24, true);
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    tryPlaceRectNear(Math.round(cx + Math.cos(a) * 13), Math.round(cy + Math.sin(a) * 10), 2, 2, 'hotel', HOTEL_NAMES[i], 22, true);
  }

  // 5C. Diverse Energy Infrastructure (Power Plant, Solar Park, Coal Plant, Nuclear Plant, Wind Turbines)
  const indX = Math.round(cx + Math.cos(industryAngle) * 32);
  const indY = Math.round(cy + Math.sin(industryAngle) * 24);
  tryPlaceRectNear(indX, indY, 3, 2, 'power_plant', 'Heizkraftwerk Süd', 24, true);
  tryPlaceRectNear(indX + 8, indY + 6, 3, 2, 'coal_plant', 'Kohlekraftwerk Ost', 26, true);
  tryPlaceRectNear(
    Math.round(cx + Math.cos(industryAngle - 0.5) * 44),
    Math.round(cy + Math.sin(industryAngle - 0.5) * 34),
    5,
    4,
    'nuclear_plant',
    'Kernkraftwerk Isar',
    30,
    true,
    { roofStyle: 'nuclear_dome', height: 5.2 }
  );
  // Dedicated Substations (Umspannwerke) bridging rural overhead lines to urban underground grids
  tryPlaceRectNear(indX - 6, indY - 4, 2, 1, 'substation', 'Umspannwerk Süd', 20, true, { roofStyle: 'substation_yard', height: 1.35 });
  tryPlaceRectNear(cx + 18, cy - 16, 2, 1, 'substation', 'Umspannwerk Nordost', 22, true, { roofStyle: 'substation_yard', height: 1.35 });
  tryPlaceRectNear(cx - 22, cy + 12, 2, 1, 'substation', 'Umspannwerk West', 22, true, { roofStyle: 'substation_yard', height: 1.35 });

  // Complete Sewage System Infrastructure (Klärwerke & Abwasser-Pumpwerke)
  tryPlaceRectNear(indX + 12, indY - 8, 3, 2, 'sewage_plant', 'Klärwerk Isar-Süd', 26, true, { roofStyle: 'sewage_basins', height: 1.45 });
  tryPlaceRectNear(cx - 28, cy - 18, 3, 2, 'sewage_plant', 'Klärwerk Nordwest', 28, true, { roofStyle: 'sewage_basins', height: 1.45 });
  tryPlaceRectNear(cx + 12, cy + 14, 1, 1, 'pump_station', 'Pumpwerk Ost', 18, true, { roofStyle: 'sewage_basins', height: 1.25 });
  tryPlaceRectNear(cx - 14, cy - 10, 1, 1, 'pump_station', 'Pumpwerk Mitte', 18, true, { roofStyle: 'sewage_basins', height: 1.25 });

  // Car Dealerships (Autohäuser)
  tryPlaceRectNear(cx + 14, cy + 8, 3, 2, 'car_dealership', 'Autohaus Bavaria', 20, true, { roofStyle: 'car_showroom', height: 1.9 });
  tryPlaceRectNear(cx - 16, cy - 12, 3, 2, 'car_dealership', 'Auto-Zentrum Nord', 22, true, { roofStyle: 'car_showroom', height: 1.9 });
  tryPlaceRectNear(indX - 8, indY + 5, 2, 2, 'car_dealership', 'E-Mobilität & Gebrauchtwagen', 22, true, { roofStyle: 'car_showroom', height: 1.8 });

  // Peaceful Cemeteries (Friedhöfe) & Rural Animal Farms (Tierfarmen)
  tryPlaceRectNear(cx - 24, cy + 16, 3, 2, 'cemetery', 'Waldfriedhof West', 24, true, { roofStyle: 'cemetery_chapel', height: 1.1 });
  tryPlaceRectNear(cx + 26, cy - 12, 3, 2, 'cemetery', 'Nordfriedhof St. Michael', 24, true, { roofStyle: 'cemetery_chapel', height: 1.1 });
  tryPlaceRectNear(18, Math.floor(GRID_H * 0.35), 2, 2, 'animal_farm', 'Bio-Milchhof West', 20, false, { roofStyle: 'farm_barn', height: 1.5 });
  tryPlaceRectNear(GRID_W - 20, Math.floor(GRID_H * 0.65), 2, 2, 'animal_farm', 'Weidehof Ost', 20, false, { roofStyle: 'farm_barn', height: 1.5 });
  tryPlaceRectNear(16, Math.floor(GRID_H * 0.7), 2, 2, 'animal_farm', 'Geflügel- & Schafhof', 20, false, { roofStyle: 'farm_barn', height: 1.4 });

  // Recycling Center, University, Football Stadium, Courthouse, Animal Shelter & Summer Outdoor Pool!
  tryPlaceRectNear(indX - 10, indY - 10, 2, 2, 'recycling_center', 'Wertstoffhof & Müllabfuhr', 24, true, { height: 1.6 });
  tryPlaceRectNear(cx - 12, cy - 18, 3, 2, 'university', 'Technische Universität', 24, true, { roofStyle: 'university_dome', height: 2.9 });
  tryPlaceRectNear(cx + 24, cy + 18, 4, 3, 'stadium', 'Metropol-Stadion Arena', 28, true, { roofStyle: 'stadium_bowl', height: 2.6 });
  tryPlaceRectNear(cx + 8, cy - 10, 2, 2, 'courthouse', 'Amtsgericht Mitte', 20, true, { roofStyle: 'civic_slate', height: 2.5 });
  tryPlaceRectNear(cx - 20, cy + 8, 2, 1, 'animal_shelter', 'Tierheim Sonnenschein', 22, true, { height: 1.3 });
  tryPlaceRectNear(cx + 16, cy - 22, 3, 2, 'outdoor_pool', 'Sommer-Freibad Isar', 24, true, { roofStyle: 'pool_deck', height: 0.9 });
  tryPlaceRectNear(
    Math.round(cx + Math.cos(parkAngle + 1.1) * 42),
    Math.round(cy + Math.sin(parkAngle + 1.1) * 32),
    3,
    2,
    'solar_park',
    'Solarpark Sonnenfeld',
    26,
    false,
    { roofStyle: 'solar_array', height: 0.9 }
  );

  // Place 14 Wind Turbines along outskirts/countryside ridges
  let windPlaced = 0;
  for (let attempt = 0; attempt < 240 && windPlaced < 14; attempt++) {
    const ang = rng() * Math.PI * 2;
    const rad = 36 + rng() * 24;
    const wx = Math.round(cx + Math.cos(ang) * rad);
    const wy = Math.round(cy + Math.sin(ang) * rad * 0.8);
    const wt = getT(wx, wy);
    if (wt && wt.type === 'grass' && wt.district !== 'flughafen_areal') {
      wt.type = 'wind_turbine';
      wt.name = `Windkraftanlage ${++windPlaced}`;
      wt.landValue = 52;
    }
  }

  // 5D. Urban U-Bahn Network (2 Lines U1 & U2 — STRICTLY urban core, NEVER in rural districts!)
  const subwayStationTiles: GridPoint[] = [];
  const subwayDefs = [
    { name: 'U-Bf. Marienplatz', x: cx + 4, y: cy - 2 },
    { name: 'U-Bf. Schwabing Nord', x: cx - 12, y: cy - 16 },
    { name: 'U-Bf. Sendling Süd', x: cx + 10, y: cy + 16 },
    { name: 'U-Bf. Geschäftsviertel', x: Math.round(cx + Math.cos(businessAngle) * 18), y: Math.round(cy + Math.sin(businessAngle) * 14) },
    { name: 'U-Bf. Englischer Garten', x: Math.round(cx + Math.cos(parkAngle) * 18), y: Math.round(cy + Math.sin(parkAngle) * 14) },
    { name: 'U-Bf. Werksviertel', x: Math.round(cx + Math.cos(industryAngle) * 20), y: Math.round(cy + Math.sin(industryAngle) * 15) },
  ];
  for (const sd of subwayDefs) {
    const sb = tryPlaceRectNear(sd.x, sd.y, 1, 1, 'subway_station', sd.name, 14, true, { height: 1.0 });
    if (sb) {
      subwayStationTiles.push({ x: sb.x, y: sb.y });
    }
  }
  const subwayLines: SubwayLine[] = [];
  if (subwayStationTiles.length >= 4) {
    subwayLines.push({
      id: 'u1',
      name: 'U1 Nord–Süd',
      color: '#2563eb',
      stationTiles: subwayStationTiles.slice(0, Math.min(3, subwayStationTiles.length)),
      trainProgress: 0.1,
    });
    subwayLines.push({
      id: 'u2',
      name: 'U2 West–Ost',
      color: '#dc2626',
      stationTiles: [subwayStationTiles[0], ...subwayStationTiles.slice(3)],
      trainProgress: 0.55,
    });
  }

  // 5E. Rural Farms (Bauernhöfe) in Countryside Districts!
  let farmsPlaced = 0;
  for (let attempt = 0; attempt < 300 && farmsPlaced < 12; attempt++) {
    const fx = 6 + Math.floor(rng() * (GRID_W - 12));
    const fy = 6 + Math.floor(rng() * (GRID_H - 12));
    const t = getT(fx, fy);
    if (!t || (t.district !== 'umland_west' && t.district !== 'umland_ost')) continue;
    const fb = tryPlaceRectNear(fx, fy, 2, 2, 'farm', FARM_NAMES[farmsPlaced % FARM_NAMES.length], 4, false, {
      roofStyle: 'farm_barn',
      height: 1.5,
    });
    if (fb) farmsPlaced++;
  }

  // 5F. Fill Urban Core & Suburbs with Organic Karrees, Offices, Shops, Cafés, Factories & Rural Cottages
  let resSeq = 1, offSeq = 1, cafeSeq = 1, shopSeq = 1, facSeq = 1;
  for (let y = 3; y < GRID_H - 3; y++) {
    for (let x = 3; x < GRID_W - 3; x++) {
      const t = tiles[tileIndex(x, y)];
      if (t.type !== 'grass' || t.buildingId !== null) continue;
      if (t.district === 'flughafen_areal' || t.district === 'stadtpark' || t.district === 'stadtwald') continue;

      const isRural = t.district === 'umland_west' || t.district === 'umland_ost';
      if (!touchesRoadWithin([{ x, y }], isRural ? 2 : 1)) continue;
      if (isRural && rng() > 0.08) continue; // Keep countryside genuinely spacious & green!

      // Try 2x2 or L-shape in urban districts
      const tryMulti = !isRural && rng() < 0.52;
      let cells: GridPoint[] = [{ x, y }];
      let shape: BuildingShape = 'rect';

      if (tryMulti && isBuildableCell(x + 1, y) && isBuildableCell(x, y + 1)) {
        if (isBuildableCell(x + 1, y + 1) && rng() < 0.6) {
          cells = [{ x, y }, { x: x + 1, y }, { x, y: y + 1 }, { x: x + 1, y: y + 1 }];
        } else {
          cells = [{ x, y }, { x: x + 1, y }, { x, y: y + 1 }];
          shape = 'l_shape';
        }
      } else if (!isRural && rng() < 0.45 && isBuildableCell(x + 1, y)) {
        cells = [{ x, y }, { x: x + 1, y }];
      }

      let bType: BuildingTileType = 'residential';
      if (t.district === 'werksviertel') {
        bType = rng() < 0.68 ? 'factory' : 'office';
      } else if (t.district === 'geschaeftsviertel') {
        const r = rng();
        bType = r < 0.52 ? 'office' : r < 0.72 ? 'shop' : r < 0.85 ? 'cafe' : 'residential';
      } else if (t.district === 'altstadt') {
        const r = rng();
        bType = r < 0.22 ? 'cafe' : r < 0.42 ? 'shop' : r < 0.55 ? 'office' : 'residential';
      } else if (!isRural) {
        const r = rng();
        bType = r < 0.08 ? 'cafe' : r < 0.16 ? 'shop' : r < 0.24 ? 'office' : 'residential';
      }

      const name =
        bType === 'factory'
          ? `${pick(rng, FACTORY_NAMES)} ${facSeq++}`
          : bType === 'office'
            ? `${pick(rng, OFFICE_NAMES)} ${offSeq++}`
            : bType === 'cafe'
              ? `${pick(rng, CAFE_NAMES)} ${cafeSeq++}`
              : bType === 'shop'
                ? `${pick(rng, SHOP_NAMES)} ${shopSeq++}`
                : `${pick(rng, t.district === 'altstadt' ? RES_ALTSTADT_NAMES : RES_SUBURB_NAMES)} ${resSeq++}`;

      commitBuilding(cells, bType, name, { shape });
    }
  }

  // 6. Road Intersections, Pedestrian Crosswalks & District Substations
  pruneRoadBlobs();
  const substationTiles: GridPoint[] = [];
  const tempWorldLike = { width: GRID_W, height: GRID_H, tiles } as WorldState;
  recalcRoadIntersections(tempWorldLike);

  // Place 8 district transformer substations on major intersections + mark initial power/sewage networks
  const subCandidates = tiles.filter((t) => t.type === 'road' && t.hasSignal);
  for (let i = 0; i < subCandidates.length && substationTiles.length < 8; i += Math.max(1, Math.floor(subCandidates.length / 8))) {
    const st = subCandidates[i];
    st.isSubstation = true;
    substationTiles.push({ x: st.x, y: st.y });
  }
  for (const t of tiles) {
    if (t.type === 'substation') {
      t.isSubstation = true;
      substationTiles.push({ x: t.x, y: t.y });
    }
    if (t.type === 'road' || t.type === 'bridge' || t.type === 'plaza' || t.buildingId !== null) {
      const isRural =
        t.district === 'umland_west' ||
        t.district === 'umland_ost' ||
        t.district === 'flughafen_areal' ||
        t.district === 'stadtwald' ||
        t.district === 'isarauen';
      t.hasPowerLine = true;
      t.powerLineType = isRural ? 'overhead' : 'underground';
      t.hasSewagePipe = true;
    }
  }

  // 7. Districts Metadata
  const districts: DistrictMeta[] = [
    { id: 'altstadt', name: DISTRICT_LABELS.altstadt, x: cx, y: cy },
    { id: 'geschaeftsviertel', name: DISTRICT_LABELS.geschaeftsviertel, x: Math.round(cx + Math.cos(businessAngle) * 20), y: Math.round(cy + Math.sin(businessAngle) * 16) },
    { id: 'stadtpark', name: DISTRICT_LABELS.stadtpark, x: Math.round(cx + Math.cos(parkAngle) * 24), y: Math.round(cy + Math.sin(parkAngle) * 19) },
    { id: 'werksviertel', name: DISTRICT_LABELS.werksviertel, x: indX, y: indY },
    { id: 'wohnsiedlung_nord', name: DISTRICT_LABELS.wohnsiedlung_nord, x: Math.round(cx + Math.cos(northResAngle) * 25), y: Math.round(cy + Math.sin(northResAngle) * 20) },
    { id: 'wohnsiedlung_sued', name: DISTRICT_LABELS.wohnsiedlung_sued, x: Math.round(cx - Math.cos(northResAngle) * 25), y: Math.round(cy - Math.sin(northResAngle) * 20) },
    { id: 'umland_west', name: DISTRICT_LABELS.umland_west, x: 16, y: Math.floor(GRID_H * 0.5), isRural: true },
    { id: 'umland_ost', name: DISTRICT_LABELS.umland_ost, x: GRID_W - 18, y: Math.floor(GRID_H * 0.6), isRural: true },
    { id: 'flughafen_areal', name: DISTRICT_LABELS.flughafen_areal, x: airportX + 3, y: airportY + 2, isRural: true },
  ];

  // 8. Spawn 260 Diverse Citizens (Adults, Couples, Kids/Toddlers, CEOs, Dealers, Thieves, Activists, Tourists)
  const resBuildings = buildings.filter((b) => b.type === 'residential' || b.type === 'farm');
  const workBuildings = buildings.filter((b) =>
    ['office', 'factory', 'cafe', 'shop', 'market', 'hospital', 'doctor', 'pharmacy', 'school', 'kindergarten', 'police_station', 'casino', 'gym', 'hotel', 'farm', 'car_dealership', 'sewage_plant', 'substation'].includes(b.type)
  );
  const hotelBuildings = buildings.filter((b) => b.type === 'hotel');
  const citizens: Citizen[] = [];
  const vehicles: Vehicle[] = [];

  const totalCitizens = 260;
  for (let i = 0; i < totalCitizens; i++) {
    const cId = `cit-${nextId++}`;
    const homeB = resBuildings[i % Math.max(1, resBuildings.length)];
    const workB = workBuildings[(i * 7 + 3) % Math.max(1, workBuildings.length)];
    const homeCell = homeB ? homeB.cells[0] : { x: cx, y: cy };
    const workCell = workB ? workB.cells[0] : { x: cx, y: cy };

    const isChild = i >= 225 && i < 242;
    const isToddler = i >= 242 && i < 252;
    const isTourist = i >= 252;
    const ageGroup = isToddler ? 'toddler' : isChild ? 'child' : 'adult';
    const age = isToddler ? 2 + Math.floor(rng() * 4) : isChild ? 7 + Math.floor(rng() * 10) : 20 + Math.floor(rng() * 48);

    let role: CitizenRole = 'citizen';
    if (isTourist) role = 'tourist';
    else if (!isChild && !isToddler) {
      const r = rng();
      if (r < 0.025) role = 'dealer';
      else if (r < 0.055) role = 'thief';
      else if (r < 0.09) role = 'activist';
    }

    const { job, salary } = isToddler
      ? { job: 'Kindergartenkind', salary: 0 }
      : isChild
        ? { job: 'Schüler/in', salary: 0 }
        : isTourist
          ? { job: 'Urlaubsgast', salary: 0 }
          : pickJobForWorkBuilding(rng, workB?.type ?? 'office', i);

    const extroversion = Math.round(15 + rng() * 80);
    const aggression = Math.round(8 + rng() * 82);
    const caution = Math.round(12 + rng() * 82);
    const curiosity = Math.round(18 + rng() * 75);
    const gambling = Math.round(5 + rng() * 90);
    const chronotype: Chronotype = rng() < 0.28 ? 'early' : rng() < 0.68 ? 'balanced' : 'nightowl';
    const labels: string[] = [];
    if (extroversion >= 66) labels.push('Extrovertiert');
    else if (extroversion <= 34) labels.push('Introvertiert');
    if (aggression >= 68) labels.push('Aufbrausend');
    else if (caution >= 66) labels.push('Vorsichtig');
    if (gambling >= 72) labels.push('Risikofreudig');
    if (labels.length < 2) labels.push(chronotype === 'early' ? 'Frühaufsteher' : chronotype === 'nightowl' ? 'Nachteule' : 'Ausgeglichen');

    const traits: CitizenTraits = { extroversion, aggression, caution, curiosity, gambling, chronotype, labels };
    const fitness = Math.round(22 + rng() * 72);
    const bodyMass: BodyMass = fitness >= 68 ? 'athletic' : fitness <= 36 ? 'heavy' : 'average';
    const political: PoliticalOrientation =
      salary >= 4600 ? (rng() < 0.55 ? 'right' : 'center') : salary <= 2200 ? (rng() < 0.52 ? 'left' : 'center') : pick(rng, ['left', 'center', 'right']);

    const archetype: CitizenArchetype =
      isChild || isToddler
        ? 'student'
        : salary >= 5000
          ? 'entrepreneur'
          : chronotype === 'early'
            ? 'early_worker'
            : chronotype === 'nightowl'
              ? 'creative_cafe'
              : 'office_pro';

    const startMoney = isToddler || isChild
      ? 0
      : isTourist
        ? 1800 + Math.floor(rng() * 2400)
        : salary >= 5000
          ? 9000 + Math.floor(rng() * 14000)
          : 900 + Math.floor(rng() * 3400);

    const startTile = isTourist && hotelBuildings.length > 0 ? hotelBuildings[i % hotelBuildings.length].cells[0] : homeCell;
    const spawnWalk = findNearestWalkable({ width: GRID_W, height: GRID_H, tiles } as WorldState, startTile, 4) ?? startTile;

    const appearance: CitizenAppearance = {
      skinColor: pick(rng, SKIN_PALETTE),
      hairColor: pick(rng, HAIR_PALETTE),
      pantsColor: pick(rng, PANTS_PALETTE),
      heightScale: isToddler ? 0.58 : isChild ? 0.76 : 0.92 + rng() * 0.16,
      widthScale: bodyMass === 'heavy' ? 1.24 : bodyMass === 'athletic' ? 0.88 : 1.0,
      hasBag: rng() < 0.45,
    };

    const cit: Citizen = {
      id: cId,
      name: `${pick(rng, FIRST_NAMES)} ${pick(rng, LAST_NAMES)}`,
      age,
      birthdayDay: 1 + (i % 28),
      ageGroup,
      role,
      job,
      monthlySalary: salary,
      archetype,
      traits,
      appearance,
      schedule: buildSchedule(archetype, traits),
      money: startMoney,
      homeless: false,
      happiness: Math.round(62 + rng() * 26),
      crisisTimer: 0,
      energy: Math.round(68 + rng() * 28),
      hunger: Math.round(12 + rng() * 34),
      fitness,
      bodyMass,
      political,
      mood: 'happy',
      illness: 'none',
      illnessSeverity: 0,
      illnessTimer: 0,
      hasPrescription: false,
      medicatedTimer: 0,
      immunityTimer: 0,
      addiction: role === 'dealer' ? 35 : startMoney < 1300 && rng() < 0.08 ? 25 + Math.floor(rng() * 25) : 0,
      inRehabTimer: 0,
      prisonTimer: 0,
      wantedLevel: role === 'dealer' || role === 'thief' ? 1 : 0,
      bulliedTimer: 0,
      ownedBusinessIds: [],
      homeTile: homeCell,
      homeBuildingId: homeB?.id ?? null,
      workTile: workCell,
      workBuildingId: workB?.id ?? null,
      partnerId: null,
      married: false,
      hasDog: rng() < 0.18,
      dogColor: pick(rng, ['#a16207', '#d6d3d1', '#78350f', '#292524', '#eab308']),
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
      speed: (isToddler ? 18 : isChild ? 26 : 30 + rng() * 10) * (bodyMass === 'athletic' ? 1.12 : bodyMass === 'heavy' ? 0.88 : 1.0),
      targetTile: spawnWalk,
      targetLabel: homeB?.name ?? 'Altstadt',
      path: [],
      pathIndex: 0,
      jaywalking: false,
      activity: 'home',
      activityLabel: 'Startet in den Tag',
      shortActivity: 'Zuhause',
      thought: isTourist ? 'Tolle Architektur in dieser Stadt!' : 'Auf in einen neuen Tag.',
      thoughtIcon: isTourist ? 'plane' : 'home',
      rumor: null,
      rumorTimer: 0,
      rumorCooldown: 0,
      hasHat: rng() < 0.14,
      hatColor: pick(rng, ['#3c332b', '#4d5d6b', '#6d443e']),
      shirtColor: role === 'dealer' ? '#2c2f36' : role === 'tourist' ? '#d97706' : pick(rng, SHIRT_PALETTE),
      umbrellaColor: pick(rng, UMBRELLA_PALETTE),
      stateTimer: 1 + rng() * 4,
      insideBuilding: false,
      shelteringFromRain: false,
      fleeingFire: false,
      dancePhase: rng() * Math.PI * 2,
      touristStayTimer: isTourist ? 90 + rng() * 90 : 0,
    };

    citizens.push(cit);
    if (homeB) homeB.occupantIds.push(cId);
  }

  // Wire couples, parents-children, friends, and initial CEO business ownership
  const adults = citizens.filter((c) => c.ageGroup === 'adult' && c.role !== 'tourist');
  for (let i = 0; i + 1 < Math.min(90, adults.length); i += 2) {
    const a = adults[i];
    const b = adults[i + 1];
    a.partnerId = b.id;
    b.partnerId = a.id;
    a.relationshipDays = Math.floor(rng() * 8);
    b.relationshipDays = a.relationshipDays;
    b.homeTile = { ...a.homeTile };
    b.homeBuildingId = a.homeBuildingId;
  }

  const kids = citizens.filter((c) => c.ageGroup === 'child' || c.ageGroup === 'toddler');
  for (let i = 0; i < kids.length && i * 2 + 1 < adults.length; i++) {
    const kid = kids[i];
    const p1 = adults[i * 2];
    const p2 = adults[i * 2 + 1];
    kid.parentIds = [p1.id, p2.id];
    kid.homeTile = { ...p1.homeTile };
    kid.homeBuildingId = p1.homeBuildingId;
    p1.childIds.push(kid.id);
    p2.childIds.push(kid.id);
  }

  for (let i = 0; i < citizens.length; i++) {
    const c = citizens[i];
    for (let f = 0; f < 3; f++) {
      const other = citizens[(i + 5 + f * 17) % citizens.length];
      if (other.id !== c.id && !c.friendIds.includes(other.id)) c.friendIds.push(other.id);
    }
  }

  // Assign a couple wealthy entrepreneurs initial shops/cafes
  const commercialBuildings = buildings.filter((b) => b.type === 'shop' || b.type === 'cafe' || b.type === 'casino');
  const ceos = adults.filter((c) => c.monthlySalary >= 5000);
  for (let i = 0; i < Math.min(ceos.length, commercialBuildings.length, 6); i++) {
    commercialBuildings[i].ownerCitizenId = ceos[i].id;
    ceos[i].ownedBusinessIds.push(commercialBuildings[i].id);
  }

  // 9. Spawn Rich 3D Vehicle Fleet: Personal Cars/Motorcycles + Buses (Urban & Rural) + Freight Trucks + Taxis + Police Patrols!
  const roadTiles = tiles.filter((t) => t.type === 'road');
  const spawnVehicle = (
    kind: VehicleKind,
    tile: GridPoint,
    ownerId: string | null,
    opts?: { color?: string; state?: Vehicle['state']; isRuralBus?: boolean }
  ): Vehicle => {
    const vId = `veh-${nextId++}`;
    const v: Vehicle = {
      id: vId,
      kind,
      color:
        opts?.color ??
        (kind === 'bus'
          ? '#1d5fa7'
          : kind === 'taxi'
            ? '#eab308'
            : kind === 'truck'
              ? '#64748b'
              : kind === 'police_car'
                ? '#1d4ed8'
                : kind === 'fire_truck'
                  ? '#dc2626'
                  : kind === 'ambulance'
                    ? '#f8fafc'
                    : kind === 'utility_truck'
                      ? '#d97706'
                      : pick(rng, CAR_PALETTE)),
      x: (tile.x + 0.5) * TILE_SIZE,
      y: (tile.y + 0.5) * TILE_SIZE,
      angle: 0,
      speed: 0,
      maxSpeed:
        kind === 'motorcycle'
          ? 98
          : kind === 'police_car' || kind === 'ambulance' || kind === 'fire_truck'
            ? 105
            : kind === 'bus' || kind === 'truck'
              ? 64
              : 82,
      path: [],
      pathIndex: 0,
      state: opts?.state ?? 'driving',
      stateTimer: 1 + rng() * 3,
      sirenOn: false,
      assignedIncidentId: null,
      originTile: { ...tile },
      destinationLabel: 'Stadtverkehr',
      destinationTile: null,
      ownerCitizenId: ownerId,
      driverCitizenId: null,
      passengerIds: [],
      isRuralBus: opts?.isRuralBus,
      cargoTargetBuildingId: null,
      stuckTimer: 0,
    };
    vehicles.push(v);
    return v;
  };

  // 48 Personal Citizen Cars & Motorcycles
  for (let i = 0; i < Math.min(48, adults.length); i++) {
    const owner = adults[i];
    const rTile = findNearestRoad({ width: GRID_W, height: GRID_H, tiles } as WorldState, owner.homeTile, 6);
    if (!rTile) continue;
    const kind: VehicleKind = rng() < 0.16 ? 'motorcycle' : rng() < 0.55 ? 'sedan' : 'compact';
    const v = spawnVehicle(kind, rTile, owner.id, { state: 'parked' });
    owner.ownedVehicleId = v.id;
  }

  // 9B. Structured Bus Lines & Bus Stops + Real Citizen Drivers for Trucks, Buses, Taxis, Utility & Hearses!
  const urbanRoadPool = roadTiles.filter((r) => r.district !== 'umland_west' && r.district !== 'umland_ost');
  const ruralRoadPool = roadTiles.filter((r) => r.district === 'umland_west' || r.district === 'umland_ost' || r.district === 'flughafen_areal');
  const pickStops = (pool: Tile[], count: number, strideOffset: number): GridPoint[] => {
    const out: GridPoint[] = [];
    if (pool.length === 0) return out;
    const step = Math.max(1, Math.floor(pool.length / count));
    for (let i = 0; i < count; i++) {
      const rt = pool[(strideOffset + i * step) % pool.length];
      rt.hasBusStop = true;
      out.push({ x: rt.x, y: rt.y });
    }
    return out;
  };
  const busLines: BusLine[] = [
    { id: 'bus-line-1', name: 'Stadtbus 52 · Altstadt-Ring', color: '#2563eb', stopTiles: pickStops(urbanRoadPool, 7, 3), isRural: false },
    { id: 'bus-line-2', name: 'Stadtbus 58 · Nord–Süd', color: '#0891b2', stopTiles: pickStops(urbanRoadPool, 7, 19), isRural: false },
    { id: 'bus-line-3', name: 'Regionalbus 210 · Umland & Flughafen', color: '#059669', stopTiles: pickStops(ruralRoadPool.length >= 4 ? ruralRoadPool : roadTiles, 6, 5), isRural: true },
  ];

  // Assign real citizen drivers for commercial & municipal vehicles
  let driverCursor = Math.min(48, adults.length);
  const assignWorkerDriver = (jobLabel: string, salary: number): Citizen | null => {
    if (driverCursor >= adults.length) return null;
    const c = adults[driverCursor++];
    c.job = jobLabel;
    c.monthlySalary = salary;
    return c;
  };

  // 10 Freight Trucks (LKW) with real LKW-Fahrer!
  for (let i = 0; i < 10 && roadTiles.length > 0; i++) {
    const rt = roadTiles[Math.floor(rng() * roadTiles.length)];
    const drv = assignWorkerDriver('LKW-Fahrer/in', 2950);
    const v = spawnVehicle('truck', { x: rt.x, y: rt.y }, drv?.id ?? null, { state: 'driving' });
    if (drv) {
      v.driverCitizenId = drv.id;
      v.destinationLabel = 'Liefertour (LKW)';
      drv.inVehicleId = v.id;
    }
  }

  // 8 Buses with real Busfahrer & assigned BusLine!
  for (let i = 0; i < 8 && roadTiles.length > 0; i++) {
    const line = busLines[i < 3 ? 0 : i < 6 ? 1 : 2];
    const startStop = line.stopTiles[i % Math.max(1, line.stopTiles.length)] ?? roadTiles[0];
    const drv = assignWorkerDriver('Busfahrer/in', 3100);
    const v = spawnVehicle('bus', { x: startStop.x, y: startStop.y }, drv?.id ?? null, {
      color: line.color,
      isRuralBus: line.isRural,
    });
    v.busLineId = line.id;
    v.destinationLabel = line.name;
    if (drv) {
      v.driverCitizenId = drv.id;
      drv.inVehicleId = v.id;
    }
  }

  // 10 Commercial Vans & Taxis with real Taxifahrer / Lieferfahrer!
  for (let i = 0; i < 10 && roadTiles.length > 0; i++) {
    const rt = roadTiles[Math.floor(rng() * roadTiles.length)];
    const isTaxi = i % 2 === 0;
    const drv = assignWorkerDriver(isTaxi ? 'Taxifahrer/in' : 'Paket- & Kurierfahrer/in', isTaxi ? 2750 : 2650);
    const v = spawnVehicle(isTaxi ? 'taxi' : 'van', { x: rt.x, y: rt.y }, drv?.id ?? null);
    if (drv) {
      v.driverCitizenId = drv.id;
      v.destinationLabel = isTaxi ? 'Taxidienst' : 'Kurierfahrt';
      drv.inVehicleId = v.id;
    }
  }

  // 2 Stadtwerke Utility Trucks with real Stadtwerke-Techniker!
  for (let i = 0; i < 2 && roadTiles.length > 0; i++) {
    const rt = roadTiles[Math.floor(rng() * roadTiles.length)];
    const drv = assignWorkerDriver('Stadtwerke-Techniker/in', 3550);
    const v = spawnVehicle('utility_truck', { x: rt.x, y: rt.y }, drv?.id ?? null, { state: 'parked' });
    if (drv) {
      v.driverCitizenId = drv.id;
      v.destinationLabel = 'Stadtwerke Bereitschaft';
    }
  }

  // 2 Hearses (Leichenwagen) stationed at Cemeteries!
  const cemeteries = buildings.filter((b) => b.type === 'cemetery');
  for (let i = 0; i < Math.max(1, cemeteries.length); i++) {
    const cem = cemeteries[i];
    const rt = cem
      ? findNearestRoad({ width: GRID_W, height: GRID_H, tiles } as WorldState, { x: cem.x, y: cem.y }, 6) ?? roadTiles[0]
      : roadTiles[0];
    if (rt) {
      const drv = assignWorkerDriver('Bestatter/in', 3200);
      const v = spawnVehicle('hearse', { x: rt.x, y: rt.y }, drv?.id ?? null, { color: '#18181b', state: 'parked' });
      if (drv) v.driverCitizenId = drv.id;
      v.destinationLabel = cem ? cem.name : 'Friedhof';
    }
  }

  // 3 Garbage Trucks (Müllabfuhr) & 2 Snowplows (Winterdienst) with real drivers!
  for (let i = 0; i < 3 && roadTiles.length > 0; i++) {
    const rt = roadTiles[Math.floor(rng() * roadTiles.length)];
    const drv = assignWorkerDriver('Müllwerker/in', 2850);
    const v = spawnVehicle('garbage_truck', { x: rt.x, y: rt.y }, drv?.id ?? null, { color: '#ea580c', state: 'driving' });
    if (drv) {
      v.driverCitizenId = drv.id;
      v.destinationLabel = 'Müllabfuhr-Tour';
      drv.inVehicleId = v.id;
    }
  }
  for (let i = 0; i < 2 && roadTiles.length > 0; i++) {
    const rt = roadTiles[Math.floor(rng() * roadTiles.length)];
    const drv = assignWorkerDriver('Winterdienst-Fahrer/in', 2950);
    const v = spawnVehicle('snowplow', { x: rt.x, y: rt.y }, drv?.id ?? null, { color: '#f97316', state: 'parked' });
    if (drv) {
      v.driverCitizenId = drv.id;
      v.destinationLabel = 'Winterdienst Bereitschaft';
    }
  }

  // 2 Rescue Helicopters (ADAC Christoph) at Hospitals + 1 Firefighting Helicopter (Löschhubschrauber) at Fire Station!
  const hospitals = buildings.filter((b) => b.type === 'hospital');
  const fireStations = buildings.filter((b) => b.type === 'fire_station');
  const helicopters: HelicopterEntity[] = [
    ...hospitals.slice(0, 2).map((h, idx) => ({
      id: `heli-${nextId++}`,
      kind: 'rescue' as const,
      x: (h.x + h.w * 0.5) * TILE_SIZE,
      y: (h.y + h.h * 0.5) * TILE_SIZE,
      altitude: 0,
      angle: idx * Math.PI,
      rotorPhase: 0,
      homeTile: { x: h.x, y: h.y },
      targetTile: null,
      assignedIncidentId: null,
      phase: 'idle' as const,
      timer: 0,
    })),
    ...fireStations.slice(0, 1).map((fs) => ({
      id: `heli-fire-${nextId++}`,
      kind: 'firefighting' as const,
      x: (fs.x + fs.w * 0.5) * TILE_SIZE,
      y: (fs.y + fs.h * 0.5) * TILE_SIZE,
      altitude: 0,
      angle: 0,
      rotorPhase: 0,
      homeTile: { x: fs.x, y: fs.y },
      targetTile: null,
      assignedIncidentId: null,
      phase: 'idle' as const,
      timer: 0,
    })),
  ];
  const graves: GraveRecord[] = [];
  const policeStations = buildings.filter((b) => b.type === 'police_station');
  for (let i = 0; i < 4; i++) {
    const ps = policeStations[i % Math.max(1, policeStations.length)];
    const rt = ps
      ? findNearestRoad({ width: GRID_W, height: GRID_H, tiles } as WorldState, { x: ps.x, y: ps.y }, 6) ?? roadTiles[0]
      : roadTiles[0];
    if (rt) {
      spawnVehicle('police_car', { x: rt.x, y: rt.y }, null);
    }
  }

  // Initial Airplane at Airport
  const airplanes: AirplaneEntity[] = airportTile
    ? [
        {
          id: `plane-${nextId++}`,
          x: (airportTile.x - 4) * TILE_SIZE,
          y: (airportTile.y - 2) * TILE_SIZE,
          angle: 0,
          altitude: 0,
          phase: 'taxiing',
          timer: 14,
        },
      ]
    : [];

  // 10. Politics & Initial Mayor
  const initialOrientation: PoliticalOrientation = pick(rng, ['center', 'left', 'right']);
  const cand = pick(rng, MAYOR_CANDIDATES[initialOrientation]);
  const mayor: MayorProfile = {
    name: cand.name,
    party: cand.party,
    orientation: initialOrientation,
    electedDay: 1,
    approval: 64,
    agenda: cand.agenda,
  };

  const world: WorldState = {
    seed,
    width: GRID_W,
    height: GRID_H,
    riverCount,
    tiles,
    buildings,
    districts,
    substationTiles,
    subwayLines,
    busLines,
    helicopters,
    graves,
    tornado: null,
    activeStrike: 'none',
    strikeTimer: 0,
    research: {
      points: 0,
      fusionGridUnlocked: false,
      eMobilityUnlocked: false,
      medBreakthroughUnlocked: false,
    },
    gentrifiedCount: 0,
    weddingsCount: 0,
    divorcesCount: 0,
    trialsCount: 0,
    airportTile,
    airplanes,
    citizens,
    vehicles,
    incidents: [],
    particles: [],
    powerEdges: [],
    sewageEdges: [],
    events: [
      {
        id: `ev-${nextId++}`,
        timeLabel: '08:30',
        text: `Metropole mit Umland, Flughafen, U-Bahn & Polizei unter Bürgermeister ${mayor.name} eröffnet.`,
        severity: 'info',
        tileX: cx,
        tileY: cy,
      },
    ],
    history: [],
    politics: {
      mayor,
      nextElectionDay: 10,
      electionHistory: [{ day: 1, winner: mayor.name, party: mayor.party, voteShare: 46 }],
      voteProjection: { left: 32, center: 36, right: 32 },
      lastPolicyNote: `${mayor.name} startet mit Fokus auf: ${mayor.agenda}.`,
    },
    newspaper: {
      issueNumber: 1,
      day: 1,
      weekdayLabel: 'Montag',
      seasonLabel: 'Frühling',
      mayorSummary: `${mayor.name} (${mayor.party})`,
      weatherBrief: 'Sonnig',
      articles: [],
    },
    recentHeadlines: [],
    activeCityEvent: null,
    cityEventCooldown: 28,
    evacuationTimer: 0,
    day: 1,
    timeOfDay: 8.5,
    season: 'spring',
    weather: 'sun',
    weatherTimer: 95,
    lightningFlash: 0,
    speedMultiplier: 1,
    treasury: 95000,
    powerDemandMW: 0,
    powerCapacityMW: 0,
    powerUsagePct: 0,
    blackoutTiles: 0,
    sewageDemand: 0,
    sewageCapacity: 0,
    sewageUsagePct: 0,
    unservicedSewageTiles: 0,
    deathsCount: 0,
    birthsCount: 0,
    arrestsCount: 0,
    finesCollected: 0,
    monopolyOwnerName: null,
    settings: {
      taxRate: 12,
      speedLimit: 50,
      talkativeness: 60,
      disasterRate: 35,
      emergencyBudget: 100,
      laws: {
        freeTransit: false,
        nightCurfew: false,
        greenEnergySubsidy: false,
        carFreeCenter: false,
        universalHealthcare: false,
        strictPolicing: false,
        festivalCulture: false,
      },
    },
    elapsedRealSeconds: 0,
    economyTimer: 0,
    payrollTimer: 0,
    renewalTimer: 0,
    incidentTimer: 0,
    historyTimer: 0,
    nextId,
    soundQueue: [],
    terrainDirty: true,
  };

  // Prime initial driving paths for active commercial/transit vehicles
  for (const v of world.vehicles) {
    if (v.state === 'driving' && roadTiles.length > 4) {
      const dest = roadTiles[Math.floor(rng() * roadTiles.length)];
      const p = findRoadPath(world, { x: Math.floor(v.x / TILE_SIZE), y: Math.floor(v.y / TILE_SIZE) }, { x: dest.x, y: dest.y }, { maxSteps: 1400 });
      if (p.length >= 2) {
        v.path = p;
        v.pathIndex = 0;
        v.destinationTile = { x: dest.x, y: dest.y };
      }
    }
  }

  world.newspaper = generateNewspaperEdition(world);
  return world;
}

function pickJobForWorkBuilding(
  rng: () => number,
  bType: BuildingTileType,
  idx: number
): { job: string; salary: number } {
  if (idx % 32 === 0) return { job: 'Firmen-CEO', salary: 7600 };
  switch (bType) {
    case 'hospital':
    case 'doctor':
      return { job: pick(rng, ['Oberärztin', 'Facharzt', 'Krankenpfleger', 'Notfallsanitäterin']), salary: 4900 };
    case 'pharmacy':
      return { job: 'Apotheker/in', salary: 3800 };
    case 'police_station':
      return { job: pick(rng, ['Polizeikommissarin', 'Streifenpolizist', 'Kriminalbeamter']), salary: 3400 };
    case 'school':
    case 'kindergarten':
      return { job: pick(rng, ['Gymnasiallehrerin', 'Erzieher/in', 'Dozent']), salary: 3300 };
    case 'factory':
      return { job: pick(rng, ['Industriemechaniker', 'Schichtleiterin', 'LKW-Disponent']), salary: 2550 };
    case 'farm':
      return { job: pick(rng, ['Landwirt/in', 'Bio-Gärtner']), salary: 2450 };
    case 'cafe':
      return { job: pick(rng, ['Barista', 'Konditorin', 'Gastronom']), salary: 2150 };
    case 'shop':
    case 'market':
      return { job: pick(rng, ['Einzelhändler/in', 'Marktkauffrau', 'Filialleiter']), salary: 2400 };
    case 'casino':
      return { job: pick(rng, ['Croupier', 'Casino-Manager']), salary: 3200 };
    case 'gym':
      return { job: 'Fitnesstrainer/in', salary: 2600 };
    case 'car_dealership':
      return { job: pick(rng, ['Automobilverkäufer/in', 'KFZ-Meister', 'Autohaus-Leiter']), salary: 3450 };
    case 'sewage_plant':
    case 'pump_station':
      return { job: pick(rng, ['Abwassertechniker/in', 'Umweltingenieur']), salary: 3250 };
    case 'substation':
      return { job: 'Netztechniker/in', salary: 3650 };
    case 'hotel':
      return { job: pick(rng, ['Hotelmanagerin', 'Concierge']), salary: 3100 };
    default:
      return {
        job: pick(rng, ['Architektin', 'Softwareentwickler', 'Steuerberaterin', 'Freelancer', 'Projektmanagerin', 'Ingenieur']),
        salary: 3900,
      };
  }
}

function buildSchedule(archetype: CitizenArchetype, traits: CitizenTraits): ScheduleSlot[] {
  const shift = traits.chronotype === 'early' ? -0.9 : traits.chronotype === 'nightowl' ? 1.15 : 0;
  const clampH = (h: number) => Math.max(0, Math.min(23.9, h));

  if (archetype === 'student') {
    return [
      { startHour: 0, endHour: 7.0, kind: 'sleep', label: 'Schlafen' },
      { startHour: 7.0, endHour: 7.8, kind: 'breakfast', label: 'Frühstück' },
      { startHour: 7.8, endHour: 13.5, kind: 'work', label: 'Schule / Kita' },
      { startHour: 13.5, endHour: 17.5, kind: 'leisure_park', label: 'Spielen & Freizeit' },
      { startHour: 17.5, endHour: 20.5, kind: 'evening_home', label: 'Familienabend' },
      { startHour: 20.5, endHour: 24, kind: 'sleep', label: 'Nachtruhe' },
    ];
  }

  if (archetype === 'early_worker') {
    return [
      { startHour: 0, endHour: clampH(6 + shift), kind: 'sleep', label: 'Schlafen' },
      { startHour: clampH(6 + shift), endHour: clampH(7 + shift), kind: 'breakfast', label: 'Frühstück' },
      { startHour: clampH(7 + shift), endHour: clampH(12 + shift), kind: 'work', label: 'Frühschicht' },
      { startHour: clampH(12 + shift), endHour: clampH(13 + shift), kind: 'lunch', label: 'Mittagspause' },
      { startHour: clampH(13 + shift), endHour: clampH(16.5 + shift), kind: 'work', label: 'Arbeit' },
      { startHour: clampH(16.5 + shift), endHour: clampH(19.5 + shift), kind: 'errand', label: 'Einkauf / Gym / Freizeit' },
      { startHour: clampH(19.5 + shift), endHour: clampH(22 + shift), kind: 'evening_home', label: 'Feierabend' },
      { startHour: clampH(22 + shift), endHour: 24, kind: 'sleep', label: 'Nachtruhe' },
    ];
  }

  return [
    { startHour: 0, endHour: clampH(6.75 + shift), kind: 'sleep', label: 'Nachtruhe' },
    { startHour: clampH(6.75 + shift), endHour: clampH(8 + shift), kind: 'breakfast', label: 'Morgenroutine' },
    { startHour: clampH(8 + shift), endHour: clampH(12.25 + shift), kind: 'work', label: 'Vormittagsarbeit' },
    { startHour: clampH(12.25 + shift), endHour: clampH(13.5 + shift), kind: 'lunch', label: 'Mittagspause' },
    { startHour: clampH(13.5 + shift), endHour: clampH(17.25 + shift), kind: 'work', label: 'Nachmittagsarbeit' },
    {
      startHour: clampH(17.25 + shift),
      endHour: clampH(20.5 + shift),
      kind: traits.extroversion > 55 ? 'leisure_cafe' : 'errand',
      label: traits.extroversion > 55 ? 'Freunde & Ausgehen' : 'Einkauf & Freizeit',
    },
    { startHour: clampH(20.5 + shift), endHour: clampH(22.75 + shift), kind: 'evening_home', label: 'Abend zu Hause' },
    { startHour: clampH(22.75 + shift), endHour: 24, kind: 'sleep', label: 'Schlafen' },
  ];
}

export function nameForTile(type: TileType, rng: () => number, seq: number): string {
  switch (type) {
    case 'residential':
      return `${pick(rng, RES_SUBURB_NAMES)} ${(seq % 40) + 1}`;
    case 'office':
      return `${pick(rng, OFFICE_NAMES)} ${(seq % 14) + 1}`;
    case 'cafe':
      return pick(rng, CAFE_NAMES);
    case 'shop':
      return pick(rng, SHOP_NAMES);
    case 'hospital':
      return pick(rng, HOSPITAL_NAMES);
    case 'doctor':
      return pick(rng, DOCTOR_NAMES);
    case 'pharmacy':
      return pick(rng, PHARMACY_NAMES);
    case 'rehab':
      return pick(rng, REHAB_NAMES);
    case 'police_station':
      return pick(rng, POLICE_NAMES);
    case 'prison':
      return pick(rng, PRISON_NAMES);
    case 'school':
      return pick(rng, SCHOOL_NAMES);
    case 'kindergarten':
      return pick(rng, KINDERGARTEN_NAMES);
    case 'market':
      return pick(rng, MARKET_NAMES);
    case 'casino':
      return pick(rng, CASINO_NAMES);
    case 'gym':
      return pick(rng, GYM_NAMES);
    case 'parking_garage':
      return pick(rng, PARKING_NAMES);
    case 'subway_station':
      return `U-Bahnhof ${seq}`;
    case 'hotel':
      return pick(rng, HOTEL_NAMES);
    case 'culture':
      return pick(rng, CULTURE_NAMES);
    case 'landmark':
      return 'Historisches Wahrzeichen';
    case 'park':
      return pick(rng, PARK_NAMES);
    case 'forest':
      return 'Stadtwald';
    case 'river':
      return 'Flusslauf';
    case 'bridge':
      return 'Flussbrücke';
    case 'plaza':
      return 'Stadtplatz';
    case 'road':
      return 'Stadtstraße';
    case 'fire_station':
      return `Feuerwache ${(seq % 5) + 1}`;
    case 'power_plant':
      return `Heizkraftwerk ${(seq % 4) + 1}`;
    case 'solar_park':
      return `Solarpark ${(seq % 6) + 1}`;
    case 'coal_plant':
      return `Kohlekraftwerk ${(seq % 4) + 1}`;
    case 'nuclear_plant':
      return `Kernkraftwerk ${(seq % 3) + 1}`;
    case 'substation':
      return `Umspannwerk ${(seq % 12) + 1}`;
    case 'sewage_plant':
      return `Klärwerk ${(seq % 6) + 1}`;
    case 'pump_station':
      return `Pumpwerk ${(seq % 10) + 1}`;
    case 'car_dealership':
      return `Autohaus ${(seq % 8) + 1}`;
    case 'cemetery':
      return `Friedhof ${(seq % 4) + 1}`;
    case 'bus_stop':
      return `Bushaltestelle ${(seq % 20) + 1}`;
    case 'crop_field':
      return 'Ackerfeld';
    case 'animal_farm':
      return `Tierfarm ${(seq % 6) + 1}`;
    case 'recycling_center':
      return `Wertstoffhof ${(seq % 4) + 1}`;
    case 'university':
      return `Universität ${(seq % 3) + 1}`;
    case 'stadium':
      return `Stadion Arena ${(seq % 3) + 1}`;
    case 'courthouse':
      return `Amtsgericht ${(seq % 3) + 1}`;
    case 'animal_shelter':
      return `Tierheim ${(seq % 4) + 1}`;
    case 'outdoor_pool':
      return `Freibad ${(seq % 4) + 1}`;
    case 'wind_turbine':
      return `Windkraftanlage ${(seq % 16) + 1}`;
    case 'factory':
      return pick(rng, FACTORY_NAMES);
    case 'farm':
      return pick(rng, FARM_NAMES);
    case 'airport':
      return 'Flughafen';
    case 'grass':
    default:
      return 'Grünfläche';
  }
}

export function recalcRoadIntersections(world: WorldState): void {
  const { width, height, tiles } = world;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const t = tiles[y * width + x];
      if (t.type !== 'road') {
        t.hasSignal = false;
        t.hasCrosswalk = false;
        if (t.type !== 'bridge') t.hasParkedCar = false;
        continue;
      }
      const n = y > 0 && isDrivableTile(tiles[(y - 1) * width + x]);
      const s = y < height - 1 && isDrivableTile(tiles[(y + 1) * width + x]);
      const w = x > 0 && isDrivableTile(tiles[y * width + (x - 1)]);
      const e = x < width - 1 && isDrivableTile(tiles[y * width + (x + 1)]);
      const deg = (n ? 1 : 0) + (s ? 1 : 0) + (w ? 1 : 0) + (e ? 1 : 0);
      const isRural =
        t.district === 'umland_west' ||
        t.district === 'umland_ost' ||
        t.district === 'flughafen_areal' ||
        t.district === 'stadtwald';
      const adjSignal =
        (y > 0 && tiles[(y - 1) * width + x].hasSignal) ||
        (x > 0 && tiles[y * width + (x - 1)].hasSignal);
      t.hasSignal = deg >= 3 && !t.isRoundabout && !isRural && !adjSignal;
      // Paint zebra crosswalks at urban intersections only (never spam every tile!)
      t.hasCrosswalk = !isRural && (t.hasSignal || (deg === 2 && (x + y) % 11 === 0));
      // Urban streetlamps every 3rd road tile (rural countryside stays naturally dark at night!)
      t.hasStreetLamp = !isRural && (x + y) % 3 === 0;
      if (t.hasSignal) t.hasParkedCar = false;
    }
  }
}
