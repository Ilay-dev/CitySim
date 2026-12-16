import React from 'react';
import {
  Activity,
  Biohazard,
  Building2,
  Car,
  ChevronRight,
  Clock,
  Coins,
  Crosshair,
  Frown,
  HeartPulse,
  ShieldAlert,
  Skull,
  Smile,
  TrendingDown,
  User,
  Users,
  X,
} from 'lucide-react';
import { CitizenGodAction, InspectorSnapshot } from '../sim/types';
import { SimIcon } from './SimIcon';

interface InspectorCardProps {
  snapshot: InspectorSnapshot | null;
  following: boolean;
  povActive: boolean;
  onToggleFollow: () => void;
  onTogglePov: () => void;
  onSelectCitizen: (citizenId: string) => void;
  onCitizenGodAction: (citizenId: string, action: CitizenGodAction) => void;
  onClose: () => void;
}

const CITIZEN_GOD_BUTTONS: {
  action: CitizenGodAction;
  label: string;
  title: string;
  tone: 'neutral' | 'good' | 'warn' | 'danger';
  icon: React.ReactNode;
}[] = [
  {
    action: 'make_sick',
    label: 'Krank',
    title: 'Mit Krankheit infizieren',
    tone: 'warn',
    icon: <Biohazard className="w-3.5 h-3.5" />,
  },
  {
    action: 'heal',
    label: 'Heilen',
    title: 'Sofort heilen & von Sucht/Krise befreien',
    tone: 'good',
    icon: <HeartPulse className="w-3.5 h-3.5" />,
  },
  {
    action: 'make_unhappy',
    label: 'Krise',
    title: 'Unglücklich machen (Lebenskrise auslösen)',
    tone: 'warn',
    icon: <Frown className="w-3.5 h-3.5" />,
  },
  {
    action: 'make_happy',
    label: 'Glücklich',
    title: 'Sehr glücklich machen (trifft Freunde & datet)',
    tone: 'good',
    icon: <Smile className="w-3.5 h-3.5" />,
  },
  {
    action: 'give_money',
    label: '+10k €',
    title: '10.000 € schenken (kann Geschäfte kaufen)',
    tone: 'good',
    icon: <Coins className="w-3.5 h-3.5" />,
  },
  {
    action: 'make_poor',
    label: 'Armut',
    title: 'Vermögen entziehen (Obdachlosigkeit)',
    tone: 'warn',
    icon: <TrendingDown className="w-3.5 h-3.5" />,
  },
  {
    action: 'arrest',
    label: 'Polizei',
    title: 'Zur Fahndung ausschreiben & festnehmen',
    tone: 'neutral',
    icon: <ShieldAlert className="w-3.5 h-3.5" />,
  },
  {
    action: 'kill',
    label: 'Töten',
    title: 'Bürger sofort aus dem Leben entfernen',
    tone: 'danger',
    icon: <Skull className="w-3.5 h-3.5" />,
  },
];

export const InspectorCard: React.FC<InspectorCardProps> = ({
  snapshot,
  following,
  povActive,
  onToggleFollow,
  onTogglePov,
  onSelectCitizen,
  onCitizenGodAction,
  onClose,
}) => {
  if (!snapshot) return null;

  const EntityIcon =
    snapshot.kind === 'citizen'
      ? User
      : snapshot.kind === 'vehicle'
        ? Car
        : Building2;

  return (
    <div
      role="region"
      aria-label="Live-Inspektor"
      data-testid="inspector-card"
      className="pointer-events-auto hud-panel absolute top-16 left-3 z-20 w-[308px] max-h-[calc(100vh-164px)] overflow-y-auto sim-scroll rounded-2xl p-3.5 space-y-3"
    >
      {/* Header */}
      <div className="flex items-start justify-between gap-2 pb-2.5 border-b border-[#202938]">
        <div className="flex items-start gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-xl bg-[#192130] border border-[#2b374b] flex items-center justify-center text-[#e0a230] shrink-0 mt-0.5">
            <EntityIcon className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <h3 className="text-sm font-semibold text-[#f3f6fa] truncate">{snapshot.title}</h3>
            <p className="text-xs text-[#94a3b8] truncate">{snapshot.subtitle}</p>
            {snapshot.traits && snapshot.traits.length > 0 && (
              <p
                className="text-[11px] text-[#cbd5e1] truncate mt-1 font-medium"
                data-testid="citizen-traits"
              >
                {snapshot.traits.join(' · ')}
              </p>
            )}
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Inspektor schließen"
          className="p-1.5 rounded-lg text-[#8e9bad] hover:text-[#f1f5f9] hover:bg-[#1c2433] shrink-0"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Citizen Status Badges (Homeless, Prison, Rehab, Monopoly, Pregnant, Dealer, Tourist...) */}
      {snapshot.citizenBadges && snapshot.citizenBadges.length > 0 && (
        <div className="flex flex-wrap gap-1.5" data-testid="citizen-badges">
          {snapshot.citizenBadges.map((b) => {
            const cls =
              b.tone === 'danger'
                ? 'bg-[#2a1519] border-[#7f2d36] text-[#fca5a5]'
                : b.tone === 'warn'
                  ? 'bg-[#271f12] border-[#78531b] text-[#fcd34d]'
                  : b.tone === 'good'
                    ? 'bg-[#12261e] border-[#1f6246] text-[#6ee7b7]'
                    : 'bg-[#18202d] border-[#2c384c] text-[#cbd5e1]';
            return (
              <span
                key={b.label}
                className={`px-2 py-0.5 rounded-md border text-[10.5px] font-medium ${cls}`}
              >
                {b.label}
              </span>
            );
          })}
        </div>
      )}

      {/* Citizen Health Line */}
      {snapshot.healthStatus && (
        <div className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-xl bg-[#0c1017] border border-[#1f2836] text-xs">
          <span className="flex items-center gap-1.5 text-[11.5px] text-[#94a3b8] shrink-0">
            <Activity className="w-3.5 h-3.5" style={{ color: snapshot.healthStatus.color }} />
            <span>Zustand</span>
          </span>
          <span
            className="font-mono text-[11px] font-medium truncate text-right"
            style={{ color: snapshot.healthStatus.color }}
          >
            {snapshot.healthStatus.label}
          </span>
        </div>
      )}

      {/* Individual Citizen God-Mode Actions */}
      {snapshot.kind === 'citizen' && (
        <div className="space-y-1.5" data-testid="citizen-god-actions">
          <div className="text-[10.5px] font-semibold uppercase tracking-[0.08em] text-[#7f8ea3]">
            God-Mode Eingriffe
          </div>
          <div className="grid grid-cols-4 gap-1">
            {CITIZEN_GOD_BUTTONS.map((btn) => {
              const toneCls =
                btn.tone === 'danger'
                  ? 'bg-[#241317] hover:bg-[#3a1a21] border-[#5b2530] text-[#fca5a5]'
                  : btn.tone === 'warn'
                    ? 'bg-[#201a11] hover:bg-[#312718] border-[#4d3c1e] text-[#fcd34d]'
                    : btn.tone === 'good'
                      ? 'bg-[#11211b] hover:bg-[#193329] border-[#214f3d] text-[#6ee7b7]'
                      : 'bg-[#141b27] hover:bg-[#1e293b] border-[#2a384e] text-[#cbd5e1]';
              return (
                <button
                  key={btn.action}
                  type="button"
                  title={btn.title}
                  data-testid={`god-action-${btn.action}`}
                  onClick={() => onCitizenGodAction(snapshot.id, btn.action)}
                  className={`flex flex-col items-center justify-center gap-0.5 py-1.5 px-1 rounded-lg border text-[10px] font-medium transition-colors ${toneCls}`}
                >
                  {btn.icon}
                  <span className="truncate max-w-full leading-none">{btn.label}</span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Live Thought */}
      {snapshot.thought && (
        <div className="text-xs text-[#e2e8f0] bg-[#0b0f16] border border-[#1f2836] rounded-xl px-2.5 py-2 flex items-start gap-2 leading-relaxed">
          {snapshot.thoughtIcon && (
            <span className="text-[#e0a230] shrink-0 mt-0.5" aria-hidden="true">
              <SimIcon icon={snapshot.thoughtIcon} className="w-3.5 h-3.5" />
            </span>
          )}
          <span>„{snapshot.thought}“</span>
        </div>
      )}

      {/* Progress Bars */}
      {snapshot.bars && snapshot.bars.length > 0 && (
        <div className="space-y-1.5">
          {snapshot.bars.map((bar) => (
            <div key={bar.label} className="space-y-0.5">
              <div className="flex items-center justify-between text-[11px]">
                <span className="text-[#8e9bad]">{bar.label}</span>
                <span className="font-mono tabular-nums text-[#dce4ee]">
                  {Math.round(bar.value)}%
                </span>
              </div>
              <div className="h-1.5 w-full rounded-full bg-[#19212f] overflow-hidden">
                <div
                  className="h-full rounded-full transition-all duration-300"
                  style={{
                    width: `${Math.max(0, Math.min(100, bar.value))}%`,
                    backgroundColor: bar.color,
                  }}
                />
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Key-Value Rows */}
      <dl className="space-y-1.5 text-xs">
        {snapshot.rows.map((r) => (
          <div key={r.label} className="flex items-center justify-between gap-2">
            <dt className="text-[#8896aa] shrink-0">{r.label}</dt>
            <dd
              className="font-mono tabular-nums font-medium text-right truncate text-[#eef2f7]"
              style={r.accent ? { color: r.accent } : undefined}
            >
              {r.value}
            </dd>
          </div>
        ))}
      </dl>

      {/* Citizen 24h Schedule */}
      {snapshot.schedule && snapshot.schedule.length > 0 && (
        <div className="pt-2 border-t border-[#202938] space-y-1.5">
          <div className="flex items-center gap-1.5 text-[11px] font-semibold text-[#cbd5e1]">
            <Clock className="w-3.5 h-3.5 text-[#8e9bad]" />
            <span>Dynamischer Tagesablauf</span>
          </div>
          <ul className="space-y-1 text-[11px]" data-testid="citizen-schedule">
            {snapshot.schedule.map((entry) => (
              <li
                key={`${entry.range}-${entry.label}`}
                className={`flex flex-col gap-0.5 px-2.5 py-1 rounded-lg ${
                  entry.active
                    ? 'bg-[#20293a] text-[#f5c451] font-medium'
                    : 'text-[#8391a6]'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate flex items-center gap-1.5">
                    {entry.active && (
                      <span className="w-1.5 h-1.5 rounded-full bg-[#e0a230] shrink-0" aria-hidden="true" />
                    )}
                    <span className="truncate">{entry.label}</span>
                  </span>
                  <span className="font-mono tabular-nums text-[10.5px] shrink-0 opacity-85">
                    {entry.range}
                  </span>
                </div>
                {entry.dynamicNote && (
                  <span className="text-[10px] text-[#38bdf8] font-medium">
                    ↳ {entry.dynamicNote}
                  </span>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* Clickable Family / Partner / Friend Links */}
      {snapshot.peopleLinks && snapshot.peopleLinks.length > 0 && (
        <div className="pt-2 border-t border-[#202938] space-y-1.5">
          <div className="flex items-center gap-1.5 text-[11px] font-semibold text-[#cbd5e1]">
            <Users className="w-3.5 h-3.5 text-[#8e9bad]" />
            <span>
              {snapshot.kind === 'tile'
                ? 'Personen im Gebäude'
                : snapshot.kind === 'vehicle'
                  ? 'Fahrer/in'
                  : 'Soziales Umfeld'}
            </span>
          </div>
          <div className="space-y-1" data-testid="citizen-people-links">
            {snapshot.peopleLinks.map((person) => (
              <button
                key={person.id}
                type="button"
                onClick={() => onSelectCitizen(person.id)}
                className="w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-xl bg-[#0c1017] hover:bg-[#1a2230] border border-[#1f2836] text-left transition-colors group"
              >
                <div className="min-w-0">
                  <div className="text-xs text-[#e5ecf5] font-medium truncate group-hover:text-[#f5c451]">
                    {person.name}
                  </div>
                  <div className="text-[10.5px] text-[#7c8a9e] truncate">{person.relation}</div>
                </div>
                <ChevronRight className="w-3.5 h-3.5 text-[#667387] group-hover:text-[#f5c451] shrink-0" />
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Follow & #15 Ego-POV Ride-Along Camera Toggles */}
      {snapshot.followable && (
        <div className="grid grid-cols-2 gap-1.5">
          <button
            type="button"
            onClick={onToggleFollow}
            aria-pressed={following}
            data-testid="follow-toggle"
            className={`py-2 px-2.5 rounded-xl text-xs font-medium transition-all flex items-center justify-center gap-1.5 whitespace-nowrap ${
              following
                ? 'hud-active font-semibold'
                : 'bg-[#1a2230] hover:bg-[#242f42] text-[#eef2f7] border border-[#2d3a4f]'
            }`}
          >
            <Crosshair className="w-3.5 h-3.5" />
            <span>{following ? 'Folgt' : 'Folgen'}</span>
          </button>
          <button
            type="button"
            onClick={onTogglePov}
            aria-pressed={povActive}
            data-testid="pov-toggle"
            title="Ego-Perspektive / Mitfahr-Kamera im 3D-Modus"
            className={`py-2 px-2.5 rounded-xl text-xs font-medium transition-all flex items-center justify-center gap-1.5 whitespace-nowrap ${
              povActive
                ? 'hud-active font-semibold'
                : 'bg-[#1a2230] hover:bg-[#242f42] text-[#eef2f7] border border-[#2d3a4f]'
            }`}
          >
            <Car className="w-3.5 h-3.5" />
            <span>{povActive ? 'POV Aus' : 'Mitfahren (POV)'}</span>
          </button>
        </div>
      )}
    </div>
  );
};
