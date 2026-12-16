import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type {
  AdminSummaryPayload,
  DecodedGridPack,
  GridSpec,
  ManifestPayload,
  ModelsRegistryPayload,
  StationsHistory7dPayload,
  StationsLatestPayload,
} from '../types/r2';
import { fetchCoreBundle, fetchGridPack } from '../services/r2Client';
import {
  fetchGistdaForStations,
  type BulkGistdaProgress,
  type GistdaLocationData,
} from '../services/gistdaClient';
import { computeNationalWinRate, type NationalWinRateSummary } from '../utils/accuracy';

interface DataContextValue {
  manifest: ManifestPayload | null;
  gridSpec: GridSpec | null;
  modelsRegistry: ModelsRegistryPayload | null;
  adminSummary: AdminSummaryPayload | null;
  stationsLatest: StationsLatestPayload | null;
  stationsHistory7d: StationsHistory7dPayload | null;
  latestGridPack: DecodedGridPack | null;
  gridPackLoading: boolean;
  gridPackError: string | null;
  gistdaByStation: Map<string, GistdaLocationData>;
  gistdaLoading: boolean;
  gistdaProgress: BulkGistdaProgress | null;
  winRateSummary: NationalWinRateSummary | null;
  loading: boolean;
  error: string | null;
  reloadAll: () => Promise<void>;
  ensureLatestGridPack: () => Promise<DecodedGridPack | null>;
  loadHistoryGridPack: (path: string) => Promise<DecodedGridPack | null>;
  ensureGistdaBenchmark: (forceRefresh?: boolean) => Promise<void>;
}

const DataContext = createContext<DataContextValue | null>(null);

export function DataProvider({ children }: { children: React.ReactNode }) {
  const [manifest, setManifest] = useState<ManifestPayload | null>(null);
  const [gridSpec, setGridSpec] = useState<GridSpec | null>(null);
  const [modelsRegistry, setModelsRegistry] = useState<ModelsRegistryPayload | null>(null);
  const [adminSummary, setAdminSummary] = useState<AdminSummaryPayload | null>(null);
  const [stationsLatest, setStationsLatest] = useState<StationsLatestPayload | null>(null);
  const [stationsHistory7d, setStationsHistory7d] = useState<StationsHistory7dPayload | null>(null);
  const [latestGridPack, setLatestGridPack] = useState<DecodedGridPack | null>(null);
  const [gridPackLoading, setGridPackLoading] = useState(false);
  const [gridPackError, setGridPackError] = useState<string | null>(null);
  const [gistdaByStation, setGistdaByStation] = useState<Map<string, GistdaLocationData>>(
    () => new Map()
  );
  const [gistdaLoading, setGistdaLoading] = useState(false);
  const [gistdaProgress, setGistdaProgress] = useState<BulkGistdaProgress | null>(null);
  const gistdaInflightRef = useRef<Promise<void> | null>(null);
  const gistdaAbortRef = useRef<AbortController | null>(null);
  const gistdaLoadedForTsRef = useRef<string | null>(null);
  const gistdaCountRef = useRef<number>(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const reloadAll = useCallback(async () => {
    setLoading(true);
    setError(null);
    gistdaAbortRef.current?.abort();
    gistdaInflightRef.current = null;
    gistdaLoadedForTsRef.current = null;
    try {
      const bundle = await fetchCoreBundle();
      setManifest(bundle.manifest);
      setGridSpec(bundle.gridSpec);
      setModelsRegistry(bundle.modelsRegistry);
      setAdminSummary(bundle.adminSummary);
      setStationsLatest(bundle.stationsLatest);
      setStationsHistory7d(bundle.stationsHistory7d);
      setLatestGridPack(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to fetch R2 manifest');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    reloadAll();
  }, [reloadAll]);

  const ensureLatestGridPack = useCallback(async (): Promise<DecodedGridPack | null> => {
    if (latestGridPack) return latestGridPack;
    if (!manifest?.paths?.latest_grid_pack) return null;
    setGridPackLoading(true);
    setGridPackError(null);
    try {
      const pack = await fetchGridPack(
        manifest.paths.latest_grid_pack,
        manifest.grid_pack_channels,
        gridSpec
      );
      setLatestGridPack(pack);
      return pack;
    } catch (err) {
      setGridPackError(err instanceof Error ? err.message : 'Failed to decode grid pack');
      return null;
    } finally {
      setGridPackLoading(false);
    }
  }, [latestGridPack, manifest, gridSpec]);

  const loadHistoryGridPack = useCallback(
    async (path: string): Promise<DecodedGridPack | null> => {
      if (!manifest) return null;
      const isLatest = path === manifest.paths.latest_history_grid;
      const channels =
        isLatest && manifest.grid_pack_channels.length > 0
          ? manifest.grid_pack_channels
          : manifest.history_pack_channels;
      // If it's the latest history path and we already have full latestGridPack, prefer full channels
      if (isLatest && latestGridPack) return latestGridPack;
      const targetPath = isLatest ? manifest.paths.latest_grid_pack : path;
      const effChannels = isLatest ? manifest.grid_pack_channels : channels;
      try {
        const pack = await fetchGridPack(targetPath, effChannels, gridSpec);
        if (isLatest) setLatestGridPack(pack);
        return pack;
      } catch (err) {
        console.warn(`Skipping incompatible history grid pack (${targetPath}):`, err);
        return null;
      }
    },
    [manifest, gridSpec, latestGridPack]
  );

  const ensureGistdaBenchmark = useCallback(
    async (forceRefresh = false): Promise<void> => {
      const stations = stationsLatest?.stations;
      if (!stations || stations.length === 0) return;
      const tag = stationsLatest?.generated_at_utc || 'default';
      if (!forceRefresh && gistdaLoadedForTsRef.current === tag && gistdaCountRef.current > 0) {
        return;
      }
      if (!forceRefresh && gistdaInflightRef.current) {
        return gistdaInflightRef.current;
      }

      gistdaAbortRef.current?.abort();
      const ctrl = new AbortController();
      gistdaAbortRef.current = ctrl;
      if (forceRefresh) {
        gistdaCountRef.current = 0;
      }

      setGistdaLoading(true);
      setGistdaProgress({ completed: 0, total: stations.length, succeeded: 0 });

      const run = fetchGistdaForStations(
        stations.map((s) => ({ station_id: s.station_id, lat: s.lat, lon: s.lon })),
        {
          concurrency: 8,
          forceRefresh,
          signal: ctrl.signal,
          onBatchUpdate: (map, prog) => {
            if (!ctrl.signal.aborted) {
              gistdaCountRef.current = map.size;
              setGistdaByStation(map);
              setGistdaProgress(prog);
            }
          },
        }
      )
        .then((map) => {
          if (!ctrl.signal.aborted) {
            gistdaCountRef.current = map.size;
            setGistdaByStation(map);
            gistdaLoadedForTsRef.current = tag;
          }
        })
        .finally(() => {
          if (gistdaInflightRef.current === run) {
            gistdaInflightRef.current = null;
          }
          if (!ctrl.signal.aborted) {
            setGistdaLoading(false);
          }
        });

      gistdaInflightRef.current = run;
      return run;
    },
    [stationsLatest]
  );

  const winRateSummary = useMemo(
    () =>
      computeNationalWinRate(
        stationsLatest,
        stationsHistory7d,
        gistdaByStation,
        manifest?.grid_ts_utc
      ),
    [stationsLatest, stationsHistory7d, gistdaByStation, manifest?.grid_ts_utc]
  );

  return (
    <DataContext.Provider
      value={{
        manifest,
        gridSpec,
        modelsRegistry,
        adminSummary,
        stationsLatest,
        stationsHistory7d,
        latestGridPack,
        gridPackLoading,
        gridPackError,
        gistdaByStation,
        gistdaLoading,
        gistdaProgress,
        winRateSummary,
        loading,
        error,
        reloadAll,
        ensureLatestGridPack,
        loadHistoryGridPack,
        ensureGistdaBenchmark,
      }}
    >
      {children}
    </DataContext.Provider>
  );
}

export function useData() {
  const ctx = useContext(DataContext);
  if (!ctx) throw new Error('useData must be used inside DataProvider');
  return ctx;
}
