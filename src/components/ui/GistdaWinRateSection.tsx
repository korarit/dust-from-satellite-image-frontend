import { useEffect } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, BarChart3, RefreshCw } from 'lucide-react';
import { useData } from '../../contexts/DataContext';
import { useI18n } from '../../contexts/I18nContext';

interface GistdaWinRateSectionProps {
  showValidationLink?: boolean;
}

interface AccuracyComparisonCardProps {
  title: string;
  subtitle: string;
  badgeText: string;
  aiAccPct: number | null | undefined;
  gistdaAccPct: number | null | undefined;
  stage1AccPct?: number | null | undefined;
  aiMae?: number | null | undefined;
  gistdaMae?: number | null | undefined;
  sampleLabel: string;
  loading: boolean;
  stage1CompareLabel: string;
}

function AccuracyComparisonCard({
  title,
  subtitle,
  badgeText,
  aiAccPct,
  gistdaAccPct,
  stage1AccPct,
  aiMae,
  gistdaMae,
  sampleLabel,
  loading,
  stage1CompareLabel,
}: AccuracyComparisonCardProps) {
  const { t } = useI18n();
  const hasValues = aiAccPct != null && gistdaAccPct != null;
  const diffPct = hasValues ? aiAccPct - gistdaAccPct : null; // > 0 means AI is more accurate

  const aiBetter = diffPct != null && diffPct > 0.2;
  const gistdaBetter = diffPct != null && diffPct < -0.2;

  return (
    <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4 sm:p-5 space-y-3.5">
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          <div className="text-xs font-semibold text-[var(--text-primary)]">{title}</div>
          <div className="text-[11px] text-[var(--text-muted)] truncate">{subtitle}</div>
        </div>
        <span className="px-2 py-0.5 rounded-full bg-[var(--accent-soft)] text-[var(--accent)] text-[11px] font-mono-num font-semibold shrink-0">
          {badgeText}
        </span>
      </div>

      {hasValues ? (
        <>
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div className="flex items-baseline gap-4">
              <div>
                <div className="text-[11px] text-[var(--text-muted)]">{t.winRate.ai2StageLabel}</div>
                <div className="flex items-baseline gap-0.5">
                  <span className="text-3xl sm:text-4xl font-bold font-mono-num tracking-tight text-[var(--accent)]">
                    {aiAccPct.toFixed(1)}%
                  </span>
                </div>
              </div>

              <div className="text-xs text-[var(--text-muted)] pb-1">vs</div>

              <div>
                <div className="text-[11px] text-[var(--text-muted)]">GISTDA</div>
                <div className="flex items-baseline gap-0.5">
                  <span className="text-2xl sm:text-3xl font-bold font-mono-num tracking-tight text-[#E11D48]">
                    {gistdaAccPct.toFixed(1)}%
                  </span>
                </div>
              </div>
            </div>

            {diffPct != null && (
              <span
                className={`px-2.5 py-1 rounded-full text-[11px] font-semibold font-mono-num ${
                  aiBetter
                    ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                    : gistdaBetter
                      ? 'bg-rose-500/10 text-[#E11D48]'
                      : 'bg-[var(--bg-subtle)] text-[var(--text-secondary)]'
                }`}
              >
                {aiBetter
                  ? `${t.winRate.aiHigherAcc} +${diffPct.toFixed(1)}%`
                  : gistdaBetter
                    ? `${t.winRate.gistdaHigherAcc} +${Math.abs(diffPct).toFixed(1)}%`
                    : t.winRate.similarAcc}
              </span>
            )}
          </div>

          {/* Horizontal Accuracy Bars (0-100%, higher = better) */}
          <div className="space-y-2 pt-1">
            <div className="space-y-1">
              <div className="flex items-center justify-between text-[11px]">
                <span className="font-medium text-[var(--text-primary)]">{t.winRate.ai2StageLabel}</span>
                <span className="font-mono-num font-semibold text-[var(--accent)]">
                  {aiAccPct.toFixed(1)}%
                </span>
              </div>
              <div className="h-2 rounded-full bg-[var(--bg-subtle)] overflow-hidden">
                <div
                  className="h-full rounded-full bg-[var(--accent)] transition-all duration-300"
                  style={{ width: `${Math.max(0, Math.min(100, aiAccPct))}%` }}
                />
              </div>
            </div>

            <div className="space-y-1">
              <div className="flex items-center justify-between text-[11px]">
                <span className="font-medium text-[var(--text-secondary)]">GISTDA</span>
                <span className="font-mono-num font-semibold text-[#E11D48]">
                  {gistdaAccPct.toFixed(1)}%
                </span>
              </div>
              <div className="h-2 rounded-full bg-[var(--bg-subtle)] overflow-hidden">
                <div
                  className="h-full rounded-full bg-[#E11D48]/80 transition-all duration-300"
                  style={{ width: `${Math.max(0, Math.min(100, gistdaAccPct))}%` }}
                />
              </div>
            </div>

            {stage1AccPct != null && (
              <div className="space-y-1">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="text-[var(--text-muted)]">{t.winRate.ai1StageLabel}</span>
                  <span className="font-mono-num text-[var(--text-secondary)]">
                    {stage1AccPct.toFixed(1)}%
                  </span>
                </div>
                <div className="h-2 rounded-full bg-[var(--bg-subtle)] overflow-hidden">
                  <div
                    className="h-full rounded-full bg-[#6366F1]/75 transition-all duration-300"
                    style={{ width: `${Math.max(0, Math.min(100, stage1AccPct))}%` }}
                  />
                </div>
              </div>
            )}
          </div>

          <div className="pt-2 border-t border-[var(--border-hairline)] flex flex-wrap items-center justify-between gap-2 text-[11px] text-[var(--text-secondary)]">
            <span className="font-mono-num">
              {sampleLabel}
              {aiMae != null && gistdaMae != null
                ? ` · ${t.winRate.avgErrShort} ${aiMae.toFixed(1)} vs ${gistdaMae.toFixed(1)} µg/m³`
                : ''}
            </span>
            {stage1AccPct != null && (
              <span className="font-mono-num">
                {stage1CompareLabel} {stage1AccPct.toFixed(1)}% →{' '}
                <strong className="text-[var(--accent)]">{aiAccPct.toFixed(1)}%</strong>
              </span>
            )}
          </div>
        </>
      ) : (
        <div className="py-6 text-xs text-[var(--text-muted)]">
          {loading ? t.winRate.computing : t.winRate.noMatchedPairs}
        </div>
      )}
    </div>
  );
}

export function GistdaWinRateSection({ showValidationLink = false }: GistdaWinRateSectionProps) {
  const {
    stationsLatest,
    gistdaLoading,
    gistdaProgress,
    winRateSummary,
    ensureGistdaBenchmark,
  } = useData();
  const { t, formatBangkokTime } = useI18n();

  useEffect(() => {
    if (stationsLatest?.stations?.length) {
      ensureGistdaBenchmark(false);
    }
  }, [stationsLatest, ensureGistdaBenchmark]);

  const current = winRateSummary?.current;
  const currentS1 = winRateSummary?.currentStage1;
  const h24 = winRateSummary?.last24h;
  const h24S1 = winRateSummary?.last24hStage1;

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--accent)]">
            <BarChart3 className="w-3.5 h-3.5" />
            <span>{t.winRate.eyebrow}</span>
          </div>
          <h2 className="text-lg sm:text-xl font-semibold tracking-tight mt-0.5">
            {t.winRate.title}
          </h2>
          <p className="text-xs sm:text-sm text-[var(--text-secondary)] mt-0.5">
            {t.winRate.subtitle}
          </p>
        </div>

        <div className="flex items-center gap-2">
          {gistdaLoading && gistdaProgress && (
            <span className="px-2.5 py-1 rounded-md border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[11px] font-mono-num text-[var(--text-secondary)]">
              {t.winRate.fetchingStations} {gistdaProgress.completed}/{gistdaProgress.total}
            </span>
          )}
          <button
            type="button"
            onClick={() => ensureGistdaBenchmark(true)}
            disabled={gistdaLoading}
            className="h-8 px-2.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${gistdaLoading ? 'animate-spin' : ''}`} />
            <span>{t.winRate.recheck}</span>
          </button>
          {showValidationLink && (
            <Link
              to="/validation"
              className="h-8 px-2.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] inline-flex items-center gap-1"
            >
              <span>{t.winRate.viewDetail}</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <AccuracyComparisonCard
          title={t.winRate.currentTitle}
          subtitle={
            winRateSummary?.refTsUtc
              ? `${t.winRate.matchedCycle} ${formatBangkokTime(winRateSummary.refTsUtc, false)} ICT`
              : t.winRate.currentDesc
          }
          badgeText="2-Stage LOSO"
          aiAccPct={current?.aiAccuracyPct}
          gistdaAccPct={current?.gistdaAccuracyPct}
          stage1AccPct={currentS1?.aiAccuracyPct}
          aiMae={current?.aiMae}
          gistdaMae={current?.gistdaMae}
          sampleLabel={
            current && current.total > 0
              ? `${current.total.toLocaleString()} ${t.winRate.stationsUnit}`
              : ''
          }
          loading={gistdaLoading}
          stage1CompareLabel={t.winRate.stage1CompareLabel}
        />

        <AccuracyComparisonCard
          title={t.winRate.h24Title}
          subtitle={
            h24 && h24.stationsEvaluated > 0
              ? `${t.winRate.h24FormulaPrefix} 24 × ${h24.stationsEvaluated} ${t.winRate.stationsUnit}`
              : t.winRate.h24Desc
          }
          badgeText="24h × Stations"
          aiAccPct={h24?.aiAccuracyPct}
          gistdaAccPct={h24?.gistdaAccuracyPct}
          stage1AccPct={h24S1 && h24S1.total >= 24 ? h24S1.aiAccuracyPct : null}
          aiMae={h24?.aiMae}
          gistdaMae={h24?.gistdaMae}
          sampleLabel={
            h24 && h24.total > 0
              ? `${h24.total.toLocaleString()} ${t.winRate.pairsUnit} (${h24.stationsEvaluated} ${t.winRate.stationsUnit})`
              : ''
          }
          loading={gistdaLoading}
          stage1CompareLabel={t.winRate.stage1Compare24hLabel}
        />
      </div>
    </section>
  );
}
