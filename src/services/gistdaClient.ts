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
const MAX_CACHE_ENTRIES = 260;
const ICT_OFFSET_MS = 7 * 3600 * 1000;
const SESSION_BULK_CACHE_KEY = 'dust-th-gistda-bulk-v1';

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

export interface StationCoord {
  station_id: string;
  lat: number;
  lon: number;
}

export interface BulkGistdaProgress {
  completed: number;
  total: number;
  succeeded: number;
}

function hydrateSessionCache(): void {
  if (typeof sessionStorage === 'undefined' || gistdaCache.size > 0) return;
  try {
    const raw = sessionStorage.getItem(SESSION_BULK_CACHE_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw) as { savedAt: number; entries: [string, GistdaLocationData][] };
    if (!parsed || Date.now() - parsed.savedAt >= CACHE_TTL_MS || !Array.isArray(parsed.entries)) {
      return;
    }
    for (const [k, v] of parsed.entries) {
      gistdaCache.set(k, { fetchedAt: parsed.savedAt, data: v });
    }
  } catch {
    // Ignore storage quota or malformed JSON
  }
}

function persistSessionCache(): void {
  if (typeof sessionStorage === 'undefined') return;
  try {
    const now = Date.now();
    const entries: [string, GistdaLocationData][] = [];
    for (const [k, v] of gistdaCache.entries()) {
      if (now - v.fetchedAt < CACHE_TTL_MS) {
        entries.push([k, v.data]);
      }
    }
    sessionStorage.setItem(SESSION_BULK_CACHE_KEY, JSON.stringify({ savedAt: now, entries }));
  } catch {
    // Ignore storage quota errors
  }
}

/**
 * Fetches GISTDA readings & 24h history across all stations using a bounded concurrency pool.
 * Reuses per-coordinate in-memory and sessionStorage caches so repeated views are instant.
 */
export async function fetchGistdaForStations(
  stations: StationCoord[],
  options?: {
    concurrency?: number;
    forceRefresh?: boolean;
    signal?: AbortSignal;
    onBatchUpdate?: (map: Map<string, GistdaLocationData>, progress: BulkGistdaProgress) => void;
  }
): Promise<Map<string, GistdaLocationData>> {
  const concurrency = Math.max(1, Math.min(12, options?.concurrency ?? 8));
  if (options?.forceRefresh) {
    gistdaCache.clear();
    if (typeof sessionStorage !== 'undefined') {
      sessionStorage.removeItem(SESSION_BULK_CACHE_KEY);
    }
  } else {
    hydrateSessionCache();
  }

  const results = new Map<string, GistdaLocationData>();
  const total = stations.length;
  if (total === 0) return results;

  let nextIdx = 0;
  let completed = 0;
  let succeeded = 0;
  let lastEmit = 0;

  const emitProgress = (force: boolean) => {
    if (!options?.onBatchUpdate) return;
    const now = Date.now();
    if (force || now - lastEmit >= 350) {
      lastEmit = now;
      options.onBatchUpdate(new Map(results), { completed, total, succeeded });
    }
  };

  const worker = async () => {
    while (nextIdx < total) {
      if (options?.signal?.aborted) return;
      const st = stations[nextIdx++];
      try {
        const data = await fetchGistdaByLocation(st.lat, st.lon);
        results.set(st.station_id, data);
        succeeded += 1;
      } catch {
        // Skip failed station cleanly
      } finally {
        completed += 1;
        emitProgress(completed === total);
      }
    }
  };

  await Promise.all(Array.from({ length: Math.min(concurrency, total) }, () => worker()));
  if (!options?.signal?.aborted) {
    persistSessionCache();
    emitProgress(true);
  }
  return results;
}
