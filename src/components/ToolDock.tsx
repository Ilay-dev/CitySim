import React, { useEffect, useState } from 'react';
import {
  Baby,
  Bike,
  Biohazard,
  Building2,
  Bus,
  Cable,
  Car,
  Coffee,
  Coins,
  Cross,
  Dices,
  Droplets,
  Dumbbell,
  Factory,
  Flame,
  Flower2,
  Footprints,
  Gauge,
  Gavel,
  GraduationCap,
  Hammer,
  Hand,
  HeartPulse,
  Home,
  Layers,
  Megaphone,
  Minus,
  ParkingSquare,
  PawPrint,
  Pill,
  Plus,
  Radiation,
  Recycle,
  Route,
  Scale,
  Search,
  Shield,
  ShoppingBag,
  Stethoscope,
  Store,
  Sun,
  Tornado,
  Tractor,
  TrafficCone,
  TrainFront,
  TreePine,
  Trees,
  Trophy,
  Waves,
  Wheat,
  Wind,
  Zap,
  ZapOff,
} from 'lucide-react';
import { RUMOR_CATALOG, RumorType, ToolMode, ViewMode } from '../sim/types';
import { SimIcon } from './SimIcon';

interface ToolDockProps {
  activeTool: ToolMode;
  activeRumor: RumorType;
  viewMode: ViewMode;
  undergroundXRay: boolean;
  tiltDisplay: number;
  zoomDisplay: number;
  onSelectTool: (tool: ToolMode) => void;
  onSelectRumor: (rumor: RumorType) => void;
  onSetViewMode: (mode: ViewMode) => void;
  onToggleXRay: () => void;
  onChangeTilt: (val: number) => void;
  onZoomBy: (factor: number) => void;
}

interface ToolDef {
  id: ToolMode;
  label: string;
  hint: string;
  icon: React.ReactNode;
  accent?: 'build' | 'hazard' | 'rumor' | 'bio';
}

type DockTab = 'city' | 'services' | 'infra' | 'events';

const CITY_TOOLS: ToolDef[] = [
  { id: 'road', label: 'Straße', hint: 'Straße bauen (2)', icon: <Route className="w-5 h-5 text-[#cbd5e1]" /> },
  { id: 'bike_lane', label: 'Radweg', hint: 'Radweg markieren', icon: <Bike className="w-5 h-5 text-[#2dd4bf]" /> },
  { id: 'crosswalk', label: 'Zebra', hint: 'Zebrastreifen', icon: <Footprints className="w-5 h-5 text-[#f8fafc]" /> },
  { id: 'residential', label: 'Wohnen', hint: 'Wohnhaus bauen', icon: <Home className="w-5 h-5 text-[#fb923c]" /> },
  { id: 'office', label: 'Büro', hint: 'Bürogebäude bauen', icon: <Building2 className="w-5 h-5 text-[#60a5fa]" /> },
  { id: 'shop', label: 'Laden', hint: 'Einzelhandel', icon: <ShoppingBag className="w-5 h-5 text-[#f472b6]" /> },
  { id: 'cafe', label: 'Café', hint: 'Café eröffnen (5)', icon: <Coffee className="w-5 h-5 text-[#d97706]" /> },
  { id: 'parking_garage', label: 'Parkhaus', hint: 'Parkhaus bauen', icon: <ParkingSquare className="w-5 h-5 text-[#38bdf8]" /> },
  { id: 'car_dealership', label: 'Autohaus', hint: 'Autohaus (2×2)', icon: <Car className="w-5 h-5 text-[#ef4444]" /> },
  { id: 'bus_stop', label: 'Bushalt', hint: 'Bushaltestelle', icon: <Bus className="w-5 h-5 text-[#facc15]" /> },
  { id: 'crop_field', label: 'Ackerfeld', hint: 'Weizen-/Gemüsefeld', icon: <Wheat className="w-5 h-5 text-[#eab308]" /> },
  { id: 'animal_farm', label: 'Tierfarm', hint: 'Bauernhof (2×2)', icon: <Tractor className="w-5 h-5 text-[#f97316]" /> },
];

const SERVICE_TOOLS: ToolDef[] = [
  { id: 'hospital', label: 'Klinikum', hint: 'Klinikum bauen', icon: <Cross className="w-5 h-5 text-[#ef4444]" /> },
  { id: 'doctor', label: 'Arzt', hint: 'Arztpraxis', icon: <Stethoscope className="w-5 h-5 text-[#38bdf8]" /> },
  { id: 'pharmacy', label: 'Apotheke', hint: 'Apotheke', icon: <Pill className="w-5 h-5 text-[#4ade80]" /> },
  { id: 'rehab', label: 'Entzug', hint: 'Entzugsklinik', icon: <HeartPulse className="w-5 h-5 text-[#fb7185]" /> },
  { id: 'police_station', label: 'Polizei', hint: 'Polizeiwache', icon: <Shield className="w-5 h-5 text-[#3b82f6]" /> },
  { id: 'prison', label: 'JVA', hint: 'Gefängnis', icon: <Gavel className="w-5 h-5 text-[#94a3b8]" /> },
  { id: 'kindergarten', label: 'Kita', hint: 'Kindergarten', icon: <Baby className="w-5 h-5 text-[#fb923c]" /> },
  { id: 'school', label: 'Schule', hint: 'Schule bauen', icon: <GraduationCap className="w-5 h-5 text-[#60a5fa]" /> },
  { id: 'gym', label: 'Gym', hint: 'Fitnessstudio', icon: <Dumbbell className="w-5 h-5 text-[#2dd4bf]" /> },
  { id: 'casino', label: 'Casino', hint: 'Grand Casino', icon: <Dices className="w-5 h-5 text-[#facc15]" /> },
  { id: 'market', label: 'Markt', hint: 'Markthalle', icon: <Store className="w-5 h-5 text-[#34d399]" /> },
  { id: 'cemetery', label: 'Friedhof', hint: 'Friedhof (3×2)', icon: <Flower2 className="w-5 h-5 text-[#a7f3d0]" /> },
  { id: 'university', label: 'Uni', hint: 'Universität (3×2)', icon: <GraduationCap className="w-5 h-5 text-[#fbbf24]" /> },
  { id: 'stadium', label: 'Stadion', hint: 'Stadion (4×3)', icon: <Trophy className="w-5 h-5 text-[#facc15]" /> },
  { id: 'courthouse', label: 'Gericht', hint: 'Amtsgericht (2×2)', icon: <Scale className="w-5 h-5 text-[#cbd5e1]" /> },
  { id: 'animal_shelter', label: 'Tierheim', hint: 'Tierheim (2×1)', icon: <PawPrint className="w-5 h-5 text-[#f59e0b]" /> },
  { id: 'outdoor_pool', label: 'Freibad', hint: 'Freibad (3×2)', icon: <Waves className="w-5 h-5 text-[#38bdf8]" /> },
  { id: 'recycling_center', label: 'Müllhof', hint: 'Wertstoffhof (2×2)', icon: <Recycle className="w-5 h-5 text-[#22c55e]" /> },
];

const INFRA_TOOLS: ToolDef[] = [
  { id: 'power_line', label: 'Leitung', hint: 'Erdkabel (Stadt) / Freileitung (Land)', icon: <Cable className="w-5 h-5 text-[#38bdf8]" /> },
  { id: 'substation', label: 'Umspannw.', hint: 'Umspannwerk (2×1)', icon: <Zap className="w-5 h-5 text-[#facc15]" /> },
  { id: 'sewage_pipe', label: 'Abwasser', hint: 'Abwasserkanal', icon: <Droplets className="w-5 h-5 text-[#14b8a6]" /> },
  { id: 'pump_station', label: 'Pumpwerk', hint: 'Abwasser-Pumpwerk', icon: <Gauge className="w-5 h-5 text-[#2dd4bf]" /> },
  { id: 'sewage_plant', label: 'Klärwerk', hint: 'Klärwerk (3×2)', icon: <Waves className="w-5 h-5 text-[#0d9488]" /> },
  { id: 'power', label: 'Windrad', hint: 'Windkraftanlage (6)', icon: <Wind className="w-5 h-5 text-[#e2e8f0]" /> },
  { id: 'solar_park', label: 'Solar', hint: 'Solarpark', icon: <Sun className="w-5 h-5 text-[#fbbf24]" /> },
  { id: 'coal_plant', label: 'Kohle', hint: 'Kohlekraftwerk', icon: <Factory className="w-5 h-5 text-[#94a3b8]" /> },
  { id: 'nuclear_plant', label: 'Atom 4×4', hint: 'Großes Atomkraftwerk (4×4)', icon: <Radiation className="w-5 h-5 text-[#a3e635]" />, accent: 'hazard' },
  { id: 'subway_station', label: 'U-Bahn', hint: 'U-Bahn-Station', icon: <TrainFront className="w-5 h-5 text-[#3b82f6]" /> },
  { id: 'park', label: 'Park', hint: 'Stadtpark (4)', icon: <Trees className="w-5 h-5 text-[#4ade80]" /> },
  { id: 'forest', label: 'Wald', hint: '3D-Wald pflanzen', icon: <TreePine className="w-5 h-5 text-[#22c55e]" /> },
  { id: 'river', label: 'Fluss', hint: 'Flusslauf malen', icon: <Waves className="w-5 h-5 text-[#0ea5e9]" /> },
  { id: 'signal', label: 'Kreisel', hint: 'Ampel / Kreisel (7)', icon: <TrafficCone className="w-5 h-5 text-[#fb923c]" /> },
  { id: 'demolish', label: 'Abriss', hint: 'Abriss (3)', icon: <Hammer className="w-5 h-5 text-[#f87171]" />, accent: 'hazard' },
];

const EVENT_TOOLS: ToolDef[] = [
  { id: 'fire', label: 'Feuer', hint: 'Brand entfachen (8)', icon: <Flame className="w-5 h-5 text-[#f97316]" />, accent: 'hazard' },
  { id: 'cut_power', label: 'Kappen', hint: 'Stromleitung kappen (9)', icon: <ZapOff className="w-5 h-5 text-[#ef4444]" />, accent: 'hazard' },
  { id: 'water_burst', label: 'Rohrbruch', hint: 'Wasserrohrbruch', icon: <Droplets className="w-5 h-5 text-[#38bdf8]" />, accent: 'hazard' },
  { id: 'epidemic', label: 'Seuche', hint: 'Seuche auslösen', icon: <Biohazard className="w-5 h-5 text-[#a3e635]" />, accent: 'bio' },
  { id: 'klimakleber', label: 'Kleber', hint: 'Klimakleber-Blockade', icon: <Hand className="w-5 h-5 text-[#fb923c]" />, accent: 'hazard' },
  { id: 'money_rain', label: 'Geldregen', hint: 'Geldregen (+5.000 €)', icon: <Coins className="w-5 h-5 text-[#facc15]" /> },
  { id: 'rumor', label: 'Trend', hint: 'Trend verbreiten (0)', icon: <Megaphone className="w-5 h-5 text-[#c084fc]" />, accent: 'rumor' },
  { id: 'tornado', label: 'Tornado', hint: '3D-Tornado auslösen', icon: <Tornado className="w-5 h-5 text-[#94a3b8]" />, accent: 'hazard' },
];

const CITY_IDS = new Set<ToolMode>(CITY_TOOLS.map((t) => t.id));
const SERVICE_IDS = new Set<ToolMode>(SERVICE_TOOLS.map((t) => t.id));
const INFRA_IDS = new Set<ToolMode>(INFRA_TOOLS.map((t) => t.id));
const EVENT_IDS = new Set<ToolMode>(EVENT_TOOLS.map((t) => t.id));
const RUMOR_LIST = Object.keys(RUMOR_CATALOG) as RumorType[];

export const ToolDock: React.FC<ToolDockProps> = ({
  activeTool,
  activeRumor,
  viewMode,
  undergroundXRay,
  tiltDisplay,
  zoomDisplay,
  onSelectTool,
  onSelectRumor,
  onSetViewMode,
  onToggleXRay,
  onChangeTilt,
  onZoomBy,
}) => {
  const [tab, setTab] = useState<DockTab>('city');

  useEffect(() => {
    if (EVENT_IDS.has(activeTool)) setTab('events');
    else if (INFRA_IDS.has(activeTool)) setTab('infra');
    else if (SERVICE_IDS.has(activeTool)) setTab('services');
    else if (CITY_IDS.has(activeTool)) setTab('city');
  }, [activeTool]);

  const tools =
    tab === 'city'
      ? CITY_TOOLS
      : tab === 'services'
        ? SERVICE_TOOLS
        : tab === 'infra'
          ? INFRA_TOOLS
          : EVENT_TOOLS;

  return (
    <div
      data-testid="tool-dock"
      className="pointer-events-none absolute bottom-3 left-3 right-3 z-20 flex flex-col items-center gap-0"
    >
      {/* Contextual 12-Trend Selector */}
      {activeTool === 'rumor' && (
        <div className="pointer-events-auto hud-panel mb-2 flex flex-wrap items-center justify-center gap-1 rounded-xl px-2.5 py-1.5 max-w-full">
          <span className="text-[11px] text-[#cbd5e1] pr-1">Trend:</span>
          {RUMOR_LIST.map((rId) => {
            const meta = RUMOR_CATALOG[rId];
            const selected = activeRumor === rId;
            return (
              <button
                key={rId}
                type="button"
                onClick={() => onSelectRumor(rId)}
                className={`px-2 py-1 text-[11px] rounded-lg flex items-center gap-1 border transition-colors ${
                  selected
                    ? 'bg-[#364458] border-[#f2c15a] text-white font-semibold'
                    : 'bg-[#17202c] border-white/10 text-[#9aa8bc] hover:text-white'
                }`}
              >
                <span style={{ color: meta.color }}>
                  <SimIcon icon={meta.icon} className="w-3 h-3" />
                </span>
                <span>{meta.label}</span>
              </button>
            );
          })}
        </div>
      )}

      {/* Folder-Style Category Tabs sitting neatly on top of the dock (matching mockup!) */}
      <div
        className="pointer-events-auto flex items-center gap-0.5 bg-[#1b2431]/92 backdrop-blur-md px-1.5 pt-1 rounded-t-xl border border-b-0 border-white/12"
        role="tablist"
        aria-label="Werkzeugkategorie"
      >
        {(
          [
            { id: 'city', label: 'Stadt', icon: <Home className="w-3 h-3 text-[#f2c15a]" /> },
            { id: 'services', label: 'Dienste', icon: <Zap className="w-3 h-3 text-[#fbbf24]" /> },
            { id: 'infra', label: 'Strom & Wasser', icon: <Droplets className="w-3 h-3 text-[#38bdf8]" /> },
            { id: 'events', label: 'Vorfälle', icon: <Flame className="w-3 h-3 text-[#f87171]" /> },
          ] as { id: DockTab; label: string; icon: React.ReactNode }[]
        ).map((item) => {
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setTab(item.id)}
              className={`px-3 py-1 rounded-t-lg text-[11.5px] font-medium transition-colors flex items-center gap-1.5 whitespace-nowrap ${
                active
                  ? 'bg-[#2c3849] text-white font-semibold border-t border-x border-white/15'
                  : 'text-[#9aa8bc] hover:text-white'
              }`}
            >
              {item.icon}
              <span>{item.label}</span>
            </button>
          );
        })}
      </div>

      {/* Unified Bottom Dock: Inspector + Tools + Integrated 3D/Ortho/2D + X-Ray + Tilt + Zoom! */}
      <div
        className="pointer-events-auto hud-panel flex items-center gap-2 rounded-2xl px-2.5 py-2 max-w-full"
        role="toolbar"
        aria-label="God-Mode Werkzeugleiste"
      >
        {/* Golden Inspector Button */}
        <button
          type="button"
          title="Bürger, Fahrzeuge oder Gebäude anklicken (1)"
          aria-pressed={activeTool === 'inspect'}
          onClick={() => onSelectTool('inspect')}
          className={`flex flex-col items-center justify-center px-3 py-1.5 rounded-xl min-w-[58px] transition-all shrink-0 ${
            activeTool === 'inspect'
              ? 'bg-gradient-to-b from-[#f5ca69] to-[#d99b34] text-[#171f2b] font-bold shadow-md'
              : 'bg-[#1a2330] text-[#cbd5e1] hover:text-white hover:bg-[#263345]'
          }`}
        >
          <Search className="w-5 h-5" />
          <span className="text-[10.5px] mt-0.5 leading-none">Inspektor</span>
        </button>

        {/* Scrollable Tool Icons Strip */}
        <div className="flex items-center gap-1 overflow-x-auto sim-scroll py-0.5">
          {tools.map((tool) => {
            const active = activeTool === tool.id;
            return (
              <button
                key={tool.id}
                type="button"
                title={tool.hint}
                aria-pressed={active}
                onClick={() => onSelectTool(tool.id)}
                className={`flex flex-col items-center justify-center px-2 py-1.5 rounded-xl min-w-[52px] transition-all shrink-0 ${
                  active
                    ? 'bg-[#3b4b63] ring-1 ring-[#f2c15a] text-white font-semibold'
                    : 'text-[#cbd5e1] hover:text-white hover:bg-white/8'
                }`}
              >
                {tool.icon}
                <span className="text-[10px] mt-1 leading-none whitespace-nowrap">{tool.label}</span>
              </button>
            );
          })}
        </div>

        <div className="h-11 w-px bg-white/12 shrink-0" />

        {/* Integrated Right View & Zoom Controls (Zero overlap on any screen!) */}
        <div
          data-testid="zoom-pill"
          className="flex flex-col gap-1.5 shrink-0 pl-0.5"
          role="group"
          aria-label="Ansicht und Zoom"
        >
          <div className="flex items-center gap-1.5">
            <div className="flex items-center gap-0.5 bg-[#161e29] p-0.5 rounded-lg border border-white/10">
              {(
                [
                  { id: 'perspective', label: '3D' },
                  { id: 'orthographic', label: 'Ortho' },
                  { id: '2d', label: '2D' },
                ] as { id: ViewMode; label: string }[]
              ).map((m) => (
                <button
                  key={m.id}
                  type="button"
                  data-testid={`viewmode-${m.id}`}
                  onClick={() => onSetViewMode(m.id)}
                  aria-pressed={viewMode === m.id}
                  className={`px-2 py-0.5 rounded-md text-[11px] font-semibold transition-all ${
                    viewMode === m.id
                      ? 'bg-[#f2c15a] text-[#171f2b]'
                      : 'text-[#9aa8bc] hover:text-white'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>

            {viewMode !== '2d' && (
              <button
                type="button"
                data-testid="xray-toggle"
                onClick={onToggleXRay}
                aria-pressed={undergroundXRay}
                title="Röntgen (X-Ray): Zeigt U-Bahn-Tunnel, Abwasserrohre & Erdkabel"
                className={`px-2 py-0.5 rounded-lg text-[10.5px] font-semibold flex items-center gap-1 border transition-all whitespace-nowrap ${
                  undergroundXRay
                    ? 'bg-[#0ea5e9] border-[#38bdf8] text-[#082f49]'
                    : 'bg-[#161e29] border-white/10 text-[#cbd5e1] hover:text-white'
                }`}
              >
                <Layers className="w-3 h-3" />
                <span>Röntgen (X-Ray)</span>
              </button>
            )}
          </div>

          <div className="flex items-center justify-between gap-2">
            {viewMode !== '2d' && (
              <label className="flex items-center gap-1.5 text-[10px] text-[#cbd5e1] whitespace-nowrap">
                <span>Neigung</span>
                <input
                  type="range"
                  min={0.05}
                  max={1}
                  step={0.02}
                  value={tiltDisplay}
                  onChange={(e) => onChangeTilt(Number(e.target.value))}
                  className="w-16 accent-[#f2c15a] cursor-pointer"
                  aria-label="Kameraneigung"
                />
              </label>
            )}

            <div className="flex items-center gap-1 bg-[#161e29] border border-white/10 rounded-lg px-1 py-0.5 ml-auto">
              <button
                type="button"
                onClick={() => onZoomBy(0.78)}
                aria-label="Herauszoomen"
                className="p-0.5 text-[#9aa8bc] hover:text-white"
              >
                <Minus className="w-3 h-3" />
              </button>
              <span data-testid="zoom-readout" className="font-mono text-[10.5px] text-white min-w-[32px] text-center">
                {zoomDisplay.toFixed(1)}x
              </span>
              <button
                type="button"
                onClick={() => onZoomBy(1.28)}
                aria-label="Hineinzoomen"
                className="p-0.5 text-[#9aa8bc] hover:text-white"
              >
                <Plus className="w-3 h-3" />
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
