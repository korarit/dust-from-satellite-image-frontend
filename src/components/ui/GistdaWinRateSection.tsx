import { useEffect } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, RefreshCw, Trophy } from 'lucide-react';
import { useData } from '../../contexts/DataContext';
import { useI18n } from '../../contexts/I18nContext';
import type { WinRateBucket } from '../../utils/accuracy';

interface GistdaWinRateSectionProps {
  showValidationLink?: boolean;
}

function SplitWinBar({ bucket }: { bucket: WinRateBucket }) {
  if (bucket.total === 0) return null;
  const aiPct = (bucket.aiWins / bucket.total) * 100;
  const tiePct = (bucket.ties / bucket.total) * 100;
  const gistdaPct = Math.max(0, 100 - aiPct - tiePct);

  return (
    <div className="h-2.5 w-full rounded-full overflow-hidden bg-[var(--bg-subtle)] flex">
      <div
        className="h-full bg-[var(--accent)] transition-all duration-300"
        style={{ width: `${aiPct}%` }}
      />
      {tiePct > 0 && (
        <div
          className="h-full bg-[var(--text-muted)]/40 transition-all duration-300"
          style={{ width: `${tiePct}%` }}
        />
      )}
      <div
        className="h-full bg-[#E11D48]/80 transition-all duration-300"
        style={{ width: `${gistdaPct}%` }}
      />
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
            <Trophy className="w-3.5 h-3.5" />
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
        {/* Card 1: Current Snapshot Win Rate (Station Count) */}
        <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4 sm:p-5 space-y-3.5">
          <div className="flex items-center justify-between gap-2">
            <div>
              <div className="text-xs font-semibold text-[var(--text-primary)]">
                {t.winRate.currentTitle}
              </div>
              <div className="text-[11px] text-[var(--text-muted)]">
                {winRateSummary?.refTsUtc
                  ? `${t.winRate.matchedCycle} ${formatBangkokTime(winRateSummary.refTsUtc, false)} ICT`
                  : t.winRate.currentDesc}
              </div>
            </div>
            <span className="px-2 py-0.5 rounded-full bg-[var(--accent-soft)] text-[var(--accent)] text-[11px] font-semibold">
              2-Stage LOSO
            </span>
          </div>

          {current && current.total > 0 ? (
            <>
              <div className="flex items-baseline justify-between gap-3">
                <div className="flex items-baseline gap-2">
                  <span className="text-3xl sm:text-4xl font-bold font-mono-num tracking-tight text-[var(--accent)]">
                    {current.winRatePct.toFixed(1)}%
                  </span>
                  <span className="text-xs text-[var(--text-secondary)]">
                    {t.winRate.winRateLabel}
                  </span>
                </div>
                <div className="text-right font-mono-num text-sm">
                  <span className="font-bold text-[var(--text-primary)]">{current.aiWins}</span>
                  <span className="text-[var(--text-muted)]"> / {current.total} </span>
                  <span className="text-xs text-[var(--text-secondary)]">{t.winRate.stationsUnit}</span>
                </div>
              </div>

              <SplitWinBar bucket={current} />

              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-3 font-mono-num">
                  <span className="text-[var(--accent)] font-medium">
                    {t.winRate.aiWon} {current.aiWins}
                  </span>
                  <span className="text-[var(--text-muted)]">
                    {t.winRate.tie} {current.ties}
                  </span>
                  <span className="text-[#E11D48] font-medium">
                    {t.winRate.gistdaWon} {current.gistdaWins}
                  </span>
                </div>
                {current.aiMae != null && current.gistdaMae != null && (
                  <div className="font-mono-num text-[11px] text-[var(--text-secondary)]">
                    MAE: AI <strong>{current.aiMae.toFixed(1)}</strong> vs GISTDA{' '}
                    <strong>{current.gistdaMae.toFixed(1)}</strong>
                  </div>
                )}
              </div>

              {currentS1 && currentS1.total > 0 && (
                <div className="pt-2.5 border-t border-[var(--border-hairline)] flex items-center justify-between text-[11px] text-[var(--text-secondary)]">
                  <span>{t.winRate.stage1CompareLabel}</span>
                  <span className="font-mono-num">
                    {currentS1.winRatePct.toFixed(1)}% ({currentS1.aiWins}/{currentS1.total}) →{' '}
                    <strong className="text-[var(--accent)]">
                      {current.winRatePct.toFixed(1)}%
                    </strong>
                  </span>
                </div>
              )}
            </>
          ) : (
            <div className="py-6 text-xs text-[var(--text-muted)]">
              {gistdaLoading ? t.winRate.computing : t.winRate.noMatchedPairs}
            </div>
          )}
        </div>

        {/* Card 2: 24-Hour Win Rate (24 × Stations) */}
        <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4 sm:p-5 space-y-3.5">
          <div className="flex items-center justify-between gap-2">
            <div>
              <div className="text-xs font-semibold text-[var(--text-primary)]">
                {t.winRate.h24Title}
              </div>
              <div className="text-[11px] text-[var(--text-muted)]">
                {h24 && h24.stationsEvaluated > 0
                  ? `${t.winRate.h24FormulaPrefix} 24 × ${h24.stationsEvaluated} ${t.winRate.stationsUnit} (${t.winRate.maxShort} ${h24.theoreticalMaxPairs.toLocaleString()} ${t.winRate.pairsUnit})`
                  : t.winRate.h24Desc}
              </div>
            </div>
            <span className="px-2 py-0.5 rounded-full bg-[var(--bg-subtle)] text-[var(--text-secondary)] text-[11px] font-mono-num font-medium">
              24h × Stations
            </span>
          </div>

          {h24 && h24.total > 0 ? (
            <>
              <div className="flex items-baseline justify-between gap-3">
                <div className="flex items-baseline gap-2">
                  <span className="text-3xl sm:text-4xl font-bold font-mono-num tracking-tight text-[var(--accent)]">
                    {h24.winRatePct.toFixed(1)}%
                  </span>
                  <span className="text-xs text-[var(--text-secondary)]">
                    {t.winRate.winRateLabel}
                  </span>
                </div>
                <div className="text-right font-mono-num text-sm">
                  <span className="font-bold text-[var(--text-primary)]">
                    {h24.aiWins.toLocaleString()}
                  </span>
                  <span className="text-[var(--text-muted)]">
                    {' '}
                    / {h24.total.toLocaleString()}{' '}
                  </span>
                  <span className="text-xs text-[var(--text-secondary)]">{t.winRate.pairsUnit}</span>
                </div>
              </div>

              <SplitWinBar bucket={h24} />

              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-3 font-mono-num">
                  <span className="text-[var(--accent)] font-medium">
                    {t.winRate.aiWon} {h24.aiWins.toLocaleString()}
                  </span>
                  <span className="text-[var(--text-muted)]">
                    {t.winRate.tie} {h24.ties.toLocaleString()}
                  </span>
                  <span className="text-[#E11D48] font-medium">
                    {t.winRate.gistdaWon} {h24.gistdaWins.toLocaleString()}
                  </span>
                </div>
                {h24.aiMae != null && h24.gistdaMae != null && (
                  <div className="font-mono-num text-[11px] text-[var(--text-secondary)]">
                    24h MAE: AI <strong>{h24.aiMae.toFixed(1)}</strong> vs GISTDA{' '}
                    <strong>{h24.gistdaMae.toFixed(1)}</strong>
                  </div>
                )}
              </div>

              {h24S1 && h24S1.total >= 24 && (
                <div className="pt-2.5 border-t border-[var(--border-hairline)] flex items-center justify-between text-[11px] text-[var(--text-secondary)]">
                  <span>{t.winRate.stage1Compare24hLabel}</span>
                  <span className="font-mono-num">
                    {h24S1.winRatePct.toFixed(1)}% ({h24S1.aiWins.toLocaleString()}/
                    {h24S1.total.toLocaleString()}) →{' '}
                    <strong className="text-[var(--accent)]">
                      {h24.winRatePct.toFixed(1)}%
                    </strong>
                  </span>
                </div>
              )}
            </>
          ) : (
            <div className="py-6 text-xs text-[var(--text-muted)]">
              {gistdaLoading ? t.winRate.computing : t.winRate.noMatchedPairs}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
