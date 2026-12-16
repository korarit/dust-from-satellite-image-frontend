import { useMemo } from 'react';
import type * as echarts from 'echarts';
import { useData } from '../contexts/DataContext';
import { useI18n } from '../contexts/I18nContext';
import { useTheme } from '../contexts/ThemeContext';
import { EChartBox } from '../components/charts/EChartBox';

export function SciencePage() {
  const { manifest, modelsRegistry } = useData();
  const { locale, t } = useI18n();
  const { theme } = useTheme();

  // Verified 2026 Strict Out-of-Time benchmarks from v4 Two-Stage Plan & models_registry.json
  const modelEvolutionOption = useMemo<echarts.EChartsOption>(() => {
    const isDark = theme === 'dark';
    const textCol = isDark ? '#9BA3B0' : '#575752';
    const gridCol = isDark ? 'rgba(240,242,245,0.08)' : 'rgba(20,20,19,0.07)';
    const accent = isDark ? '#38BDF8' : '#0F4C5C';
    const stage1Col = isDark ? '#6366F1' : '#4F46E5';
    const mutedBar = isDark ? '#3B4453' : '#CECEC7';

    const items = [
      {
        label: locale === 'th' ? 'ML Trees พื้นฐาน (Core-4)' : 'Core-4 ML Trees',
        mae: 7.618,
        color: mutedBar,
      },
      {
        label: 'DL v1 (Baseline Sequence)',
        mae: 6.82,
        color: mutedBar,
      },
      {
        label: 'IR-Pinball (v4 Stage-1)',
        mae: 6.25,
        color: mutedBar,
      },
      {
        label: 'IR-Hybrid (v4 Stage-1)',
        mae: 6.24,
        color: mutedBar,
      },
      {
        label: 'Temporal IR-Net (v4 Stage-1)',
        mae: 6.207,
        color: mutedBar,
      },
      {
        label: 'ST-SatGNN (v4 Stage-1)',
        mae: 6.165,
        color: mutedBar,
      },
      {
        label: locale === 'th' ? '1-Stage Ensemble (Prod-4)' : '1-Stage Ensemble (Prod-4)',
        mae: 5.908,
        color: stage1Col,
      },
      {
        label: locale === 'th' ? '2-Stage ONNX Assimilator ★' : '2-Stage ONNX Assimilator ★',
        mae: 4.345,
        color: accent,
      },
    ];

    return {
      tooltip: {
        trigger: 'axis',
        axisPointer: { type: 'shadow' },
        backgroundColor: isDark ? '#161B22' : '#FFFFFF',
        borderColor: isDark ? '#2A313C' : '#E4E4DF',
        textStyle: { color: isDark ? '#F0F2F5' : '#141413', fontSize: 12 },
        valueFormatter: (v) => `${Number(v).toFixed(3)} µg/m³`,
      },
      grid: { left: 185, right: 42, top: 12, bottom: 26 },
      xAxis: {
        type: 'value',
        min: 0,
        max: 8.5,
        axisLabel: { color: textCol, fontSize: 10 },
        splitLine: { lineStyle: { color: gridCol } },
      },
      yAxis: {
        type: 'category',
        data: items.map((i) => i.label),
        axisLabel: { color: textCol, fontSize: 11 },
        axisLine: { show: false },
        axisTick: { show: false },
      },
      series: [
        {
          name: 'OOT MAE',
          type: 'bar',
          barWidth: 16,
          data: items.map((i) => ({
            value: i.mae,
            itemStyle: { color: i.color, borderRadius: [0, 4, 4, 0] },
          })),
          label: {
            show: true,
            position: 'right',
            color: textCol,
            fontSize: 11,
            formatter: (p) => `${Number(p.value).toFixed(3)}`,
          },
        },
      ],
    };
  }, [theme, locale]);

  const resolutionOption = useMemo<echarts.EChartsOption>(() => {
    const isDark = theme === 'dark';
    const textCol = isDark ? '#9BA3B0' : '#575752';
    const gridCol = isDark ? 'rgba(240,242,245,0.08)' : 'rgba(20,20,19,0.07)';
    const accent = isDark ? '#38BDF8' : '#0F4C5C';
    const muted = isDark ? '#3B4453' : '#CECEC7';

    // Multi-resolution Pareto sweet spot at 2km
    const rows = [
      { res: '500 m', cells: '~4.4M', mae: 6.48 },
      { res: '1 km', cells: '~1.1M', mae: 6.32 },
      { res: '2 km ★', cells: '276,317', mae: 6.187 },
      { res: '3 km', cells: '~123k', mae: 6.41 },
    ];

    return {
      tooltip: {
        trigger: 'axis',
        backgroundColor: isDark ? '#161B22' : '#FFFFFF',
        borderColor: isDark ? '#2A313C' : '#E4E4DF',
        textStyle: { color: isDark ? '#F0F2F5' : '#141413', fontSize: 12 },
      },
      grid: { left: 48, right: 20, top: 24, bottom: 32 },
      xAxis: {
        type: 'category',
        data: rows.map((r) => `${r.res}`),
        axisLabel: { color: textCol, fontSize: 11 },
        axisLine: { lineStyle: { color: gridCol } },
      },
      yAxis: {
        type: 'value',
        min: 5.8,
        max: 6.8,
        name: 'MAE (µg/m³)',
        nameTextStyle: { color: textCol, fontSize: 10 },
        axisLabel: { color: textCol, fontSize: 10 },
        splitLine: { lineStyle: { color: gridCol } },
      },
      series: [
        {
          type: 'bar',
          barWidth: 32,
          data: rows.map((r) => ({
            value: r.mae,
            itemStyle: {
              color: r.res.includes('2 km') ? accent : muted,
              borderRadius: [4, 4, 0, 0],
            },
          })),
          label: {
            show: true,
            position: 'top',
            color: textCol,
            fontSize: 11,
            formatter: (p) => `${Number(p.value).toFixed(2)}`,
          },
        },
      ],
    };
  }, [theme]);

  return (
    <div className="max-w-[1280px] mx-auto px-4 sm:px-6 py-6 sm:py-10 space-y-12">
      {/* Header */}
      <div className="space-y-2 max-w-3xl">
        <div className="text-xs font-medium tracking-wide text-[var(--accent)]">
          {t.science.eyebrow}
        </div>
        <h1 className="text-2xl sm:text-3xl font-bold tracking-tight">{t.science.headline}</h1>
        <p className="text-sm text-[var(--text-secondary)] leading-relaxed">
          {t.science.subheadline}
        </p>
      </div>

      {/* 1. Infrared Physics */}
      <section className="space-y-4">
        <div className="space-y-1 max-w-3xl">
          <h2 className="text-lg sm:text-xl font-semibold">{t.science.physicsTitle}</h2>
          <p className="text-sm text-[var(--text-secondary)]">{t.science.physicsIntro}</p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {t.science.bands.map((b) => (
            <div
              key={b.code}
              className="p-4 sm:p-5 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] space-y-2"
            >
              <div className="text-xs font-mono-num font-semibold text-[var(--accent)]">
                {b.code}
              </div>
              <h3 className="text-base font-semibold">{b.title}</h3>
              <p className="text-sm text-[var(--text-secondary)] leading-relaxed">{b.desc}</p>
            </div>
          ))}
        </div>
      </section>

      {/* 2. End-to-End Architecture */}
      <section className="space-y-4">
        <h2 className="text-lg sm:text-xl font-semibold">{t.science.archTitle}</h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {t.science.archSteps.map((s) => (
            <div
              key={s.step}
              className="p-4 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] space-y-2"
            >
              <div className="text-xs font-mono-num font-semibold text-[var(--accent)]">
                {s.step}
              </div>
              <p className="text-sm text-[var(--text-secondary)] leading-relaxed">{s.detail}</p>
            </div>
          ))}
        </div>

        {/* Two-Stage Architecture Breakdown (1-Stage vs 2-Stage) */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="p-4 sm:p-5 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-mono-num font-semibold text-[#6366F1]">
                STAGE 1 · PROD-4 ENSEMBLE
              </span>
              <span className="text-[11px] font-mono-num text-[var(--text-muted)]">
                OOT MAE 5.908 · R² 0.7266
              </span>
            </div>
            <h3 className="text-base font-semibold">{t.science.stage1CardTitle}</h3>
            <p className="text-sm text-[var(--text-secondary)] leading-relaxed">
              {t.science.stage1CardDesc}
            </p>
          </div>

          <div className="p-4 sm:p-5 rounded-xl border border-[var(--accent)]/40 bg-[var(--accent-soft)]/35 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-mono-num font-semibold text-[var(--accent)]">
                STAGE 2 · ONNX ASSIMILATOR
              </span>
              <span className="text-[11px] font-mono-num text-[var(--accent)] font-semibold">
                OOT MAE 4.345 · R² 0.8165
              </span>
            </div>
            <h3 className="text-base font-semibold">{t.science.stage2CardTitle}</h3>
            <p className="text-sm text-[var(--text-secondary)] leading-relaxed">
              {t.science.stage2CardDesc}
            </p>
          </div>
        </div>

        {/* Active Production Models from R2 models_registry.json */}
        {modelsRegistry && (
          <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4 sm:p-5 space-y-4">
            <div className="text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
              {locale === 'th'
                ? 'โมเดล ONNX ที่รันจริงในระบบ Production v4 (จาก R2 Registry)'
                : 'Active Production v4 ONNX Models (from R2 Registry)'}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              {modelsRegistry.models
                .filter((m) => m.name !== 'stage1_ensemble')
                .map((m) => {
                  const refMae = m.oot_mae_ref_2026_12_16 ?? m.oot_mae_ref_2026_12_9;
                  return (
                    <div
                      key={m.name}
                      className="p-3 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-page)] space-y-1"
                    >
                      <div className="flex items-center justify-between text-xs font-semibold">
                        <span>{m.name}</span>
                        <span className="font-mono-num text-[var(--accent)]">
                          {Math.round(m.configured_weight * 100)}%
                        </span>
                      </div>
                      <div className="text-[11px] text-[var(--text-secondary)] font-mono-num">
                        {m.suite_subdir} · {m.routing}
                      </div>
                      {refMae != null && (
                        <div className="text-[11px] text-[var(--text-muted)] font-mono-num">
                          Ref OOT MAE: {refMae.toFixed(3)} µg/m³
                        </div>
                      )}
                    </div>
                  );
                })}
            </div>

            {modelsRegistry.stage2 && (
              <div className="p-3.5 rounded-lg border border-[var(--accent)]/30 bg-[var(--bg-page)] flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                <div className="space-y-0.5">
                  <div className="flex items-center gap-2 text-xs font-semibold">
                    <span>Stage-2 Topography-Aware Residual Assimilator</span>
                    <span className="px-1.5 py-0.5 rounded bg-[var(--accent-soft)] text-[var(--accent)] font-mono-num text-[10px]">
                      {modelsRegistry.stage2.enabled ? 'ACTIVE' : 'DISABLED'}
                    </span>
                  </div>
                  <div className="text-[11px] text-[var(--text-secondary)] font-mono-num">
                    K={modelsRegistry.stage2.k_neighbors ?? 10} neighbors · max_dist=
                    {modelsRegistry.stage2.max_dist_km ?? 200} km · grid min_excl=
                    {modelsRegistry.stage2.min_excl_km_grid ?? 0} km · Strict LOSO eval ≥{' '}
                    {modelsRegistry.stage2.min_excl_km_eval ?? 3} km
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-4 text-[11px] font-mono-num text-[var(--text-secondary)]">
                  {modelsRegistry.stage2.oot_mae_ref_2026_12_16 != null && (
                    <span>
                      OOT MAE:{' '}
                      <strong className="text-[var(--accent)]">
                        {modelsRegistry.stage2.oot_mae_ref_2026_12_16.toFixed(3)} µg/m³
                      </strong>
                    </span>
                  )}
                  {manifest?.stage2?.n_active_stations != null && (
                    <span>
                      Live Stations: <strong>{manifest.stage2.n_active_stations}</strong>
                      {manifest.stage2.mean_active_nbrs_grid != null &&
                        ` (avg ${manifest.stage2.mean_active_nbrs_grid.toFixed(1)} nbrs)`}
                    </span>
                  )}
                  {modelsRegistry.stage2.cqr && (
                    <span>
                      CQR {Math.round((modelsRegistry.stage2.cqr.target_coverage ?? 0.8) * 100)}%:
                      Day [-{modelsRegistry.stage2.cqr.day.c_low.toFixed(2)}, +
                      {modelsRegistry.stage2.cqr.day.c_high.toFixed(2)}] · Night [-
                      {modelsRegistry.stage2.cqr.night.c_low.toFixed(2)}, +
                      {modelsRegistry.stage2.cqr.night.c_high.toFixed(2)}]
                    </span>
                  )}
                </div>
              </div>
            )}
          </div>
        )}
      </section>

      {/* 3. Benchmarks */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4 sm:p-5 space-y-2">
          <h2 className="text-base font-semibold">{t.science.benchTitle}</h2>
          <p className="text-xs text-[var(--text-secondary)]">{t.science.benchHelper}</p>
          <EChartBox option={modelEvolutionOption} height={270} />
        </div>

        <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4 sm:p-5 space-y-2">
          <h2 className="text-base font-semibold">{t.science.resTitle}</h2>
          <p className="text-xs text-[var(--text-secondary)]">{t.science.resHelper}</p>
          <EChartBox option={resolutionOption} height={270} />
        </div>
      </section>
    </div>
  );
}
