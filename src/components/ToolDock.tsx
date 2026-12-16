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
  Megaphone,
  MousePointer,
  ParkingSquare,
  PawPrint,
  Pill,
  Radiation,
  Recycle,
  Route,
  Scale,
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
import { RUMOR_CATALOG, RumorType, ToolMode } from '../sim/types';
import { SimIcon } from './SimIcon';

interface ToolDockProps {
  activeTool: ToolMode;
  activeRumor: RumorType;
  onSelectTool: (tool: ToolMode) => void;
  onSelectRumor: (rumor: RumorType) => void;
}

interface ToolDef {
  id: ToolMode;
  label: string;
  hint: string;
  icon: React.ReactNode;
  accent?: 'build' | 'hazard' | 'rumor' | 'bio';
  mergeable?: boolean;
}

type DockTab = 'city' | 'services' | 'infra' | 'events';

const CITY_TOOLS: ToolDef[] = [
  {
    id: 'road',
    label: 'Straße',
    hint: 'Straße bauen — über Flüsse automatisch als Brücke (2)',
    icon: <Route className="w-4 h-4" />,
    accent: 'build',
  },
  {
    id: 'bike_lane',
    label: 'Radweg',
    hint: 'Radweg auf einer bestehenden Straße markieren',
    icon: <Bike className="w-4 h-4" />,
    accent: 'build',
  },
  {
    id: 'crosswalk',
    label: 'Zebra',
    hint: 'Zebrastreifen für sicheres Überqueren anlegen',
    icon: <Footprints className="w-4 h-4" />,
    accent: 'build',
  },
  {
    id: 'residential',
    label: 'Wohnen',
    hint: 'Wohnhaus bauen — angrenzende Häuser verschmelzen automatisch',
    icon: <Home className="w-4 h-4" />,
    accent: 'build',
    mergeable: true,
  },
  {
    id: 'office',
    label: 'Büro',
    hint: 'Bürogebäude bauen — verschmilzt mit Nachbarbüros',
    icon: <Building2 className="w-4 h-4" />,
    accent: 'build',
    mergeable: true,
  },
  {
    id: 'shop',
    label: 'Laden',
    hint: 'Einzelhandelsgeschäft — wird von LKW beliefert & kann gekauft werden',
    icon: <ShoppingBag className="w-4 h-4" />,
    accent: 'build',
    mergeable: true,
  },
  {
    id: 'cafe',
    label: 'Café',
    hint: 'Café eröffnen — hebt Bodenwert & zieht Bürger an (5)',
    icon: <Coffee className="w-4 h-4" />,
    accent: 'build',
    mergeable: true,
  },
  {
    id: 'parking_garage',
    label: 'Parkhaus',
    hint: 'Parkhaus bauen — entlastet Straßenparkplätze',
    icon: <ParkingSquare className="w-4 h-4" />,
    accent: 'build',
    mergeable: true,
  },
  {
    id: 'car_dealership',
    label: 'Autohaus',
    hint: 'Autohaus bauen (2×2) — Bürger kaufen hier neue Autos',
    icon: <Car className="w-4 h-4" />,
    accent: 'build',
  },
  {
    id: 'bus_stop',
    label: 'Bushalt',
    hint: 'Bushaltestelle auf einer Straße platzieren',
    icon: <Bus className="w-4 h-4" />,
    accent: 'build',
  },
  {
    id: 'crop_field',
    label: 'Ackerfeld',
    hint: 'Ländliches Weizen- & Gemüsefeld für Nahrungsversorgung',
    icon: <Wheat className="w-4 h-4" />,
    accent: 'build',
  },
  {
    id: 'animal_farm',
    label: 'Tierfarm',
    hint: 'Bauernhof mit Weide & Tieren (2×2) für Nahrung',
    icon: <Tractor className="w-4 h-4" />,
    accent: 'build',
  },
];

const SERVICE_TOOLS: ToolDef[] = [
  {
    id: 'hospital',
    label: 'Klinikum',
    hint: 'Klinikum bauen — heilt schwere Krankheiten, Geburten & RTW',
    icon: <Cross className="w-4 h-4" />,
    accent: 'build',
    mergeable: true,
  },
  {
    id: 'doctor',
    label: 'Arzt',
    hint: 'Arztpraxis bauen — stellt Rezepte für die Apotheke aus',
    icon: <Stethoscope className="w-4 h-4" />,
    accent: 'build',
  },
  {
    id: 'pharmacy',
    label: 'Apotheke',
    hint: 'Apotheke bauen — gibt Medikamente gegen Bezahlung aus',
    icon: <Pill className="w-4 h-4" />,
    accent: 'build',
  },
  {
    id: 'rehab',
    label: 'Entzug',
    hint: 'Entzugsklinik — behandelt suchtkranke Bürger',
    icon: <HeartPulse className="w-4 h-4" />,
    accent: 'build',
  },
  {
    id: 'police_station',
    label: 'Polizei',
    hint: 'Polizeiwache — Streifenwagen, Razzien & Bußgelder',
    icon: <Shield className="w-4 h-4" />,
    accent: 'build',
  },
  {
    id: 'prison',
    label: 'JVA',
    hint: 'Gefängnis — nimmt festgenommene Diebe, Dealer & Mobber auf',
    icon: <Gavel className="w-4 h-4" />,
    accent: 'build',
  },
  {
    id: 'kindergarten',
    label: 'Kita',
    hint: 'Kindergarten für Kleinkinder der Familien',
    icon: <Baby className="w-4 h-4" />,
    accent: 'build',
  },
  {
    id: 'school',
    label: 'Schule',
    hint: 'Schule bauen — für Kinder & Jugendliche',
    icon: <GraduationCap className="w-4 h-4" />,
    accent: 'build',
    mergeable: true,
  },
  {
    id: 'gym',
    label: 'Gym',
    hint: 'Fitnessstudio — verbessert Fitness & Dating-Chancen',
    icon: <Dumbbell className="w-4 h-4" />,
    accent: 'build',
  },
  {
    id: 'casino',
    label: 'Casino',
    hint: 'Grand Casino — Glücksspiel mit echten Einsätzen & Jackpots',
    icon: <Dices className="w-4 h-4" />,
    accent: 'build',
  },
  {
    id: 'market',
    label: 'Markt',
    hint: 'Markthalle — Einkauf & LKW-Belieferung',
    icon: <Store className="w-4 h-4" />,
    accent: 'build',
    mergeable: true,
  },
  {
    id: 'cemetery',
    label: 'Friedhof',
    hint: 'Friedhof (3×2) — für Beerdigungen, Leichenwagen & Grabbesuche',
    icon: <Flower2 className="w-4 h-4" />,
    accent: 'build',
  },
  {
    id: 'university',
    label: 'Uni',
    hint: 'Universität (3×2) — schaltet Forschung (Fusion, E-Mobilität, Medizin) frei',
    icon: <GraduationCap className="w-4 h-4" />,
    accent: 'build',
  },
  {
    id: 'stadium',
    label: 'Stadion',
    hint: 'Fußballstadion (4×3) — Live-Spiele am Wochenende',
    icon: <Trophy className="w-4 h-4" />,
    accent: 'build',
  },
  {
    id: 'courthouse',
    label: 'Gericht',
    hint: 'Amtsgericht (2×2) — Gerichtsprozesse, Urteile & Bußgelder',
    icon: <Scale className="w-4 h-4" />,
    accent: 'build',
  },
  {
    id: 'animal_shelter',
    label: 'Tierheim',
    hint: 'Tierheim (2×1) — Bürger adoptieren Hunde & gehen Gassi',
    icon: <PawPrint className="w-4 h-4" />,
    accent: 'build',
  },
  {
    id: 'outdoor_pool',
    label: 'Freibad',
    hint: 'Sommer-Freibad (3×2) — Badespaß bei Sonne & Hitzewelle',
    icon: <Waves className="w-4 h-4" />,
    accent: 'build',
  },
  {
    id: 'recycling_center',
    label: 'Müllhof',
    hint: 'Wertstoffhof & Müllabfuhr (2×2) — hält die Stadt sauber',
    icon: <Recycle className="w-4 h-4" />,
    accent: 'build',
  },
];

const INFRA_TOOLS: ToolDef[] = [
  {
    id: 'power_line',
    label: 'Leitung',
    hint: 'Stromleitung legen — in der Stadt unterirdisch (Erdkabel), auf dem Land oberirdisch (Freileitung)',
    icon: <Cable className="w-4 h-4" />,
    accent: 'build',
  },
  {
    id: 'substation',
    label: 'Umspannw.',
    hint: 'Umspannwerk bauen (2×1) — verbindet Überland-Freileitungen mit dem Stadtnetz',
    icon: <Zap className="w-4 h-4" />,
    accent: 'build',
  },
  {
    id: 'sewage_pipe',
    label: 'Abwasser',
    hint: 'Abwasserkanal verlegen — verbindet Gebäude mit Klärwerk & Pumpwerken',
    icon: <Droplets className="w-4 h-4" />,
    accent: 'build',
  },
  {
    id: 'pump_station',
    label: 'Pumpwerk',
    hint: 'Abwasser-Pumpwerk — steigert Kanalkapazität & Druck im Netz',
    icon: <Gauge className="w-4 h-4" />,
    accent: 'build',
  },
  {
    id: 'sewage_plant',
    label: 'Klärwerk',
    hint: 'Klärwerk bauen (3×2) — reinigt Abwasser für ganze Stadtteile',
    icon: <Waves className="w-4 h-4" />,
    accent: 'build',
  },
  {
    id: 'power',
    label: 'Windrad',
    hint: 'Windkraftanlage — sauberer Strom (6)',
    icon: <Wind className="w-4 h-4" />,
    accent: 'build',
  },
  {
    id: 'solar_park',
    label: 'Solar',
    hint: 'Solarpark — hohe Leistung bei Sonne & Hitzewelle',
    icon: <Sun className="w-4 h-4" />,
    accent: 'build',
  },
  {
    id: 'coal_plant',
    label: 'Kohle',
    hint: 'Kohlekraftwerk — günstig & stark, erhöht aber Lärm/Abgase',
    icon: <Factory className="w-4 h-4" />,
    accent: 'build',
  },
  {
    id: 'nuclear_plant',
    label: 'Atom 4×4',
    hint: 'Großes Atomkraftwerk (4×4) — enorme Leistung, große Sperrzone bei Kernschmelze!',
    icon: <Radiation className="w-4 h-4" />,
    accent: 'hazard',
  },
  {
    id: 'subway_station',
    label: 'U-Bahn',
    hint: 'U-Bahn-Station im Stadtgebiet bauen (nicht im ländlichen Umland)',
    icon: <TrainFront className="w-4 h-4" />,
    accent: 'build',
  },
  {
    id: 'park',
    label: 'Park',
    hint: 'Stadtpark anlegen — hebt Bodenwert & Erholung (4)',
    icon: <Trees className="w-4 h-4" />,
    accent: 'build',
  },
  {
    id: 'forest',
    label: 'Wald',
    hint: 'Dichten 3D-Wald pflanzen',
    icon: <TreePine className="w-4 h-4" />,
    accent: 'build',
  },
  {
    id: 'river',
    label: 'Fluss',
    hint: 'Flusslauf malen — Straßen werden automatisch zu Brücken',
    icon: <Waves className="w-4 h-4" />,
    accent: 'build',
  },
  {
    id: 'signal',
    label: 'Kreisel',
    hint: 'Ampel umschalten / Kreisverkehr bauen (7)',
    icon: <TrafficCone className="w-4 h-4" />,
    accent: 'build',
  },
  {
    id: 'demolish',
    label: 'Abriss',
    hint: 'Gebäude, Brücke oder Kachel abreißen (3)',
    icon: <Hammer className="w-4 h-4" />,
    accent: 'hazard',
  },
];

const EVENT_TOOLS: ToolDef[] = [
  {
    id: 'fire',
    label: 'Feuer',
    hint: 'Brand entfachen — Feuerwehr rückt mit Sirene aus (8)',
    icon: <Flame className="w-4 h-4" />,
    accent: 'hazard',
  },
  {
    id: 'cut_power',
    label: 'Kappen',
    hint: 'Stromleitung kappen — löst lokalen Blackout aus (9)',
    icon: <ZapOff className="w-4 h-4" />,
    accent: 'hazard',
  },
  {
    id: 'water_burst',
    label: 'Rohrbruch',
    hint: 'Wasserrohrbruch auf der Straße auslösen',
    icon: <Droplets className="w-4 h-4" />,
    accent: 'hazard',
  },
  {
    id: 'epidemic',
    label: 'Seuche',
    hint: 'Ansteckende Krankheit im Viertel auslösen',
    icon: <Biohazard className="w-4 h-4" />,
    accent: 'bio',
  },
  {
    id: 'klimakleber',
    label: 'Kleber',
    hint: 'Klimakleber-Blockade auf eine Straße setzen — Stau & Polizei!',
    icon: <Hand className="w-4 h-4" />,
    accent: 'hazard',
  },
  {
    id: 'money_rain',
    label: 'Geldregen',
    hint: 'Geldregen über Bürgern und Stadtkasse auslösen',
    icon: <Coins className="w-4 h-4" />,
    accent: 'build',
  },
  {
    id: 'rumor',
    label: 'Trend',
    hint: 'Einen von 12 Trends oder Gerüchten verbreiten (0)',
    icon: <Megaphone className="w-4 h-4" />,
    accent: 'rumor',
  },
  {
    id: 'tornado',
    label: 'Tornado',
    hint: 'Ziehenden 3D-Tornado auslösen — beschädigt Dächer & Wälder!',
    icon: <Tornado className="w-4 h-4" />,
    accent: 'hazard',
  },
];

const CITY_IDS = new Set<ToolMode>(CITY_TOOLS.map((t) => t.id));
const SERVICE_IDS = new Set<ToolMode>(SERVICE_TOOLS.map((t) => t.id));
const INFRA_IDS = new Set<ToolMode>(INFRA_TOOLS.map((t) => t.id));
const EVENT_IDS = new Set<ToolMode>(EVENT_TOOLS.map((t) => t.id));
const MERGEABLE_IDS = new Set<ToolMode>(
  [...CITY_TOOLS, ...SERVICE_TOOLS].filter((t) => t.mergeable).map((t) => t.id)
);

const RUMOR_LIST = Object.keys(RUMOR_CATALOG) as RumorType[];

export const ToolDock: React.FC<ToolDockProps> = ({
  activeTool,
  activeRumor,
  onSelectTool,
  onSelectRumor,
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
  const showMergeHint = MERGEABLE_IDS.has(activeTool);

  return (
    <div
      data-testid="tool-dock"
      className="pointer-events-none absolute bottom-3 left-3 right-80 z-20 flex flex-col items-start lg:items-center gap-2"
    >
      {/* Contextual 12-Trend / Rumor Selector */}
      {activeTool === 'rumor' && (
        <div
          className="pointer-events-auto flex flex-wrap items-center justify-center gap-1 bg-[#11151d]/95 border border-[#2a3446] rounded-xl px-2.5 py-2 shadow-2xl max-w-full"
          role="group"
          aria-label="Trend oder Gerücht auswählen"
        >
          <span className="text-[11px] text-[#94a3b8] pr-1 whitespace-nowrap shrink-0">
            Trend:
          </span>
          {RUMOR_LIST.map((rId) => {
            const meta = RUMOR_CATALOG[rId];
            const selected = activeRumor === rId;
            return (
              <button
                key={rId}
                type="button"
                title={meta.shortDesc}
                onClick={(e) => {
                  e.currentTarget.blur();
                  onSelectRumor(rId);
                }}
                aria-pressed={selected}
                className={`px-2 py-1 text-[11px] rounded-lg transition-colors whitespace-nowrap shrink-0 flex items-center gap-1 border ${
                  selected
                    ? 'bg-[#242e40] border-[#e0a230] text-[#f8fafc] font-medium'
                    : 'bg-[#0b0f15] border-[#202938] text-[#9aa7ba] hover:text-[#f1f5f9] hover:border-[#344259]'
                }`}
              >
                <span style={{ color: meta.color }} aria-hidden="true">
                  <SimIcon icon={meta.icon} className="w-3 h-3" />
                </span>
                <span>{meta.label}</span>
              </button>
            );
          })}
        </div>
      )}

      {/* Subtle Merge-Hint Ribbon */}
      {showMergeHint && (
        <div className="pointer-events-none px-3 py-1 rounded-lg bg-[#11151d]/90 border border-[#263040] text-[11px] text-[#cbd5e1] shadow-lg">
          Ziehen zum Bauen · Angrenzende Gebäude gleichen Typs verschmelzen automatisch
        </div>
      )}

      {/* Main Studio Tool Dock */}
      <div
        className="pointer-events-auto hud-panel flex items-center gap-1.5 rounded-2xl px-2 py-1.5 max-w-full overflow-x-auto sim-scroll"
        role="toolbar"
        aria-label="God-Mode Werkzeugleiste"
      >
        {/* Persistent Inspector */}
        <button
          type="button"
          title="Bürger, Fahrzeuge oder Gebäude anklicken — bei Bürgern direkte God-Mode-Aktionen (1)"
          aria-pressed={activeTool === 'inspect'}
          onClick={(e) => {
            e.currentTarget.blur();
            onSelectTool('inspect');
          }}
          className={`flex flex-col items-center justify-center px-2.5 py-1.5 rounded-xl min-w-[50px] transition-all whitespace-nowrap shrink-0 ${
            activeTool === 'inspect'
              ? 'hud-active font-semibold'
              : 'text-[#a3b1c4] hover:text-[#f8fafc] hover:bg-white/8'
          }`}
        >
          <MousePointer className="w-4 h-4" />
          <span className="text-[10px] mt-0.5 leading-none">Inspektor</span>
        </button>

        <div className="h-8 w-px bg-white/10 shrink-0" aria-hidden="true" />

        {/* 4-Category Mode Selector */}
        <div
          className="hud-well flex items-center gap-0.5 p-0.5 rounded-xl shrink-0"
          role="tablist"
          aria-label="Werkzeugkategorie"
        >
          {(
            [
              { id: 'city', label: 'Stadt' },
              { id: 'services', label: 'Dienste' },
              { id: 'infra', label: 'Strom & Abwasser' },
              { id: 'events', label: 'Vorfälle' },
            ] as { id: DockTab; label: string }[]
          ).map((item) => {
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={(e) => {
                  e.currentTarget.blur();
                  setTab(item.id);
                }}
                className={`px-2 py-1.5 rounded-lg text-[11px] font-medium transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? 'bg-[#232d3f] text-[#f8fafc]'
                    : 'text-[#7e8ca0] hover:text-[#d1dbe8]'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </div>

        <div className="h-8 w-px bg-[#242e3e] shrink-0" aria-hidden="true" />

        {/* Active Category Tool Buttons */}
        <div className="flex items-center gap-0.5">
          {tools.map((tool) => {
            const active = activeTool === tool.id;
            const activeBg =
              tool.accent === 'hazard'
                ? 'bg-[#c53a35] text-[#ffffff]'
                : tool.accent === 'bio'
                  ? 'bg-[#65a30d] text-[#0c1206]'
                  : tool.accent === 'rumor'
                    ? 'bg-[#7c4ba8] text-[#ffffff]'
                    : 'hud-active';
            return (
              <button
                key={tool.id}
                type="button"
                title={tool.hint}
                aria-pressed={active}
                onClick={(e) => {
                  e.currentTarget.blur();
                  onSelectTool(tool.id);
                }}
                className={`flex flex-col items-center justify-center px-1.5 py-1.5 rounded-xl min-w-[44px] transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? `${activeBg} font-semibold`
                    : 'text-[#9aa7ba] hover:text-[#f1f5f9] hover:bg-[#1a2230]'
                }`}
              >
                {tool.icon}
                <span className="text-[10px] mt-0.5 leading-none">{tool.label}</span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
};
