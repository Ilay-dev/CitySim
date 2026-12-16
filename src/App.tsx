import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Box, Compass, Eye, Layers, Minus, Plus } from 'lucide-react';
import { generateCity } from './sim/cityGenerator';
import { generateNewspaperEdition } from './sim/newspaper';
import {
  applyCitizenGodAction,
  applyGodTool,
  computeCityStats,
  getInspectorSnapshot,
  recalculatePowerGrid,
  recordHistoryPoint,
  resolveActiveStrike,
  runMayorElection,
  stepWorld,
  triggerCityEvent,
  updateEconomy,
} from './sim/simulation';
import { renderWorld, screenToWorld } from './sim/renderer';
import { CityThreeRenderer } from './sim/renderer3d';
import { soundEngine } from './sim/sound';
import {
  ACTIVITY_ZOOM_THRESHOLD,
  CameraState,
  CitizenGodAction,
  CityEventType,
  CityStats,
  EventEntry,
  GRID_H,
  GRID_W,
  HistoryPoint,
  InspectorSnapshot,
  MAX_ZOOM,
  MIN_ZOOM,
  NewspaperEdition,
  OverlayMode,
  RumorType,
  SelectionTarget,
  SimulationSettings,
  SpeedMultiplier,
  TILE_SIZE,
  ToolMode,
  ViewMode,
  WeatherType,
  WorldState,
} from './sim/types';
import { TopBar } from './components/TopBar';
import { ToolDock } from './components/ToolDock';
import { Sidebar } from './components/Sidebar';
import { InspectorCard } from './components/InspectorCard';
import { NewspaperModal } from './components/NewspaperModal';

const DEFAULT_SETTINGS: SimulationSettings = {
  taxRate: 14,
  speedLimit: 50,
  talkativeness: 54,
  disasterRate: 24,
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
};

function createInitialWorld(): WorldState {
  const world = generateCity();
  recalculatePowerGrid(world);
  updateEconomy(world, 2.5, true);
  recordHistoryPoint(world);
  world.elapsedRealSeconds += 0.1;
  recordHistoryPoint(world);
  return world;
}

const OVERLAY_LEGENDS: Record<
  Exclude<OverlayMode, 'normal'>,
  { title: string; items: { color: string; label: string }[] }
> = {
  traffic: {
    title: 'Verkehr, Radwege & Staus',
    items: [
      { color: '#22c55e', label: 'Frei' },
      { color: '#f59e0b', label: 'Dicht / Baustelle' },
      { color: '#ef4444', label: 'Stau / Blockade' },
      { color: '#38bdf8', label: 'Radweg' },
    ],
  },
  land_value: {
    title: 'Grundstückspreise & Zustand',
    items: [
      { color: '#7a7594', label: 'Günstig / Verfall' },
      { color: '#8ea86b', label: 'Mittel' },
      { color: '#46c878', label: 'Luxus / Top-Lage' },
    ],
  },
  power: {
    title: 'Stromnetz (Erdkabel & Freileitung) & Abwasser',
    items: [
      { color: '#38bdf8', label: 'Erdkabel (Stadt)' },
      { color: '#facc15', label: 'Freileitung (Land) / Umspannw.' },
      { color: '#14b8a6', label: 'Abwasserkanal / Klärwerk' },
      { color: '#ef4444', label: 'Blackout / Überlast' },
    ],
  },
  transit: {
    title: 'ÖPNV, U-Bahn & Flughafen',
    items: [
      { color: '#2563eb', label: 'U1 Ost–West (Stadt)' },
      { color: '#16a34a', label: 'U2 Nord–Süd (Stadt)' },
      { color: '#f59e0b', label: 'Regionalbus / Flughafen' },
    ],
  },
  health: {
    title: 'Medizin, Apotheken & Infekte',
    items: [
      { color: '#34d399', label: 'Klinikum / Arzt / Apotheke' },
      { color: '#a3e635', label: 'Infiziert / Ansteckend' },
      { color: '#ef4444', label: 'Schwerkrank / Krise' },
    ],
  },
  crime: {
    title: 'Polizei, Kriminalität & Justiz',
    items: [
      { color: '#3b82f6', label: 'Polizeiwache / Streife' },
      { color: '#f59e0b', label: 'Verdacht / Bußgeld' },
      { color: '#ef4444', label: 'Tatort / Razzia / JVA' },
    ],
  },
  rumors: {
    title: 'Trends, Gerüchte & Stimmung',
    items: [
      { color: '#34d399', label: 'Positiver Trend' },
      { color: '#f59e0b', label: 'Hype / Casino' },
      { color: '#ef4444', label: 'Panik / Protest' },
    ],
  },
};

const PAINTABLE_TOOLS = new Set<ToolMode>([
  'road',
  'bike_lane',
  'crosswalk',
  'demolish',
  'park',
  'forest',
  'river',
  'residential',
  'office',
  'shop',
  'cafe',
  'hospital',
  'doctor',
  'pharmacy',
  'rehab',
  'police_station',
  'prison',
  'school',
  'kindergarten',
  'gym',
  'casino',
  'market',
  'parking_garage',
  'subway_station',
  'power',
  'power_line',
  'sewage_pipe',
  'pump_station',
  'crop_field',
  'solar_park',
  'coal_plant',
  'fire',
  'epidemic',
]);

function pickSelectionAt(world: WorldState, wx: number, wy: number, zoom: number): SelectionTarget | null {
  const hitRadius = Math.max(12, Math.min(26, 20 / Math.max(0.45, zoom)));

  // 1. Citizens first (prioritize visible outside citizens)
  let bestCitizenId: string | null = null;
  let bestCitizenDist = hitRadius;
  for (const c of world.citizens) {
    if (c.insideBuilding) continue;
    const d = Math.hypot(c.x - wx, c.y - wy);
    if (d < bestCitizenDist) {
      bestCitizenDist = d;
      bestCitizenId = c.id;
    }
  }
  if (bestCitizenId) return { kind: 'citizen', id: bestCitizenId };

  // 2. Vehicles
  let bestVehId: string | null = null;
  let bestVehDist = Math.max(16, hitRadius * 1.15);
  for (const v of world.vehicles) {
    const d = Math.hypot(v.x - wx, v.y - wy);
    if (d < bestVehDist) {
      bestVehDist = d;
      bestVehId = v.id;
    }
  }
  if (bestVehId) return { kind: 'vehicle', id: bestVehId };

  // 3. Tile / Building
  const tx = Math.floor(wx / TILE_SIZE);
  const ty = Math.floor(wy / TILE_SIZE);
  if (tx >= 0 && tx < world.width && ty >= 0 && ty < world.height) {
    return { kind: 'tile', id: `${tx},${ty}` };
  }
  return null;
}

export default function App() {
  const worldRef = useRef<WorldState>(createInitialWorld());
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const glCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const threeRef = useRef<CityThreeRenderer | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);

  const cameraRef = useRef<CameraState>({
    x: GRID_W * TILE_SIZE * 0.5,
    y: GRID_H * TILE_SIZE * 0.5,
    zoom: 0.72,
    rotation: 0,
    tilt: 0.58,
  });

  const hoverWorldRef = useRef<{ x: number; y: number } | null>(null);
  const selectedRef = useRef<SelectionTarget | null>(null);
  const followingRef = useRef<boolean>(false);
  const toolRef = useRef<ToolMode>('inspect');
  const overlayRef = useRef<OverlayMode>('normal');
  const rumorRef = useRef<RumorType>('park_party');
  const viewModeRef = useRef<ViewMode>('perspective');
  const undergroundXRayRef = useRef<boolean>(false);
  const povActiveRef = useRef<boolean>(false);
  const keysPressedRef = useRef<Set<string>>(new Set());

  const dragRef = useRef<{
    active: boolean;
    mode: 'pan' | 'paint' | 'orbit';
    startX: number;
    startY: number;
    lastX: number;
    lastY: number;
    moved: boolean;
    lastTileKey: string;
  }>({
    active: false,
    mode: 'pan',
    startX: 0,
    startY: 0,
    lastX: 0,
    lastY: 0,
    moved: false,
    lastTileKey: '',
  });

  // React UI state (synced at ~4 Hz or immediately on user action)
  const [speed, setSpeed] = useState<SpeedMultiplier>(1);
  const [weather, setWeather] = useState<WeatherType>('sun');
  const [overlay, setOverlay] = useState<OverlayMode>('normal');
  const [tool, setTool] = useState<ToolMode>('inspect');
  const [activeRumor, setActiveRumor] = useState<RumorType>('park_party');
  const [viewMode, setViewMode] = useState<ViewMode>('perspective');
  const [undergroundXRay, setUndergroundXRay] = useState<boolean>(false);
  const [povActive, setPovActive] = useState<boolean>(false);
  const [tiltDisplay, setTiltDisplay] = useState<number>(0.58);
  const [muted, setMuted] = useState<boolean>(false);
  const [sidebarOpen, setSidebarOpen] = useState<boolean>(true);
  const [cinemaMode, setCinemaMode] = useState<boolean>(false);
  const [newspaperOpen, setNewspaperOpen] = useState<boolean>(false);
  const [following, setFollowing] = useState<boolean>(false);
  const [zoomDisplay, setZoomDisplay] = useState<number>(0.72);
  const [rotationDeg, setRotationDeg] = useState<number>(0);
  const [settings, setSettings] = useState<SimulationSettings>(() => ({ ...worldRef.current.settings }));
  const [stats, setStats] = useState<CityStats>(() => computeCityStats(worldRef.current));
  const [history, setHistory] = useState<HistoryPoint[]>(() => [...worldRef.current.history]);
  const [events, setEvents] = useState<EventEntry[]>(() => [...worldRef.current.events]);
  const [newspaper, setNewspaper] = useState<NewspaperEdition>(() => worldRef.current.newspaper);
  const [lastPolicyNote, setLastPolicyNote] = useState<string>(() => worldRef.current.politics.lastPolicyNote);
  const [inspector, setInspector] = useState<InspectorSnapshot | null>(null);

  const syncHudNow = useCallback(() => {
    const w = worldRef.current;
    setStats(computeCityStats(w));
    setWeather(w.weather);
    setSettings({ ...w.settings });
    setHistory([...w.history]);
    setEvents([...w.events]);
    setNewspaper(w.newspaper);
    setLastPolicyNote(w.politics.lastPolicyNote);
    setInspector(getInspectorSnapshot(w, selectedRef.current));
    setZoomDisplay(cameraRef.current.zoom);
    setTiltDisplay(cameraRef.current.tilt);
    const deg = Math.round(((cameraRef.current.rotation * 180) / Math.PI) % 360);
    setRotationDeg(deg);
  }, []);

  const fitCameraToCity = useCallback(() => {
    const stage = stageRef.current;
    const world = worldRef.current;
    const worldW = GRID_W * TILE_SIZE;
    const worldH = GRID_H * TILE_SIZE;
    const altstadt = world.districts.find((d) => d.id === 'altstadt');
    const centerX = altstadt ? (altstadt.x + 0.5) * TILE_SIZE : worldW * 0.5;
    const centerY = altstadt ? (altstadt.y + 0.5) * TILE_SIZE : worldH * 0.5;

    let zoom = 0.72;
    if (stage) {
      const rect = stage.getBoundingClientRect();
      if (rect.width > 100 && rect.height > 100) {
        const fitW = (rect.width - 28) / worldW;
        const fitH = (rect.height - 96) / worldH;
        zoom = Math.max(0.62, Math.min(0.88, Math.min(fitW, fitH) * 2.55));
      }
    }
    cameraRef.current = { x: centerX, y: centerY, zoom, rotation: 0, tilt: 0.58 };
    setZoomDisplay(zoom);
    setTiltDisplay(0.58);
    setRotationDeg(0);
    followingRef.current = false;
    setFollowing(false);
  }, []);

  const getWorldPosFromClient = useCallback((clientX: number, clientY: number) => {
    const canvas = canvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    const sx = clientX - rect.left;
    const sy = clientY - rect.top;
    if ((viewModeRef.current === 'perspective' || viewModeRef.current === 'orthographic') && threeRef.current) {
      return threeRef.current.screenToWorld(sx, sy, rect.width, rect.height, cameraRef.current, viewModeRef.current);
    }
    return screenToWorld(sx, sy, rect.width, rect.height, cameraRef.current);
  }, []);

  // Handlers
  const handleSpeedChange = useCallback((s: SpeedMultiplier) => {
    worldRef.current.speedMultiplier = s;
    setSpeed(s);
    document.body.dataset.state = s === 0 ? 'paused' : 'playing';
  }, []);

  const handleWeatherChange = useCallback(
    (wType: WeatherType) => {
      worldRef.current.weather = wType;
      worldRef.current.weatherTimer = 180;
      recalculatePowerGrid(worldRef.current);
      setWeather(wType);
      soundEngine.play('click');
      syncHudNow();
    },
    [syncHudNow]
  );

  const handleOverlayChange = useCallback((ov: OverlayMode) => {
    overlayRef.current = ov;
    setOverlay(ov);
    soundEngine.play('click');
  }, []);

  const handleSelectTool = useCallback((t: ToolMode) => {
    toolRef.current = t;
    setTool(t);
    soundEngine.play('click');
  }, []);

  const handleSelectRumor = useCallback((r: RumorType) => {
    rumorRef.current = r;
    setActiveRumor(r);
    soundEngine.play('click');
  }, []);

  const handleSetViewMode = useCallback((mode: ViewMode) => {
    viewModeRef.current = mode;
    setViewMode(mode);
    // Dispose Three.js immediately when entering 2D mode -> ZERO 3D GPU overhead in 2D!
    // Perspective & Orthographic both use real Three.js 3D (like Blender's Perspective / Ortho switch!)
    if (mode === '2d' && threeRef.current) {
      threeRef.current.dispose();
      threeRef.current = null;
    }
    worldRef.current.terrainDirty = true;
    soundEngine.play('click');
  }, []);

  const handleCycleViewMode = useCallback(() => {
    const next: ViewMode =
      viewModeRef.current === 'perspective'
        ? 'orthographic'
        : viewModeRef.current === 'orthographic'
          ? '2d'
          : 'perspective';
    handleSetViewMode(next);
  }, [handleSetViewMode]);

  const handleChangeTilt = useCallback((val: number) => {
    const clamped = Math.max(0.05, Math.min(1.0, val));
    cameraRef.current.tilt = clamped;
    setTiltDisplay(clamped);
  }, []);

  const handleResetRotation = useCallback(() => {
    cameraRef.current.rotation = 0;
    cameraRef.current.tilt = 0.58;
    setTiltDisplay(0.58);
    setRotationDeg(0);
    soundEngine.play('click');
  }, []);

  const handleZoomBy = useCallback((factor: number) => {
    const next = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, cameraRef.current.zoom * factor));
    cameraRef.current.zoom = next;
    setZoomDisplay(next);
    soundEngine.play('click');
  }, []);

  const handleToggleMute = useCallback(() => {
    const nextMuted = !soundEngine.isMuted();
    soundEngine.setMuted(nextMuted);
    setMuted(nextMuted);
  }, []);

  const handleToggleSidebar = useCallback(() => {
    setSidebarOpen((prev) => !prev);
    soundEngine.play('click');
  }, []);

  const handleToggleCinema = useCallback(() => {
    setCinemaMode((prev) => !prev);
    setNewspaperOpen(false);
    soundEngine.play('click');
  }, []);

  const handleOpenNewspaper = useCallback(() => {
    worldRef.current.newspaper = generateNewspaperEdition(worldRef.current);
    setNewspaper(worldRef.current.newspaper);
    setNewspaperOpen(true);
    soundEngine.play('click');
  }, []);

  const handleRefreshNewspaper = useCallback(() => {
    worldRef.current.newspaper = generateNewspaperEdition(worldRef.current);
    setNewspaper(worldRef.current.newspaper);
    soundEngine.play('click');
  }, []);

  const handleChangeSetting = useCallback(
    <K extends keyof SimulationSettings>(key: K, value: SimulationSettings[K]) => {
      worldRef.current.settings[key] = value;
      setSettings({ ...worldRef.current.settings });
      if (key === 'taxRate' || key === 'speedLimit' || key === 'emergencyBudget') {
        updateEconomy(worldRef.current, 0.35, true);
        syncHudNow();
      }
    },
    [syncHudNow]
  );

  const handleResetSettings = useCallback(() => {
    worldRef.current.settings = { ...DEFAULT_SETTINGS };
    setSettings({ ...DEFAULT_SETTINGS });
    updateEconomy(worldRef.current, 0.35, true);
    soundEngine.play('click');
    syncHudNow();
  }, [syncHudNow]);

  const handleTriggerElection = useCallback(() => {
    soundEngine.unlock();
    runMayorElection(worldRef.current);
    syncHudNow();
  }, [syncHudNow]);

  const handleTriggerCityEvent = useCallback(
    (type: CityEventType) => {
      soundEngine.unlock();
      const ev = triggerCityEvent(worldRef.current, type);
      if (ev) {
        followingRef.current = false;
        setFollowing(false);
        cameraRef.current.x = (ev.tileX + 0.5) * TILE_SIZE;
        cameraRef.current.y = (ev.tileY + 0.5) * TILE_SIZE;
        cameraRef.current.zoom = Math.max(cameraRef.current.zoom, 1.15);
        setZoomDisplay(cameraRef.current.zoom);
        if (type === 'flu_outbreak') {
          overlayRef.current = 'health';
          setOverlay('health');
        } else if (type === 'police_raid') {
          overlayRef.current = 'crime';
          setOverlay('crime');
        }
        syncHudNow();
      }
    },
    [syncHudNow]
  );

  const handleCitizenGodAction = useCallback(
    (citizenId: string, action: CitizenGodAction) => {
      soundEngine.unlock();
      const res = applyCitizenGodAction(worldRef.current, citizenId, action);
      if (res.removed) {
        selectedRef.current = null;
        followingRef.current = false;
        setFollowing(false);
      }
      if (res.acted) syncHudNow();
    },
    [syncHudNow]
  );

  const handleNewCity = useCallback(() => {
    const fresh = createInitialWorld();
    fresh.speedMultiplier = worldRef.current.speedMultiplier;
    fresh.settings = { ...worldRef.current.settings };
    worldRef.current = fresh;
    selectedRef.current = null;
    followingRef.current = false;
    setFollowing(false);
    setInspector(null);
    fitCameraToCity();
    soundEngine.play('build');
    syncHudNow();
  }, [fitCameraToCity, syncHudNow]);

  const handleJumpToTile = useCallback((tx: number, ty: number) => {
    followingRef.current = false;
    setFollowing(false);
    cameraRef.current.x = (tx + 0.5) * TILE_SIZE;
    cameraRef.current.y = (ty + 0.5) * TILE_SIZE;
    cameraRef.current.zoom = Math.max(cameraRef.current.zoom, 1.35);
    setZoomDisplay(cameraRef.current.zoom);
    selectedRef.current = { kind: 'tile', id: `${tx},${ty}` };
    setInspector(getInspectorSnapshot(worldRef.current, selectedRef.current));
    soundEngine.play('click');
  }, []);

  const handleSelectCitizen = useCallback((citizenId: string) => {
    const citizen = worldRef.current.citizens.find((c) => c.id === citizenId);
    if (!citizen) return;
    selectedRef.current = { kind: 'citizen', id: citizen.id };
    cameraRef.current.x = citizen.x;
    cameraRef.current.y = citizen.y;
    cameraRef.current.zoom = Math.max(cameraRef.current.zoom, 2.2);
    setZoomDisplay(cameraRef.current.zoom);
    followingRef.current = true;
    setFollowing(true);
    setInspector(getInspectorSnapshot(worldRef.current, selectedRef.current));
    soundEngine.play('click');
  }, []);

  const handleToggleFollow = useCallback(() => {
    followingRef.current = !followingRef.current;
    setFollowing(followingRef.current);
    if (followingRef.current) {
      cameraRef.current.zoom = Math.max(cameraRef.current.zoom, 2.0);
      setZoomDisplay(cameraRef.current.zoom);
    }
  }, []);

  const handleTogglePov = useCallback(() => {
    povActiveRef.current = !povActiveRef.current;
    setPovActive(povActiveRef.current);
    if (povActiveRef.current) {
      viewModeRef.current = 'perspective';
      setViewMode('perspective');
      followingRef.current = true;
      setFollowing(true);
    }
    soundEngine.play('click');
  }, []);

  const handleToggleUndergroundXRay = useCallback(() => {
    undergroundXRayRef.current = !undergroundXRayRef.current;
    setUndergroundXRay(undergroundXRayRef.current);
    soundEngine.play('click');
  }, []);

  const handleResolveStrike = useCallback(() => {
    if (resolveActiveStrike(worldRef.current)) syncHudNow();
  }, [syncHudNow]);

  const handleCloseInspector = useCallback(() => {
    selectedRef.current = null;
    followingRef.current = false;
    povActiveRef.current = false;
    setFollowing(false);
    setPovActive(false);
    setInspector(null);
  }, []);

  // Main Canvas Mount, ResizeObserver, Keyboard & 60 FPS Simulation Loop
  useEffect(() => {
    document.body.dataset.state = 'playing';
    fitCameraToCity();

    const canvas = canvasRef.current;
    const stage = stageRef.current;
    if (!canvas || !stage) return;

    let canvasCssW = stage.clientWidth;
    let canvasCssH = stage.clientHeight;

    const resizeCanvas = () => {
      const rect = stage.getBoundingClientRect();
      canvasCssW = Math.max(1, Math.floor(rect.width));
      canvasCssH = Math.max(1, Math.floor(rect.height));
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.floor(canvasCssW * dpr);
      canvas.height = Math.floor(canvasCssH * dpr);
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      }
      if (threeRef.current) {
        threeRef.current.resize(canvasCssW, canvasCssH);
      }
    };

    resizeCanvas();
    const ro = new ResizeObserver(resizeCanvas);
    ro.observe(stage);

    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return;

      const k = e.key.toLowerCase();
      keysPressedRef.current.add(k);

      if (k === ' ') {
        e.preventDefault();
        const next: SpeedMultiplier = worldRef.current.speedMultiplier === 0 ? 1 : 0;
        handleSpeedChange(next);
      } else if (k === 'm') {
        handleToggleMute();
      } else if (k === 'v') {
        handleCycleViewMode();
      } else if (k === 'c') {
        handleToggleCinema();
      } else if (k === 'z') {
        setNewspaperOpen((prev) => {
          if (!prev) {
            worldRef.current.newspaper = generateNewspaperEdition(worldRef.current);
            setNewspaper(worldRef.current.newspaper);
          }
          return !prev;
        });
      } else if (k === 'r') {
        fitCameraToCity();
      } else if (k === 'escape') {
        setNewspaperOpen(false);
        setCinemaMode(false);
        handleCloseInspector();
        handleSelectTool('inspect');
      } else if (k === '1') handleSelectTool('inspect');
      else if (k === '2') handleSelectTool('road');
      else if (k === '3') handleSelectTool('demolish');
      else if (k === '4') handleSelectTool('park');
      else if (k === '5') handleSelectTool('cafe');
      else if (k === '6') handleSelectTool('power');
      else if (k === '7') handleSelectTool('signal');
      else if (k === '8') handleSelectTool('fire');
      else if (k === '9') handleSelectTool('cut_power');
      else if (k === '0') handleSelectTool('rumor');
    };

    const onKeyUp = (e: KeyboardEvent) => {
      keysPressedRef.current.delete(e.key.toLowerCase());
    };

    const clearInputs = () => {
      keysPressedRef.current.clear();
      dragRef.current.active = false;
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', clearInputs);
    document.addEventListener('visibilitychange', clearInputs);

    let rafId = 0;
    let lastTs = performance.now();
    let hudSyncAccum = 0;

    const tick = (now: number) => {
      const rawDt = Math.min(0.05, Math.max(0.001, (now - lastTs) / 1000));
      lastTs = now;

      const world = worldRef.current;

      // 1. Advance simulation
      stepWorld(world, rawDt);

      // Drain audio cues + update adaptive living city ambience (#25)
      while (world.soundQueue.length > 0) {
        const cue = world.soundQueue.shift();
        if (cue) soundEngine.play(cue);
      }
      soundEngine.updateAmbience(
        cameraRef.current.zoom,
        world.timeOfDay,
        world.weather,
        world.speedMultiplier === 0,
        rawDt
      );

      // 2. Smooth camera-relative WASD/Arrow panning + Q/E gentle rotation
      const keys = keysPressedRef.current;
      const panSpeed = (620 / cameraRef.current.zoom) * rawDt;
      let screenDx = 0;
      let screenDy = 0;
      if (keys.has('w') || keys.has('arrowup')) screenDy -= panSpeed;
      if (keys.has('s') || keys.has('arrowdown')) screenDy += panSpeed;
      if (keys.has('a') || keys.has('arrowleft')) screenDx -= panSpeed;
      if (keys.has('d') || keys.has('arrowright')) screenDx += panSpeed;

      if (screenDx !== 0 || screenDy !== 0) {
        const cos = Math.cos(-cameraRef.current.rotation);
        const sin = Math.sin(-cameraRef.current.rotation);
        cameraRef.current.x += screenDx * cos - screenDy * sin;
        cameraRef.current.y += screenDx * sin + screenDy * cos;
        if (followingRef.current) {
          followingRef.current = false;
          setFollowing(false);
        }
      }
      if (keys.has('q')) {
        cameraRef.current.rotation -= rawDt * 1.15;
      }
      if (keys.has('e')) {
        cameraRef.current.rotation += rawDt * 1.15;
      }

      // 3. Auto-follow selected citizen / vehicle tightly in center
      if (followingRef.current && selectedRef.current) {
        let fx: number | null = null;
        let fy: number | null = null;
        if (selectedRef.current.kind === 'citizen') {
          const c = world.citizens.find((x) => x.id === selectedRef.current?.id);
          if (c) {
            fx = c.x;
            fy = c.y;
          }
        } else if (selectedRef.current.kind === 'vehicle') {
          const v = world.vehicles.find((x) => x.id === selectedRef.current?.id);
          if (v) {
            fx = v.x;
            fy = v.y;
          }
        }
        if (fx !== null && fy !== null) {
          const lerp = Math.min(1, rawDt * 10);
          cameraRef.current.x += (fx - cameraRef.current.x) * lerp;
          cameraRef.current.y += (fy - cameraRef.current.y) * lerp;
        } else {
          followingRef.current = false;
          setFollowing(false);
        }
      }

      // Clamp camera inside 148×108 metropolis + rural + airport bounds
      const maxX = GRID_W * TILE_SIZE + 320;
      const maxY = GRID_H * TILE_SIZE + 320;
      cameraRef.current.x = Math.max(-320, Math.min(maxX, cameraRef.current.x));
      cameraRef.current.y = Math.max(-320, Math.min(maxY, cameraRef.current.y));

      // 4. Render Frame: True Three.js 3D (Perspective OR Blender-style 3D Orthographic), ZERO 3D in 2D Mode!
      const ctx = canvas.getContext('2d');
      if (viewModeRef.current === 'perspective' || viewModeRef.current === 'orthographic') {
        const glCanvas = glCanvasRef.current;
        if (glCanvas && !threeRef.current) {
          threeRef.current = new CityThreeRenderer(glCanvas);
          threeRef.current.resize(canvasCssW, canvasCssH);
        }
        if (threeRef.current) {
          threeRef.current.render(
            world,
            {
              camera: cameraRef.current,
              projection: viewModeRef.current,
              undergroundXRay: undergroundXRayRef.current,
              povTarget: povActiveRef.current ? selectedRef.current : null,
              overlay: overlayRef.current,
              selection: selectedRef.current,
              activeTool: toolRef.current,
              hoverWorldPos: hoverWorldRef.current,
              viewportW: canvasCssW,
              viewportH: canvasCssH,
            },
            ctx
          );
        }
      } else {
        if (threeRef.current) {
          threeRef.current.dispose();
          threeRef.current = null;
        }
        if (ctx) {
          renderWorld(ctx, world, {
            camera: cameraRef.current,
            is3D: false,
            overlay: overlayRef.current,
            selection: selectedRef.current,
            activeTool: toolRef.current,
            hoverWorldPos: hoverWorldRef.current,
            viewportW: canvasCssW,
            viewportH: canvasCssH,
          });
        }
      }

      // 5. Throttled HUD sync (~4 Hz)
      hudSyncAccum += rawDt;
      if (hudSyncAccum >= 0.25) {
        hudSyncAccum = 0;
        syncHudNow();
      }

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(rafId);
      ro.disconnect();
      if (threeRef.current) {
        threeRef.current.dispose();
        threeRef.current = null;
      }
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', clearInputs);
      document.removeEventListener('visibilitychange', clearInputs);
    };
  }, [
    fitCameraToCity,
    handleCloseInspector,
    handleCycleViewMode,
    handleSelectTool,
    handleSpeedChange,
    handleToggleCinema,
    handleToggleMute,
    syncHudNow,
  ]);

  // Pointer Events on Canvas
  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    soundEngine.unlock();
    e.currentTarget.setPointerCapture(e.pointerId);

    // Middle Mouse Button OR Shift+Right/Left Drag -> Orbit Rotation (X) & 3D Tilt (Y)!
    if (e.button === 1 || (e.shiftKey && e.button === 0)) {
      e.preventDefault();
      dragRef.current = {
        active: true,
        mode: 'orbit',
        startX: e.clientX,
        startY: e.clientY,
        lastX: e.clientX,
        lastY: e.clientY,
        moved: false,
        lastTileKey: '',
      };
      return;
    }

    // Right click -> Pan camera
    if (e.button === 2) {
      dragRef.current = {
        active: true,
        mode: 'pan',
        startX: e.clientX,
        startY: e.clientY,
        lastX: e.clientX,
        lastY: e.clientY,
        moved: false,
        lastTileKey: '',
      };
      if (followingRef.current) {
        followingRef.current = false;
        setFollowing(false);
      }
      return;
    }

    // Left click -> Inspect or apply active God-Mode tool
    const pos = getWorldPosFromClient(e.clientX, e.clientY);
    const tx = Math.floor(pos.x / TILE_SIZE);
    const ty = Math.floor(pos.y / TILE_SIZE);

    if (toolRef.current === 'inspect') {
      const picked = pickSelectionAt(worldRef.current, pos.x, pos.y, cameraRef.current.zoom);
      selectedRef.current = picked;
      if (picked?.kind === 'citizen' || picked?.kind === 'vehicle') {
        followingRef.current = true;
        setFollowing(true);
      } else {
        followingRef.current = false;
        setFollowing(false);
      }
      setInspector(getInspectorSnapshot(worldRef.current, picked));
      soundEngine.play('click');
    } else {
      const res = applyGodTool(worldRef.current, toolRef.current, pos.x, pos.y, rumorRef.current);
      if (res.acted) {
        worldRef.current.terrainDirty = true;
        syncHudNow();
      }
    }

    const paintable = PAINTABLE_TOOLS.has(toolRef.current);

    dragRef.current = {
      active: true,
      mode: paintable ? 'paint' : 'pan',
      startX: e.clientX,
      startY: e.clientY,
      lastX: e.clientX,
      lastY: e.clientY,
      moved: false,
      lastTileKey: `${tx},${ty}`,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const pos = getWorldPosFromClient(e.clientX, e.clientY);
    hoverWorldRef.current = pos;

    if (!dragRef.current.active) return;

    const dx = e.clientX - dragRef.current.lastX;
    const dy = e.clientY - dragRef.current.lastY;

    if (dragRef.current.mode === 'orbit') {
      dragRef.current.lastX = e.clientX;
      dragRef.current.lastY = e.clientY;
      cameraRef.current.rotation += dx * 0.0065;
      cameraRef.current.tilt = Math.max(0.05, Math.min(1.0, cameraRef.current.tilt + dy * 0.0045));
      setTiltDisplay(cameraRef.current.tilt);
      const deg = Math.round(((cameraRef.current.rotation * 180) / Math.PI) % 360);
      setRotationDeg(deg);
      return;
    }

    if (dragRef.current.mode === 'pan') {
      const totalDist = Math.hypot(e.clientX - dragRef.current.startX, e.clientY - dragRef.current.startY);
      if (!dragRef.current.moved && totalDist < 5) return;
      dragRef.current.moved = true;
      dragRef.current.lastX = e.clientX;
      dragRef.current.lastY = e.clientY;
      if (Math.abs(dx) + Math.abs(dy) > 0.5) {
        const invZoom = 1 / cameraRef.current.zoom;
        const cos = Math.cos(-cameraRef.current.rotation);
        const sin = Math.sin(-cameraRef.current.rotation);
        const wdx = (-dx * cos + dy * sin) * invZoom;
        const wdy = (-dx * sin - dy * cos) * invZoom;
        cameraRef.current.x += wdx;
        cameraRef.current.y += wdy;
        if (followingRef.current) {
          followingRef.current = false;
          setFollowing(false);
        }
      }
    } else if (dragRef.current.mode === 'paint') {
      const tx = Math.floor(pos.x / TILE_SIZE);
      const ty = Math.floor(pos.y / TILE_SIZE);
      const key = `${tx},${ty}`;
      if (key !== dragRef.current.lastTileKey) {
        dragRef.current.lastTileKey = key;
        const res = applyGodTool(worldRef.current, toolRef.current, pos.x, pos.y, rumorRef.current);
        if (res.acted) {
          worldRef.current.terrainDirty = true;
          syncHudNow();
        }
      }
    }
  };

  const handlePointerUp = () => {
    dragRef.current.active = false;
  };

  const handlePointerLeave = () => {
    hoverWorldRef.current = null;
    dragRef.current.active = false;
  };

  const handleWheel = (e: React.WheelEvent<HTMLCanvasElement>) => {
    const before = getWorldPosFromClient(e.clientX, e.clientY);
    const factor = e.deltaY < 0 ? 1.15 : 0.87;
    const nextZoom = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, cameraRef.current.zoom * factor));
    cameraRef.current.zoom = nextZoom;
    setZoomDisplay(nextZoom);
    if (!followingRef.current) {
      const after = getWorldPosFromClient(e.clientX, e.clientY);
      cameraRef.current.x += before.x - after.x;
      cameraRef.current.y += before.y - after.y;
    }
  };

  const activeLegend = overlay !== 'normal' ? OVERLAY_LEGENDS[overlay] : null;
  const isDetailZoom = zoomDisplay >= ACTIVITY_ZOOM_THRESHOLD;

  return (
    <div className="w-screen h-screen flex overflow-hidden bg-[#0c1016]">
      {/* Left/Center Live True-3D Perspective Aerial City Stage */}
      <main
        ref={stageRef}
        className="relative flex-1 h-full overflow-hidden"
        aria-label="Interaktive Stadtkarte"
      >
        {/* WebGL Three.js Canvas — mounted in 3D Perspective & 3D Orthographic (Blender-style), ZERO WebGL in 2D! */}
        {(viewMode === 'perspective' || viewMode === 'orthographic') && (
          <canvas
            ref={glCanvasRef}
            data-testid="city-webgl-canvas"
            className="pointer-events-none absolute inset-0 block w-full h-full"
          />
        )}
        <canvas
          ref={canvasRef}
          data-testid="city-canvas"
          onMouseDown={(e) => {
            if (e.button === 1) e.preventDefault();
          }}
          onAuxClick={(e) => {
            if (e.button === 1) e.preventDefault();
          }}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerLeave={handlePointerLeave}
          onWheel={handleWheel}
          onContextMenu={(e) => e.preventDefault()}
          className={`relative z-[1] block w-full h-full touch-none ${
            tool === 'inspect' ? 'cursor-pointer' : 'cursor-crosshair'
          }`}
        />

        {/* Cinema Mode: Hide all chrome except one subtle Restore UI button */}
        {cinemaMode ? (
          <button
            type="button"
            data-testid="exit-cinema"
            onClick={handleToggleCinema}
            className="pointer-events-auto absolute bottom-4 right-4 z-30 flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#11151d]/80 hover:bg-[#1a2230]/95 border border-[#2b374b] text-xs font-medium text-[#e2e8f0] shadow-xl backdrop-blur-[2px] transition-colors"
          >
            <Eye className="w-3.5 h-3.5 text-[#e0a230]" />
            <span>UI einblenden</span>
          </button>
        ) : (
          <>
            {/* Top Bar */}
            <TopBar
              stats={stats}
              speed={speed}
              weather={weather}
              overlay={overlay}
              muted={muted}
              sidebarOpen={sidebarOpen}
              onSpeedChange={handleSpeedChange}
              onWeatherChange={handleWeatherChange}
              onOverlayChange={handleOverlayChange}
              onOpenNewspaper={handleOpenNewspaper}
              onToggleCinema={handleToggleCinema}
              onToggleMute={handleToggleMute}
              onResetCamera={fitCameraToCity}
              onToggleSidebar={handleToggleSidebar}
            />

            {/* Floating Live Inspector Card (incl. Individual Citizen God-Mode Actions & #15 POV Ride-Along!) */}
            <InspectorCard
              snapshot={inspector}
              following={following}
              povActive={povActive}
              onToggleFollow={handleToggleFollow}
              onTogglePov={handleTogglePov}
              onSelectCitizen={handleSelectCitizen}
              onCitizenGodAction={handleCitizenGodAction}
              onClose={handleCloseInspector}
            />

            {/* Contextual Overlay Legend */}
            {activeLegend && (
              <div
                className="pointer-events-none absolute bottom-20 left-3 z-10 bg-[#11151d]/95 border border-[#263040] rounded-xl px-3 py-2 shadow-xl space-y-1"
                aria-label={`Legende ${activeLegend.title}`}
              >
                <div className="text-[11px] font-semibold text-[#e2e8f0]">{activeLegend.title}</div>
                <div className="flex flex-wrap items-center gap-3 text-[11px] text-[#b0bac8]">
                  {activeLegend.items.map((item) => (
                    <span key={item.label} className="flex items-center gap-1.5 whitespace-nowrap">
                      <span
                        className="inline-block w-2.5 h-2.5 rounded-sm shrink-0"
                        style={{ backgroundColor: item.color }}
                        aria-hidden="true"
                      />
                      <span>{item.label}</span>
                    </span>
                  ))}
                </div>
              </div>
            )}

            {/* Bottom God-Mode Tool Dock */}
            <ToolDock
              activeTool={tool}
              activeRumor={activeRumor}
              onSelectTool={handleSelectTool}
              onSelectRumor={handleSelectRumor}
            />

            {/* Bottom-Right View Mode (3D Three.js / Ortho / 2D), Tilt & Deep-Zoom Pill */}
            <div
              data-testid="zoom-pill"
              className="pointer-events-auto hud-panel absolute bottom-20 right-3 2xl:bottom-3 z-20 flex items-center gap-1 rounded-2xl p-1.5"
              role="group"
              aria-label="Ansicht und Zoom"
            >
              <div className="hud-well flex items-center gap-0.5 p-0.5 rounded-xl">
                {(
                  [
                    { id: 'perspective', label: '3D', title: 'Echtes 3D-Perspektiv-Rendering (Three.js) mit Horizont & Neigung (V)' },
                    { id: 'orthographic', label: 'Ortho', title: 'Echte 3D-Orthografische Ansicht (wie in Blender, parallele Projektion)' },
                    { id: '2d', label: '2D', title: 'Reine 2D-Draufsicht (kein 3D-Rendering, maximale Performance)' },
                  ] as { id: ViewMode; label: string; title: string }[]
                ).map((m) => {
                  const active = viewMode === m.id;
                  return (
                    <button
                      key={m.id}
                      type="button"
                      data-testid={`viewmode-${m.id}`}
                      onClick={(e) => {
                        e.currentTarget.blur();
                        handleSetViewMode(m.id);
                      }}
                      aria-pressed={active}
                      title={m.title}
                      className={`px-2 py-1 rounded-lg text-[11px] font-mono font-semibold flex items-center gap-1 transition-all whitespace-nowrap ${
                        active
                          ? 'hud-active'
                          : 'text-[#a3b1c4] hover:text-[#f8fafc] hover:bg-white/8'
                      }`}
                    >
                      {m.id === 'perspective' && <Box className="w-3 h-3" />}
                      <span>{m.label}</span>
                    </button>
                  );
                })}
              </div>

              {(viewMode === 'perspective' || viewMode === 'orthographic') && (
                <>
                  <button
                    type="button"
                    data-testid="xray-toggle"
                    onClick={(e) => {
                      e.currentTarget.blur();
                      handleToggleUndergroundXRay();
                    }}
                    aria-pressed={undergroundXRay}
                    title="Untergrund-Ansicht (3D X-Ray): Zeigt U-Bahn-Tunnel, Züge, Abwasserrohre & Erdkabel"
                    className={`px-2 py-1 rounded-lg text-[11px] font-mono font-semibold flex items-center gap-1 transition-all whitespace-nowrap ${
                      undergroundXRay
                        ? 'bg-[#0ea5e9] text-[#082f49]'
                        : 'text-[#a3b1c4] hover:text-[#f8fafc] hover:bg-white/8'
                    }`}
                  >
                    <Layers className="w-3 h-3" />
                    <span>X-Ray</span>
                  </button>
                  <label
                    className="hidden sm:flex items-center gap-1 px-1.5 text-[10px] font-mono text-[#9aa7ba]"
                    title="Neigungswinkel (oder Mausrad / Shift+Ziehen)"
                  >
                    <span>Neig.</span>
                    <input
                      type="range"
                      min={0.05}
                      max={1}
                      step={0.02}
                      value={tiltDisplay}
                      onChange={(e) => handleChangeTilt(Number(e.target.value))}
                      className="w-12 accent-[#e0a230] cursor-pointer"
                      aria-label="Kameraneigung"
                    />
                  </label>
                </>
              )}

              {Math.abs(rotationDeg) >= 2 && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.currentTarget.blur();
                    handleResetRotation();
                  }}
                  title="Kameradrehung & Neigung auf Nordausrichtung zurücksetzen"
                  className="px-1.5 py-1.5 rounded-xl bg-[#1a2230] hover:bg-[#243045] text-[#cbd5e1] text-[10.5px] font-mono tabular-nums flex items-center gap-1"
                >
                  <Compass className="w-3 h-3 text-[#e0a230]" />
                  <span>{rotationDeg}°</span>
                </button>
              )}

              <div className="h-5 w-px bg-[#263040]" aria-hidden="true" />

              <button
                type="button"
                onClick={(e) => {
                  e.currentTarget.blur();
                  handleZoomBy(0.78);
                }}
                aria-label="Herauszoomen"
                title="Herauszoomen"
                className="p-1.5 rounded-xl text-[#9aa7ba] hover:text-[#f1f5f9] hover:bg-[#1a2230] transition-colors"
              >
                <Minus className="w-3.5 h-3.5" />
              </button>
              <span
                data-testid="zoom-readout"
                title={
                  isDetailZoom
                    ? 'Nahansicht (obere 10%): Live-Aktivitäten der Bürger sichtbar'
                    : 'Zoomstufe · Mausrad gedrückt halten: Kamera drehen & neigen'
                }
                className={`font-mono tabular-nums text-[11px] px-1 min-w-[36px] text-center whitespace-nowrap ${
                  isDetailZoom ? 'text-[#f3c25b] font-semibold' : 'text-[#9aa7ba]'
                }`}
              >
                {zoomDisplay.toFixed(1)}x
              </span>
              <button
                type="button"
                onClick={(e) => {
                  e.currentTarget.blur();
                  handleZoomBy(1.28);
                }}
                aria-label="Hineinzoomen"
                title="Hineinzoomen (bis 14.0x für Nahansicht auf Straßen- & Fassadenhöhe)"
                className="p-1.5 rounded-xl text-[#9aa7ba] hover:text-[#f1f5f9] hover:bg-[#1a2230] transition-colors"
              >
                <Plus className="w-3.5 h-3.5" />
              </button>
            </div>
          </>
        )}

        {/* Procedural Zero-AI Newspaper Modal (Der Stadtkurier) */}
        {newspaperOpen && (
          <NewspaperModal
            edition={newspaper}
            onRefresh={handleRefreshNewspaper}
            onClose={() => setNewspaperOpen(false)}
          />
        )}
      </main>

      {/* Collapsible Right Studio Control Drawer (hidden in Cinema Mode) */}
      {!cinemaMode && sidebarOpen && (
        <Sidebar
          stats={stats}
          settings={settings}
          history={history}
          events={events}
          newspaper={newspaper}
          lastPolicyNote={lastPolicyNote}
          onChangeSetting={handleChangeSetting}
          onResetSettings={handleResetSettings}
          onTriggerCityEvent={handleTriggerCityEvent}
          onTriggerElection={handleTriggerElection}
          onResolveStrike={handleResolveStrike}
          onOpenNewspaper={handleOpenNewspaper}
          onNewCity={handleNewCity}
          onJumpToTile={handleJumpToTile}
        />
      )}
    </div>
  );
}
