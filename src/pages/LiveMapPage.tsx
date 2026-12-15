import { useEffect, useMemo, useRef, useState } from 'react';
import maplibregl from 'maplibre-gl';
import { useData } from '../contexts/DataContext';
import { useI18n } from '../contexts/I18nContext';
import { useTheme } from '../contexts/ThemeContext';
import { resolveArtifactUrl } from '../services/r2Client';
import type { DecodedGridPack, StationLatestRecord } from '../types/r2';
import { getAqiBand } from '../utils/aqi';
import {
  buildMercatorProjectionLUT,
  latLonToGridRC,
} from '../utils/geo';
import {
  renderLayerToDataUrl,
  sampleCellDetails,
  type MapLayerId,
} from '../utils/gridRenderer';
import { InspectorPanel, type InspectedLocation } from '../components/map/InspectorPanel';
import { MapControls, type BasemapMode } from '../components/map/MapControls';

function getMapStyle(): maplibregl.StyleSpecification {
  return {
    version: 8,
    sources: {
      osm: {
        type: 'raster',
        tiles: ['https://tile.openstreetmap.org/{z}/{x}/{y}.png'],
        tileSize: 256,
        attribution: '© OpenStreetMap contributors',
      },
      'esri-satellite': {
        type: 'raster',
        tiles: [
          'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
        ],
        tileSize: 256,
        attribution: 'Tiles © Esri — World Imagery',
      },
    },
    layers: [
      { id: 'basemap-osm', type: 'raster', source: 'osm' },
      {
        id: 'basemap-satellite',
        type: 'raster',
        source: 'esri-satellite',
        layout: { visibility: 'none' },
      },
    ],
  };
}

export function LiveMapPage() {
  const {
    manifest,
    gridSpec,
    stationsLatest,
    latestGridPack,
    gridPackLoading,
    ensureLatestGridPack,
    loadHistoryGridPack,
    loading,
    error,
    reloadAll,
  } = useData();
  const { theme } = useTheme();
  const { t } = useI18n();

  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const activePackRef = useRef<DecodedGridPack | null>(null);
  const stationsRef = useRef<StationLatestRecord[]>([]);

  const [mapReady, setMapReady] = useState(false);
  const [basemap, setBasemap] = useState<BasemapMode>(() => {
    const saved = localStorage.getItem('dust-th-basemap');
    return saved === 'satellite' ? 'satellite' : 'osm';
  });
  const [activeLayer, setActiveLayer] = useState<MapLayerId>('ensemble_p50');
  const [showStations, setShowStations] = useState(true);
  const [opacity, setOpacity] = useState(0.78);
  const [inspected, setInspected] = useState<InspectedLocation | null>(null);
  const [historyPack, setHistoryPack] = useState<DecodedGridPack | null>(null);
  const [selectedHistoryIdx, setSelectedHistoryIdx] = useState<number | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);

  const historyEntries = useMemo(
    () => manifest?.history_grid_index ?? [],
    [manifest?.history_grid_index]
  );

  const effectiveHistoryIdx =
    selectedHistoryIdx != null
      ? Math.min(selectedHistoryIdx, Math.max(0, historyEntries.length - 1))
      : Math.max(0, historyEntries.length - 1);

  useEffect(() => {
    stationsRef.current = stationsLatest?.stations ?? [];
  }, [stationsLatest]);

  // Trigger background decode of latest 2km grid pack
  useEffect(() => {
    if (manifest && !latestGridPack) {
      ensureLatestGridPack();
    }
  }, [manifest, latestGridPack, ensureLatestGridPack]);

  // Precompute Mercator LUT once when GridSpec resolves
  const lut = useMemo(
    () => (gridSpec ? buildMercatorProjectionLUT(gridSpec, 512) : null),
    [gridSpec]
  );

  // Initialize MapLibre once on the permanently mounted map container
  useEffect(() => {
    const el = mapContainerRef.current;
    if (!el || mapRef.current) return;

    const map = new maplibregl.Map({
      container: el,
      style: getMapStyle(),
      center: [100.8, 13.4],
      zoom: 5.2,
      minZoom: 4.5,
      maxZoom: 12,
      attributionControl: { compact: true },
    });

    map.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'top-right');

    const markReady = () => {
      setMapReady(true);
    };
    map.on('style.load', markReady);
    map.on('load', markReady);
    map.on('error', (ev) => {
      console.warn('MapLibre resource error:', ev?.error ?? ev);
    });
    if (map.isStyleLoaded()) {
      markReady();
    }

    const ro =
      typeof ResizeObserver !== 'undefined'
        ? new ResizeObserver(() => {
            map.resize();
          })
        : null;
    ro?.observe(el);

    mapRef.current = map;
    return () => {
      ro?.disconnect();
      map.remove();
      mapRef.current = null;
      setMapReady(false);
    };
  }, []);

  // Switch between OpenStreetMap and Esri Satellite, and gently dim OSM in Dark Mode
  useEffect(() => {
    localStorage.setItem('dust-th-basemap', basemap);
    const map = mapRef.current;
    if (!map || !mapReady) return;
    if (map.getLayer('basemap-osm') && map.getLayer('basemap-satellite')) {
      map.setLayoutProperty('basemap-osm', 'visibility', basemap === 'osm' ? 'visible' : 'none');
      map.setLayoutProperty(
        'basemap-satellite',
        'visibility',
        basemap === 'satellite' ? 'visible' : 'none'
      );
      if (theme === 'dark') {
        map.setPaintProperty('basemap-osm', 'raster-brightness-max', 0.68);
        map.setPaintProperty('basemap-osm', 'raster-saturation', -0.25);
        map.setPaintProperty('basemap-osm', 'raster-contrast', 0.12);
      } else {
        map.setPaintProperty('basemap-osm', 'raster-brightness-max', 1.0);
        map.setPaintProperty('basemap-osm', 'raster-saturation', 0.0);
        map.setPaintProperty('basemap-osm', 'raster-contrast', 0.0);
      }
    }
  }, [basemap, theme, mapReady]);

  // Mount initial fast PNG overlay + GeoJSON stations layer
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady || !manifest) return;

    const [[swLat, swLon], [neLat, neLon]] = manifest.overlay_bounds_wgs84;
    const coords: [[number, number], [number, number], [number, number], [number, number]] = [
      [swLon, neLat],
      [neLon, neLat],
      [neLon, swLat],
      [swLon, swLat],
    ];

    if (!map.getSource('pm25-overlay')) {
      map.addSource('pm25-overlay', {
        type: 'image',
        url: resolveArtifactUrl(manifest.paths.latest_overlay_png),
        coordinates: coords,
      });
      map.addLayer({
        id: 'pm25-overlay-layer',
        type: 'raster',
        source: 'pm25-overlay',
        paint: {
          'raster-opacity': opacity,
          'raster-fade-duration': 0,
        },
      });
    }

    if (!map.getSource('air4thai-stations')) {
      map.addSource('air4thai-stations', {
        type: 'geojson',
        data: { type: 'FeatureCollection', features: [] },
      });
      map.addLayer({
        id: 'air4thai-circles',
        type: 'circle',
        source: 'air4thai-stations',
        paint: {
          'circle-radius': ['interpolate', ['linear'], ['zoom'], 5, 4, 9, 7],
          'circle-color': ['get', 'color'],
          'circle-stroke-width': 1.5,
          'circle-stroke-color': ['case', ['get', 'hasObserved'], '#ffffff', '#94a3b8'],
          'circle-opacity': 0.95,
        },
      });

      map.on('mouseenter', 'air4thai-circles', () => {
        map.getCanvas().style.cursor = 'pointer';
      });
      map.on('mouseleave', 'air4thai-circles', () => {
        map.getCanvas().style.cursor = '';
      });
    }
  }, [mapReady, manifest]);

  // Update station GeoJSON data & visibility
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;
    const src = map.getSource('air4thai-stations') as maplibregl.GeoJSONSource | undefined;
    if (src && stationsLatest) {
      src.setData({
        type: 'FeatureCollection',
        features: stationsLatest.stations.map((st) => {
          const val = st.observed?.pm25 ?? st.predicted?.ensemble?.p50 ?? null;
          return {
            type: 'Feature',
            geometry: { type: 'Point', coordinates: [st.lon, st.lat] },
            properties: {
              station_id: st.station_id,
              color: getAqiBand(val).mapColor,
              hasObserved: st.observed?.pm25 != null,
            },
          };
        }),
      });
    }
    if (map.getLayer('air4thai-circles')) {
      map.setLayoutProperty('air4thai-circles', 'visibility', showStations ? 'visible' : 'none');
    }
  }, [mapReady, stationsLatest, showStations]);

  // Update overlay opacity
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady || !map.getLayer('pm25-overlay-layer')) return;
    map.setPaintProperty('pm25-overlay-layer', 'raster-opacity', opacity);
  }, [mapReady, opacity]);

  // Handle timeline history loading
  const isLatestIdx =
    historyEntries.length === 0 || effectiveHistoryIdx === historyEntries.length - 1;

  useEffect(() => {
    if (isLatestIdx) {
      setHistoryPack(null);
      return;
    }
    const entry = historyEntries[effectiveHistoryIdx];
    if (!entry) return;
    let cancelled = false;
    loadHistoryGridPack(entry.path)
      .then((pack) => {
        if (!cancelled) setHistoryPack(pack);
      })
      .catch(() => {
        if (!cancelled) setHistoryPack(null);
      });
    return () => {
      cancelled = true;
    };
  }, [isLatestIdx, effectiveHistoryIdx, historyEntries, loadHistoryGridPack]);

  // Playback timer
  useEffect(() => {
    if (!isPlaying || historyEntries.length < 2) return;
    const id = window.setInterval(() => {
      setSelectedHistoryIdx((prev) => {
        const cur = prev ?? Math.max(0, historyEntries.length - 1);
        return (cur + 1) % historyEntries.length;
      });
    }, 1300);
    return () => window.clearInterval(id);
  }, [isPlaying, historyEntries.length]);

  const effectivePack = isLatestIdx ? latestGridPack : historyPack ?? latestGridPack;
  const hasChannel =
    effectivePack?.channels.some((c) => c.name === activeLayer) ||
    (activeLayer === 'ensemble_uncertainty' &&
      effectivePack?.channels.some((c) => c.name === 'ensemble_p10'));
  const renderLayerId: MapLayerId = hasChannel ? activeLayer : 'ensemble_p50';
  const isHistoryFallbackToEnsemble = !isLatestIdx && !hasChannel && activeLayer !== 'ensemble_p50';
  const activeTsUtc = isLatestIdx
    ? manifest?.grid_ts_utc ?? null
    : historyEntries[effectiveHistoryIdx]?.ts_utc ?? manifest?.grid_ts_utc ?? null;

  // Render active decoded channel onto MapLibre ImageSource
  useEffect(() => {
    activePackRef.current = effectivePack;
    const map = mapRef.current;
    if (!map || !mapReady || !effectivePack || !lut) return;

    const src = map.getSource('pm25-overlay') as maplibregl.ImageSource | undefined;
    if (!src) return;
    const dataUrl = renderLayerToDataUrl(effectivePack, renderLayerId, lut);
    if (dataUrl) {
      src.updateImage({ url: dataUrl, coordinates: lut.coordinates });
    }
  }, [mapReady, effectivePack, renderLayerId, lut]);

  // Click handler: station dot OR 2km Thailand grid cell
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;

    const handleClick = (e: maplibregl.MapMouseEvent) => {
      const stationFeatures = map.getLayer('air4thai-circles')
        ? map.queryRenderedFeatures(e.point, { layers: ['air4thai-circles'] })
        : [];

      if (stationFeatures.length > 0) {
        const sid = stationFeatures[0].properties?.station_id;
        const found = stationsRef.current.find((s) => s.station_id === sid);
        if (found) {
          const rc = gridSpec ? latLonToGridRC(found.lat, found.lon, gridSpec) : null;
          const cellValues =
            rc?.inBounds && activePackRef.current
              ? sampleCellDetails(activePackRef.current, rc.row, rc.col)
              : undefined;
          setInspected({
            kind: 'station',
            lat: found.lat,
            lon: found.lon,
            row: rc?.row,
            col: rc?.col,
            cellValues,
            station: found,
          });
          return;
        }
      }

      if (!gridSpec) return;
      const { lng, lat } = e.lngLat;
      const rc = latLonToGridRC(lat, lng, gridSpec);
      if (!rc.inBounds || !activePackRef.current) return;
      const cellValues = sampleCellDetails(activePackRef.current, rc.row, rc.col);
      if (cellValues.ensemble_p50 == null) return; // Outside Thailand land mask
      setInspected({
        kind: 'grid',
        lat,
        lon: lng,
        row: rc.row,
        col: rc.col,
        cellValues,
      });
    };

    map.on('click', handleClick);
    return () => {
      map.off('click', handleClick);
    };
  }, [mapReady, gridSpec]);

  return (
    <div className="absolute inset-0">
      <div ref={mapContainerRef} className="w-full h-full" />

      {manifest && (
        <>
          <MapControls
            basemap={basemap}
            onSelectBasemap={setBasemap}
            activeLayer={activeLayer}
            onSelectLayer={setActiveLayer}
            showStations={showStations}
            onToggleStations={() => setShowStations((s) => !s)}
            opacity={opacity}
            onChangeOpacity={setOpacity}
            gridReady={Boolean(latestGridPack)}
            gridLoading={gridPackLoading}
            historyEntries={historyEntries}
            selectedHistoryIdx={effectiveHistoryIdx}
            onSelectHistoryIdx={(idx) => {
              setIsPlaying(false);
              setSelectedHistoryIdx(idx);
            }}
            isPlaying={isPlaying}
            onTogglePlay={() => setIsPlaying((p) => !p)}
            isHistoryFallbackToEnsemble={isHistoryFallbackToEnsemble}
          />

          {/* Subtle status hint on wide desktop when inspector is closed */}
          {!inspected && (
            <div className="hidden xl:flex absolute top-3 right-14 z-10 px-3 py-1.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-overlay)] backdrop-blur-sm text-xs text-[var(--text-secondary)]">
              {latestGridPack ? t.map.gridReady : t.map.loadingGrid}
            </div>
          )}

          <InspectorPanel
            target={inspected}
            activeTsUtc={activeTsUtc}
            onClose={() => setInspected(null)}
          />
        </>
      )}

      {loading && !manifest && (
        <div className="absolute inset-0 z-30 flex items-center justify-center bg-[var(--bg-page)]/90 text-sm text-[var(--text-secondary)]">
          {t.controls.loading}
        </div>
      )}

      {error && !manifest && (
        <div className="absolute inset-0 z-30 flex flex-col items-center justify-center gap-3 p-6 text-center bg-[var(--bg-page)]">
          <div className="text-sm font-medium">{t.controls.errorTitle}</div>
          <div className="text-xs text-[var(--text-muted)] font-mono-num">{error}</div>
          <button
            type="button"
            onClick={reloadAll}
            className="px-4 py-2 rounded-lg bg-[var(--btn-primary-bg)] text-[var(--btn-primary-fg)] text-xs font-medium cursor-pointer"
          >
            {t.controls.retry}
          </button>
        </div>
      )}
    </div>
  );
}
