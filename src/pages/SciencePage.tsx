import { useMemo } from 'react';
import type * as echarts from 'echarts';
import { useData } from '../contexts/DataContext';
import { useI18n } from '../contexts/I18nContext';
import { useTheme } from '../contexts/ThemeContext';
import { EChartBox } from '../components/charts/EChartBox';

export function SciencePage() {
  const { modelsRegistry } = useData();
  const { locale, t } = useI18n();
  const { theme } = useTheme();

  // Verified 2026 OOT benchmarks from dust-prediction-satelite/README.md
  const modelEvolutionOption = useMemo<echarts.EChartsOption>(() => {
    const isDark = theme === 'dark';
    const textCol = isDark ? '#9BA3B0' : '#575752';
    const gridCol = isDark ? 'rgba(240,242,245,0.08)' : 'rgba(20,20,19,0.07)';
    const accent = isDark ? '#38BDF8' : '#0F4C5C';
    const mutedBar = isDark ? '#3B4453' : '#CECEC7';

    const items = [
      {
        label: locale === 'th' ? 'ML Trees พื้นฐาน (Core-4)' : 'Core-4 ML Trees',
        mae: 7.618,
        highlight: false,
      },
      {
        label: 'DL v1 (Baseline Sequence)',
        mae: 6.82,
        highlight: false,
      },
      {
        label: 'ST-SatGNN (DL v2)',
        mae: 6.355,
        highlight: false,
      },
      {
        label: 'VSN-TCN-Patch (DL v2)',
        mae: 6.337,
        highlight: false,
      },
      {
        label: locale === 'th' ? 'Hybrid Ensemble (งานวิจัย)' : 'Hybrid Ensemble (Paper)',
        mae: 6.187,
        highlight: true,
      },
      {
        label: locale === 'th' ? 'Production ONNX (ECMWF 55 ฟีเจอร์)' : 'Production ONNX (55-Feat ECMWF)',
        mae: 5.951,
        highlight: true,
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
      grid: { left: 175, right: 28, top: 12, bottom: 26 },
      xAxis: {
        type: 'value',
        min: 5.0,
        max: 8.0,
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
          barWidth: 18,
          data: items.map((i) => ({
            value: i.mae,
            itemStyle: { color: i.highlight ? accent : mutedBar, borderRadius: [0, 4, 4, 0] },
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

        {/* Active Production Models from R2 models_registry.json */}
        {modelsRegistry && (
          <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4 sm:p-5 space-y-3">
            <div className="text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
              {locale === 'th'
                ? 'โมเดล ONNX ที่รันจริงในระบบ Production ปัจจุบัน'
                : 'Active Production ONNX Models (from R2 Registry)'}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              {modelsRegistry.models.map((m) => (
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
                  {m.oot_mae_ref_2026_12_9 != null && (
                    <div className="text-[11px] text-[var(--text-muted)] font-mono-num">
                      Ref OOT MAE: {m.oot_mae_ref_2026_12_9.toFixed(3)} µg/m³
                    </div>
                  )}
                </div>
              ))}
            </div>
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
