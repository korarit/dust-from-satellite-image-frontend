export interface OpenMeteoWeatherSnapshot {
  windSpeed: number | null;
  windDir: number | null;
  blh: number | null;
  cloud: number | null;
  timeUtc: string;
}

interface HourlySeriesCacheEntry {
  fetchedAt: number;
  timesMs: number[];
  timesIso: string[];
  windSpeed: (number | null)[];
  windDir: (number | null)[];
  blh: (number | null)[];
  cloud: (number | null)[];
}

const OPEN_METEO_ENDPOINT = 'https://api.open-meteo.com/v1/forecast';
const CACHE_TTL_MS = 15 * 60 * 1000;
const MAX_CACHE_ENTRIES = 60;

const seriesCache = new Map<string, HourlySeriesCacheEntry>();
const inflightRequests = new Map<string, Promise<HourlySeriesCacheEntry>>();

function parseUtcIso(raw: string): number {
  const hasTz = /(?:Z|[+-]\d{2}:?\d{2})$/i.test(raw);
  return Date.parse(hasTz ? raw : `${raw}Z`);
}

function toFiniteOrNull(val: unknown): number | null {
  return typeof val === 'number' && Number.isFinite(val) ? val : null;
}

async function fetchHourlySeries(lat: number, lon: number): Promise<HourlySeriesCacheEntry> {
  const key = `${lat.toFixed(2)},${lon.toFixed(2)}`;
  const cached = seriesCache.get(key);
  if (cached && Date.now() - cached.fetchedAt < CACHE_TTL_MS) {
    return cached;
  }

  const inflight = inflightRequests.get(key);
  if (inflight) {
    return inflight;
  }

  const promise = (async () => {
    const params = new URLSearchParams({
      latitude: lat.toFixed(4),
      longitude: lon.toFixed(4),
      hourly: 'wind_speed_10m,wind_direction_10m,boundary_layer_height,cloud_cover',
      models: 'ecmwf_ifs',
      wind_speed_unit: 'ms',
      timezone: 'UTC',
      past_days: '2',
      forecast_days: '1',
    });

    const res = await fetch(`${OPEN_METEO_ENDPOINT}?${params.toString()}`);
    if (!res.ok) {
      throw new Error(`Open-Meteo HTTP ${res.status}`);
    }
    const body = (await res.json()) as {
      hourly?: {
        time?: string[];
        wind_speed_10m?: (number | null)[];
        wind_direction_10m?: (number | null)[];
        boundary_layer_height?: (number | null)[];
        cloud_cover?: (number | null)[];
      };
    };

    const rawTimes = body.hourly?.time ?? [];
    if (rawTimes.length === 0) {
      throw new Error('Open-Meteo returned empty hourly timeline');
    }

    const entry: HourlySeriesCacheEntry = {
      fetchedAt: Date.now(),
      timesMs: rawTimes.map(parseUtcIso),
      timesIso: rawTimes.map((t) => (/(?:Z|[+-]\d{2}:?\d{2})$/i.test(t) ? t : `${t}Z`)),
      windSpeed: body.hourly?.wind_speed_10m ?? [],
      windDir: body.hourly?.wind_direction_10m ?? [],
      blh: body.hourly?.boundary_layer_height ?? [],
      cloud: body.hourly?.cloud_cover ?? [],
    };

    seriesCache.set(key, entry);
    if (seriesCache.size > MAX_CACHE_ENTRIES) {
      const oldest = seriesCache.keys().next().value;
      if (oldest) seriesCache.delete(oldest);
    }
    return entry;
  })();

  inflightRequests.set(key, promise);
  try {
    return await promise;
  } finally {
    inflightRequests.delete(key);
  }
}

export async function fetchOpenMeteoWeather(
  lat: number,
  lon: number,
  targetTsUtc?: string | null
): Promise<OpenMeteoWeatherSnapshot> {
  const entry = await fetchHourlySeries(lat, lon);
  const parsedTarget = targetTsUtc ? parseUtcIso(targetTsUtc) : NaN;
  const targetMs = Number.isFinite(parsedTarget) ? parsedTarget : Date.now();

  let bestIdx = 0;
  let bestDiff = Infinity;
  for (let i = 0; i < entry.timesMs.length; i++) {
    const diff = Math.abs(entry.timesMs[i] - targetMs);
    if (diff < bestDiff) {
      bestDiff = diff;
      bestIdx = i;
    }
  }

  return {
    windSpeed: toFiniteOrNull(entry.windSpeed[bestIdx]),
    windDir: toFiniteOrNull(entry.windDir[bestIdx]),
    blh: toFiniteOrNull(entry.blh[bestIdx]),
    cloud: toFiniteOrNull(entry.cloud[bestIdx]),
    timeUtc: entry.timesIso[bestIdx] ?? '',
  };
}
