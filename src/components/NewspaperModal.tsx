import React, { useState } from 'react';
import { CloudSun, Landmark, Minus, Newspaper, Plus, RefreshCw, RotateCcw, X } from 'lucide-react';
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
  const [zoom, setZoom] = useState<number>(1.0);
  const [pan, setPan] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [dragging, setDragging] = useState(false);
  const [dragStart, setDragStart] = useState<{ x: number; y: number }>({ x: 0, y: 0 });

  const lead = edition.articles[0];
  const secondary = edition.articles.slice(1);

  const handleWheel = (e: React.WheelEvent) => {
    e.preventDefault();
    const factor = e.deltaY < 0 ? 1.12 : 0.9;
    setZoom((z) => Math.max(0.6, Math.min(2.2, Number((z * factor).toFixed(2)))));
  };

  return (
    <div
      className="fixed inset-0 z-50 flex flex-col bg-[#12161f]/95 backdrop-blur-sm select-none"
      role="dialog"
      aria-modal="true"
      aria-label="Der Stadtkurier – Stadtzeitung (Vollbild)"
      data-testid="newspaper-modal"
    >
      {/* Fullscreen Editorial Toolbar */}
      <div className="flex items-center justify-between px-5 py-2.5 bg-[#0c1017] border-b border-[#263042] text-[#e2e8f0] shrink-0">
        <div className="flex items-center gap-2.5 text-xs font-mono">
          <Newspaper className="w-4 h-4 text-[#e0a230]" />
          <span className="font-semibold tracking-wider uppercase">Der Stadtkurier</span>
          <span className="text-[#64748b]">·</span>
          <span className="text-[#94a3b8]">Ausgabe #{edition.issueNumber} · Tag {edition.day} ({edition.weekdayLabel})</span>
        </div>

        <div className="flex items-center gap-1.5">
          <div className="flex items-center gap-1 bg-[#141a25] border border-[#283347] rounded-lg px-1.5 py-1">
            <button
              type="button"
              onClick={() => setZoom((z) => Math.max(0.6, Number((z - 0.15).toFixed(2))))}
              title="Verkleinern"
              className="p-1 rounded hover:bg-[#232f44] text-[#cbd5e1]"
            >
              <Minus className="w-3.5 h-3.5" />
            </button>
            <span className="font-mono text-[11px] min-w-[42px] text-center text-[#f8fafc]">
              {Math.round(zoom * 100)}%
            </span>
            <button
              type="button"
              onClick={() => setZoom((z) => Math.min(2.2, Number((z + 0.15).toFixed(2))))}
              title="Vergrößern (oder Mausrad)"
              className="p-1 rounded hover:bg-[#232f44] text-[#cbd5e1]"
            >
              <Plus className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => {
                setZoom(1.0);
                setPan({ x: 0, y: 0 });
              }}
              title="Ansicht zurücksetzen"
              className="p-1 rounded hover:bg-[#232f44] text-[#94a3b8]"
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </button>
          </div>

          <button
            type="button"
            onClick={onRefresh}
            data-testid="newspaper-refresh"
            className="px-2.5 py-1.5 rounded-lg bg-[#1a2230] hover:bg-[#253145] border border-[#2d3a50] text-xs font-medium text-[#e2e8f0] flex items-center gap-1.5"
          >
            <RefreshCw className="w-3.5 h-3.5 text-[#e0a230]" />
            <span>Neu drucken</span>
          </button>

          <button
            type="button"
            onClick={onClose}
            data-testid="newspaper-close"
            aria-label="Zeitung schließen"
            className="px-2.5 py-1.5 rounded-lg bg-[#232b3b] hover:bg-[#c53a35] text-xs font-medium text-[#f8fafc] flex items-center gap-1 transition-colors"
          >
            <X className="w-4 h-4" />
            <span>Schließen</span>
          </button>
        </div>
      </div>

      {/* Interactive Zoomable & Pannable Broadsheet Stage */}
      <div
        className={`flex-1 overflow-hidden flex items-center justify-center p-6 ${dragging ? 'cursor-grabbing' : 'cursor-grab'}`}
        onWheel={handleWheel}
        onPointerDown={(e) => {
          setDragging(true);
          setDragStart({ x: e.clientX - pan.x, y: e.clientY - pan.y });
        }}
        onPointerMove={(e) => {
          if (!dragging) return;
          setPan({ x: e.clientX - dragStart.x, y: e.clientY - dragStart.y });
        }}
        onPointerUp={() => setDragging(false)}
        onPointerLeave={() => setDragging(false)}
      >
        <div
          style={{
            transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
            transformOrigin: 'center center',
          }}
          className="w-full max-w-[1120px] rounded-sm bg-[#f5efe1] text-[#1c1917] border-2 border-[#cfc4ae] shadow-[0_24px_80px_rgba(0,0,0,0.65)] p-8 transition-transform duration-75"
        >
          {/* Classic Broadsheet Masthead */}
          <div className="border-b-4 border-double border-[#292524] pb-4 mb-5">
            <div className="flex items-center justify-between text-[11px] font-mono uppercase tracking-[0.14em] text-[#57534e] mb-2">
              <span>Nr. {edition.issueNumber} · {edition.seasonLabel}</span>
              <span>Mausrad zum Zoomen · Ziehen zum Verschieben</span>
              <span>{edition.weekdayLabel}, Tag {edition.day}</span>
            </div>
            <h2 className="text-center font-serif text-[42px] leading-none font-black tracking-[0.06em] uppercase text-[#1c1917]">
              Der Stadtkurier
            </h2>
            <p className="text-center text-[11px] uppercase tracking-[0.24em] text-[#57534e] mt-1.5">
              Unabhängige Tageszeitung für Metropole, Umland &amp; Flughafen
            </p>
          </div>

          {/* Mayor & Weather Ribbon */}
          <div className="grid grid-cols-2 gap-3 mb-5 text-xs border-b border-[#c7bca5] pb-4">
            <div className="flex items-center gap-2 bg-[#ebe3d0] px-3 py-2 border border-[#d6cbb3]">
              <Landmark className="w-4 h-4 text-[#92400e] shrink-0" />
              <span className="font-medium text-[#292524]">{edition.mayorSummary}</span>
            </div>
            <div className="flex items-center gap-2 bg-[#ebe3d0] px-3 py-2 border border-[#d6cbb3]">
              <CloudSun className="w-4 h-4 text-[#0369a1] shrink-0" />
              <span className="font-medium text-[#292524]">{edition.weatherBrief}</span>
            </div>
          </div>

          {/* 3-Column Broadsheet Articles */}
          <div className="grid grid-cols-12 gap-6">
            {lead && (
              <article className="col-span-12 lg:col-span-5 lg:border-r border-[#c7bca5] lg:pr-6 space-y-2">
                <div className="text-[10.5px] font-mono font-bold uppercase tracking-[0.16em] text-[#991b1b]">
                  {lead.section}
                </div>
                <h3 className="font-serif text-2xl font-bold leading-tight text-[#0c0a09]">
                  {lead.headline}
                </h3>
                <p className="font-serif text-[14px] leading-relaxed text-[#292524] text-justify">
                  {lead.body}
                </p>
              </article>
            )}

            <div className="col-span-12 lg:col-span-7 grid grid-cols-2 gap-5">
              {secondary.map((art) => (
                <article
                  key={`${art.section}-${art.headline}`}
                  className="border-b border-[#d6cbb3] pb-3 space-y-1.5"
                >
                  <div className="text-[10px] font-mono font-bold uppercase tracking-[0.14em] text-[#78716c]">
                    {art.section}
                  </div>
                  <h4 className="font-serif text-[15px] font-bold leading-snug text-[#1c1917]">
                    {art.headline}
                  </h4>
                  <p className="font-serif text-[12.5px] leading-relaxed text-[#44403c]">
                    {art.body}
                  </p>
                </article>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
