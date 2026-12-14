import { useState } from 'react';
import { ChevronDown, ChevronUp, Layers, Pause, Play } from 'lucide-react';
import { useI18n } from '../../contexts/I18nContext';
import { useTheme } from '../../contexts/ThemeContext';
import type { HistoryGridEntry } from '../../types/r2';
import type { MapLayerId } from '../../utils/gridRenderer';

export type BasemapMode = 'osm' | 'satellite';

interface MapControlsProps {
  basemap: BasemapMode;
  onSelectBasemap: (mode: BasemapMode) => void;
  activeLayer: MapLayerId;
  onSelectLayer: (id: MapLayerId) => void;
  showStations: boolean;
  onToggleStations: () => void;
  opacity: number;
  onChangeOpacity: (v: number) => void;
  gridReady: boolean;
  gridLoading: boolean;
  historyEntries: HistoryGridEntry[];
  selectedHistoryIdx: number;
  onSelectHistoryIdx: (idx: number) => void;
  isPlaying: boolean;
  onTogglePlay: () => void;
  isHistoryFallbackToEnsemble: boolean;
}

const BASIC_LAYERS: MapLayerId[] = ['ensemble_p50', 'ensemble_uncertainty'];
const MODEL_LAYERS: MapLayerId[] = [
  'ir_pinball_p50',
  'ir_hybrid_p50',
  'temporal_ir_net_p50',
  'st_sat_gnn_p50',
];
const SAT_LAYERS: MapLayerId[] = ['btd_15_13', 'btd_13_07', 'bt_b13', 'cloud_occluded_flag'];

export function MapControls({
  basemap,
  onSelectBasemap,
  activeLayer,
  onSelectLayer,
  showStations,
  onToggleStations,
  opacity,
  onChangeOpacity,
  gridReady,
  gridLoading,
  historyEntries,
  selectedHistoryIdx,
  onSelectHistoryIdx,
  isPlaying,
  onTogglePlay,
  isHistoryFallbackToEnsemble,
}: MapControlsProps) {
  const { t, formatBangkokTime } = useI18n();
  const { researcherMode } = useTheme();
  const [panelOpen, setPanelOpen] = useState(false);

  const layerLabel = t.map.layers[activeLayer]?.label ?? activeLayer;
  const activeEntry = historyEntries[selectedHistoryIdx];
  const isLatest = selectedHistoryIdx === historyEntries.length - 1;

  return (
    <>
      {/* Top-Left Compact Layer Trigger + Basemap Switcher */}
      <div className="absolute top-3 left-3 z-20 max-w-[calc(100vw-68px)] sm:max-w-[540px]">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setPanelOpen((o) => !o)}
            className="h-10 px-3 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-overlay)] backdrop-blur-sm shadow-sm flex items-center gap-2 text-xs sm:text-sm font-medium text-[var(--text-primary)] cursor-pointer max-w-[230px] sm:max-w-[300px]"
          >
            <Layers className="w-4 h-4 text-[var(--accent)] shrink-0" />
            <span className="truncate">{layerLabel}</span>
            {panelOpen ? (
              <ChevronUp className="w-4 h-4 text-[var(--text-muted)] shrink-0" />
            ) : (
              <ChevronDown className="w-4 h-4 text-[var(--text-muted)] shrink-0" />
            )}
          </button>

          {/* OSM / Esri Satellite Segmented Toggle */}
          <div
            className="h-10 p-1 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-overlay)] backdrop-blur-sm shadow-sm inline-flex items-center gap-1"
            role="group"
            aria-label="Basemap"
          >
            <button
              type="button"
              onClick={() => onSelectBasemap('osm')}
              className={`h-8 px-2.5 rounded-lg text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                basemap === 'osm'
                  ? 'bg-[var(--btn-primary-bg)] text-[var(--btn-primary-fg)]'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              {t.map.basemapOsm}
            </button>
            <button
              type="button"
              onClick={() => onSelectBasemap('satellite')}
              className={`h-8 px-2.5 rounded-lg text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                basemap === 'satellite'
                  ? 'bg-[var(--btn-primary-bg)] text-[var(--btn-primary-fg)]'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              {t.map.basemapSatellite}
            </button>
          </div>
        </div>

        {panelOpen && (
          <div className="mt-2 p-3 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] shadow-lg space-y-3 max-h-[65dvh] overflow-y-auto w-[300px] sm:w-[325px]">
            {/* Stations Switch + Opacity */}
            <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-[var(--border-hairline)]">
              <span className="text-xs font-medium text-[var(--text-primary)]">
                {t.map.stationsToggle}
              </span>
              <button
                type="button"
                role="switch"
                aria-checked={showStations}
                onClick={onToggleStations}
                className={`w-10 h-6 rounded-full p-0.5 transition-colors cursor-pointer ${
                  showStations ? 'bg-[var(--accent)]' : 'bg-[var(--border-strong)]'
                }`}
              >
                <span
                  className={`block w-5 h-5 rounded-full bg-white shadow transition-transform ${
                    showStations ? 'translate-x-4' : 'translate-x-0'
                  }`}
                />
              </button>
            </div>

            <div className="pb-2.5 border-b border-[var(--border-hairline)]">
              <div className="flex justify-between text-xs mb-1.5">
                <span className="text-[var(--text-secondary)]">{t.map.opacityLabel}</span>
                <span className="font-mono-num">{Math.round(opacity * 100)}%</span>
              </div>
              <input
                type="range"
                min={0.25}
                max={1}
                step={0.05}
                value={opacity}
                onChange={(e) => onChangeOpacity(Number(e.target.value))}
                className="editorial-slider"
              />
            </div>

            {/* Basic PM2.5 Layers */}
            <div className="space-y-1">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)] mb-1.5">
                {t.map.layers.basicTitle}
              </div>
              {BASIC_LAYERS.map((id) => {
                const disabled = !gridReady && id !== 'ensemble_p50';
                const selected = activeLayer === id;
                const meta = t.map.layers[id];
                return (
                  <button
                    key={id}
                    type="button"
                    disabled={disabled}
                    onClick={() => {
                      onSelectLayer(id);
                      setPanelOpen(false);
                    }}
                    className={`w-full text-left px-2.5 py-2 rounded-lg border transition-colors cursor-pointer disabled:opacity-45 ${
                      selected
                        ? 'border-[var(--accent)] bg-[var(--accent-soft)]'
                        : 'border-transparent hover:bg-[var(--bg-subtle)]'
                    }`}
                  >
                    <div className="text-xs font-medium text-[var(--text-primary)]">{meta.label}</div>
                    <div className="text-[11px] text-[var(--text-secondary)] leading-snug mt-0.5">
                      {meta.desc}
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Researcher Mode Layers */}
            {researcherMode && (
              <div className="pt-2 border-t border-[var(--border-hairline)] space-y-2">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                  {t.map.layers.advancedTitle}
                </div>
                <div className="space-y-1">
                  {[...MODEL_LAYERS, ...SAT_LAYERS].map((id) => {
                    const selected = activeLayer === id;
                    const meta = t.map.layers[id];
                    return (
                      <button
                        key={id}
                        type="button"
                        disabled={!gridReady}
                        onClick={() => {
                          onSelectLayer(id);
                          setPanelOpen(false);
                        }}
                        className={`w-full text-left px-2.5 py-1.5 rounded-lg border transition-colors cursor-pointer disabled:opacity-45 ${
                          selected
                            ? 'border-[var(--accent)] bg-[var(--accent-soft)]'
                            : 'border-transparent hover:bg-[var(--bg-subtle)]'
                        }`}
                      >
                        <div className="text-xs font-medium text-[var(--text-primary)]">
                          {meta.label}
                        </div>
                        <div className="text-[11px] text-[var(--text-secondary)]">{meta.desc}</div>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {gridLoading && (
              <div className="text-[11px] text-[var(--text-muted)] pt-1">{t.map.loadingGrid}</div>
            )}
          </div>
        )}
      </div>

      {/* Bottom-Left Compact AQI / Uncertainty Legend */}
      <div className="hidden sm:block absolute bottom-20 left-3 z-10 px-3 py-2 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-overlay)] backdrop-blur-sm">
        {activeLayer === 'ensemble_uncertainty' ? (
          <div>
            <div className="text-[10px] font-medium text-[var(--text-secondary)] mb-1">
              {t.map.uncertaintyLegendTitle}
            </div>
            <div
              className="w-44 h-2 rounded-full"
              style={{
                background: 'linear-gradient(90deg, #14b8a6 0%, #38bdf8 35%, #f59e0b 70%, #dc2626 100%)',
              }}
            />
            <div className="flex justify-between text-[10px] font-mono-num text-[var(--text-muted)] mt-1">
              <span>0</span>
              <span>12</span>
              <span>25</span>
              <span>45+</span>
            </div>
          </div>
        ) : (
          <div>
            <div className="text-[10px] font-medium text-[var(--text-secondary)] mb-1">
              {t.map.legendTitle}
            </div>
            <div
              className="w-48 h-2 rounded-full"
              style={{
                background:
                  'linear-gradient(90deg, #00B0F0 0%, #92D050 20%, #FACC15 35%, #FF7C00 60%, #EF4444 85%, #8C004B 100%)',
              }}
            />
            <div className="flex justify-between text-[10px] font-mono-num text-[var(--text-muted)] mt-1">
              <span>0</span>
              <span>15</span>
              <span>25</span>
              <span>37.5</span>
              <span>75</span>
              <span>150</span>
            </div>
          </div>
        )}
      </div>

      {/* Bottom Timeline Scrubber */}
      {historyEntries.length > 0 && (
        <div className="absolute bottom-3 left-3 right-3 md:left-1/2 md:-translate-x-1/2 md:w-[min(560px,calc(100%-32px))] z-20 px-3 py-2 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-overlay)] backdrop-blur-sm shadow-sm flex items-center gap-3">
          {historyEntries.length > 1 && (
            <button
              type="button"
              onClick={onTogglePlay}
              aria-label={isPlaying ? t.map.timeline.pause : t.map.timeline.play}
              className="w-8 h-8 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] flex items-center justify-center text-[var(--text-primary)] shrink-0 cursor-pointer hover:bg-[var(--bg-subtle)]"
            >
              {isPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
            </button>
          )}

          <div className="flex-1 min-w-0">
            <div className="flex items-center justify-between text-[11px] mb-1">
              <span className="text-[var(--text-secondary)] font-medium">
                {t.map.timeline.title}
                {isHistoryFallbackToEnsemble ? ' · Ensemble' : ''}
              </span>
              <span className="font-mono-num font-semibold text-[var(--text-primary)]">
                {activeEntry ? formatBangkokTime(activeEntry.ts_utc, true) : '—'} ICT
                {isLatest ? ` (${t.map.timeline.latest})` : ''}
              </span>
            </div>
            <input
              type="range"
              min={0}
              max={Math.max(0, historyEntries.length - 1)}
              step={1}
              value={selectedHistoryIdx}
              onChange={(e) => onSelectHistoryIdx(Number(e.target.value))}
              className="editorial-slider"
              aria-label="Timeline archive"
            />
          </div>
        </div>
      )}
    </>
  );
}
