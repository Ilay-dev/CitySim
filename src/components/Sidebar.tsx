import React, { useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Biohazard,
  Calendar,
  Crown,
  Flame,
  Footprints,
  Hand,
  Landmark,
  Megaphone,
  Music,
  Newspaper,
  PartyPopper,
  RefreshCw,
  RotateCcw,
  Shield,
  SlidersHorizontal,
  Sparkles,
  Store,
  Vote,
  Waves,
} from 'lucide-react';
import {
  CityEventType,
  CityLaws,
  CityStats,
  EventEntry,
  GRID_H,
  GRID_W,
  HistoryPoint,
  NewspaperEdition,
  SimulationSettings,
} from '../sim/types';

interface SidebarProps {
  stats: CityStats;
  settings: SimulationSettings;
  history: HistoryPoint[];
  events: EventEntry[];
  newspaper: NewspaperEdition;
  lastPolicyNote: string;
  onChangeSetting: <K extends keyof SimulationSettings>(key: K, value: SimulationSettings[K]) => void;
  onResetSettings: () => void;
  onTriggerCityEvent: (type: CityEventType) => void;
  onTriggerElection: () => void;
  onResolveStrike: () => void;
  onOpenNewspaper: () => void;
  onNewCity: () => void;
  onJumpToTile: (tx: number, ty: number) => void;
}

type SidebarTab = 'overview' | 'policy' | 'events';

const CITY_FESTIVALS: { type: CityEventType; label: string; desc: string; icon: React.ReactNode }[] = [
  { type: 'new_years_eve', label: 'Silvester', desc: 'Feuerwerk am Himmel', icon: <PartyPopper className="w-3.5 h-3.5 text-[#f59e0b]" /> },
  { type: 'christmas_market', label: 'Weihnachtsmarkt', desc: 'Holzbuden & Lichter', icon: <Sparkles className="w-3.5 h-3.5 text-[#f5b942]" /> },
  { type: 'band_festival', label: 'Band-Festival', desc: 'Open-Air im Park', icon: <Music className="w-3.5 h-3.5 text-[#38bdf8]" /> },
  { type: 'street_market', label: 'Wochenmarkt', desc: 'Stände & Spezialitäten', icon: <Store className="w-3.5 h-3.5 text-[#34d399]" /> },
  { type: 'open_air_cinema', label: 'Open-Air-Kino', desc: 'Filmabend im Park', icon: <Sparkles className="w-3.5 h-3.5 text-[#a78bfa]" /> },
  { type: 'city_marathon', label: 'Stadtmarathon', desc: 'Lauf durchs Zentrum', icon: <Footprints className="w-3.5 h-3.5 text-[#60a5fa]" /> },
  { type: 'river_festival', label: 'Isar-Uferfest', desc: 'Laternen am Fluss', icon: <Waves className="w-3.5 h-3.5 text-[#2dd4bf]" /> },
];

const CITY_CRISES: { type: CityEventType; label: string; desc: string; icon: React.ReactNode }[] = [
  { type: 'flu_outbreak', label: 'Grippewelle', desc: 'Infiziert Bürger im Zentrum', icon: <Biohazard className="w-3.5 h-3.5 text-[#a3e635]" /> },
  { type: 'transit_protest', label: 'Großdemo', desc: 'Unzufriedene ziehen zum Platz', icon: <Megaphone className="w-3.5 h-3.5 text-[#f97316]" /> },
  { type: 'river_flood', label: 'Hochwasser', desc: 'Fluss tritt über die Ufer', icon: <Waves className="w-3.5 h-3.5 text-[#38bdf8]" /> },
  { type: 'klimakleber_action', label: 'Klimakleber', desc: 'Blockieren Hauptstraße', icon: <Hand className="w-3.5 h-3.5 text-[#fbbf24]" /> },
  { type: 'police_raid', label: 'Polizei-Razzia', desc: 'Großeinsatz gegen Kriminalität', icon: <Shield className="w-3.5 h-3.5 text-[#60a5fa]" /> },
];

export const Sidebar: React.FC<SidebarProps> = ({
  stats,
  settings,
  history,
  events,
  newspaper,
  lastPolicyNote,
  onChangeSetting,
  onResetSettings,
  onTriggerCityEvent,
  onTriggerElection,
  onResolveStrike,
  onOpenNewspaper,
  onNewCity,
  onJumpToTile,
}) => {
  const [tab, setTab] = useState<SidebarTab>('overview');

  const powerTone =
    stats.blackoutTiles > 0 || stats.powerUsagePct > 100
      ? 'text-[#f87171]'
      : stats.powerUsagePct > 82
        ? 'text-[#fbbf24]'
        : 'text-[#34d399]';

  const happyTone =
    stats.avgHappiness >= 68
      ? 'text-[#34d399]'
      : stats.avgHappiness >= 45
        ? 'text-[#fbbf24]'
        : 'text-[#f87171]';

  const healthTone =
    stats.sickCitizens >= 12
      ? 'text-[#f87171]'
      : stats.sickCitizens > 0
        ? 'text-[#a3e635]'
        : 'text-[#34d399]';

  const netDaily = stats.dailyTaxIncome - stats.emergencyUpkeep;
  const daysToElection = Math.max(0, stats.nextElectionDay - stats.day);
  const leadHeadline = newspaper.articles[0]?.headline ?? 'Aktuelle Ausgabe lesen';

  const taxImpactText =
    settings.taxRate <= 8
      ? 'Steuerparadies: Unternehmen florieren · Kasse wächst langsamer'
      : settings.taxRate <= 18
        ? 'Ausgewogen: Stabile Kasse & zufriedene Haushalte'
        : settings.taxRate <= 26
          ? 'Hoch: Gedrückte Stimmung · Risiko für Obdachlosigkeit'
          : 'Extrem: Demonstrationen & Proteste am Marienplatz!';

  const speedImpactText =
    settings.speedLimit <= 35
      ? 'Verkehrsberuhigt: Leise Viertel · kaum Unfälle'
      : settings.speedLimit <= 65
        ? 'Stadtstandard: Flüssiger Verkehr & stabile Sicherheit'
        : 'Raser-Risiko: Lärm & erhöhte Unfallgefahr für Fußgänger!';

  const talkImpactText =
    settings.talkativeness <= 20
      ? 'Zurückhaltend: Trends & Infekte breiten sich langsam aus'
      : settings.talkativeness <= 65
        ? 'Lebendig: Natürlicher Austausch auf Plätzen & Cafés'
        : 'Hochaktiv: Trends, Dating & Viren springen rasch über!';

  const disasterImpactText =
    settings.disasterRate === 0
      ? 'Friedlicher Sandkasten: Keine zufälligen Störungen'
      : settings.disasterRate <= 40
        ? 'Realistisch: Gelegentliche Brände, Baustellen & Vorfälle'
        : 'Turbulent: Häufige Krisen fordern Polizei, Feuerwehr & RTW!';

  const emergencyImpactText = `Einsatzbudget ${settings.emergencyBudget}% · ${stats.emergencyUpkeep.toLocaleString('de-DE')} €/Tag Unterhalt`;

  return (
    <aside
      aria-label="Stadtkontrolle und Statistiken"
      data-testid="control-sidebar"
      className="hud-drawer w-[296px] shrink-0 h-full flex flex-col justify-between overflow-hidden"
    >
      {/* Header + 3 Crisp Navigation Tabs (matching reference mockup!) */}
      <div className="px-4 pt-3.5 pb-2.5 border-b border-white/10 space-y-2.5 bg-[#1e2836]/80">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-gradient-to-b from-[#f5ca69] to-[#c98827] flex items-center justify-center shadow-md shrink-0">
            <Crown className="w-5 h-5 text-[#171f2b]" />
          </div>
          <div className="min-w-0">
            <h1 className="text-[15px] font-black tracking-wide uppercase text-[#f5ca69] leading-tight">
              CITY GOD-MODE
            </h1>
            <span className="text-[11px] font-mono tabular-nums text-[#9aa8bc]">
              Metropole · {GRID_W}×{GRID_H}
            </span>
          </div>
        </div>

        <div
          className="hud-well grid grid-cols-3 gap-1 p-1 rounded-xl"
          role="tablist"
          aria-label="Steuerungsbereiche"
        >
          {(
            [
              { id: 'overview', label: 'Übersicht', icon: <Activity className="w-3.5 h-3.5" /> },
              { id: 'policy', label: 'Politik', icon: <SlidersHorizontal className="w-3.5 h-3.5" /> },
              { id: 'events', label: 'Ereignisse', icon: <Calendar className="w-3.5 h-3.5" /> },
            ] as { id: SidebarTab; label: string; icon: React.ReactNode }[]
          ).map((item) => {
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                role="tab"
                data-testid={`sidebar-tab-${item.id}`}
                aria-selected={active}
                onClick={(e) => {
                  e.currentTarget.blur();
                  setTab(item.id);
                }}
                className={`py-1.5 px-2 rounded-lg text-[11.5px] font-medium transition-colors flex items-center justify-center gap-1.5 whitespace-nowrap ${
                  active
                    ? 'bg-[#222c3e] text-[#f8fafc]'
                    : 'text-[#7e8ca0] hover:text-[#d5dfeb]'
                }`}
              >
                {item.icon}
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Active Tab Content */}
      <div className="flex-1 overflow-y-auto sim-scroll px-4 py-3.5 space-y-3.5">
        {/* Nuclear Evacuation Emergency Banner */}
        {stats.evacuationActive && (
          <div className="rounded-xl px-3 py-2.5 bg-[#2a1216] border border-[#ef4444]/70 text-xs space-y-0.5">
            <div className="flex items-center gap-1.5 font-semibold text-[#fca5a5]">
              <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
              <span>STADTWEITE EVAKUIERUNG AKTIV</span>
            </div>
            <p className="text-[11px] text-[#f5b7b7]">
              Strahlungsalarm nach Reaktor-Zwischenfall — Bürger verlassen Gefahrenzone.
            </p>
          </div>
        )}

        {/* Active City Event Banner */}
        {stats.activeCityEvent && (
          <button
            type="button"
            onClick={() => onJumpToTile(stats.activeCityEvent!.tileX, stats.activeCityEvent!.tileY)}
            data-testid="active-city-event"
            className={`w-full text-left rounded-xl px-3 py-2.5 border transition-colors space-y-0.5 ${
              stats.activeCityEvent.isCrisis
                ? 'bg-[#22171b] hover:bg-[#2b1c21] border-[#d9534f]/60'
                : 'bg-[#1c212c] hover:bg-[#232a38] border-[#e0a230]/55'
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <span
                className={`text-xs font-semibold flex items-center gap-1.5 truncate ${
                  stats.activeCityEvent.isCrisis ? 'text-[#f87171]' : 'text-[#f3c25b]'
                }`}
              >
                {stats.activeCityEvent.isCrisis ? (
                  <Flame className="w-3.5 h-3.5 shrink-0" />
                ) : (
                  <Sparkles className="w-3.5 h-3.5 shrink-0" />
                )}
                <span className="truncate">{stats.activeCityEvent.title}</span>
              </span>
              <span className="font-mono tabular-nums text-[10.5px] text-[#cbd5e1] shrink-0">
                {Math.max(1, Math.ceil(stats.activeCityEvent.remaining))}s
              </span>
            </div>
            <p className="text-[11px] text-[#9aa7ba] truncate">{stats.activeCityEvent.description}</p>
          </button>
        )}

        {tab === 'overview' && (
          <>
            {/* 2x3 Primary KPI Grid */}
            <section aria-label="Stadtkennzahlen" className="grid grid-cols-2 gap-2">
              <MetricTile
                label="Bevölkerung"
                value={String(stats.population)}
                sub={`${stats.drivingVehicles} Kfz · ${stats.subwayStations} U-Bahn`}
              />
              <MetricTile
                label="Zufriedenheit"
                value={`${stats.avgHappiness}%`}
                valueClass={happyTone}
                sub={stats.activeRumors > 0 ? `${stats.activeRumors} im Trend` : `${stats.touristsCount} Touristen`}
              />
              <MetricTile
                label="Gesundheit"
                value={stats.sickCitizens === 0 ? 'Stabil' : `${stats.sickCitizens} krank`}
                valueClass={healthTone}
                sub={`${stats.hospitalCount} Kliniken · ${stats.addictedCitizens} Sucht`}
              />
              <MetricTile
                label="Stromnetz"
                value={`${stats.powerUsagePct}%`}
                valueClass={powerTone}
                sub={`${stats.powerDemandMW}/${stats.powerCapacityMW} MW · ${stats.substationCount} Umsp.`}
              />
              <MetricTile
                label="Abwasser"
                value={`${stats.sewageUsagePct}%`}
                valueClass={
                  stats.unservicedSewageTiles > 15 || stats.sewageUsagePct > 100
                    ? 'text-[#f87171]'
                    : stats.sewageUsagePct > 82
                      ? 'text-[#fbbf24]'
                      : 'text-[#14b8a6]'
                }
                sub={`${stats.sewagePlantCount} Klärw. · ${stats.carDealershipCount} Autoh.`}
              />
              <MetricTile
                label="Nahrung & Friedhöfe"
                value={`${stats.foodSupplyPct}%`}
                valueClass={stats.foodSupplyPct >= 75 ? 'text-[#34d399]' : 'text-[#fbbf24]'}
                sub={`${stats.cemeteryCount} Friedh. · ${stats.gravesCount} Gräber`}
              />
              <MetricTile
                label="Forschung & Müll"
                value={`${stats.researchPoints} FP`}
                valueClass="text-[#38bdf8]"
                sub={`Müll ${stats.avgGarbage}% · ${stats.dogsCount} Hunde`}
              />
              {stats.activeStrike !== 'none' && (
                <button
                  type="button"
                  onClick={onResolveStrike}
                  className="col-span-2 py-2 px-3 rounded-xl bg-[#7f1d1d]/80 hover:bg-[#991b1b] border border-[#ef4444]/60 text-xs font-semibold text-[#fef2f2] transition-colors"
                >
                  Streik ({stats.activeStrike === 'transit' ? 'ÖPNV' : stats.activeStrike === 'garbage' ? 'Müll' : 'Stadtwerke'}) beilegen (-3.500 €)
                </button>
              )}
              <MetricTile
                label="Ø Miete & Lärm"
                value={`${stats.avgRent.toLocaleString('de-DE')} €`}
                sub={`Lärm ${stats.avgNoise} dB · ${stats.buildingCount} Geb.`}
              />
              <MetricTile
                label="Stadtkasse"
                value={`${(stats.treasury / 1000).toFixed(1)}k €`}
                valueClass={netDaily >= 0 ? 'text-[#34d399]' : 'text-[#f87171]'}
                sub={`${netDaily >= 0 ? '+' : ''}${netDaily.toLocaleString('de-DE')} €/Tag`}
              />
            </section>

            {/* Social & Security Pulse Strip */}
            <section
              aria-label="Gesellschaft und Sicherheit"
              className="grid grid-cols-4 gap-1.5 text-center"
            >
              <MiniPulse label="Obdachlos" value={stats.homelessCitizens} warn={stats.homelessCitizens > 8} />
              <MiniPulse label="In Haft" value={stats.prisonersCount} warn={stats.prisonersCount > 0} />
              <MiniPulse label="Geburten" value={stats.birthsCount} />
              <MiniPulse label="Todesfälle" value={stats.deathsCount} warn={stats.deathsCount > 0} />
            </section>

            {/* Monopoly Banner if a citizen owns >=3 businesses */}
            {stats.monopolyOwnerName && (
              <div className="rounded-xl bg-[#181611] border border-[#5c481c] px-3 py-2 flex items-center gap-2 text-[11.5px]">
                <Crown className="w-3.5 h-3.5 text-[#e0a230] shrink-0" />
                <span className="text-[#e6d5a8] truncate">
                  Monopol: <strong className="text-[#f8fafc]">{stats.monopolyOwnerName}</strong>
                </span>
              </div>
            )}

            {/* Der Stadtkurier Warm Parchment Card (matching mockup!) */}
            <button
              type="button"
              onClick={onOpenNewspaper}
              data-testid="sidebar-newspaper-btn"
              className="w-full text-left rounded-xl bg-[#f2ebd9] hover:bg-[#faf5e8] border-2 border-[#cfc4ae] px-3.5 py-2.5 transition-colors space-y-1 shadow-md"
            >
              <div className="flex items-center justify-between text-[10.5px] font-mono text-[#78716c]">
                <span className="flex items-center gap-1.5 font-bold text-[#1c1917] tracking-wider">
                  <Newspaper className="w-3.5 h-3.5 text-[#92400e]" />
                  <span>DER STADTKURIER</span>
                </span>
                <span className="font-semibold text-[#57534e]">#{newspaper.issueNumber}</span>
              </div>
              <p className="font-serif text-[12.5px] font-bold text-[#1c1917] line-clamp-2 leading-snug">
                {leadHeadline}
              </p>
            </button>

            {/* Real-Time Sparkline Chart */}
            <section aria-label="Verlaufsgraph" className="space-y-1.5">
              <div className="flex items-center justify-between">
                <h2 className="text-xs font-semibold text-[#cbd5e1]">Stadtentwicklung</h2>
                <div className="flex items-center gap-2 text-[10px] font-mono">
                  <span className="text-[#34d399]">Zufried.</span>
                  <span className="text-[#38bdf8]">Strom</span>
                  <span className="text-[#e0a230]">Bev.</span>
                </div>
              </div>
              <MiniChart history={history} />
            </section>

            {/* Live Clickable City Feed */}
            <section aria-label="Aktuelle Meldungen" className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-xs font-semibold text-[#cbd5e1]">Stadtmeldungen</h2>
                <span className="text-[11px] font-mono tabular-nums text-[#7c8a9e]">
                  {stats.activeIncidents > 0 ? `${stats.activeIncidents} Einsätze` : 'Ruhig'}
                </span>
              </div>
              <EventList events={events.slice(0, 7)} onJumpToTile={onJumpToTile} />
            </section>
          </>
        )}

        {tab === 'policy' && (
          <div className="space-y-3.5">
            {/* Rathaus, Mayor & 10-Day Election Card */}
            <section
              aria-label="Rathaus und Bürgermeisterwahl"
              data-testid="mayor-card"
              className="rounded-xl bg-[#0c1017] border border-[#232f42] p-3 space-y-2.5"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 text-[10.5px] font-mono uppercase tracking-[0.08em] text-[#e0a230]">
                    <Landmark className="w-3.5 h-3.5 shrink-0" />
                    <span>Rathaus · {stats.mayor.party}</span>
                  </div>
                  <div className="text-[13.5px] font-semibold text-[#f8fafc] truncate mt-0.5">
                    {stats.mayor.name}
                  </div>
                  <p className="text-[11px] text-[#8e9bad] leading-snug mt-0.5">
                    {stats.mayor.agenda}
                  </p>
                </div>
                <div className="text-right shrink-0">
                  <div className="font-mono tabular-nums text-xs font-semibold text-[#34d399]">
                    {Math.round(stats.mayor.approval)}%
                  </div>
                  <div className="text-[10px] text-[#6d7c92]">Zustimmung</div>
                </div>
              </div>

              {/* Live Vote Projection Bar */}
              <div className="space-y-1">
                <div className="flex items-center justify-between text-[10.5px] text-[#94a3b8]">
                  <span>Sonntagsfrage</span>
                  <span className="font-mono tabular-nums text-[#cbd5e1]">
                    Wahl in {daysToElection} T. (Tag {stats.nextElectionDay})
                  </span>
                </div>
                <div className="h-2 w-full rounded-full overflow-hidden flex bg-[#1a2230]">
                  <div
                    style={{ width: `${stats.voteProjection.left}%` }}
                    className="bg-[#22c55e] h-full"
                    title={`Links-Grün: ${stats.voteProjection.left}%`}
                  />
                  <div
                    style={{ width: `${stats.voteProjection.center}%` }}
                    className="bg-[#f59e0b] h-full"
                    title={`Mitte: ${stats.voteProjection.center}%`}
                  />
                  <div
                    style={{ width: `${stats.voteProjection.right}%` }}
                    className="bg-[#3b82f6] h-full"
                    title={`Konservativ: ${stats.voteProjection.right}%`}
                  />
                </div>
                <div className="flex items-center justify-between text-[10px] font-mono tabular-nums">
                  <span className="text-[#4ade80]">Links-Grün {stats.voteProjection.left}%</span>
                  <span className="text-[#fbbf24]">Mitte {stats.voteProjection.center}%</span>
                  <span className="text-[#60a5fa]">Kons. {stats.voteProjection.right}%</span>
                </div>
              </div>

              {lastPolicyNote && (
                <p className="text-[10.5px] text-[#9fb0c6] bg-[#121824] rounded-lg px-2 py-1.5 leading-snug">
                  {lastPolicyNote}
                </p>
              )}

              <button
                type="button"
                data-testid="trigger-election"
                onClick={onTriggerElection}
                className="w-full py-1.5 px-2.5 rounded-lg bg-[#1a2333] hover:bg-[#243147] border border-[#2d3d56] text-[11.5px] font-medium text-[#e2e8f0] flex items-center justify-center gap-1.5 transition-colors"
              >
                <Vote className="w-3.5 h-3.5 text-[#e0a230]" />
                <span>Bürgermeisterwahl sofort durchführen</span>
              </button>
            </section>

            {/* Policy Sliders & City Laws */}
            <section aria-label="Stadtpolitik und Live-Regler" className="space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-xs font-semibold text-[#cbd5e1]">God-Mode Gesetze</h2>
                <button
                  type="button"
                  onClick={onResetSettings}
                  className="text-[11px] text-[#8e9bad] hover:text-[#f1f5f9] flex items-center gap-1 transition-colors"
                >
                  <RotateCcw className="w-3 h-3" />
                  <span>Standard</span>
                </button>
              </div>

              {/* 7 Toggleable City Laws */}
              <div className="space-y-1.5">
                {(
                  [
                    { key: 'freeTransit', label: 'Kostenloser ÖPNV', desc: 'Mehr Bus- & U-Bahn-Fahrgäste, +Stimmung' },
                    { key: 'greenEnergySubsidy', label: 'Ökostrom-Förderung', desc: '+25% Leistung für Solar & Windkraft' },
                    { key: 'universalHealthcare', label: 'Kostenlose Medizin', desc: 'Bürger zahlen 0 € in Apotheken' },
                    { key: 'carFreeCenter', label: 'Autofreie Innenstadt', desc: 'Mehr Fahrräder, weniger Lärm & Staus' },
                    { key: 'nightCurfew', label: 'Nächtliche Ausgangssperre', desc: 'Bürger ab 21:30 zuhause, weniger Kriminalität' },
                    { key: 'strictPolicing', label: 'Null-Toleranz-Polizei', desc: 'Schnellere Festnahmen & Razzien' },
                    { key: 'festivalCulture', label: 'Kultur- & Festförderung', desc: 'Häufigere Stadtfeste & höhere Zufriedenheit' },
                  ] as { key: keyof CityLaws; label: string; desc: string }[]
                ).map((law) => {
                  const active = Boolean(settings.laws?.[law.key]);
                  return (
                    <button
                      key={law.key}
                      type="button"
                      onClick={() =>
                        onChangeSetting('laws', {
                          freeTransit: false,
                          nightCurfew: false,
                          greenEnergySubsidy: false,
                          carFreeCenter: false,
                          universalHealthcare: false,
                          strictPolicing: false,
                          festivalCulture: false,
                          ...(settings.laws ?? {}),
                          [law.key]: !active,
                        })
                      }
                      className={`w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-xl border text-left transition-colors ${
                        active
                          ? 'bg-[#1c2638] border-[#e0a230]/70 text-[#f8fafc]'
                          : 'bg-[#0b0f16] border-[#1f2836] text-[#94a3b8] hover:border-[#324056]'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="text-[11.5px] font-medium truncate">{law.label}</div>
                        <div className="text-[10px] text-[#7c8a9e] truncate">{law.desc}</div>
                      </div>
                      <span
                        className={`px-2 py-0.5 rounded-md text-[10px] font-mono font-semibold shrink-0 ${
                          active ? 'bg-[#e0a230] text-[#0c1016]' : 'bg-[#18202d] text-[#64748b]'
                        }`}
                      >
                        {active ? 'AKTIV' : 'AUS'}
                      </span>
                    </button>
                  );
                })}
              </div>

              <SliderRow
                id="slider-tax"
                label="Steuersatz"
                value={settings.taxRate}
                min={0}
                max={35}
                unit="%"
                impact={taxImpactText}
                onChange={(v) => onChangeSetting('taxRate', v)}
              />
              <SliderRow
                id="slider-speed"
                label="Tempolimit"
                value={settings.speedLimit}
                min={20}
                max={100}
                step={5}
                unit=" km/h"
                impact={speedImpactText}
                onChange={(v) => onChangeSetting('speedLimit', v)}
              />
              <SliderRow
                id="slider-talk"
                label="Gesprächigkeit"
                value={settings.talkativeness}
                min={0}
                max={100}
                unit="%"
                impact={talkImpactText}
                onChange={(v) => onChangeSetting('talkativeness', v)}
              />
              <SliderRow
                id="slider-disaster"
                label="Vorfall- & Ereignisrate"
                value={settings.disasterRate}
                min={0}
                max={100}
                unit="%"
                impact={disasterImpactText}
                onChange={(v) => onChangeSetting('disasterRate', v)}
              />
              <SliderRow
                id="slider-emergency"
                label="Einsatzkräfte-Budget"
                value={settings.emergencyBudget}
                min={50}
                max={150}
                step={10}
                unit="%"
                impact={emergencyImpactText}
                onChange={(v) => onChangeSetting('emergencyBudget', v)}
              />
            </section>
          </div>
        )}

        {tab === 'events' && (
          <div className="space-y-4">
            <p className="text-[11px] text-[#8e9bad] leading-snug">
              Stadtfeste, Hochwasser, Klimakleber und Razzien entstehen regelmäßig von selbst — oder
              lassen sich hier jederzeit manuell auslösen.
            </p>

            <section aria-label="Stadtfeste auslösen" className="space-y-2">
              <h2 className="text-xs font-semibold text-[#cbd5e1]">Stadtfeste & Kultur</h2>
              <div className="grid grid-cols-2 gap-1.5">
                {CITY_FESTIVALS.map((ev) => (
                  <button
                    key={ev.type}
                    type="button"
                    data-testid={`trigger-event-${ev.type}`}
                    onClick={() => onTriggerCityEvent(ev.type)}
                    className="text-left p-2 rounded-xl bg-[#0e1219] hover:bg-[#1a2230] border border-[#222c3c] hover:border-[#394863] transition-colors space-y-0.5"
                  >
                    <div className="flex items-center gap-1.5 text-[11.5px] font-medium text-[#eef2f7]">
                      {ev.icon}
                      <span className="truncate">{ev.label}</span>
                    </div>
                    <div className="text-[10px] text-[#7e8ca0] truncate">{ev.desc}</div>
                  </button>
                ))}
              </div>
            </section>

            <section aria-label="Krisen auslösen" className="space-y-2">
              <h2 className="text-xs font-semibold text-[#cbd5e1]">Krisen & Einsätze</h2>
              <div className="grid grid-cols-2 gap-1.5">
                {CITY_CRISES.map((ev) => (
                  <button
                    key={ev.type}
                    type="button"
                    data-testid={`trigger-event-${ev.type}`}
                    onClick={() => onTriggerCityEvent(ev.type)}
                    className="text-left p-2 rounded-xl bg-[#171216] hover:bg-[#241a20] border border-[#3a262c] hover:border-[#633944] transition-colors space-y-0.5"
                  >
                    <div className="flex items-center gap-1.5 text-[11.5px] font-medium text-[#f8fafc]">
                      {ev.icon}
                      <span className="truncate">{ev.label}</span>
                    </div>
                    <div className="text-[10px] text-[#9b8c94] truncate">{ev.desc}</div>
                  </button>
                ))}
              </div>
            </section>

            <section aria-label="Vollständiges Protokoll" className="space-y-2 pt-1 border-t border-[#202938]">
              <h2 className="text-xs font-semibold text-[#cbd5e1]">Ereignisprotokoll</h2>
              <EventList events={events.slice(0, 14)} onJumpToTile={onJumpToTile} />
            </section>
          </div>
        )}
      </div>

      {/* Footer: New Organic City */}
      <div className="px-4 py-3 border-t border-[#202938] bg-[#0e1218]">
        <button
          type="button"
          onClick={(e) => {
            e.currentTarget.blur();
            onNewCity();
          }}
          className="w-full py-2 px-3 rounded-xl bg-[#1a2230] hover:bg-[#242f42] border border-[#2d3a4f] text-xs font-medium text-[#f1f5f9] transition-colors flex items-center justify-center gap-2 whitespace-nowrap"
        >
          <RefreshCw className="w-3.5 h-3.5 text-[#e0a230]" />
          <span>Neue zufällige Metropole generieren</span>
        </button>
      </div>
    </aside>
  );
};

const MetricTile: React.FC<{
  label: string;
  value: string;
  sub: string;
  valueClass?: string;
}> = ({ label, value, sub, valueClass = 'text-[#f3f6fa]' }) => (
  <div className="hud-card rounded-xl px-2.5 py-2">
    <div className="text-[10.5px] text-[#9aa8bc] font-medium truncate">{label}</div>
    <div className={`font-mono tabular-nums text-[15px] font-bold mt-0.5 whitespace-nowrap ${valueClass}`}>
      {value}
    </div>
    <div className="font-mono tabular-nums text-[10px] text-[#8394ab] truncate mt-0.5">{sub}</div>
  </div>
);

const MiniPulse: React.FC<{ label: string; value: number; warn?: boolean }> = ({
  label,
  value,
  warn,
}) => (
  <div className="hud-card rounded-lg px-1.5 py-1.5">
    <div className={`font-mono tabular-nums text-xs font-bold ${warn ? 'text-[#f5ca69]' : 'text-white'}`}>
      {value}
    </div>
    <div className="text-[9.5px] text-[#9aa8bc] truncate">{label}</div>
  </div>
);

const EventList: React.FC<{
  events: EventEntry[];
  onJumpToTile: (tx: number, ty: number) => void;
}> = ({ events, onJumpToTile }) => (
  <ul className="space-y-1.5">
    {events.map((ev) => {
      const tone =
        ev.severity === 'alert'
          ? 'text-[#f87171]'
          : ev.severity === 'warning'
            ? 'text-[#fbbf24]'
            : ev.severity === 'positive'
              ? 'text-[#34d399]'
              : 'text-[#cbd5e1]';
      const clickable = ev.tileX !== undefined && ev.tileY !== undefined;
      return (
        <li key={ev.id} className="text-[11.5px] leading-snug flex items-start gap-2">
          <span className="font-mono tabular-nums text-[#5f6d82] shrink-0 text-[10.5px] mt-0.5">
            {ev.timeLabel}
          </span>
          {clickable ? (
            <button
              type="button"
              onClick={() => onJumpToTile(ev.tileX!, ev.tileY!)}
              className={`text-left hover:underline ${tone}`}
            >
              {ev.text}
            </button>
          ) : (
            <span className={tone}>{ev.text}</span>
          )}
        </li>
      );
    })}
  </ul>
);

interface SliderRowProps {
  id: string;
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  unit: string;
  impact: string;
  onChange: (value: number) => void;
}

const SliderRow: React.FC<SliderRowProps> = ({
  id,
  label,
  value,
  min,
  max,
  step = 1,
  unit,
  impact,
  onChange,
}) => (
  <div className="rounded-xl bg-[#0c1017] border border-[#1f2836] px-3 py-2.5 space-y-1.5">
    <div className="flex items-center justify-between text-xs">
      <label htmlFor={id} className="text-[#dce4ef] font-medium">
        {label}
      </label>
      <span className="font-mono tabular-nums text-[#e0a230] font-semibold">
        {value}
        {unit}
      </span>
    </div>
    <input
      id={id}
      type="range"
      className="sim-slider"
      min={min}
      max={max}
      step={step}
      value={value}
      onChange={(e) => onChange(Number(e.target.value))}
    />
    <p className="text-[10.5px] leading-snug text-[#8392a8]">{impact}</p>
  </div>
);

const MiniChart: React.FC<{ history: HistoryPoint[] }> = ({ history }) => {
  const W = 264;
  const H = 64;

  const buildPath = (extractor: (p: HistoryPoint) => number, maxVal: number): string => {
    if (history.length < 2) return '';
    return history
      .map((pt, i) => {
        const x = (i / Math.max(1, history.length - 1)) * W;
        const val = Math.max(0, Math.min(maxVal, extractor(pt)));
        const y = H - 5 - (val / maxVal) * (H - 10);
        return `${i === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`;
      })
      .join(' ');
  };

  const happyPath = buildPath((p) => p.happiness, 100);
  const powerPath = buildPath((p) => p.powerPct, 140);
  const popPath = buildPath((p) => p.population, 340);

  return (
    <div className="w-full h-[68px] bg-[#0a0d13] border border-[#1f2836] rounded-xl p-1 overflow-hidden">
      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="w-full h-full"
        role="img"
        aria-label="Echtzeit-Verlaufsgraph für Bevölkerung, Zufriedenheit und Stromauslastung"
      >
        <line x1="0" y1={H * 0.25} x2={W} y2={H * 0.25} stroke="#1a2230" strokeWidth="1" />
        <line x1="0" y1={H * 0.5} x2={W} y2={H * 0.5} stroke="#1a2230" strokeWidth="1" />
        <line x1="0" y1={H * 0.75} x2={W} y2={H * 0.75} stroke="#1a2230" strokeWidth="1" />
        {popPath && (
          <path d={popPath} fill="none" stroke="#e0a230" strokeWidth="1.6" strokeLinejoin="round" />
        )}
        {powerPath && (
          <path d={powerPath} fill="none" stroke="#38bdf8" strokeWidth="1.6" strokeLinejoin="round" />
        )}
        {happyPath && (
          <path d={happyPath} fill="none" stroke="#34d399" strokeWidth="1.8" strokeLinejoin="round" />
        )}
      </svg>
    </div>
  );
};
