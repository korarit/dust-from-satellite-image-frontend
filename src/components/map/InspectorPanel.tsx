import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowUpRight, Cloud, Compass, ImageDown, Navigation, Wind, X } from 'lucide-react';
import { useData } from '../../contexts/DataContext';
import { useI18n } from '../../contexts/I18nContext';
import {
  fetchGistdaByLocation,
  sampleGistdaAtTime,
  type GistdaLocationData,
} from '../../services/gistdaClient';
import {
  fetchOpenMeteoWeather,
  type OpenMeteoWeatherSnapshot,
} from '../../services/openMeteoClient';
import type { DecodedGridPack, StationLatestRecord } from '../../types/r2';
import { compareStationAccuracy } from '../../utils/accuracy';
import { getAqiBand, MODEL_DISPLAY_INFO, REGION_META } from '../../utils/aqi';
import type { InferenceStage } from '../../utils/gridRenderer';
import { AqiBadge } from '../ui/AqiBadge';
import { SocialExportModal, type SocialCardBaseInput } from '../ui/SocialExportModal';

export interface InspectedLocation {
  kind: 'grid' | 'station';
  lat: number;
  lon: number;
  row?: number;
  col?: number;
  cellValues?: Record<string, number | null>;
  station?: StationLatestRecord;
  isGps?: boolean;
  accuracyM?: number;
  nearestStation?: {
    station: StationLatestRecord;
    distKm: number;
  };
}

interface InspectorPanelProps {
  target: InspectedLocation | null;
  activeTsUtc?: string | null;
  activeStage?: InferenceStage;
  activePack?: DecodedGridPack | null;
  onSelectStation?: (st: StationLatestRecord) => void;
  onClose: () => void;
}

export function InspectorPanel({
  target,
  activeTsUtc,
  activeStage = 'stage2',
  activePack,
  onSelectStation,
  onClose,
}: InspectorPanelProps) {
  const { manifest } = useData();
  const { locale, t, formatBangkokTime } = useI18n();
  const navigate = useNavigate();
  const [weather, setWeather] = useState<OpenMeteoWeatherSnapshot | null>(null);
  const [weatherLoading, setWeatherLoading] = useState(false);
  const [gistda, setGistda] = useState<GistdaLocationData | null>(null);
  const [gistdaLoading, setGistdaLoading] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);

  useEffect(() => {
    setExportOpen(false);
  }, [target]);

  const targetLat = target?.lat;
  const targetLon = target?.lon;

  useEffect(() => {
    if (targetLat == null || targetLon == null) {
      setWeather(null);
      setWeatherLoading(false);
      setGistda(null);
      setGistdaLoading(false);
      return;
    }

    let cancelled = false;
    setWeather(null);
    setWeatherLoading(true);
    fetchOpenMeteoWeather(targetLat, targetLon, activeTsUtc)
      .then((snap) => {
        if (!cancelled) setWeather(snap);
      })
      .catch(() => {
        if (!cancelled) setWeather(null);
      })
      .finally(() => {
        if (!cancelled) setWeatherLoading(false);
      });

    setGistda(null);
    setGistdaLoading(true);
    fetchGistdaByLocation(targetLat, targetLon)
      .then((data) => {
        if (!cancelled) setGistda(data);
      })
      .catch(() => {
        if (!cancelled) setGistda(null);
      })
      .finally(() => {
        if (!cancelled) setGistdaLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [targetLat, targetLon, activeTsUtc]);

  if (!target) return null;

  const isStation = target.kind === 'station' && target.station;
  const st = target.station;

  const stage2P50 = isStation
    ? st?.predicted?.ensemble?.p50 ?? null
    : target.cellValues?.ensemble_p50 ?? null;
  const stage2P10 = isStation
    ? st?.predicted?.ensemble?.p10 ?? null
    : target.cellValues?.ensemble_p10 ?? null;
  const stage2P90 = isStation
    ? st?.predicted?.ensemble?.p90 ?? null
    : target.cellValues?.ensemble_p90 ?? null;

  const stage1P50 = isStation
    ? st?.predicted?.models?.stage1_ensemble?.p50 ?? null
    : target.cellValues?.stage1_ensemble_p50 ?? null;
  const stage1P10 = isStation
    ? st?.predicted?.models?.stage1_ensemble?.p10 ?? null
    : target.cellValues?.stage1_ensemble_p10 ?? null;
  const stage1P90 = isStation
    ? st?.predicted?.models?.stage1_ensemble?.p90 ?? null
    : target.cellValues?.stage1_ensemble_p90 ?? null;

  const useStage1 = activeStage === 'stage1' && stage1P50 != null;
  const predP50 = useStage1 ? stage1P50 : stage2P50;
  const predP10 = useStage1 ? stage1P10 : stage2P10;
  const predP90 = useStage1 ? stage1P90 : stage2P90;
  const obsPm25 = isStation ? st?.observed?.pm25 ?? null : null;

  const headlineVal = obsPm25 ?? predP50;
  const band = getAqiBand(headlineVal);
  const gistdaSample = gistda ? sampleGistdaAtTime(gistda, activeTsUtc) : null;
  const gistdaPm25 = gistdaSample?.pm25 ?? null;
  const gistdaDiffAi =
    !isStation && gistdaPm25 != null && predP50 != null ? gistdaPm25 - predP50 : null;
  const stationAccuracy = isStation
    ? compareStationAccuracy(obsPm25, predP50, gistdaPm25)
    : null;

  const modelRows = [
    ...(stage2P50 != null ? [{ key: 'ensemble', val: stage2P50 }] : []),
    ...(stage1P50 != null ? [{ key: 'stage1_ensemble', val: stage1P50 }] : []),
    { key: 'ir_pinball', val: isStation ? st?.predicted?.models?.ir_pinball?.p50 : target.cellValues?.ir_pinball_p50 },
    { key: 'ir_hybrid', val: isStation ? st?.predicted?.models?.ir_hybrid?.p50 : target.cellValues?.ir_hybrid_p50 },
    { key: 'temporal_ir_net', val: isStation ? st?.predicted?.models?.temporal_ir_net?.p50 : target.cellValues?.temporal_ir_net_p50 },
    { key: 'st_sat_gnn', val: isStation ? st?.predicted?.models?.st_sat_gnn?.p50 : target.cellValues?.st_sat_gnn_p50 },
  ].filter((m) => m.val != null && Number.isFinite(m.val));

  const maxModelVal = Math.max(40, ...modelRows.map((m) => m.val ?? 0), predP50 ?? 0);

  const effectiveTs = activeTsUtc ?? manifest?.grid_ts_utc ?? null;
  const isNight = (() => {
    if (effectiveTs) {
      const d = new Date(effectiveTs);
      if (!Number.isNaN(d.getTime())) {
        const bkkHour = (d.getUTCHours() + 7) % 24;
        return bkkHour < 6 || bkkHour >= 18;
      }
    }
    return (manifest?.cqr_calibration?.regime || manifest?.regime_used || '').includes('night');
  })();

  const socialCardBase: SocialCardBaseInput | null = exportOpen
    ? {
        kind: isStation ? 'station' : 'grid',
        isGps: target.isGps,
        lat: target.lat,
        lon: target.lon,
        row: target.row,
        col: target.col,
        eyebrow: isStation
          ? `${t.map.inspector.titleStation} · ${st!.station_id}`
          : target.isGps
            ? t.map.inspector.titleGps
            : t.map.inspector.titleGrid,
        title: isStation
          ? locale === 'th'
            ? st!.name_th
            : st!.name_en
          : `${target.lat.toFixed(target.isGps ? 4 : 3)}°N, ${target.lon.toFixed(target.isGps ? 4 : 3)}°E`,
        subtitle: isStation
          ? `${locale === 'th' ? st!.area_th : st!.area_en} · ${
              locale === 'th' ? REGION_META[st!.region].nameTh : REGION_META[st!.region].nameEn
            }`
          : target.nearestStation
            ? `${t.map.gpsNearestStation}: ${
                locale === 'th'
                  ? target.nearestStation.station.name_th
                  : target.nearestStation.station.name_en
              } (${target.nearestStation.distKm.toFixed(1)} ${t.map.gpsAwayKm})`
            : `${t.map.inspector.gridCellLabel} (${target.row ?? '—'}, ${target.col ?? '—'})`,
        pm25Headline: headlineVal,
        headlineLabel:
          isStation && obsPm25 != null
            ? t.map.inspector.observedLabel
            : t.map.inspector.predictedLabel,
        obsPm25,
        predP50,
        predP10,
        predP90,
        stage1P50,
        gistdaPm25,
        activeStage,
        timestampLabel: `${formatBangkokTime(effectiveTs, true)} ICT`,
        isNight,
        nearestStationName: target.nearestStation
          ? locale === 'th'
            ? target.nearestStation.station.name_th
            : target.nearestStation.station.name_en
          : undefined,
        nearestStationDistKm: target.nearestStation?.distKm,
        modelRows: modelRows.map((m) => ({
          label: MODEL_DISPLAY_INFO[m.key]
            ? locale === 'th'
              ? MODEL_DISPLAY_INFO[m.key].labelTh
              : MODEL_DISPLAY_INFO[m.key].labelEn
            : m.key,
          value: m.val as number,
        })),
        cellValues: target.cellValues,
        locale,
      }
    : null;

  const fileSlug = isStation
    ? `station-${st!.station_id}`
    : `${target.isGps ? 'gps' : 'cell'}-${target.lat.toFixed(2)}-${target.lon.toFixed(2)}`;

  return (
    <>
    <aside
      className="absolute z-30 bottom-0 md:bottom-auto md:top-3 md:right-3 inset-x-0 md:inset-x-auto md:w-[360px] max-h-[65%] md:max-h-[calc(100%-24px)] bg-[var(--bg-surface)] border-t md:border border-[var(--border-hairline)] rounded-t-2xl md:rounded-xl shadow-lg flex flex-col overflow-hidden"
      aria-label="Location inspector"
    >
      {/* Mobile drag handle */}
      <div className="md:hidden flex justify-center pt-2 pb-0.5">
        <span className="w-9 h-1 rounded-full bg-[var(--border-strong)]" />
      </div>

      {/* Header */}
      <div className="px-4 py-3 border-b border-[var(--border-hairline)] flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="text-[11px] font-medium uppercase tracking-wider text-[var(--text-muted)] flex items-center gap-1.5">
            {target.isGps && <Navigation className="w-3 h-3 text-[#2563EB]" />}
            <span>
              {isStation
                ? t.map.inspector.titleStation
                : target.isGps
                  ? t.map.inspector.titleGps
                  : t.map.inspector.titleGrid}
            </span>
          </div>
          <h3 className="text-base font-semibold text-[var(--text-primary)] truncate mt-0.5 font-mono-num">
            {isStation
              ? locale === 'th'
                ? st?.name_th
                : st?.name_en
              : `${target.lat.toFixed(target.isGps ? 5 : 3)}°N, ${target.lon.toFixed(target.isGps ? 5 : 3)}°E`}
          </h3>
          <div className="text-xs text-[var(--text-secondary)] truncate">
            {isStation
              ? `${locale === 'th' ? st?.area_th : st?.area_en} · ${
                  locale === 'th' ? REGION_META[st!.region].nameTh : REGION_META[st!.region].nameEn
                }`
              : target.isGps && target.accuracyM != null
                ? `${t.map.gpsAccuracy} ±${Math.round(target.accuracyM)} m${
                    target.row != null && target.col != null
                      ? ` · (${target.row}, ${target.col})`
                      : ''
                  }`
                : target.row != null && target.col != null
                  ? `${t.map.inspector.gridCellLabel} (${target.row}, ${target.col})`
                  : ''}
          </div>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => setExportOpen(true)}
            title={t.exportCard.btnTitle}
            aria-label={t.exportCard.btnTitle}
            className="h-8 px-2.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-page)] hover:bg-[var(--bg-subtle)] flex items-center gap-1.5 text-xs font-medium text-[var(--text-primary)] cursor-pointer transition-colors"
          >
            <ImageDown className="w-3.5 h-3.5 text-[var(--accent)]" />
            <span>{t.exportCard.btnLabel}</span>
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label={t.map.inspector.close}
            className="w-8 h-8 rounded-lg border border-[var(--border-hairline)] flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Scrollable Body */}
      <div className="p-4 overflow-y-auto space-y-4">
        {/* Primary Value Card (Plain Language) */}
        {isStation ? (
          <div className="grid grid-cols-2 gap-2.5">
            <div className="p-3 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-page)]">
              <div className="text-[11px] text-[var(--text-secondary)]">
                {t.map.inspector.observedLabel}
              </div>
              <div className="mt-1 flex items-baseline gap-1">
                <span className="text-2xl font-bold font-mono-num">
                  {obsPm25 != null ? obsPm25.toFixed(1) : '—'}
                </span>
                <span className="text-xs text-[var(--text-muted)]">µg/m³</span>
              </div>
              {st?.observed?.timestamp_utc && (
                <div className="text-[11px] text-[var(--text-muted)] mt-1 font-mono-num">
                  {formatBangkokTime(st.observed.timestamp_utc, false)} ICT
                </div>
              )}
            </div>

            <div className="p-3 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-page)]">
              <div className="flex items-center justify-between gap-1 text-[11px] text-[var(--text-secondary)]">
                <span>{t.map.inspector.predictedLabel}</span>
                <span className="px-1.5 py-0.5 rounded bg-[var(--accent-soft)] text-[var(--accent)] font-mono-num text-[10px] font-semibold">
                  {useStage1 ? '1-Stage' : '2-Stage'}
                </span>
              </div>
              <div className="mt-1 flex items-baseline gap-1">
                <span className="text-2xl font-bold font-mono-num text-[var(--accent)]">
                  {predP50 != null ? predP50.toFixed(1) : '—'}
                </span>
                <span className="text-xs text-[var(--text-muted)]">µg/m³</span>
              </div>
              {predP10 != null && predP90 != null && (
                <div className="text-[11px] text-[var(--text-muted)] mt-1 font-mono-num">
                  {predP10.toFixed(0)}–{predP90.toFixed(0)} µg/m³
                </div>
              )}
              {stage1P50 != null && stage2P50 != null && (
                <div className="text-[11px] text-[var(--text-secondary)] mt-1 font-mono-num">
                  {useStage1 ? '2-Stage' : '1-Stage'}: {(useStage1 ? stage2P50 : stage1P50).toFixed(1)} µg/m³
                </div>
              )}
            </div>
          </div>
        ) : (
          <div className="p-3.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-page)]">
            <div className="flex items-center justify-between gap-2 text-xs text-[var(--text-secondary)]">
              <span>{t.map.inspector.predictedLabel}</span>
              <span className="px-1.5 py-0.5 rounded bg-[var(--accent-soft)] text-[var(--accent)] font-mono-num text-[10px] font-semibold">
                {useStage1 ? '1-Stage' : '2-Stage'}
              </span>
            </div>
            <div className="mt-1.5 flex items-center justify-between gap-2">
              <div className="flex items-baseline gap-1.5">
                <span className="text-3xl font-bold font-mono-num">
                  {predP50 != null ? predP50.toFixed(1) : '—'}
                </span>
                <span className="text-xs text-[var(--text-muted)]">µg/m³</span>
              </div>
              {predP50 != null && <AqiBadge pm25={predP50} />}
            </div>
            {predP10 != null && predP90 != null && (
              <div className="mt-2 text-xs text-[var(--text-secondary)]">
                {t.map.inspector.rangeLabel}:{' '}
                <span className="font-mono-num font-medium text-[var(--text-primary)]">
                  {predP10.toFixed(1)} – {predP90.toFixed(1)} µg/m³
                </span>
              </div>
            )}
            {stage1P50 != null && stage2P50 != null && (
              <div className="mt-2 pt-2 border-t border-[var(--border-hairline)] flex items-center justify-between text-[11px] font-mono-num text-[var(--text-secondary)]">
                <span>
                  2-Stage: <strong className="text-[var(--text-primary)]">{stage2P50.toFixed(1)}</strong> ·
                  1-Stage: <strong className="text-[var(--text-primary)]">{stage1P50.toFixed(1)}</strong>
                </span>
                <span>
                  Δ {stage2P50 - stage1P50 >= 0 ? '+' : ''}
                  {(stage2P50 - stage1P50).toFixed(1)}
                </span>
              </div>
            )}
          </div>
        )}

        {/* Nearest Air4Thai Station shortcut when viewing GPS / Grid */}
        {!isStation && target.nearestStation && (
          <div className="p-3 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-page)] flex items-center justify-between gap-2.5">
            <div className="min-w-0">
              <div className="text-[11px] text-[var(--text-muted)]">
                {t.map.gpsNearestStation} ·{' '}
                <span className="font-mono-num">
                  {target.nearestStation.distKm.toFixed(1)} {t.map.gpsAwayKm}
                </span>
              </div>
              <div className="text-xs font-semibold text-[var(--text-primary)] truncate mt-0.5">
                {locale === 'th'
                  ? target.nearestStation.station.name_th
                  : target.nearestStation.station.name_en}
              </div>
              {target.nearestStation.station.observed?.pm25 != null && (
                <div className="text-[11px] font-mono-num text-[var(--text-secondary)]">
                  Air4Thai: {target.nearestStation.station.observed.pm25.toFixed(1)} µg/m³
                </div>
              )}
            </div>
            {onSelectStation && (
              <button
                type="button"
                onClick={() => onSelectStation(target.nearestStation!.station)}
                className="h-8 px-2.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] hover:bg-[var(--bg-subtle)] text-xs font-medium text-[var(--accent)] shrink-0 cursor-pointer"
              >
                {t.map.gpsViewStation}
              </button>
            )}
          </div>
        )}

        {/* GISTDA Comparison Card */}
        <div className="p-3 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-page)] space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-medium text-[var(--text-secondary)]">
              {t.map.inspector.gistdaLabel}
            </span>
            {gistdaSample?.tsMs != null && (
              <span className="text-[11px] font-mono-num text-[var(--text-muted)]">
                {formatBangkokTime(new Date(gistdaSample.tsMs).toISOString(), false)} ICT
                {activeTsUtc && !gistdaSample.isMatchedHour
                  ? ` (${t.map.inspector.gistdaLatestTag})`
                  : ''}
              </span>
            )}
          </div>

          <div className="flex items-center justify-between gap-2">
            <div className="flex items-baseline gap-1.5">
              <span className="text-xl font-bold font-mono-num text-[#E11D48]">
                {gistdaPm25 != null ? gistdaPm25.toFixed(1) : gistdaLoading ? '…' : '—'}
              </span>
              <span className="text-xs text-[var(--text-muted)]">µg/m³</span>
            </div>
            {gistdaPm25 != null && <AqiBadge pm25={gistdaPm25} compact />}
          </div>

          {(gistda?.locationTh || gistda?.locationEn || gistda?.avg24hrs != null) && (
            <div className="flex items-center justify-between gap-2 text-[11px] text-[var(--text-muted)]">
              <span className="truncate">
                {locale === 'th' ? gistda?.locationTh ?? gistda?.locationEn : gistda?.locationEn ?? gistda?.locationTh}
              </span>
              {gistda?.avg24hrs != null && (
                <span className="font-mono-num shrink-0">
                  {t.map.inspector.gistdaAvg24h}: {gistda.avg24hrs.toFixed(1)}
                </span>
              )}
            </div>
          )}

          {(gistdaDiffAi != null || stationAccuracy?.gistdaDiffObs != null || stationAccuracy?.winner != null) && (
            <div className="flex flex-wrap items-center justify-between gap-2 pt-1.5 border-t border-[var(--border-hairline)] text-[11px] font-mono-num text-[var(--text-secondary)]">
              <div className="flex flex-wrap gap-2">
                {!isStation && gistdaDiffAi != null && (
                  <span>
                    {t.map.inspector.gistdaVsAi}:{' '}
                    {gistdaDiffAi >= 0 ? `+${gistdaDiffAi.toFixed(1)}` : gistdaDiffAi.toFixed(1)}
                  </span>
                )}
                {isStation && stationAccuracy?.gistdaDiffObs != null && (
                  <span>
                    {t.map.inspector.gistdaVsObs}:{' '}
                    {stationAccuracy.gistdaDiffObs >= 0
                      ? `+${stationAccuracy.gistdaDiffObs.toFixed(1)}`
                      : stationAccuracy.gistdaDiffObs.toFixed(1)}
                  </span>
                )}
              </div>

              {isStation &&
                stationAccuracy?.winner != null &&
                stationAccuracy.aiAbsErr != null &&
                stationAccuracy.gistdaAbsErr != null && (
                  <span
                    className={`px-2 py-0.5 rounded-full font-sans font-semibold text-[11px] ${
                      stationAccuracy.winner === 'ai'
                        ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                        : stationAccuracy.winner === 'gistda'
                          ? 'bg-rose-500/10 text-[#E11D48]'
                          : 'bg-[var(--bg-subtle)] text-[var(--text-secondary)]'
                    }`}
                  >
                    {stationAccuracy.winner === 'ai'
                      ? `${t.map.inspector.aiMoreAccurate} (${stationAccuracy.aiAbsErr.toFixed(1)} vs ${stationAccuracy.gistdaAbsErr.toFixed(1)})`
                      : stationAccuracy.winner === 'gistda'
                        ? `${t.map.inspector.gistdaMoreAccurate} (${stationAccuracy.gistdaAbsErr.toFixed(1)} vs ${stationAccuracy.aiAbsErr.toFixed(1)})`
                        : `${t.map.inspector.accuracyTie} (${stationAccuracy.aiAbsErr.toFixed(1)})`}
                  </span>
                )}
            </div>
          )}
        </div>

        {/* Health Advice */}
        {headlineVal != null && (
          <div className="flex items-start justify-between gap-2.5 text-xs leading-relaxed text-[var(--text-secondary)] border-l-2 pl-3 py-0.5"
               style={{ borderColor: band.dotColor }}>
            <div>
              {isStation && <div className="mb-1"><AqiBadge pm25={headlineVal} compact /></div>}
              <span>{locale === 'th' ? band.adviceTh : band.adviceEn}</span>
            </div>
          </div>
        )}

        {/* Quick Weather Context (Open-Meteo ECMWF IFS) */}
        <div className="grid grid-cols-3 gap-2 pt-1">
          <div
            className="p-2 rounded-lg border border-[var(--border-hairline)] text-center"
            title={weather?.windDir != null ? `${Math.round(weather.windDir)}°` : undefined}
          >
            <Wind className="w-3.5 h-3.5 mx-auto text-[var(--text-muted)]" />
            <div className="text-[10px] text-[var(--text-muted)] mt-1">{t.map.inspector.windLabel}</div>
            <div className="text-xs font-mono-num font-semibold mt-0.5">
              {weather?.windSpeed != null
                ? `${weather.windSpeed.toFixed(1)} m/s`
                : weatherLoading
                  ? '…'
                  : '—'}
            </div>
          </div>
          <div className="p-2 rounded-lg border border-[var(--border-hairline)] text-center">
            <Compass className="w-3.5 h-3.5 mx-auto text-[var(--text-muted)]" />
            <div className="text-[10px] text-[var(--text-muted)] mt-1">{t.map.inspector.blhLabel}</div>
            <div className="text-xs font-mono-num font-semibold mt-0.5">
              {weather?.blh != null ? `${Math.round(weather.blh)} m` : weatherLoading ? '…' : '—'}
            </div>
          </div>
          <div className="p-2 rounded-lg border border-[var(--border-hairline)] text-center">
            <Cloud className="w-3.5 h-3.5 mx-auto text-[var(--text-muted)]" />
            <div className="text-[10px] text-[var(--text-muted)] mt-1">{t.map.inspector.cloudLabel}</div>
            <div className="text-xs font-mono-num font-semibold mt-0.5">
              {weather?.cloud != null ? `${Math.round(weather.cloud)}%` : weatherLoading ? '…' : '—'}
            </div>
          </div>
        </div>

        {/* Action link for stations */}
        {isStation && st && (
          <button
            type="button"
            onClick={() => navigate(`/validation?station=${encodeURIComponent(st.station_id)}`)}
            className="w-full h-10 px-3 rounded-lg bg-[var(--btn-primary-bg)] text-[var(--btn-primary-fg)] text-xs font-medium flex items-center justify-center gap-1.5 hover:opacity-90 transition-opacity cursor-pointer"
          >
            <span>{t.map.inspector.view7dChart}</span>
            <ArrowUpRight className="w-3.5 h-3.5" />
          </button>
        )}

        {/* 4-Model Breakdown & Satellite IR */}
        {(modelRows.length > 0 || (target.cellValues && target.cellValues.bt_b13 != null)) && (
          <div className="pt-2 border-t border-[var(--border-hairline)] space-y-3">
            {modelRows.length > 0 && (
              <div>
                <div className="text-xs font-semibold text-[var(--text-primary)] mb-2">
                  {t.map.inspector.modelComparison}
                </div>
                <div className="space-y-2">
                  {modelRows.map((m) => {
                    const pct = Math.min(100, ((m.val ?? 0) / maxModelVal) * 100);
                    const info = MODEL_DISPLAY_INFO[m.key];
                    return (
                      <div key={m.key} className="space-y-1">
                        <div className="flex items-center justify-between text-xs">
                          <span className="text-[var(--text-secondary)]">
                            {info ? (locale === 'th' ? info.labelTh : info.labelEn) : m.key}
                          </span>
                          <span className="font-mono-num font-medium">
                            {m.val?.toFixed(1)} µg/m³
                          </span>
                        </div>
                        <div className="h-1.5 rounded-full bg-[var(--bg-subtle)] overflow-hidden">
                          <div
                            className="h-full rounded-full bg-[var(--accent)]"
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {target.cellValues && target.cellValues.bt_b13 != null && (
              <div className="pt-2 border-t border-[var(--border-hairline)]">
                <div className="text-xs font-semibold text-[var(--text-primary)] mb-2">
                  {t.map.inspector.satellitePhysics}
                </div>
                <div className="grid grid-cols-2 gap-x-3 gap-y-1.5 text-xs">
                  <div className="flex justify-between">
                    <span className="text-[var(--text-muted)]">BT13 (10.4µm)</span>
                    <span className="font-mono-num">{target.cellValues.bt_b13?.toFixed(1)} K</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[var(--text-muted)]">BTD 15−13</span>
                    <span className="font-mono-num">{target.cellValues.btd_15_13?.toFixed(2)} K</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[var(--text-muted)]">BTD 13−07</span>
                    <span className="font-mono-num">{target.cellValues.btd_13_07?.toFixed(2)} K</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[var(--text-muted)]">Cloud Flag</span>
                    <span className="font-mono-num">
                      {(target.cellValues.cloud_occluded_flag ?? 0) >= 0.5
                        ? t.map.inspector.cloudFlagYes
                        : t.map.inspector.cloudFlagNo}
                    </span>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </aside>

    <SocialExportModal
      open={exportOpen}
      onClose={() => setExportOpen(false)}
      cardBase={socialCardBase}
      weather={weather}
      activeTsUtc={effectiveTs}
      gridPackOverride={activePack}
      fileSlug={fileSlug}
    />
    </>
  );
}
