import type { GistdaLocationData } from '../services/gistdaClient';
import { sampleGistdaAtTime } from '../services/gistdaClient';
import type { StationsHistory7dPayload, StationsLatestPayload } from '../types/r2';

export type AccuracyWinner = 'ai' | 'gistda' | 'tie';

export interface StationAccuracyComparison {
  aiDiffObs: number | null;
  gistdaDiffObs: number | null;
  aiAbsErr: number | null;
  gistdaAbsErr: number | null;
  winner: AccuracyWinner | null;
}

export interface Station24hMaeComparison {
  nPairs: number;
  aiMae: number;
  gistdaMae: number;
  winner: AccuracyWinner;
}

export interface WinRateBucket {
  aiWins: number;
  gistdaWins: number;
  ties: number;
  total: number;
  winRatePct: number;
  obsMean: number | null;
  aiMae: number | null;
  gistdaMae: number | null;
  aiAccuracyPct: number | null;
  gistdaAccuracyPct: number | null;
}

export interface NationalWinRateSummary {
  refTsUtc: string | null;
  current: WinRateBucket;
  currentStage1: WinRateBucket | null;
  last24h: WinRateBucket & {
    stationsEvaluated: number;
    theoreticalMaxPairs: number;
  };
  last24hStage1: (WinRateBucket & { stationsEvaluated: number }) | null;
}

export function compareStationAccuracy(
  obs: number | null | undefined,
  ai: number | null | undefined,
  gistda: number | null | undefined
): StationAccuracyComparison {
  const validObs = obs != null && Number.isFinite(obs) ? obs : null;
  const validAi = ai != null && Number.isFinite(ai) ? ai : null;
  const validGistda = gistda != null && Number.isFinite(gistda) ? gistda : null;

  const aiDiffObs = validObs != null && validAi != null ? validAi - validObs : null;
  const gistdaDiffObs = validObs != null && validGistda != null ? validGistda - validObs : null;
  const aiAbsErr = aiDiffObs != null ? Math.abs(aiDiffObs) : null;
  const gistdaAbsErr = gistdaDiffObs != null ? Math.abs(gistdaDiffObs) : null;

  let winner: AccuracyWinner | null = null;
  if (aiAbsErr != null && gistdaAbsErr != null) {
    if (Math.abs(aiAbsErr - gistdaAbsErr) < 0.05) {
      winner = 'tie';
    } else {
      winner = aiAbsErr < gistdaAbsErr ? 'ai' : 'gistda';
    }
  }

  return { aiDiffObs, gistdaDiffObs, aiAbsErr, gistdaAbsErr, winner };
}

function findNearestValueMs(
  targetMs: number,
  tsSec: number[],
  values: (number | null)[],
  toleranceMs = 30 * 60 * 1000
): number | null {
  let bestVal: number | null = null;
  let bestDiff = Infinity;
  for (let i = 0; i < tsSec.length; i++) {
    const v = values[i];
    if (v == null || !Number.isFinite(v)) continue;
    const diff = Math.abs(tsSec[i] * 1000 - targetMs);
    if (diff <= toleranceMs && diff < bestDiff) {
      bestDiff = diff;
      bestVal = v;
    }
  }
  return bestVal;
}

export function compareStation24hMae(
  obsTsSec: number[] | undefined,
  obsPm25: (number | null)[] | undefined,
  predTsSec: number[] | undefined,
  predEnsemble: (number | null)[] | undefined,
  gistdaHistory24h: { tsMs: number; pm25: number }[] | undefined
): Station24hMaeComparison | null {
  if (!obsTsSec?.length || !obsPm25?.length || !predTsSec?.length || !predEnsemble?.length || !gistdaHistory24h?.length) {
    return null;
  }

  let nPairs = 0;
  let sumAiErr = 0;
  let sumGistdaErr = 0;

  for (const pt of gistdaHistory24h) {
    if (!Number.isFinite(pt.pm25)) continue;
    const obsVal = findNearestValueMs(pt.tsMs, obsTsSec, obsPm25);
    if (obsVal == null) continue;
    const aiVal = findNearestValueMs(pt.tsMs, predTsSec, predEnsemble);
    if (aiVal == null) continue;
    sumAiErr += Math.abs(aiVal - obsVal);
    sumGistdaErr += Math.abs(pt.pm25 - obsVal);
    nPairs += 1;
  }

  if (nPairs < 2) return null;

  const aiMae = sumAiErr / nPairs;
  const gistdaMae = sumGistdaErr / nPairs;
  const winner: AccuracyWinner =
    Math.abs(aiMae - gistdaMae) < 0.05 ? 'tie' : aiMae < gistdaMae ? 'ai' : 'gistda';

  return { nPairs, aiMae, gistdaMae, winner };
}

interface MutableBucket {
  aiWins: number;
  gistdaWins: number;
  ties: number;
  total: number;
  sumObs: number;
  sumAiErr: number;
  sumGistdaErr: number;
}

function emptyBucket(): MutableBucket {
  return { aiWins: 0, gistdaWins: 0, ties: 0, total: 0, sumObs: 0, sumAiErr: 0, sumGistdaErr: 0 };
}

function recordPair(b: MutableBucket, obs: number, ai: number, gistda: number): void {
  const comp = compareStationAccuracy(obs, ai, gistda);
  if (comp.winner == null || comp.aiAbsErr == null || comp.gistdaAbsErr == null) return;
  b.total += 1;
  b.sumObs += obs;
  b.sumAiErr += comp.aiAbsErr;
  b.sumGistdaErr += comp.gistdaAbsErr;
  if (comp.winner === 'ai') b.aiWins += 1;
  else if (comp.winner === 'gistda') b.gistdaWins += 1;
  else b.ties += 1;
}

function maeToAccuracyPct(mae: number | null, obsMean: number | null): number | null {
  if (mae == null || obsMean == null || obsMean <= 0) return null;
  return Math.max(0, (1 - mae / obsMean) * 100);
}

function finalizeBucket(b: MutableBucket): WinRateBucket {
  const obsMean = b.total > 0 ? b.sumObs / b.total : null;
  const aiMae = b.total > 0 ? b.sumAiErr / b.total : null;
  const gistdaMae = b.total > 0 ? b.sumGistdaErr / b.total : null;
  return {
    aiWins: b.aiWins,
    gistdaWins: b.gistdaWins,
    ties: b.ties,
    total: b.total,
    winRatePct: b.total > 0 ? (b.aiWins / b.total) * 100 : 0,
    obsMean,
    aiMae,
    gistdaMae,
    aiAccuracyPct: maeToAccuracyPct(aiMae, obsMean),
    gistdaAccuracyPct: maeToAccuracyPct(gistdaMae, obsMean),
  };
}

/**
 * Computes national AI vs. GISTDA win rates against Air4Thai ground observations:
 * 1) Current snapshot (stations matched at `grid_ts_utc` within ±45 min)
 * 2) Rolling 24-hour station-hours (up to 24 × stations paired by hour)
 */
export function computeNationalWinRate(
  stationsLatest: StationsLatestPayload | null,
  stationsHistory7d: StationsHistory7dPayload | null,
  gistdaByStation: Map<string, GistdaLocationData>,
  gridTsUtc: string | null | undefined
): NationalWinRateSummary | null {
  if (!stationsLatest || gistdaByStation.size === 0) return null;

  const refTsUtc = gridTsUtc ?? stationsLatest.grid_ts_utc ?? null;
  const gridTsMs = refTsUtc ? Date.parse(refTsUtc) : NaN;
  const hasValidGridTs = Number.isFinite(gridTsMs);
  const matchTolMs = 45 * 60 * 1000;

  const cur2 = emptyBucket();
  const cur1 = emptyBucket();
  const h24_2 = emptyBucket();
  const h24_1 = emptyBucket();
  const stations24hSet2 = new Set<string>();
  const stations24hSet1 = new Set<string>();

  for (const st of stationsLatest.stations) {
    const gistda = gistdaByStation.get(st.station_id);
    if (!gistda) continue;

    // 1. Current Snapshot (aligned to grid_ts_utc)
    const aiCur2 = st.predicted?.ensemble?.p50;
    const aiCur1 = st.predicted?.models?.stage1_ensemble?.p50;

    let obsCur: number | null = null;
    if (st.observed?.pm25 != null && Number.isFinite(st.observed.pm25)) {
      const obsTsMs = st.observed.timestamp_utc ? Date.parse(st.observed.timestamp_utc) : NaN;
      if (!hasValidGridTs || (Number.isFinite(obsTsMs) && Math.abs(obsTsMs - gridTsMs) <= matchTolMs)) {
        obsCur = st.observed.pm25;
      }
    }
    if (obsCur == null && hasValidGridTs) {
      const obsHist = stationsHistory7d?.stations?.[st.station_id];
      if (obsHist) {
        obsCur = findNearestValueMs(gridTsMs, obsHist.ts, obsHist.pm25, matchTolMs);
      }
    }

    const gSample = sampleGistdaAtTime(gistda, refTsUtc);
    const gistdaCur =
      !hasValidGridTs || gSample.isMatchedHour ? gSample.pm25 : null;

    if (obsCur != null && gistdaCur != null) {
      if (aiCur2 != null && Number.isFinite(aiCur2)) {
        recordPair(cur2, obsCur, aiCur2, gistdaCur);
      }
      if (aiCur1 != null && Number.isFinite(aiCur1)) {
        recordPair(cur1, obsCur, aiCur1, gistdaCur);
      }
    }

    // 2. 24-Hour Window (24h × stations paired by hour)
    const obsHist = stationsHistory7d?.stations?.[st.station_id];
    const predHist = stationsHistory7d?.pred_history?.[st.station_id];
    if (!obsHist?.ts?.length || !predHist?.ts?.length || !gistda.history24h.length) continue;

    const latestGistdaMs = gistda.history24h[gistda.history24h.length - 1].tsMs;
    const cutoff24hMs = latestGistdaMs - 24 * 3600 * 1000;
    const seenHours = new Set<number>();

    for (const pt of gistda.history24h) {
      if (!Number.isFinite(pt.pm25) || pt.tsMs < cutoff24hMs) continue;
      const hrBucket = Math.round(pt.tsMs / 3600000);
      if (seenHours.has(hrBucket)) continue;
      seenHours.add(hrBucket);

      const obsVal = findNearestValueMs(pt.tsMs, obsHist.ts, obsHist.pm25, 30 * 60 * 1000);
      if (obsVal == null) continue;

      const ensVal = predHist.models?.ensemble
        ? findNearestValueMs(pt.tsMs, predHist.ts, predHist.models.ensemble, 30 * 60 * 1000)
        : null;
      if (ensVal != null) {
        recordPair(h24_2, obsVal, ensVal, pt.pm25);
        stations24hSet2.add(st.station_id);
      }

      const s1Val = predHist.models?.stage1_ensemble
        ? findNearestValueMs(pt.tsMs, predHist.ts, predHist.models.stage1_ensemble, 30 * 60 * 1000)
        : null;
      if (s1Val != null) {
        recordPair(h24_1, obsVal, s1Val, pt.pm25);
        stations24hSet1.add(st.station_id);
      }
    }
  }

  return {
    refTsUtc,
    current: finalizeBucket(cur2),
    currentStage1: cur1.total > 0 ? finalizeBucket(cur1) : null,
    last24h: {
      ...finalizeBucket(h24_2),
      stationsEvaluated: stations24hSet2.size,
      theoreticalMaxPairs: stations24hSet2.size * 24,
    },
    last24hStage1:
      h24_1.total > 0
        ? {
            ...finalizeBucket(h24_1),
            stationsEvaluated: stations24hSet1.size,
          }
        : null,
  };
}
