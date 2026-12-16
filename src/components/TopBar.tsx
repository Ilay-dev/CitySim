import React, { useEffect, useRef, useState } from 'react';
import {
  Activity,
  Car,
  Cloud,
  CloudFog,
  CloudLightning,
  CloudRain,
  Film,
  Flame,
  Map,
  Newspaper,
  Pause,
  RotateCcw,
  Settings,
  Shield,
  Snowflake,
  Sun,
  TrainFront,
  TrendingUp,
  Volume2,
  VolumeX,
  Zap,
} from 'lucide-react';
import {
  CityStats,
  OverlayMode,
  SpeedMultiplier,
  WEATHER_LABELS_DE,
  WeatherType,
} from '../sim/types';

interface TopBarProps {
  stats: CityStats;
  speed: SpeedMultiplier;
  weather: WeatherType;
  overlay: OverlayMode;
  muted: boolean;
  sidebarOpen: boolean;
  onSpeedChange: (speed: SpeedMultiplier) => void;
  onWeatherChange: (weather: WeatherType) => void;
  onOverlayChange: (overlay: OverlayMode) => void;
  onOpenNewspaper: () => void;
  onToggleCinema: () => void;
  onToggleMute: () => void;
  onResetCamera: () => void;
  onToggleSidebar: () => void;
}

const OVERLAYS: { id: OverlayMode; label: string; title: string; icon: React.ReactNode }[] = [
  { id: 'normal', label: 'Karte', title: 'Standard-Kartenansicht', icon: <Map className="w-3.5 h-3.5 text-[#f2c15a]" /> },
  { id: 'traffic', label: 'Verkehr', title: 'Verkehrsfluss, Staus & Radwege', icon: <Car className="w-3.5 h-3.5 text-[#f87171]" /> },
  { id: 'land_value', label: 'Mieten', title: 'Mieten, Bodenwert & Verfall', icon: <TrendingUp className="w-3.5 h-3.5 text-[#fbbf24]" /> },
  { id: 'power', label: 'Strom & Wasser', title: 'Stromnetz (Erdkabel & Freileitungen), Umspannwerke & Abwasser', icon: <Zap className="w-3.5 h-3.5 text-[#38bdf8]" /> },
  { id: 'transit', label: 'ÖPNV', title: 'U-Bahn-Netz, Buslinien & Flughafen', icon: <TrainFront className="w-3.5 h-3.5 text-[#60a5fa]" /> },
  { id: 'health', label: 'Medizin', title: 'Krankheiten, Kliniken, Ärzte & Apotheken', icon: <Activity className="w-3.5 h-3.5 text-[#f43f5e]" /> },
  { id: 'crime', label: 'Polizei', title: 'Kriminalität, Razzien, Polizei & Gericht', icon: <Shield className="w-3.5 h-3.5 text-[#3b82f6]" /> },
  { id: 'rumors', label: 'Trends', title: '12 Trends, Gerüchte & Stimmungen', icon: <TrendingUp className="w-3.5 h-3.5 text-[#a78bfa]" /> },
];

const WEATHERS: { id: WeatherType; icon: React.ReactNode; bigIcon: React.ReactNode }[] = [
  { id: 'sun', icon: <Sun className="w-3.5 h-3.5 text-[#facc15]" />, bigIcon: <Sun className="w-7 h-7 text-[#facc15] drop-shadow-[0_0_8px_rgba(250,204,21,0.55)]" /> },
  { id: 'cloudy', icon: <Cloud className="w-3.5 h-3.5 text-[#cbd5e1]" />, bigIcon: <Cloud className="w-7 h-7 text-[#cbd5e1]" /> },
  { id: 'rain', icon: <CloudRain className="w-3.5 h-3.5 text-[#60a5fa]" />, bigIcon: <CloudRain className="w-7 h-7 text-[#60a5fa]" /> },
  { id: 'storm', icon: <CloudLightning className="w-3.5 h-3.5 text-[#a78bfa]" />, bigIcon: <CloudLightning className="w-7 h-7 text-[#a78bfa]" /> },
  { id: 'heatwave', icon: <Flame className="w-3.5 h-3.5 text-[#fb923c]" />, bigIcon: <Flame className="w-7 h-7 text-[#fb923c]" /> },
  { id: 'snow', icon: <Snowflake className="w-3.5 h-3.5 text-[#bae6fd]" />, bigIcon: <Snowflake className="w-7 h-7 text-[#bae6fd]" /> },
  { id: 'fog', icon: <CloudFog className="w-3.5 h-3.5 text-[#94a3b8]" />, bigIcon: <CloudFog className="w-7 h-7 text-[#94a3b8]" /> },
];

const SPEEDS: SpeedMultiplier[] = [0, 0.5, 1, 5, 30];

export const TopBar: React.FC<TopBarProps> = ({
  stats,
  speed,
  weather,
  overlay,
  muted,
  sidebarOpen,
  onSpeedChange,
  onWeatherChange,
  onOverlayChange,
  onOpenNewspaper,
  onToggleCinema,
  onToggleMute,
  onResetCamera,
  onToggleSidebar,
}) => {
  const [weatherOpen, setWeatherOpen] = useState(false);
  const weatherRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!weatherOpen) return;
    const onDocClick = (e: MouseEvent) => {
      if (weatherRef.current && !weatherRef.current.contains(e.target as Node)) {
        setWeatherOpen(false);
      }
    };
    window.addEventListener('mousedown', onDocClick);
    return () => window.removeEventListener('mousedown', onDocClick);
  }, [weatherOpen]);

  const currentWeatherDef = WEATHERS.find((w) => w.id === weather) ?? WEATHERS[0];
  const shortWeekday = stats.weekdayLabel.slice(0, 2);

  return (
    <header className="pointer-events-none absolute top-3 left-3 right-3 z-20 flex flex-wrap items-start justify-between gap-2.5">
      {/* Top-Left Compact Weather + Clock + Speed Card (matching mockup!) */}
      <div
        ref={weatherRef}
        data-testid="topbar-left"
        className="pointer-events-auto relative hud-panel rounded-2xl px-3 py-2 flex items-center gap-2.5 shrink-0"
      >
        <button
          type="button"
          data-testid="weather-button"
          onClick={(e) => {
            e.currentTarget.blur();
            setWeatherOpen((p) => !p);
          }}
          title={`Wetter: ${WEATHER_LABELS_DE[weather]} (klicken zum Wechseln)`}
          className="p-1 rounded-xl hover:bg-white/8 transition-colors shrink-0"
        >
          {currentWeatherDef.bigIcon}
        </button>

        <div className="flex flex-col gap-1.5">
          <div
            data-testid="sim-clock"
            className="flex items-center gap-1.5 text-[11.5px] text-[#e2e8f0] font-medium whitespace-nowrap"
          >
            <span className="font-mono font-semibold text-white">{stats.timeLabel}</span>
            <span className="text-white/30">·</span>
            <span className={stats.isWeekend ? 'text-[#f2c15a]' : 'text-[#cbd5e1]'}>
              {shortWeekday} T{stats.day}
            </span>
            <span className="text-white/30">·</span>
            <span className="text-[#cbd5e1]">{stats.seasonLabel}</span>
            <span className="text-white/30">·</span>
            <span className="text-[#cbd5e1]">{WEATHER_LABELS_DE[weather]}</span>
          </div>

          <div
            className="flex items-center gap-1"
            role="group"
            aria-label="Simulationsgeschwindigkeit"
          >
            {SPEEDS.map((s) => {
              const active = speed === s;
              return (
                <button
                  key={s}
                  type="button"
                  data-testid={`speed-${s}`}
                  onClick={(e) => {
                    e.currentTarget.blur();
                    onSpeedChange(s);
                  }}
                  aria-label={s === 0 ? 'Pause' : `Geschwindigkeit ${s}x`}
                  aria-pressed={active}
                  className={`px-2 py-0.5 text-[11px] font-mono font-semibold rounded-md transition-all whitespace-nowrap flex items-center justify-center ${
                    active
                      ? 'bg-[#f2c15a] text-[#18202c] shadow-sm'
                      : 'bg-[#1a2330]/90 text-[#9aa8bc] hover:text-white hover:bg-[#263345]'
                  }`}
                >
                  {s === 0 ? <Pause className="w-3 h-3" /> : `${s}x`}
                </button>
              );
            })}
          </div>
        </div>

        {weatherOpen && (
          <div
            role="menu"
            aria-label="Wetter auswählen"
            className="absolute left-0 top-full mt-2 w-40 rounded-xl hud-panel p-1.5 space-y-0.5 z-40"
          >
            {WEATHERS.map((w) => (
              <button
                key={w.id}
                type="button"
                onClick={() => {
                  onWeatherChange(w.id);
                  setWeatherOpen(false);
                }}
                className={`w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-xs transition-colors ${
                  weather === w.id
                    ? 'bg-white/15 text-white font-semibold'
                    : 'text-[#cbd5e1] hover:bg-white/8'
                }`}
              >
                {w.icon}
                <span>{WEATHER_LABELS_DE[w.id]}</span>
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Top-Center Floating Pill Bar (Map Lenses + Zeitung + Steuerung) */}
      <div
        data-testid="topbar-right"
        className="pointer-events-auto hud-panel rounded-xl px-1.5 py-1 flex items-center gap-0.5 max-w-full overflow-x-auto sim-scroll mx-auto"
      >
        {OVERLAYS.map((ov) => {
          const active = overlay === ov.id;
          return (
            <button
              key={ov.id}
              type="button"
              title={ov.title}
              data-testid={`overlay-${ov.id}`}
              onClick={(e) => {
                e.currentTarget.blur();
                onOverlayChange(ov.id);
              }}
              aria-pressed={active}
              className={`px-2 py-1.5 rounded-lg text-[11.5px] font-medium transition-all whitespace-nowrap shrink-0 flex items-center gap-1.5 ${
                active
                  ? 'bg-[#364458] text-white shadow-inner border border-white/15'
                  : 'text-[#cbd5e1] hover:text-white hover:bg-white/8'
              }`}
            >
              {ov.icon}
              <span>{ov.label}</span>
            </button>
          );
        })}

        <div className="h-4 w-px bg-white/12 mx-1 shrink-0" />

        <button
          type="button"
          data-testid="open-newspaper"
          onClick={(e) => {
            e.currentTarget.blur();
            onOpenNewspaper();
          }}
          title="Der Stadtkurier — Stadtzeitung im Vollbild (Z)"
          className="px-2 py-1.5 rounded-lg text-[11.5px] font-medium text-[#e2e8f0] hover:text-white hover:bg-white/10 transition-colors shrink-0 flex items-center gap-1.5 whitespace-nowrap"
        >
          <Newspaper className="w-3.5 h-3.5 text-[#f2ebd9]" />
          <span>Zeitung</span>
        </button>

        <button
          type="button"
          data-testid="sidebar-toggle"
          onClick={(e) => {
            e.currentTarget.blur();
            onToggleSidebar();
          }}
          title={sidebarOpen ? 'Steuerung ausblenden' : 'Steuerung einblenden'}
          className={`px-2 py-1.5 rounded-lg text-[11.5px] font-medium transition-colors shrink-0 flex items-center gap-1.5 whitespace-nowrap ${
            sidebarOpen ? 'bg-white/10 text-white' : 'text-[#cbd5e1] hover:text-white hover:bg-white/8'
          }`}
        >
          <Settings className="w-3.5 h-3.5 text-[#94a3b8]" />
          <span>Steuerung</span>
        </button>

        <div className="h-4 w-px bg-white/12 mx-0.5 shrink-0" />

        <button
          type="button"
          data-testid="cinema-toggle"
          onClick={onToggleCinema}
          title="Kinomodus (C)"
          className="p-1.5 rounded-lg text-[#94a3b8] hover:text-white hover:bg-white/8 shrink-0"
        >
          <Film className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onClick={onResetCamera}
          title="Kamera zurücksetzen (R)"
          className="p-1.5 rounded-lg text-[#94a3b8] hover:text-white hover:bg-white/8 shrink-0"
        >
          <RotateCcw className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onClick={onToggleMute}
          title={muted ? 'Ton einschalten (M)' : 'Ton stummschalten (M)'}
          className="p-1.5 rounded-lg text-[#94a3b8] hover:text-white hover:bg-white/8 shrink-0"
        >
          {muted ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5 text-[#f2c15a]" />}
        </button>
      </div>
    </header>
  );
};
