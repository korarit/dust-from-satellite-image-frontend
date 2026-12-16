import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import type * as echarts from 'echarts';
import { ImageDown, Search } from 'lucide-react';
import { useData } from '../contexts/DataContext';
import { useI18n } from '../contexts/I18nContext';
import { useTheme } from '../contexts/ThemeContext';
import { fetchGistdaByLocation, type GistdaLocationData } from '../services/gistdaClient';
import type { RegionKey } from '../types/r2';
import { compareStation24hMae, compareStationAccuracy } from '../utils/accuracy';
import { MODEL_DISPLAY_INFO, PCD_AQI_BANDS, REGION_META } from '../utils/aqi';
import { EChartBox } from '../components/charts/EChartBox';
import { AqiBadge } from '../components/ui/AqiBadge';
import { SocialExportModal, type SocialCardBaseInput } from '../components/ui/SocialExportModal';

export function ValidationPage() {
  const {
    manifest,
    adminSummary,
    stationsLatest,
    stationsHistory7d,
    loading,
    error,
    reloadAll,
  } = useData();
  const { locale, t, formatBangkokTime } = useI18n();
  const { theme } = useTheme();
  const [searchParams, setSearchParams] = useSearchParams();

  const [regionFilter, setRegionFilter] = useState<'all' | RegionKey>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedStationId, setSelectedStationId] = useState<string>(
    () => searchParams.get('station') || ''
  );
  const [gistdaData, setGistdaData] = useState<GistdaLocationData | null>(null);
  const [gistdaLoading, setGistdaLoading] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);

  const stationsList = useMemo(() => stationsLatest?.stations ?? [], [stationsLatest]);

  const filteredStations = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return stationsList.filter((s) => {
      if (regionFilter !== 'all' && s.region !== regionFilter) return false;
      if (!q) return true;
      return (
        s.station_id.toLowerCase().includes(q) ||
        s.name_th.toLowerCase().includes(q) ||
        s.name_en.toLowerCase().includes(q) ||
        s.area_th.toLowerCase().includes(q) ||
        s.area_en.toLowerCase().includes(q)
      );
    });
  }, [stationsList, regionFilter, searchQuery]);

  // Default to a station that actually has paired pred_history so chart looks informative immediately
  useEffect(() => {
    if (selectedStationId && stationsList.some((s) => s.station_id === selectedStationId)) {
      return;
    }
    const predKeys = Object.keys(stationsHistory7d?.pred_history ?? {});
    const best =
      stationsList.find(
        (s) => predKeys.includes(s.station_id) && s.observed?.pm25 != null
      ) || stationsList[0];
    if (best) {
      setSelectedStationId(best.station_id);
    }
  }, [selectedStationId, stationsList, stationsHistory7d]);

  const selectedStation = useMemo(
    () => stationsList.find((s) => s.station_id === selectedStationId) ?? null,
    [stationsList, selectedStationId]
  );

  useEffect(() => {
    if (!selectedStation) {
      setGistdaData(null);
      setGistdaLoading(false);
      return;
    }

    let cancelled = false;
    setGistdaData(null);
    setGistdaLoading(true);
    fetchGistdaByLocation(selectedStation.lat, selectedStation.lon)
      .then((res) => {
        if (!cancelled) setGistdaData(res);
      })
      .catch(() => {
        if (!cancelled) setGistdaData(null);
      })
      .finally(() => {
        if (!cancelled) setGistdaLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [selectedStation]);

  // Build 7-day Station Time-Series ECharts Option
  const stationChartOption = useMemo<echarts.EChartsOption>(() => {
    const isDark = theme === 'dark';
    const textCol = isDark ? '#9BA3B0' : '#575752';
    const gridCol = isDark ? 'rgba(240,242,245,0.08)' : 'rgba(20,20,19,0.07)';
    const obsCol = isDark ? '#F0F2F5' : '#141413';
    const predCol = isDark ? '#38BDF8' : '#0F4C5C';

    const obsRec = selectedStationId ? stationsHistory7d?.stations?.[selectedStationId] : undefined;
    const predRec = selectedStationId
      ? stationsHistory7d?.pred_history?.[selectedStationId]
      : undefined;

    const breakGaps = (pts: [number, number][]): [number, number | null][] => {
      const out: [number, number | null][] = [];
      for (let i = 0; i < pts.length; i++) {
        if (i > 0 && pts[i][0] - pts[i - 1][0] > 3 * 3600 * 1000) {
          out.push([pts[i - 1][0] + 1800 * 1000, null]);
        }
        out.push(pts[i]);
      }
      return out;
    };

    const obsRaw: [number, number][] = [];
    if (obsRec) {
      for (let i = 0; i < obsRec.ts.length; i++) {
        const val = obsRec.pm25[i];
        if (val != null && Number.isFinite(val)) {
          obsRaw.push([obsRec.ts[i] * 1000, val]);
        }
      }
    }
    const obsSeriesData = breakGaps(obsRaw);

    const ensRaw: [number, number][] = [];
    if (predRec?.models?.ensemble) {
      for (let i = 0; i < predRec.ts.length; i++) {
        const val = predRec.models.ensemble[i];
        if (val != null && Number.isFinite(val)) {
          ensRaw.push([predRec.ts[i] * 1000, val]);
        }
      }
    }
    const ensData = breakGaps(ensRaw);

    const s1Raw: [number, number][] = [];
    if (predRec?.models?.stage1_ensemble) {
      for (let i = 0; i < predRec.ts.length; i++) {
        const val = predRec.models.stage1_ensemble[i];
        if (val != null && Number.isFinite(val)) {
          s1Raw.push([predRec.ts[i] * 1000, val]);
        }
      }
    }
    const s1Data = breakGaps(s1Raw);

    const gistdaRaw: [number, number][] = (gistdaData?.history24h ?? []).map((pt) => [
      pt.tsMs,
      pt.pm25,
    ]);
    const gistdaSeriesData = breakGaps(gistdaRaw);

    const obsName = locale === 'th' ? 'ค่าจริง (Air4Thai)' : 'Observed (Air4Thai)';
    const ensName = 'AI 2-Stage (Ensemble)';
    const s1Name = locale === 'th' ? 'AI 1-Stage (ดาวเทียมล้วน)' : 'AI 1-Stage (Prod-4)';
    const gistdaName = locale === 'th' ? 'GISTDA (24 ชม.)' : 'GISTDA (24h)';

    const legendSelected: Record<string, boolean> = {
      [obsName]: true,
      [ensName]: true,
      [gistdaName]: true,
      [s1Name]: false,
    };

    const series: echarts.SeriesOption[] = [
      {
        name: obsName,
        type: 'line',
        data: obsSeriesData,
        smooth: 0.2,
        symbolSize: 5,
        lineStyle: { width: 2.2, color: obsCol },
        itemStyle: { color: obsCol },
        markLine: {
          silent: true,
          symbol: 'none',
          lineStyle: { type: 'dashed', color: '#EA580C', width: 1 },
          label: { formatter: '37.5 µg/m³', color: '#EA580C', fontSize: 10 },
          data: [{ yAxis: 37.5 }],
        },
      },
      {
        name: ensName,
        type: 'line',
        data: ensData,
        smooth: 0.2,
        symbolSize: 6,
        lineStyle: { width: 2.4, color: predCol },
        itemStyle: { color: predCol },
      },
    ];

    if (s1Data.length > 0) {
      series.push({
        name: s1Name,
        type: 'line',
        data: s1Data,
        smooth: 0.2,
        showSymbol: false,
        lineStyle: { width: 1.8, type: 'dashed', color: '#6366F1' },
        itemStyle: { color: '#6366F1' },
      });
    }

    if (gistdaSeriesData.length > 0) {
      series.push({
        name: gistdaName,
        type: 'line',
        data: gistdaSeriesData,
        smooth: 0.2,
        symbol: 'diamond',
        symbolSize: 5,
        lineStyle: { width: 2.0, color: '#E11D48' },
        itemStyle: { color: '#E11D48' },
      });
    }

    if (predRec?.models) {
      const subColors: Record<string, string> = {
        ir_pinball: '#8B5CF6',
        ir_hybrid: '#10B981',
        temporal_ir_net: '#F59E0B',
        st_sat_gnn: '#EC4899',
      };
      for (const mKey of ['ir_pinball', 'ir_hybrid', 'temporal_ir_net', 'st_sat_gnn']) {
        legendSelected[mKey] = false;
        const arr = predRec.models[mKey];
        if (!arr) continue;
        const pts: [number, number][] = [];
        for (let i = 0; i < predRec.ts.length; i++) {
          const v = arr[i];
          if (v != null && Number.isFinite(v)) pts.push([predRec.ts[i] * 1000, v]);
        }
        if (pts.length > 0) {
          series.push({
            name: mKey,
            type: 'line',
            data: breakGaps(pts),
            showSymbol: false,
            lineStyle: { width: 1.2, type: 'dotted', color: subColors[mKey] || '#94A3B8' },
            itemStyle: { color: subColors[mKey] || '#94A3B8' },
          });
        }
      }
    }

    return {
      tooltip: {
        trigger: 'axis',
        confine: true,
        backgroundColor: isDark ? '#161B22' : '#FFFFFF',
        borderColor: isDark ? '#2A313C' : '#E4E4DF',
        textStyle: { color: isDark ? '#F0F2F5' : '#141413', fontSize: 12 },
      },
      legend: {
        type: 'scroll',
        bottom: 0,
        selected: legendSelected,
        pageIconSize: 12,
        textStyle: { color: textCol, fontSize: 11 },
      },
      grid: { left: 38, right: 12, top: 22, bottom: 40 },
      xAxis: {
        type: 'time',
        axisLabel: { color: textCol, fontSize: 10, hideOverlap: true },
        axisLine: { lineStyle: { color: gridCol } },
        splitLine: { show: false },
      },
      yAxis: {
        type: 'value',
        name: 'µg/m³',
        nameTextStyle: { color: textCol, fontSize: 10 },
        axisLabel: { color: textCol, fontSize: 10 },
        splitLine: { lineStyle: { color: gridCol } },
      },
      series,
    };
  }, [selectedStationId, stationsHistory7d, gistdaData, theme, locale]);

  // Scatter Option (Latest Hour Observed vs Predicted)
  const scatterOption = useMemo<echarts.EChartsOption>(() => {
    const isDark = theme === 'dark';
    const textCol = isDark ? '#9BA3B0' : '#575752';
    const gridCol = isDark ? 'rgba(240,242,245,0.08)' : 'rgba(20,20,19,0.07)';
    const dotCol = isDark ? '#38BDF8' : '#0F4C5C';

    const pts: { value: [number, number]; name: string }[] = [];
    let maxVal = 60;
    for (const st of stationsList) {
      const obs = st.observed?.pm25;
      const pred = st.predicted?.ensemble?.p50;
      if (obs != null && pred != null && Number.isFinite(obs) && Number.isFinite(pred)) {
        pts.push({
          value: [obs, pred],
          name: locale === 'th' ? st.name_th : st.name_en,
        });
        maxVal = Math.max(maxVal, obs, pred);
      }
    }
    const axisMax = Math.ceil(maxVal / 10) * 10 + 10;

    return {
      tooltip: {
        trigger: 'item',
        backgroundColor: isDark ? '#161B22' : '#FFFFFF',
        borderColor: isDark ? '#2A313C' : '#E4E4DF',
        textStyle: { color: isDark ? '#F0F2F5' : '#141413', fontSize: 12 },
        formatter: (params: unknown) => {
          const p = params as { name: string; value: [number, number] };
          return `<b>${p.name}</b><br/>Obs: ${p.value[0].toFixed(1)} · Pred: ${p.value[1].toFixed(1)} µg/m³`;
        },
      },
      grid: { left: 46, right: 20, top: 20, bottom: 42 },
      xAxis: {
        type: 'value',
        name: locale === 'th' ? 'ค่าจริง (µg/m³)' : 'Observed (µg/m³)',
        nameLocation: 'middle',
        nameGap: 24,
        min: 0,
        max: axisMax,
        nameTextStyle: { color: textCol, fontSize: 11 },
        axisLabel: { color: textCol, fontSize: 10 },
        splitLine: { lineStyle: { color: gridCol } },
      },
      yAxis: {
        type: 'value',
        name: locale === 'th' ? 'ทำนาย' : 'Predicted',
        min: 0,
        max: axisMax,
        nameTextStyle: { color: textCol, fontSize: 11 },
        axisLabel: { color: textCol, fontSize: 10 },
        splitLine: { lineStyle: { color: gridCol } },
      },
      series: [
        {
          type: 'scatter',
          symbolSize: 7,
          itemStyle: { color: dotCol, opacity: 0.78 },
          data: pts,
        },
        {
          type: 'line',
          symbol: 'none',
          silent: true,
          lineStyle: { type: 'dashed', color: textCol, width: 1.2 },
          data: [
            [0, 0],
            [axisMax, axisMax],
          ],
        },
      ],
    };
  }, [stationsList, theme, locale]);

  // 5-Region Stacked AQI Bar Option
  const regionalChartOption = useMemo<echarts.EChartsOption>(() => {
    const isDark = theme === 'dark';
    const textCol = isDark ? '#9BA3B0' : '#575752';
    const regions = adminSummary?.models?.ensemble?.regions;
    const keys: RegionKey[] = ['north', 'northeast', 'central', 'east', 'south'];

    const tierNamesEn = [
      'Very Good',
      'Good',
      'Moderate',
      'Unhealthy for Sensitive Groups',
      'Hazardous',
    ];

    return {
      tooltip: {
        trigger: 'axis',
        axisPointer: { type: 'shadow' },
        backgroundColor: isDark ? '#161B22' : '#FFFFFF',
        borderColor: isDark ? '#2A313C' : '#E4E4DF',
        textStyle: { color: isDark ? '#F0F2F5' : '#141413', fontSize: 12 },
        valueFormatter: (val) => `${Number(val).toFixed(1)}%`,
      },
      legend: {
        bottom: 0,
        textStyle: { color: textCol, fontSize: 10 },
      },
      grid: { left: 90, right: 16, top: 12, bottom: 54 },
      xAxis: {
        type: 'value',
        max: 100,
        axisLabel: { color: textCol, fontSize: 10, formatter: '{value}%' },
        splitLine: { show: false },
      },
      yAxis: {
        type: 'category',
        data: keys.map((k) => (locale === 'th' ? REGION_META[k].nameTh : REGION_META[k].nameEn)),
        axisLabel: { color: textCol, fontSize: 11 },
        axisLine: { show: false },
        axisTick: { show: false },
      },
      series: PCD_AQI_BANDS.map((band, idx) => ({
        name: locale === 'th' ? band.nameTh : band.nameEn,
        type: 'bar',
        stack: 'total',
        barWidth: 18,
        itemStyle: { color: band.mapColor },
        data: keys.map((k) => {
          const slice = regions?.[k];
          if (!slice || !slice.n_cells) return 0;
          const cnt = slice.aqi_tier_counts?.[tierNamesEn[idx]] ?? 0;
          return Number(((cnt / slice.n_cells) * 100).toFixed(1));
        }),
      })),
    };
  }, [adminSummary, theme, locale]);

  if (loading && !manifest) {
    return (
      <div className="max-w-[1280px] mx-auto px-4 sm:px-6 py-12 text-sm text-[var(--text-secondary)]">
        {t.controls.loading}
      </div>
    );
  }

  if (error && !manifest) {
    return (
      <div className="max-w-[1280px] mx-auto px-4 sm:px-6 py-16 text-center space-y-3">
        <p className="text-sm font-medium">{t.controls.errorTitle}</p>
        <button
          type="button"
          onClick={reloadAll}
          className="px-4 py-2 rounded-lg bg-[var(--btn-primary-bg)] text-[var(--btn-primary-fg)] text-xs font-medium cursor-pointer"
        >
          {t.controls.retry}
        </button>
      </div>
    );
  }

  const evalMap = stationsHistory7d?.model_eval_7d ?? {};
  const ensembleEval = evalMap.ensemble;
  const modelOrder = [
    'ensemble',
    'stage1_ensemble',
    'ir_pinball',
    'ir_hybrid',
    'temporal_ir_net',
    'st_sat_gnn',
  ];
  const evalRows = modelOrder
    .filter((k) => evalMap[k])
    .map((k) => ({ key: k, metrics: evalMap[k] }));

  const selectedPredHist = selectedStationId
    ? stationsHistory7d?.pred_history?.[selectedStationId]
    : undefined;
  const selectedObsHist = selectedStationId
    ? stationsHistory7d?.stations?.[selectedStationId]
    : undefined;
  const stationAccuracy = selectedStation
    ? compareStationAccuracy(
        selectedStation.observed?.pm25,
        selectedStation.predicted?.ensemble?.p50,
        gistdaData?.latestPm25
      )
    : null;
  const station24hMae = useMemo(
    () =>
      compareStation24hMae(
        selectedObsHist?.ts,
        selectedObsHist?.pm25,
        selectedPredHist?.ts,
        selectedPredHist?.models?.ensemble,
        gistdaData?.history24h
      ),
    [selectedObsHist, selectedPredHist, gistdaData]
  );

  return (
    <div className="max-w-[1280px] mx-auto px-4 sm:px-6 py-6 sm:py-10 space-y-10">
      {/* Header */}
      <div className="space-y-2 max-w-3xl">
        <div className="text-xs font-medium tracking-wide text-[var(--accent)]">
          {t.validation.eyebrow}
        </div>
        <h1 className="text-2xl sm:text-3xl font-bold tracking-tight">{t.validation.headline}</h1>
        <p className="text-sm text-[var(--text-secondary)] leading-relaxed">
          {t.validation.subheadline}
        </p>
      </div>

      {/* Top KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] divide-x divide-y lg:divide-y-0 divide-[var(--border-hairline)]">
        <div className="p-4">
          <div className="text-xs text-[var(--text-muted)]">{t.validation.kpiPairs}</div>
          <div className="mt-1 text-2xl font-bold font-mono-num">
            {ensembleEval?.n_pairs?.toLocaleString() ?? '—'}
          </div>
        </div>
        <div className="p-4">
          <div className="text-xs text-[var(--text-muted)]">{t.validation.kpiMae}</div>
          <div className="mt-1 text-2xl font-bold font-mono-num">
            {ensembleEval ? `${ensembleEval.mae.toFixed(2)}` : '—'}{' '}
            <span className="text-xs font-normal text-[var(--text-muted)]">µg/m³</span>
          </div>
        </div>
        <div className="p-4">
          <div className="text-xs text-[var(--text-muted)]">{t.validation.kpiBias}</div>
          <div className="mt-1 text-2xl font-bold font-mono-num">
            {ensembleEval
              ? `${ensembleEval.bias >= 0 ? '+' : ''}${ensembleEval.bias.toFixed(2)}`
              : '—'}{' '}
            <span className="text-xs font-normal text-[var(--text-muted)]">µg/m³</span>
          </div>
        </div>
        <div className="p-4">
          <div className="text-xs text-[var(--text-muted)]">{t.validation.kpiCoverage}</div>
          <div className="mt-1 text-2xl font-bold font-mono-num">
            {manifest?.cqr_calibration?.target_coverage != null
              ? `${Math.round(manifest.cqr_calibration.target_coverage * 100)}%`
              : '80%'}
          </div>
        </div>
      </div>

      {/* Station 7-Day Deep-Dive */}
      <section className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4 sm:p-6 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <h2 className="text-lg font-semibold">{t.validation.stationSectionTitle}</h2>
            <p className="text-xs text-[var(--text-secondary)] mt-0.5">
              {t.validation.stationSectionHelper}
            </p>
          </div>

          <div className="flex flex-col sm:flex-row gap-2 w-full lg:w-auto">
            <select
              value={regionFilter}
              onChange={(e) => setRegionFilter(e.target.value as 'all' | RegionKey)}
              className="h-10 px-3 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-page)] text-xs font-medium outline-none"
            >
              <option value="all">{t.validation.allRegions}</option>
              {(Object.keys(REGION_META) as RegionKey[]).map((rk) => (
                <option key={rk} value={rk}>
                  {locale === 'th' ? REGION_META[rk].nameTh : REGION_META[rk].nameEn}
                </option>
              ))}
            </select>

            <div className="relative flex-1 sm:w-56">
              <Search className="w-3.5 h-3.5 text-[var(--text-muted)] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={t.validation.searchStationPlaceholder}
                className="w-full h-10 pl-8 pr-3 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-page)] text-xs outline-none"
              />
            </div>

            <select
              value={selectedStationId}
              onChange={(e) => {
                setSelectedStationId(e.target.value);
                setSearchParams({ station: e.target.value });
              }}
              aria-label={t.validation.selectStationLabel}
              className="h-10 px-3 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-page)] text-xs font-medium outline-none sm:max-w-[230px]"
            >
              {filteredStations.map((st) => (
                <option key={st.station_id} value={st.station_id}>
                  {st.station_id} · {locale === 'th' ? st.name_th : st.name_en}
                </option>
              ))}
            </select>
          </div>
        </div>

        {selectedStation && (
          <div className="py-2.5 px-3.5 rounded-lg bg-[var(--bg-page)] border border-[var(--border-hairline)] text-xs space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="space-y-0.5">
                <div className="font-semibold text-sm">
                  {locale === 'th' ? selectedStation.name_th : selectedStation.name_en}
                </div>
                <div className="text-[var(--text-secondary)]">
                  {locale === 'th' ? selectedStation.area_th : selectedStation.area_en}
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-4">
                <div>
                  <span className="text-[var(--text-muted)] mr-1.5">Obs:</span>
                  <span className="font-mono-num font-semibold">
                    {selectedStation.observed?.pm25 != null
                      ? `${selectedStation.observed.pm25.toFixed(1)} µg/m³`
                      : '—'}
                  </span>
                </div>
                <div>
                  <span className="text-[var(--text-muted)] mr-1.5">AI:</span>
                  <span className="font-mono-num font-semibold text-[var(--accent)]">
                    {selectedStation.predicted?.ensemble?.p50 != null
                      ? `${selectedStation.predicted.ensemble.p50.toFixed(1)} µg/m³`
                      : '—'}
                  </span>
                </div>
                <div
                  title={
                    gistdaData?.latestTsMs != null
                      ? `${formatBangkokTime(new Date(gistdaData.latestTsMs).toISOString(), false)} ICT`
                      : undefined
                  }
                >
                  <span className="text-[var(--text-muted)] mr-1.5">GISTDA:</span>
                  <span className="font-mono-num font-semibold text-[#E11D48]">
                    {gistdaData?.latestPm25 != null
                      ? `${gistdaData.latestPm25.toFixed(1)} µg/m³`
                      : gistdaLoading
                        ? '…'
                        : '—'}
                  </span>
                </div>
                <AqiBadge
                  pm25={selectedStation.observed?.pm25 ?? selectedStation.predicted?.ensemble?.p50}
                  compact
                />
                <span className="text-[11px] font-mono-num text-[var(--text-muted)]">
                  Air4Thai: {selectedObsHist?.ts.length ?? 0}h · AI: {selectedPredHist?.ts.length ?? 0}h
                </span>
                <button
                  type="button"
                  onClick={() => setExportOpen(true)}
                  title={t.exportCard.btnTitle}
                  className="h-8 px-2.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] hover:bg-[var(--bg-subtle)] inline-flex items-center gap-1.5 text-xs font-medium text-[var(--text-primary)] cursor-pointer transition-colors"
                >
                  <ImageDown className="w-3.5 h-3.5 text-[var(--accent)]" />
                  <span>{t.exportCard.btnLabel}</span>
                </button>
              </div>
            </div>

            {(stationAccuracy?.gistdaDiffObs != null ||
              stationAccuracy?.winner != null ||
              station24hMae != null) && (
              <div className="flex flex-wrap items-center gap-2.5 pt-2 border-t border-[var(--border-hairline)] text-[11px]">
                {stationAccuracy?.gistdaDiffObs != null && (
                  <span className="font-mono-num text-[var(--text-secondary)]">
                    GISTDA {t.map.inspector.gistdaVsObs}:{' '}
                    {stationAccuracy.gistdaDiffObs >= 0
                      ? `+${stationAccuracy.gistdaDiffObs.toFixed(1)}`
                      : stationAccuracy.gistdaDiffObs.toFixed(1)}{' '}
                    µg/m³
                  </span>
                )}

                {stationAccuracy?.winner != null &&
                  stationAccuracy.aiAbsErr != null &&
                  stationAccuracy.gistdaAbsErr != null && (
                    <span
                      className={`px-2 py-0.5 rounded-full font-semibold ${
                        stationAccuracy.winner === 'ai'
                          ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                          : stationAccuracy.winner === 'gistda'
                            ? 'bg-rose-500/10 text-[#E11D48]'
                            : 'bg-[var(--bg-subtle)] text-[var(--text-secondary)]'
                      }`}
                    >
                      {stationAccuracy.winner === 'ai'
                        ? `${t.map.inspector.aiMoreAccurate} (${t.map.inspector.absErrShort} ${stationAccuracy.aiAbsErr.toFixed(1)} vs ${stationAccuracy.gistdaAbsErr.toFixed(1)})`
                        : stationAccuracy.winner === 'gistda'
                          ? `${t.map.inspector.gistdaMoreAccurate} (${t.map.inspector.absErrShort} ${stationAccuracy.gistdaAbsErr.toFixed(1)} vs ${stationAccuracy.aiAbsErr.toFixed(1)})`
                          : `${t.map.inspector.accuracyTie} (${stationAccuracy.aiAbsErr.toFixed(1)})`}
                    </span>
                  )}

                {station24hMae && (
                  <span className="font-mono-num text-[var(--text-muted)]">
                    · 24h MAE ({station24hMae.nPairs}h): AI {station24hMae.aiMae.toFixed(1)} vs
                    GISTDA {station24hMae.gistdaMae.toFixed(1)} →{' '}
                    <strong className="font-sans text-[var(--text-primary)]">
                      {station24hMae.winner === 'ai'
                        ? t.map.inspector.aiMoreAccurate
                        : station24hMae.winner === 'gistda'
                          ? t.map.inspector.gistdaMoreAccurate
                          : t.map.inspector.accuracyTie}
                    </strong>
                  </span>
                )}
              </div>
            )}
          </div>
        )}

        <EChartBox option={stationChartOption} height={310} />

        {(!selectedPredHist || selectedPredHist.ts.length === 0) && (
          <p className="text-xs text-[var(--text-muted)]">{t.validation.noPredHistoryYet}</p>
        )}
      </section>

      {selectedStation && exportOpen && (
        <SocialExportModal
          open={exportOpen}
          onClose={() => setExportOpen(false)}
          activeTsUtc={manifest?.grid_ts_utc}
          fileSlug={`station-${selectedStation.station_id}`}
          cardBase={(() => {
            const obsVal = selectedStation.observed?.pm25 ?? null;
            const predVal = selectedStation.predicted?.ensemble?.p50 ?? null;
            const stage1Val =
              selectedStation.predicted?.models?.stage1_ensemble?.p50 ?? null;
            const ts = manifest?.grid_ts_utc ?? selectedStation.observed?.timestamp_utc ?? null;
            const isNight = (() => {
              if (ts) {
                const d = new Date(ts);
                if (!Number.isNaN(d.getTime())) {
                  const h = (d.getUTCHours() + 7) % 24;
                  return h < 6 || h >= 18;
                }
              }
              return (manifest?.cqr_calibration?.regime || manifest?.regime_used || '').includes('night');
            })();
            const mRows = [
              ...(predVal != null ? [{ key: 'ensemble', val: predVal }] : []),
              ...(stage1Val != null ? [{ key: 'stage1_ensemble', val: stage1Val }] : []),
              ...(['ir_pinball', 'ir_hybrid', 'temporal_ir_net', 'st_sat_gnn'] as const)
                .map((k) => ({ key: k, val: selectedStation.predicted?.models?.[k]?.p50 ?? null }))
                .filter((r): r is { key: 'ir_pinball' | 'ir_hybrid' | 'temporal_ir_net' | 'st_sat_gnn'; val: number } => r.val != null),
            ];
            const base: SocialCardBaseInput = {
              kind: 'station',
              lat: selectedStation.lat,
              lon: selectedStation.lon,
              eyebrow: `${t.map.inspector.titleStation} · ${selectedStation.station_id}`,
              title: locale === 'th' ? selectedStation.name_th : selectedStation.name_en,
              subtitle: `${locale === 'th' ? selectedStation.area_th : selectedStation.area_en} · ${
                locale === 'th'
                  ? REGION_META[selectedStation.region].nameTh
                  : REGION_META[selectedStation.region].nameEn
              }`,
              pm25Headline: obsVal ?? predVal,
              headlineLabel:
                obsVal != null
                  ? t.map.inspector.observedLabel
                  : t.map.inspector.predictedLabel,
              obsPm25: obsVal,
              predP50: predVal,
              predP10: selectedStation.predicted?.ensemble?.p10 ?? null,
              predP90: selectedStation.predicted?.ensemble?.p90 ?? null,
              stage1P50: stage1Val,
              gistdaPm25: gistdaData?.latestPm25 ?? null,
              activeStage: 'stage2',
              timestampLabel: `${formatBangkokTime(ts, true)} ICT`,
              isNight,
              modelRows: mRows.map((m) => ({
                label: MODEL_DISPLAY_INFO[m.key]
                  ? locale === 'th'
                    ? MODEL_DISPLAY_INFO[m.key].labelTh
                    : MODEL_DISPLAY_INFO[m.key].labelEn
                  : m.key,
                value: m.val,
              })),
              locale,
            };
            return base;
          })()}
        />
      )}

      {/* Live 7-Day Model Arena */}
      {evalRows.length > 0 && (
        <section className="space-y-3">
          <div>
            <h2 className="text-lg font-semibold">{t.validation.arenaTitle}</h2>
            <p className="text-xs text-[var(--text-secondary)] mt-0.5">
              {t.validation.arenaHelper}
            </p>
          </div>

          <div className="hidden md:block rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] overflow-hidden">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-[var(--border-hairline)] text-left text-xs text-[var(--text-muted)] bg-[var(--bg-page)]/50">
                  <th className="py-3 px-4 font-medium">{t.validation.modelCol}</th>
                  <th className="py-3 px-4 font-medium text-right">{t.validation.weightCol}</th>
                  <th className="py-3 px-4 font-medium text-right">{t.validation.pairsCol}</th>
                  <th className="py-3 px-4 font-medium text-right">{t.validation.maeCol}</th>
                  <th className="py-3 px-4 font-medium text-right">{t.validation.rmseCol}</th>
                  <th className="py-3 px-4 font-medium text-right">{t.validation.biasCol}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-hairline)]">
                {evalRows.map(({ key, metrics }) => {
                  const info = MODEL_DISPLAY_INFO[key];
                  const weight =
                    key === 'ensemble' || key === 'stage1_ensemble'
                      ? 1.0
                      : manifest?.active_model_weights?.[key] ?? null;
                  return (
                    <tr
                      key={key}
                      className={key === 'ensemble' ? 'bg-[var(--accent-soft)]/50 font-medium' : ''}
                    >
                      <td className="py-3 px-4">
                        <div className="font-medium">
                          {info ? (locale === 'th' ? info.labelTh : info.labelEn) : key}
                        </div>
                        {info && (
                          <div className="text-[11px] text-[var(--text-secondary)]">
                            {locale === 'th' ? info.roleTh : info.roleEn}
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-4 text-right font-mono-num">
                        {weight != null ? `${Math.round(weight * 100)}%` : '—'}
                      </td>
                      <td className="py-3 px-4 text-right font-mono-num">
                        {metrics.n_pairs.toLocaleString()}
                      </td>
                      <td className="py-3 px-4 text-right font-mono-num font-semibold">
                        {metrics.mae.toFixed(2)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono-num">
                        {metrics.rmse.toFixed(2)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono-num">
                        {metrics.bias >= 0 ? `+${metrics.bias.toFixed(2)}` : metrics.bias.toFixed(2)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Mobile cards */}
          <div className="md:hidden grid grid-cols-1 gap-2.5">
            {evalRows.map(({ key, metrics }) => {
              const info = MODEL_DISPLAY_INFO[key];
              return (
                <div
                  key={key}
                  className={`p-3.5 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] space-y-2 ${
                    key === 'ensemble' ? 'ring-1 ring-[var(--accent)]' : ''
                  }`}
                >
                  <div className="font-semibold text-sm">
                    {info ? (locale === 'th' ? info.labelTh : info.labelEn) : key}
                  </div>
                  <div className="grid grid-cols-3 gap-2 text-xs">
                    <div>
                      <div className="text-[10px] text-[var(--text-muted)]">MAE</div>
                      <div className="font-mono-num font-semibold">{metrics.mae.toFixed(2)}</div>
                    </div>
                    <div>
                      <div className="text-[10px] text-[var(--text-muted)]">RMSE</div>
                      <div className="font-mono-num">{metrics.rmse.toFixed(2)}</div>
                    </div>
                    <div>
                      <div className="text-[10px] text-[var(--text-muted)]">Bias</div>
                      <div className="font-mono-num">
                        {metrics.bias >= 0 ? `+${metrics.bias.toFixed(2)}` : metrics.bias.toFixed(2)}
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Scatter + Regional Distribution */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4 sm:p-5 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-base font-semibold">{t.validation.latestSnapshotTitle}</h2>
            {stationsLatest?.latest_station_ts_utc && (
              <span className="text-[11px] font-mono-num text-[var(--text-muted)]">
                {formatBangkokTime(stationsLatest.latest_station_ts_utc, false)} ICT
              </span>
            )}
          </div>
          <p className="text-xs text-[var(--text-secondary)]">
            {t.validation.latestSnapshotHelper}
          </p>
          <EChartBox option={scatterOption} height={290} />
        </div>

        <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4 sm:p-5 space-y-2">
          <h2 className="text-base font-semibold">{t.validation.regionalSectionTitle}</h2>
          <p className="text-xs text-[var(--text-secondary)]">
            {t.validation.regionalSectionHelper}
          </p>
          <EChartBox option={regionalChartOption} height={290} />
        </div>
      </section>
    </div>
  );
}
