export interface GistdaHistoryPoint {
  tsMs: number;
  pm25: number;
}

export interface GistdaLocationData {
  latestPm25: number | null;
  latestTsMs: number | null;
  avg24hrs: number | null;
  locationTh: string | null;
  locationEn: string | null;
  timeThai: string | null;
  timeEng: string | null;
  history24h: GistdaHistoryPoint[];
}

interface GistdaCacheEntry {
  fetchedAt: number;
  data: GistdaLocationData;
}

interface GistdaRawResponse {
  status?: number;
  errMsg?: string;
  data?: {
    pm25?: number | null;
    pm25Avg24hrs?: number | null;
    graphHistory24hrs?: [number, string][];
    datetimeThai?: { dateThai?: string; timeThai?: string };
    datetimeEng?: { dateEng?: string; timeEng?: string };
    loc?: {
      loctext?: string;
      loctext_en?: string;
    };
  };
}

const GISTDA_ENDPOINT = 'https://pm25.gistda.or.th/rest/getPm25byLocation';
const CACHE_TTL_MS = 10 * 60 * 1000;
const MAX_CACHE_ENTRIES = 80;
const ICT_OFFSET_MS = 7 * 3600 * 1000;

const gistdaCache = new Map<string, GistdaCacheEntry>();
const inflightRequests = new Map<string, Promise<GistdaLocationData>>();

/**
 * GISTDA returns Bangkok wall-clock timestamps tagged with a trailing `Z`
 * (e.g. `2026-12-15T18:00:00.000Z` when it is 18:00 ICT). Subtract 7h to get true UTC ms.
 */
function parseGistdaPseudoUtcMs(raw: string): number {
  const parsed = Date.parse(raw);
  if (!Number.isFinite(parsed)) return NaN;
  return parsed - ICT_OFFSET_MS;
}

function toFiniteOrNull(val: unknown): number | null {
  return typeof val === 'number' && Number.isFinite(val) ? val : null;
}

export async function fetchGistdaByLocation(
  lat: number,
  lng: number
): Promise<GistdaLocationData> {
  const key = `${lat.toFixed(3)},${lng.toFixed(3)}`;
  const cached = gistdaCache.get(key);
  if (cached && Date.now() - cached.fetchedAt < CACHE_TTL_MS) {
    return cached.data;
  }

  const inflight = inflightRequests.get(key);
  if (inflight) {
    return inflight;
  }

  const promise = (async () => {
    const params = new URLSearchParams({
      lat: lat.toFixed(6),
      lng: lng.toFixed(6),
    });
    const res = await fetch(`${GISTDA_ENDPOINT}?${params.toString()}`);
    if (!res.ok) {
      throw new Error(`GISTDA HTTP ${res.status}`);
    }
    const body = (await res.json()) as GistdaRawResponse;
    const payload = body?.data;
    if (!payload) {
      throw new Error(body?.errMsg || 'GISTDA empty payload');
    }

    const history24h: GistdaHistoryPoint[] = [];
    for (const row of payload.graphHistory24hrs ?? []) {
      if (!Array.isArray(row) || row.length < 2) continue;
      const val = toFiniteOrNull(row[0]);
      const tsMs = typeof row[1] === 'string' ? parseGistdaPseudoUtcMs(row[1]) : NaN;
      if (val != null && Number.isFinite(tsMs)) {
        history24h.push({ tsMs, pm25: val });
      }
    }
    history24h.sort((a, b) => a.tsMs - b.tsMs);

    const latestFromHist = history24h.length > 0 ? history24h[history24h.length - 1] : null;
    const data: GistdaLocationData = {
      latestPm25: toFiniteOrNull(payload.pm25) ?? latestFromHist?.pm25 ?? null,
      latestTsMs: latestFromHist?.tsMs ?? null,
      avg24hrs: toFiniteOrNull(payload.pm25Avg24hrs),
      locationTh: payload.loc?.loctext?.trim() || null,
      locationEn: payload.loc?.loctext_en?.trim() || null,
      timeThai: payload.datetimeThai?.timeThai?.trim() || null,
      timeEng: payload.datetimeEng?.timeEng?.trim() || null,
      history24h,
    };

    gistdaCache.set(key, { fetchedAt: Date.now(), data });
    if (gistdaCache.size > MAX_CACHE_ENTRIES) {
      const oldest = gistdaCache.keys().next().value;
      if (oldest) gistdaCache.delete(oldest);
    }
    return data;
  })();

  inflightRequests.set(key, promise);
  try {
    return await promise;
  } finally {
    inflightRequests.delete(key);
  }
}

export function sampleGistdaAtTime(
  data: GistdaLocationData,
  targetTsUtc?: string | null
): { pm25: number | null; tsMs: number | null; isMatchedHour: boolean } {
  if (!targetTsUtc || data.history24h.length === 0) {
    return {
      pm25: data.latestPm25,
      tsMs: data.latestTsMs,
      isMatchedHour: false,
    };
  }
  const targetMs = Date.parse(targetTsUtc);
  if (!Number.isFinite(targetMs)) {
    return {
      pm25: data.latestPm25,
      tsMs: data.latestTsMs,
      isMatchedHour: false,
    };
  }

  let best: GistdaHistoryPoint | null = null;
  let bestDiff = Infinity;
  for (const pt of data.history24h) {
    const diff = Math.abs(pt.tsMs - targetMs);
    if (diff < bestDiff) {
      bestDiff = diff;
      best = pt;
    }
  }

  if (best && bestDiff <= 45 * 60 * 1000) {
    return {
      pm25: best.pm25,
      tsMs: best.tsMs,
      isMatchedHour: true,
    };
  }

  return {
    pm25: data.latestPm25,
    tsMs: data.latestTsMs,
    isMatchedHour: false,
  };
}
