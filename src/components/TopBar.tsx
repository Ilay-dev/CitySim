import React, { useEffect, useRef, useState } from 'react';
import {
  Activity,
  Car,
  ChevronDown,
  Cloud,
  CloudFog,
  CloudLightning,
  CloudRain,
  Film,
  Flame,
  Map,
  MessageCircle,
  Newspaper,
  PanelRightClose,
  PanelRightOpen,
  Pause,
  RotateCcw,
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
  { id: 'normal', label: 'Karte', title: 'Standard-Kartenansicht', icon: <Map className="w-3.5 h-3.5" /> },
  { id: 'traffic', label: 'Verkehr', title: 'Verkehrsfluss, Staus & Radwege', icon: <Car className="w-3.5 h-3.5" /> },
  { id: 'land_value', label: 'Mieten', title: 'Mieten, Bodenwert & Verfall', icon: <TrendingUp className="w-3.5 h-3.5" /> },
  { id: 'power', label: 'Strom/Abwasser', title: 'Stromnetz (Erdkabel & Freileitungen), Umspannwerke & Abwassersystem', icon: <Zap className="w-3.5 h-3.5" /> },
  { id: 'transit', label: 'ÖPNV', title: 'U-Bahn-Netz (Innenstadt), Busse & Flughafen', icon: <TrainFront className="w-3.5 h-3.5" /> },
  { id: 'health', label: 'Medizin', title: 'Krankheiten, Kliniken, Ärzte & Apotheken', icon: <Activity className="w-3.5 h-3.5" /> },
  { id: 'crime', label: 'Polizei', title: 'Kriminalität, Razzien, Polizei & Gefängnis', icon: <Shield className="w-3.5 h-3.5" /> },
  { id: 'rumors', label: 'Trends', title: '12 Trends, Gerüchte & Stimmungen', icon: <MessageCircle className="w-3.5 h-3.5" /> },
];

const WEATHERS: { id: WeatherType; icon: React.ReactNode }[] = [
  { id: 'sun', icon: <Sun className="w-3.5 h-3.5 text-[#f5c451]" /> },
  { id: 'cloudy', icon: <Cloud className="w-3.5 h-3.5 text-[#cbd5e1]" /> },
  { id: 'rain', icon: <CloudRain className="w-3.5 h-3.5 text-[#60a5fa]" /> },
  { id: 'storm', icon: <CloudLightning className="w-3.5 h-3.5 text-[#a78bfa]" /> },
  { id: 'heatwave', icon: <Flame className="w-3.5 h-3.5 text-[#fb923c]" /> },
  { id: 'snow', icon: <Snowflake className="w-3.5 h-3.5 text-[#bae6fd]" /> },
  { id: 'fog', icon: <CloudFog className="w-3.5 h-3.5 text-[#94a3b8]" /> },
];

const SPEEDS: SpeedMultiplier[] = [0, 0.5, 1, 5, 30];

function speedTitle(s: SpeedMultiplier): string {
  if (s === 0) return 'Pause (Leertaste)';
  if (s === 0.5) return '0.5x — Zeitlupe';
  if (s === 1) return '1x — Echtzeit-Takt';
  return `${s}x Geschwindigkeit`;
}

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
    <header className="pointer-events-none absolute top-3 left-3 right-3 z-20 flex items-center justify-between gap-2">
      {/* Left Cluster: Speeds [Pause, 1x, 5x, 15x, 30x] · Clock & Season · 7-Weather Popover */}
      <div
        data-testid="topbar-left"
        className="pointer-events-auto flex items-center gap-1.5 bg-[#11151d]/95 border border-[#263040] rounded-xl px-1.5 py-1.5 shadow-xl shrink-0"
      >
        {/* Speed Segmented Control */}
        <div
          className="flex items-center gap-0.5 bg-[#0a0d13] p-0.5 rounded-lg border border-[#1f2735]"
          role="group"
          aria-label="Simulationsgeschwindigkeit"
        >
          {SPEEDS.map((s) => {
            const active = speed === s;
            return (
              <button
                key={s}
                type="button"
                title={speedTitle(s)}
                data-testid={`speed-${s}`}
                onClick={(e) => {
                  e.currentTarget.blur();
                  onSpeedChange(s);
                }}
                aria-label={s === 0 ? 'Pause' : `Geschwindigkeit ${s}x`}
                aria-pressed={active}
                className={`px-1.5 py-1 text-[11px] font-mono tabular-nums rounded-md transition-colors whitespace-nowrap shrink-0 flex items-center justify-center ${
                  active
                    ? 'bg-[#e0a230] text-[#0c1016] font-semibold'
                    : 'text-[#8e9bad] hover:text-[#f1f5f9] hover:bg-[#19202d]'
                }`}
              >
                {s === 0 ? <Pause className="w-3 h-3" /> : <span>{`${s}x`}</span>}
              </button>
            );
          })}
        </div>

        {/* Clean Unboxed Digital Clock + Weekday + Season */}
        <div
          className="flex items-center gap-1.5 text-xs whitespace-nowrap shrink-0 px-1"
          data-testid="sim-clock"
          title={`${stats.weekdayLabel}, Tag ${stats.day} · ${stats.seasonLabel} · ${stats.phaseLabel}`}
        >
          <span className="font-mono tabular-nums text-[12.5px] font-semibold text-[#f3f6fa]">
            {stats.timeLabel}
          </span>
          <span className="text-[#414d60]" aria-hidden="true">
            ·
          </span>
          <span
            className={`font-mono text-[11.5px] ${
              stats.isWeekend ? 'text-[#e0a230] font-medium' : 'text-[#9aa7ba]'
            }`}
          >
            {shortWeekday} T{stats.day}
          </span>
          <span className="hidden xl:inline text-[#414d60]" aria-hidden="true">
            ·
          </span>
          <span className="hidden xl:inline text-[11.5px] text-[#b4c0d0]">{stats.seasonLabel}</span>
        </div>

        <div className="h-4 w-px bg-[#263040]" aria-hidden="true" />

        {/* Compact 7-Weather Dropdown */}
        <div ref={weatherRef} className="relative">
          <button
            type="button"
            data-testid="weather-button"
            aria-expanded={weatherOpen}
            title={`Wetter: ${WEATHER_LABELS_DE[weather]} (klicken zum Wechseln)`}
            onClick={(e) => {
              e.currentTarget.blur();
              setWeatherOpen((prev) => !prev);
            }}
            className="flex items-center gap-1 px-2 py-1 rounded-lg bg-[#0a0d13] hover:bg-[#18202e] border border-[#1f2735] text-[11.5px] text-[#e2e8f0] transition-colors whitespace-nowrap"
          >
            {currentWeatherDef.icon}
            <span className="hidden 2xl:inline">{WEATHER_LABELS_DE[weather]}</span>
            <ChevronDown className="w-3 h-3 text-[#7e8ca0]" />
          </button>

          {weatherOpen && (
            <div
              role="menu"
              aria-label="Wetter auswählen"
              className="absolute left-0 top-full mt-2 w-40 rounded-xl bg-[#11151d]/98 border border-[#2a3548] p-1.5 shadow-2xl space-y-0.5 z-40"
            >
              {WEATHERS.map((w) => {
                const active = weather === w.id;
                return (
                  <button
                    key={w.id}
                    type="button"
                    role="menuitemradio"
                    aria-checked={active}
                    onClick={() => {
                      onWeatherChange(w.id);
                      setWeatherOpen(false);
                    }}
                    className={`w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-xs transition-colors ${
                      active
                        ? 'bg-[#232e42] text-[#f8fafc] font-medium'
                        : 'text-[#9aa7ba] hover:text-[#f1f5f9] hover:bg-[#18202d]'
                    }`}
                  >
                    {w.icon}
                    <span>{WEATHER_LABELS_DE[w.id]}</span>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Right Cluster: 8 Compact Map Lenses · Zeitung · Kinomodus · Reset · Sound · Drawer */}
      <div
        data-testid="topbar-right"
        className="pointer-events-auto flex items-center gap-1 bg-[#11151d]/95 border border-[#263040] rounded-xl px-1.5 py-1.5 shadow-xl shrink-0"
      >
        <div
          className="flex items-center gap-0.5 bg-[#0a0d13] p-0.5 rounded-lg border border-[#1f2735]"
          role="group"
          aria-label="Karten-Ebenen"
        >
          {OVERLAYS.map((ov) => {
            const active = overlay === ov.id;
            return (
              <button
                key={ov.id}
                type="button"
                title={ov.title}
                aria-label={ov.label}
                data-testid={`overlay-${ov.id}`}
                onClick={(e) => {
                  e.currentTarget.blur();
                  onOverlayChange(ov.id);
                }}
                aria-pressed={active}
                className={`px-1.5 py-1 text-[11px] rounded-md transition-colors whitespace-nowrap shrink-0 flex items-center gap-1 ${
                  active
                    ? 'bg-[#e0a230] text-[#0c1016] font-semibold'
                    : 'text-[#8e9bad] hover:text-[#f1f5f9] hover:bg-[#19202d]'
                }`}
              >
                {ov.icon}
                <span className={active ? 'inline' : 'hidden 2xl:inline'}>{ov.label}</span>
              </button>
            );
          })}
        </div>

        <div className="h-4 w-px bg-[#263040]" aria-hidden="true" />

        {/* Der Stadtkurier Newspaper */}
        <button
          type="button"
          data-testid="open-newspaper"
          onClick={(e) => {
            e.currentTarget.blur();
            onOpenNewspaper();
          }}
          aria-label="Stadtzeitung Der Stadtkurier öffnen"
          title="Der Stadtkurier — Aktuelle Stadtzeitung (Z)"
          className="px-1.5 py-1.5 rounded-lg text-[#d6e0ec] hover:text-[#ffffff] hover:bg-[#1b2333] transition-colors shrink-0 flex items-center gap-1 text-[11px]"
        >
          <Newspaper className="w-3.5 h-3.5 text-[#e0a230]" />
          <span className="hidden xl:inline">Zeitung</span>
        </button>

        {/* Cinema Mode */}
        <button
          type="button"
          data-testid="cinema-toggle"
          onClick={(e) => {
            e.currentTarget.blur();
            onToggleCinema();
          }}
          aria-label="Kinomodus aktivieren"
          title="Kinomodus — gesamte Oberfläche ausblenden (C)"
          className="p-1.5 rounded-lg text-[#8e9bad] hover:text-[#f1f5f9] hover:bg-[#1b2230] transition-colors shrink-0"
        >
          <Film className="w-3.5 h-3.5" />
        </button>

        <button
          type="button"
          onClick={(e) => {
            e.currentTarget.blur();
            onResetCamera();
          }}
          aria-label="Kamera zentrieren"
          title="Kamera, Drehung & Neigung zurücksetzen (R)"
          className="p-1.5 rounded-lg text-[#8e9bad] hover:text-[#f1f5f9] hover:bg-[#1b2230] transition-colors shrink-0"
        >
          <RotateCcw className="w-3.5 h-3.5" />
        </button>

        <button
          type="button"
          onClick={(e) => {
            e.currentTarget.blur();
            onToggleMute();
          }}
          aria-label={muted ? 'Ton einschalten' : 'Ton stummschalten'}
          aria-pressed={!muted}
          title={muted ? 'Ton & Stadt-Atmosphäre einschalten (M)' : 'Ton stummschalten (M)'}
          className={`p-1.5 rounded-lg transition-colors shrink-0 ${
            muted
              ? 'text-[#6e7b8f] hover:text-[#f1f5f9] hover:bg-[#1b2230]'
              : 'text-[#e0a230] hover:bg-[#1b2230]'
          }`}
        >
          {muted ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
        </button>

        <button
          type="button"
          onClick={(e) => {
            e.currentTarget.blur();
            onToggleSidebar();
          }}
          data-testid="sidebar-toggle"
          aria-label={sidebarOpen ? 'Steuerung ausblenden' : 'Steuerung einblenden'}
          aria-expanded={sidebarOpen}
          title={sidebarOpen ? 'Steuerung ausblenden' : 'Steuerung einblenden'}
          className={`px-2 py-1.5 rounded-lg text-[11px] font-medium transition-colors shrink-0 flex items-center gap-1 whitespace-nowrap ${
            sidebarOpen
              ? 'bg-[#202837] text-[#e2e8f0] hover:bg-[#2a3446]'
              : 'bg-[#e0a230] text-[#0c1016] font-semibold'
          }`}
        >
          {sidebarOpen ? (
            <PanelRightClose className="w-3.5 h-3.5" />
          ) : (
            <PanelRightOpen className="w-3.5 h-3.5" />
          )}
          <span className={sidebarOpen ? 'hidden 2xl:inline' : 'inline'}>Steuerung</span>
        </button>
      </div>
    </header>
  );
};
