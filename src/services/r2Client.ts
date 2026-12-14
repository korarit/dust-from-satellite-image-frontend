import type {
  AdminSummaryPayload,
  DecodedGridPack,
  EcmwfPayload,
  GridChannelSpec,
  GridSpec,
  ManifestPayload,
  ModelsRegistryPayload,
  StationsHistory7dPayload,
  StationsLatestPayload,
} from '../types/r2';
import { CANONICAL_THAILAND_GRID_SPEC, resolveGridSpec } from '../utils/geo';

const DEFAULT_R2_PUBLIC_URL = 'https://pub-846c3ccdad2b4039bc533fcc6d76e904.r2.dev';

function getConfiguredBaseUrl(): string {
  const raw = (import.meta.env.VITE_R2_PUBLIC_URL as string | undefined) || DEFAULT_R2_PUBLIC_URL;
  return raw.replace(/\/+$/, '');
}

export function resolveArtifactUrl(relPath: string): string {
  const clean = relPath.replace(/^\/+/, '');
  if (import.meta.env.DEV && import.meta.env.VITE_R2_USE_DEV_PROXY !== 'false') {
    return `/r2/${clean}`;
  }
  return `${getConfiguredBaseUrl()}/${clean}`;
}

export function getDirectArtifactUrl(relPath: string): string {
  const clean = relPath.replace(/^\/+/, '');
  return `${getConfiguredBaseUrl()}/${clean}`;
}

async function maybeGunzip(buffer: ArrayBuffer): Promise<Uint8Array> {
  const bytes = new Uint8Array(buffer);
  if (bytes.length >= 2 && bytes[0] === 0x1f && bytes[1] === 0x8b) {
    if (typeof DecompressionStream !== 'undefined') {
      const ds = new DecompressionStream('gzip');
      const stream = new Response(bytes).body?.pipeThrough(ds);
      if (stream) {
        const out = await new Response(stream).arrayBuffer();
        return new Uint8Array(out);
      }
    }
    throw new Error('Browser does not support DecompressionStream("gzip")');
  }
  return bytes;
}

async function fetchBufferWithFallback(relPath: string): Promise<ArrayBuffer> {
  const primary = resolveArtifactUrl(relPath);
  try {
    const res = await fetch(primary);
    if (!res.ok) throw new Error(`HTTP ${res.status} for ${relPath}`);
    return await res.arrayBuffer();
  } catch (err) {
    if (primary.startsWith('/r2/')) {
      const direct = getDirectArtifactUrl(relPath);
      const res2 = await fetch(direct);
      if (!res2.ok) throw new Error(`HTTP ${res2.status} for ${relPath}`);
      return await res2.arrayBuffer();
    }
    throw err;
  }
}

export async function fetchJsonArtifact<T>(relPath: string): Promise<T> {
  const buf = await fetchBufferWithFallback(relPath);
  const bytes = await maybeGunzip(buf);
  const text = new TextDecoder('utf-8').decode(bytes);
  return JSON.parse(text) as T;
}

const gridPackCache = new Map<string, DecodedGridPack>();

export async function fetchGridPack(
  relPath: string,
  channels: GridChannelSpec[],
  spec?: GridSpec | null
): Promise<DecodedGridPack> {
  const cached = gridPackCache.get(relPath);
  if (cached) return cached;

  const buf = await fetchBufferWithFallback(relPath);
  const rawBytes = await maybeGunzip(buf);
  const aligned =
    rawBytes.byteOffset % 2 === 0
      ? rawBytes.buffer.slice(rawBytes.byteOffset, rawBytes.byteOffset + rawBytes.byteLength)
      : rawBytes.slice().buffer;
  const uint16 = new Uint16Array(aligned);

  const firstLen = channels[0]?.byte_length;
  const effSpec = resolveGridSpec(spec ?? null, firstLen);
  const expectedPerChannel = effSpec.width * effSpec.height;
  if (uint16.length < expectedPerChannel) {
    throw new Error(`Invalid grid pack size (${uint16.length} uint16 values)`);
  }

  const decoded: DecodedGridPack = {
    buffer: uint16,
    channels,
    width: effSpec.width,
    height: effSpec.height,
  };
  gridPackCache.set(relPath, decoded);
  // Keep up to 12 cached timesteps in memory (~180 MB max) so scrubbing is smooth without blowing RAM
  if (gridPackCache.size > 12) {
    const oldest = gridPackCache.keys().next().value;
    if (oldest) gridPackCache.delete(oldest);
  }
  return decoded;
}

/**
 * Normalizes timestamps in `stations/history_7d.json.gz`.
 * Handles the known pandas unit mismatch where `stations[id].ts` may be ~1.797e6 (div by 1e9 on us/ms)
 * instead of ~1.797e9 (Unix seconds).
 */
export function normalizeUnixSeconds(ts: number): number {
  if (!Number.isFinite(ts) || ts <= 0) return 0;
  if (ts < 1e8) return Math.round(ts * 1000);
  if (ts > 1e12) return Math.round(ts / 1000);
  return Math.round(ts);
}

export async function fetchCoreBundle() {
  const manifest = await fetchJsonArtifact<ManifestPayload>('v1/latest/manifest.json');
  const firstChannelBytes = manifest.grid_pack_channels?.[0]?.byte_length;

  const [rawGridSpec, modelsRegistry, adminSummary, stationsLatest, stationsHistory7d, ecmwf] =
    await Promise.all([
      fetchJsonArtifact<GridSpec>(manifest.paths.meta_grid_spec).catch(() => CANONICAL_THAILAND_GRID_SPEC),
      fetchJsonArtifact<ModelsRegistryPayload>(manifest.paths.meta_models_registry).catch(() => null),
      fetchJsonArtifact<AdminSummaryPayload>(manifest.paths.latest_admin_summary).catch(() => null),
      fetchJsonArtifact<StationsLatestPayload>(manifest.paths.stations_latest).catch(() => null),
      fetchJsonArtifact<StationsHistory7dPayload>(manifest.paths.stations_history_7d).catch(() => null),
      fetchJsonArtifact<EcmwfPayload>(manifest.paths.latest_ecmwf).catch(() => null),
    ]);

  // Normalize station observation timestamps cleanly
  if (stationsHistory7d?.stations) {
    for (const st of Object.values(stationsHistory7d.stations)) {
      st.ts = st.ts.map(normalizeUnixSeconds);
    }
  }
  if (stationsHistory7d?.pred_history) {
    for (const pred of Object.values(stationsHistory7d.pred_history)) {
      pred.ts = pred.ts.map(normalizeUnixSeconds);
    }
  }

  const gridSpec = resolveGridSpec(rawGridSpec, firstChannelBytes);

  return {
    manifest,
    gridSpec,
    modelsRegistry,
    adminSummary,
    stationsLatest,
    stationsHistory7d,
    ecmwf,
  };
}
