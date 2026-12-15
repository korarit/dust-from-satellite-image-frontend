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
