import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import type {
  AdminSummaryPayload,
  DecodedGridPack,
  EcmwfPayload,
  GridSpec,
  ManifestPayload,
  ModelsRegistryPayload,
  StationsHistory7dPayload,
  StationsLatestPayload,
} from '../types/r2';
import { fetchCoreBundle, fetchGridPack } from '../services/r2Client';

interface DataContextValue {
  manifest: ManifestPayload | null;
  gridSpec: GridSpec | null;
  modelsRegistry: ModelsRegistryPayload | null;
  adminSummary: AdminSummaryPayload | null;
  stationsLatest: StationsLatestPayload | null;
  stationsHistory7d: StationsHistory7dPayload | null;
  ecmwf: EcmwfPayload | null;
  latestGridPack: DecodedGridPack | null;
  gridPackLoading: boolean;
  gridPackError: string | null;
  loading: boolean;
  error: string | null;
  reloadAll: () => Promise<void>;
  ensureLatestGridPack: () => Promise<DecodedGridPack | null>;
  loadHistoryGridPack: (path: string) => Promise<DecodedGridPack | null>;
}

const DataContext = createContext<DataContextValue | null>(null);

export function DataProvider({ children }: { children: React.ReactNode }) {
  const [manifest, setManifest] = useState<ManifestPayload | null>(null);
  const [gridSpec, setGridSpec] = useState<GridSpec | null>(null);
  const [modelsRegistry, setModelsRegistry] = useState<ModelsRegistryPayload | null>(null);
  const [adminSummary, setAdminSummary] = useState<AdminSummaryPayload | null>(null);
  const [stationsLatest, setStationsLatest] = useState<StationsLatestPayload | null>(null);
  const [stationsHistory7d, setStationsHistory7d] = useState<StationsHistory7dPayload | null>(null);
  const [ecmwf, setEcmwf] = useState<EcmwfPayload | null>(null);
  const [latestGridPack, setLatestGridPack] = useState<DecodedGridPack | null>(null);
  const [gridPackLoading, setGridPackLoading] = useState(false);
  const [gridPackError, setGridPackError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const reloadAll = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const bundle = await fetchCoreBundle();
      setManifest(bundle.manifest);
      setGridSpec(bundle.gridSpec);
      setModelsRegistry(bundle.modelsRegistry);
      setAdminSummary(bundle.adminSummary);
      setStationsLatest(bundle.stationsLatest);
      setStationsHistory7d(bundle.stationsHistory7d);
      setEcmwf(bundle.ecmwf);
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

  return (
    <DataContext.Provider
      value={{
        manifest,
        gridSpec,
        modelsRegistry,
        adminSummary,
        stationsLatest,
        stationsHistory7d,
        ecmwf,
        latestGridPack,
        gridPackLoading,
        gridPackError,
        loading,
        error,
        reloadAll,
        ensureLatestGridPack,
        loadHistoryGridPack,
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
