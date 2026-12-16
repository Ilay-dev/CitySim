import React from 'react';
import { CloudSun, Landmark, Newspaper, RefreshCw, X } from 'lucide-react';
import { NewspaperEdition } from '../sim/types';

interface NewspaperModalProps {
  edition: NewspaperEdition;
  onRefresh: () => void;
  onClose: () => void;
}

export const NewspaperModal: React.FC<NewspaperModalProps> = ({
  edition,
  onRefresh,
  onClose,
}) => {
  const lead = edition.articles[0];
  const secondary = edition.articles.slice(1);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-[2px] p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Der Stadtkurier – Stadtzeitung"
      data-testid="newspaper-modal"
      onClick={onClose}
    >
      <div
        className="w-full max-w-[780px] max-h-[86vh] overflow-y-auto sim-scroll rounded-2xl bg-[#131720] border border-[#2c3648] shadow-2xl text-[#e6edf5]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Editorial Masthead */}
        <div className="px-6 pt-5 pb-4 border-b border-[#253042] bg-[#0e1219] flex flex-col gap-3">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-[11px] font-mono uppercase tracking-[0.14em] text-[#94a3b8]">
              <Newspaper className="w-3.5 h-3.5 text-[#e0a230]" />
              <span>Ausgabe #{edition.issueNumber}</span>
              <span>·</span>
              <span>
                Tag {edition.day} ({edition.weekdayLabel})
              </span>
              <span>·</span>
              <span>{edition.seasonLabel}</span>
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={onRefresh}
                data-testid="newspaper-refresh"
                className="px-2.5 py-1 rounded-lg bg-[#1a2230] hover:bg-[#253145] border border-[#2d3a50] text-[11.5px] font-medium text-[#e2e8f0] flex items-center gap-1.5 transition-colors"
              >
                <RefreshCw className="w-3.5 h-3.5 text-[#e0a230]" />
                <span>Aktualisieren</span>
              </button>
              <button
                type="button"
                onClick={onClose}
                data-testid="newspaper-close"
                aria-label="Zeitung schließen"
                className="p-1.5 rounded-lg text-[#94a3b8] hover:text-[#ffffff] hover:bg-[#1e2738] transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="border-y border-[#2b374c] py-3 text-center">
            <h2 className="text-[26px] leading-tight font-bold tracking-[0.06em] uppercase text-[#f8fafc]">
              Der Stadtkurier
            </h2>
            <p className="text-[11px] uppercase tracking-[0.18em] text-[#8e9bad] mt-1">
              Unabhängige Lokalzeitung für Metropole, Umland & Flughafen
            </p>
          </div>

          {/* Mayor & Weather Strip */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
            <div className="rounded-xl bg-[#141a25] border border-[#232e40] px-3 py-2 flex items-center gap-2">
              <Landmark className="w-4 h-4 text-[#e0a230] shrink-0" />
              <span className="text-[#cbd5e1] leading-snug">{edition.mayorSummary}</span>
            </div>
            <div className="rounded-xl bg-[#141a25] border border-[#232e40] px-3 py-2 flex items-center gap-2">
              <CloudSun className="w-4 h-4 text-[#38bdf8] shrink-0" />
              <span className="text-[#cbd5e1] leading-snug">{edition.weatherBrief}</span>
            </div>
          </div>
        </div>

        {/* Articles Grid */}
        <div className="p-6 space-y-5">
          {/* Lead Frontpage Story */}
          {lead && (
            <article className="rounded-xl bg-[#0f141d] border border-[#263145] p-5 space-y-2">
              <div className="text-[10.5px] font-mono font-semibold uppercase tracking-[0.14em] text-[#e0a230]">
                {lead.section}
              </div>
              <h3 className="text-xl font-bold leading-snug text-[#f8fafc]">{lead.headline}</h3>
              <p className="text-[13.5px] leading-relaxed text-[#cbd5e1]">{lead.body}</p>
            </article>
          )}

          {/* Secondary 2-Column Articles */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            {secondary.map((art) => (
              <article
                key={`${art.section}-${art.headline}`}
                className="rounded-xl bg-[#0e121a] border border-[#212b3c] p-4 space-y-1.5"
              >
                <div className="text-[10px] font-mono font-semibold uppercase tracking-[0.14em] text-[#94a3b8]">
                  {art.section}
                </div>
                <h4 className="text-[14px] font-semibold leading-snug text-[#f1f5f9]">
                  {art.headline}
                </h4>
                <p className="text-xs leading-relaxed text-[#9fb0c6]">{art.body}</p>
              </article>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
