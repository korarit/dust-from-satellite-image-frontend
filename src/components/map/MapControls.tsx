import { useMemo, useState } from 'react';
import { ChevronDown, ChevronUp, Layers, MapPin, Pause, Play, Search } from 'lucide-react';
import { useI18n } from '../../contexts/I18nContext';
import type { HistoryGridEntry, StationLatestRecord } from '../../types/r2';
import { getAqiBand } from '../../utils/aqi';
import { haversineKm } from '../../utils/geo';
import {
  getStageForLayer,
  isUncertaintyLayer,
  type InferenceStage,
  type MapLayerId,
} from '../../utils/gridRenderer';

export type BasemapMode = 'osm' | 'satellite';

interface MapControlsProps {
  basemap: BasemapMode;
  onSelectBasemap: (mode: BasemapMode) => void;
  activeLayer: MapLayerId;
  onSelectLayer: (id: MapLayerId) => void;
  hasStage1Layer: boolean;
  hasStage1Quantiles: boolean;
  showStations: boolean;
  onToggleStations: () => void;
  stations: StationLatestRecord[];
  onSelectStation: (st: StationLatestRecord) => void;
  userLocation: { lat: number; lon: number } | null;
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

const BASIC_LAYERS: MapLayerId[] = [
  'ensemble_p50',
  'stage1_ensemble_p50',
  'ensemble_uncertainty',
  'stage1_ensemble_uncertainty',
];
const MODEL_LAYERS: MapLayerId[] = [
  'ir_pinball_p50',
  'ir_hybrid_p50',
  'temporal_ir_net_p50',
  'st_sat_gnn_p50',
];
const SAT_LAYERS: MapLayerId[] = ['btd_15_13', 'btd_13_07', 'bt_b13', 'cloud_occluded_flag'];

const UNCERTAINTY_TICKS = ['0', '12', '25', '45+'];
const AQI_TICKS = ['0', '15', '25', '37.5', '75', '150'];

interface ColorScaleLegendProps {
  uncertainty: boolean;
  title: string;
  fullWidth?: boolean;
}

/** Shared PM2.5 / uncertainty color ramp bar with numeric scale ticks. */
function ColorScaleLegend({ uncertainty, title, fullWidth = false }: ColorScaleLegendProps) {
  const ticks = uncertainty ? UNCERTAINTY_TICKS : AQI_TICKS;
  const gradient = uncertainty
    ? 'linear-gradient(90deg, #14b8a6 0%, #38bdf8 35%, #f59e0b 70%, #dc2626 100%)'
    : 'linear-gradient(90deg, #00B0F0 0%, #92D050 20%, #FACC15 35%, #FF7C00 60%, #EF4444 85%, #8C004B 100%)';
  const barWidth = fullWidth ? 'w-full' : uncertainty ? 'w-56' : 'w-60';

  return (
    <div>
      <div className="text-3xs font-medium text-[var(--text-secondary)] mb-1">{title}</div>
      <div className={`${barWidth} h-2 rounded-full`} style={{ background: gradient }} />
      <div className="flex justify-between text-3xs font-mono-num text-[var(--text-muted)] mt-1">
        {ticks.map((tick) => (
          <span key={tick}>{tick}</span>
        ))}
      </div>
    </div>
  );
}

export function MapControls({
  basemap,
  onSelectBasemap,
  activeLayer,
  onSelectLayer,
  hasStage1Layer,
  hasStage1Quantiles,
  showStations,
  onToggleStations,
  stations,
  onSelectStation,
  userLocation,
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
  const { locale, t, formatBangkokTime } = useI18n();
  const [panelOpen, setPanelOpen] = useState(false);
  const [stationSearchOpen, setStationSearchOpen] = useState(false);
  const [stationQuery, setStationQuery] = useState('');

  const filteredStations = useMemo(() => {
    const q = stationQuery.trim().toLowerCase();
    const list = stations
      .filter((s) => {
        if (!q) return true;
        return (
          s.station_id.toLowerCase().includes(q) ||
          s.name_th.toLowerCase().includes(q) ||
          s.name_en.toLowerCase().includes(q) ||
          s.area_th.toLowerCase().includes(q) ||
          s.area_en.toLowerCase().includes(q)
        );
      })
      .map((s) => ({
        station: s,
        distKm: userLocation ? haversineKm(userLocation.lat, userLocation.lon, s.lat, s.lon) : null,
      }));
    if (userLocation) {
      list.sort((a, b) => (a.distKm ?? 1e9) - (b.distKm ?? 1e9));
    }
    return list.slice(0, 60);
  }, [stations, stationQuery, userLocation]);

  const layerLabel = t.map.layers[activeLayer]?.label ?? activeLayer;
  const activeEntry = historyEntries[selectedHistoryIdx];
  const isLatest = selectedHistoryIdx === historyEntries.length - 1;
  const activeStage = getStageForLayer(activeLayer);
  const isStagePrimaryActive =
    activeLayer === 'ensemble_p50' ||
    activeLayer === 'ensemble_uncertainty' ||
    activeLayer === 'stage1_ensemble_p50' ||
    activeLayer === 'stage1_ensemble_uncertainty';

  const handleStageSwitch = (stage: InferenceStage) => {
    const wantUncertainty = isUncertaintyLayer(activeLayer);
    if (stage === 'stage1') {
      if (wantUncertainty && hasStage1Quantiles) {
        onSelectLayer('stage1_ensemble_uncertainty');
      } else {
        onSelectLayer('stage1_ensemble_p50');
      }
    } else {
      onSelectLayer(wantUncertainty ? 'ensemble_uncertainty' : 'ensemble_p50');
    }
  };

  return (
    <>
      {/* Top-Left Compact Layer Trigger + Stage Switcher + Station Picker + Basemap Switcher */}
      <div className="absolute top-3 left-3 z-20 max-w-[calc(100vw-64px)] sm:max-w-[880px]">
        <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
          <button
            type="button"
            onClick={() => {
              setStationSearchOpen(false);
              setPanelOpen((o) => !o);
            }}
            className="h-10 sm:h-11 px-3 sm:px-3.5 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-overlay)] backdrop-blur-sm shadow-sm flex items-center gap-1.5 sm:gap-2 text-xs sm:text-sm font-medium text-[var(--text-primary)] cursor-pointer max-w-[220px] sm:max-w-[330px]"
          >
            <Layers className="w-4 h-4 text-[var(--accent)] shrink-0" />
            <span className="truncate">{layerLabel}</span>
            {panelOpen ? (
              <ChevronUp className="w-4 h-4 text-[var(--text-muted)] shrink-0" />
            ) : (
              <ChevronDown className="w-4 h-4 text-[var(--text-muted)] shrink-0" />
            )}
          </button>

          {/* 2-Stage / 1-Stage Quick Toggle */}
          {hasStage1Layer && (
            <div
              className="h-10 sm:h-11 p-1 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-overlay)] backdrop-blur-sm shadow-sm inline-flex items-center gap-0.5 sm:gap-1"
              role="group"
              aria-label={t.map.stageToggle.label}
              title={t.map.stageToggle.tooltip}
            >
              <button
                type="button"
                disabled={!gridReady}
                onClick={() => handleStageSwitch('stage2')}
                className={`h-8 sm:h-9 px-2.5 sm:px-3 rounded-lg text-2xs sm:text-xs font-medium transition-colors cursor-pointer whitespace-nowrap disabled:opacity-45 ${
                  isStagePrimaryActive && activeStage === 'stage2'
                    ? 'bg-[var(--btn-primary-bg)] text-[var(--btn-primary-fg)]'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                {t.map.stageToggle.stage2}
              </button>
              <button
                type="button"
                disabled={!gridReady}
                onClick={() => handleStageSwitch('stage1')}
                className={`h-8 sm:h-9 px-2.5 sm:px-3 rounded-lg text-2xs sm:text-xs font-medium transition-colors cursor-pointer whitespace-nowrap disabled:opacity-45 ${
                  isStagePrimaryActive && activeStage === 'stage1'
                    ? 'bg-[var(--btn-primary-bg)] text-[var(--btn-primary-fg)]'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                {t.map.stageToggle.stage1}
              </button>
            </div>
          )}

          {/* Quick Station Search / Picker (Mobile-Friendly) */}
          {stations.length > 0 && (
            <button
              type="button"
              onClick={() => {
                setPanelOpen(false);
                setStationSearchOpen((o) => !o);
              }}
              className={`h-10 sm:h-11 px-3 sm:px-3.5 rounded-xl border shadow-sm flex items-center gap-1.5 text-xs font-medium cursor-pointer transition-colors ${
                stationSearchOpen
                  ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                  : 'border-[var(--border-hairline)] bg-[var(--bg-overlay)] backdrop-blur-sm text-[var(--text-primary)]'
              }`}
            >
              <MapPin className="w-4 h-4 text-[var(--accent)] shrink-0" />
              <span>{t.map.stationPickerBtn}</span>
            </button>
          )}

          {/* OSM / Esri Satellite Segmented Toggle */}
          <div
            className="h-10 sm:h-11 p-1 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-overlay)] backdrop-blur-sm shadow-sm inline-flex items-center gap-0.5 sm:gap-1"
            role="group"
            aria-label="Basemap"
          >
            <button
              type="button"
              onClick={() => onSelectBasemap('osm')}
              className={`h-8 sm:h-9 px-2.5 sm:px-3 rounded-lg text-2xs sm:text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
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
              className={`h-8 sm:h-9 px-2.5 sm:px-3 rounded-lg text-2xs sm:text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                basemap === 'satellite'
                  ? 'bg-[var(--btn-primary-bg)] text-[var(--btn-primary-fg)]'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              {t.map.basemapSatellite}
            </button>
          </div>
        </div>

        {stationSearchOpen && (
          <div className="mt-2 p-2.5 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] shadow-lg w-[min(360px,calc(100vw-24px))] space-y-2">
            <div className="relative">
              <Search className="w-4 h-4 text-[var(--text-muted)] absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={stationQuery}
                onChange={(e) => setStationQuery(e.target.value)}
                placeholder={t.map.stationSearchPlaceholder}
                autoFocus
                className="w-full h-10 pl-9 pr-3 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-page)] text-xs outline-none"
              />
            </div>
            {userLocation && (
              <div className="text-3xs text-[var(--accent)] font-medium px-1">
                {t.map.stationNearYou}
              </div>
            )}
            <div className="max-h-[46dvh] overflow-y-auto divide-y divide-[var(--border-hairline)]">
              {filteredStations.length === 0 ? (
                <div className="py-4 text-center text-xs text-[var(--text-muted)]">
                  {t.map.noStationMatch}
                </div>
              ) : (
                filteredStations.map(({ station: st, distKm }) => {
                  const val = st.observed?.pm25 ?? st.predicted?.ensemble?.p50 ?? null;
                  const band = getAqiBand(val);
                  return (
                    <button
                      key={st.station_id}
                      type="button"
                      onClick={() => {
                        onSelectStation(st);
                        setStationSearchOpen(false);
                      }}
                      className="w-full py-2.5 px-2 text-left flex items-center justify-between gap-2 hover:bg-[var(--bg-subtle)] rounded-lg cursor-pointer"
                    >
                      <div className="min-w-0 flex items-center gap-2">
                        <span
                          className="w-2.5 h-2.5 rounded-full shrink-0"
                          style={{ backgroundColor: band.mapColor }}
                        />
                        <div className="min-w-0">
                          <div className="text-xs font-medium text-[var(--text-primary)] truncate">
                            {locale === 'th' ? st.name_th : st.name_en}
                          </div>
                          <div className="text-3xs text-[var(--text-muted)] truncate font-mono-num">
                            {st.station_id}
                            {distKm != null ? ` · ${distKm.toFixed(1)} ${t.map.gpsAwayKm}` : ''}
                          </div>
                        </div>
                      </div>
                      <span className="text-xs font-mono-num font-semibold text-[var(--text-primary)] shrink-0">
                        {val != null ? `${val.toFixed(1)}` : '—'}
                      </span>
                    </button>
                  );
                })
              )}
            </div>
          </div>
        )}

        {panelOpen && (
          <div className="mt-2 p-3 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] shadow-lg space-y-3 max-h-[65dvh] overflow-y-auto w-[325px] sm:w-[375px]">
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
              <div className="text-2xs font-semibold uppercase tracking-wider text-[var(--text-muted)] mb-1.5">
                {t.map.layers.basicTitle}
              </div>
              {BASIC_LAYERS.map((id) => {
                if (id === 'stage1_ensemble_p50' && !hasStage1Layer) return null;
                if (id === 'stage1_ensemble_uncertainty' && !hasStage1Quantiles) return null;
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
                    <div className="text-2xs text-[var(--text-secondary)] leading-snug mt-0.5">
                      {meta.desc}
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Individual Models & Satellite IR Layers */}
            <div className="pt-2 border-t border-[var(--border-hairline)] space-y-2">
              <div className="text-2xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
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
                      <div className="text-2xs text-[var(--text-secondary)]">{meta.desc}</div>
                    </button>
                  );
                })}
              </div>
            </div>

            {gridLoading && (
              <div className="text-2xs text-[var(--text-muted)] pt-1">{t.map.loadingGrid}</div>
            )}
          </div>
        )}
      </div>

      {/* Bottom-Left Compact AQI / Uncertainty Legend (Tablet/Desktop) */}
      <div className="hidden sm:block absolute bottom-20 left-3 z-10 px-3 py-2 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-overlay)] backdrop-blur-sm">
        <ColorScaleLegend
          uncertainty={isUncertaintyLayer(activeLayer)}
          title={
            isUncertaintyLayer(activeLayer) ? t.map.uncertaintyLegendTitle : t.map.legendTitle
          }
        />
      </div>

      {/* Bottom Stack: Mobile PM Color Scale (above Play bar) + Timeline Scrubber */}
      <div className="absolute bottom-3 left-3 right-3 md:left-1/2 md:-translate-x-1/2 md:w-[min(620px,calc(100%-32px))] z-20 flex flex-col gap-2 pointer-events-none">
        <div className="sm:hidden pointer-events-auto px-3 py-1.5 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-overlay)] backdrop-blur-sm shadow-sm">
          <ColorScaleLegend
            uncertainty={isUncertaintyLayer(activeLayer)}
            title={
              isUncertaintyLayer(activeLayer) ? t.map.uncertaintyLegendTitle : t.map.legendTitle
            }
            fullWidth
          />
        </div>

        {historyEntries.length > 0 && (
          <div className="pointer-events-auto px-3 py-2 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-overlay)] backdrop-blur-sm shadow-sm flex items-center gap-3">
            {historyEntries.length > 1 && (
              <button
                type="button"
                onClick={onTogglePlay}
                aria-label={isPlaying ? t.map.timeline.pause : t.map.timeline.play}
                className="w-9 h-9 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] flex items-center justify-center text-[var(--text-primary)] shrink-0 cursor-pointer hover:bg-[var(--bg-subtle)]"
              >
                {isPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
              </button>
            )}

            <div className="flex-1 min-w-0">
              <div className="flex items-center justify-between text-2xs mb-1">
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
      </div>
    </>
  );
}
