import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import maplibregl from 'maplibre-gl';
import { Loader2, LocateFixed } from 'lucide-react';
import { useData } from '../contexts/DataContext';
import { useI18n } from '../contexts/I18nContext';
import { useTheme } from '../contexts/ThemeContext';
import type { DecodedGridPack, StationLatestRecord } from '../types/r2';
import { getAqiBand } from '../utils/aqi';
import {
  buildMercatorProjectionLUT,
  haversineKm,
  latLonToGridRC,
} from '../utils/geo';
import {
  drawMaskedOverlayToCanvas,
  getStageForLayer,
  refreshCanvasSource,
  renderLayerToCanvas,
  sampleCellDetails,
  type MapLayerId,
} from '../utils/gridRenderer';
import { isThailandLandCell } from '../utils/thailandLandMask';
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
  const overlayCanvasRef = useRef<HTMLCanvasElement | null>(null);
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
  const [userLocation, setUserLocation] = useState<{
    lat: number;
    lon: number;
    accuracyM: number;
  } | null>(null);
  const [gpsLoading, setGpsLoading] = useState(false);
  const [gpsError, setGpsError] = useState<string | null>(null);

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

  // Mount CanvasSource overlay + GeoJSON stations layer
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady || !manifest) return;

    const coords = lut?.coordinates ?? (() => {
      const [[swLat, swLon], [neLat, neLon]] = manifest.overlay_bounds_wgs84;
      return [
        [swLon, neLat],
        [neLon, neLat],
        [neLon, swLat],
        [swLon, swLat],
      ] as [[number, number], [number, number], [number, number], [number, number]];
    })();

    if (!map.getSource('pm25-overlay')) {
      if (!overlayCanvasRef.current) {
        const canvas = document.createElement('canvas');
        canvas.width = lut?.outWidth ?? 512;
        canvas.height = lut?.outHeight ?? 942;
        overlayCanvasRef.current = canvas;
      }
      map.addSource('pm25-overlay', {
        type: 'canvas',
        canvas: overlayCanvasRef.current,
        animate: false,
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
          'circle-radius': ['interpolate', ['linear'], ['zoom'], 5, 5.5, 9, 9],
          'circle-color': ['get', 'color'],
          'circle-stroke-width': 1.8,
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

    if (!map.getSource('user-location')) {
      map.addSource('user-location', {
        type: 'geojson',
        data: { type: 'FeatureCollection', features: [] },
      });
      map.addLayer({
        id: 'user-location-halo',
        type: 'circle',
        source: 'user-location',
        paint: {
          'circle-radius': 15,
          'circle-color': '#3B82F6',
          'circle-opacity': 0.22,
        },
      });
      map.addLayer({
        id: 'user-location-dot',
        type: 'circle',
        source: 'user-location',
        paint: {
          'circle-radius': 6.5,
          'circle-color': '#2563EB',
          'circle-stroke-width': 2.5,
          'circle-stroke-color': '#ffffff',
        },
      });
    }
  }, [mapReady, manifest]);

  // Update station GeoJSON data & visibility
  const activeStage = getStageForLayer(activeLayer);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;
    const src = map.getSource('air4thai-stations') as maplibregl.GeoJSONSource | undefined;
    if (src && stationsLatest) {
      src.setData({
        type: 'FeatureCollection',
        features: stationsLatest.stations.map((st) => {
          const fallbackPred =
            activeStage === 'stage1'
              ? st.predicted?.models?.stage1_ensemble?.p50 ?? st.predicted?.ensemble?.p50
              : st.predicted?.ensemble?.p50;
          const val = st.observed?.pm25 ?? fallbackPred ?? null;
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
  }, [mapReady, stationsLatest, showStations, activeStage]);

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
  const hasStage1Layer = Boolean(
    effectivePack?.channels.some((c) => c.name === 'stage1_ensemble_p50') ||
      manifest?.grid_pack_channels?.some((c) => c.name === 'stage1_ensemble_p50')
  );
  const hasStage1Quantiles = Boolean(
    effectivePack?.channels.some((c) => c.name === 'stage1_ensemble_p10') &&
      effectivePack?.channels.some((c) => c.name === 'stage1_ensemble_p90')
  );
  const hasChannel =
    effectivePack?.channels.some((c) => c.name === activeLayer) ||
    (activeLayer === 'ensemble_uncertainty' &&
      effectivePack?.channels.some((c) => c.name === 'ensemble_p10')) ||
    (activeLayer === 'stage1_ensemble_uncertainty' &&
      effectivePack?.channels.some((c) => c.name === 'stage1_ensemble_p10'));
  const renderLayerId: MapLayerId = hasChannel ? activeLayer : 'ensemble_p50';
  const isHistoryFallbackToEnsemble = !isLatestIdx && !hasChannel && activeLayer !== 'ensemble_p50';
  const activeTsUtc = isLatestIdx
    ? manifest?.grid_ts_utc ?? null
    : historyEntries[effectiveHistoryIdx]?.ts_utc ?? manifest?.grid_ts_utc ?? null;

  // Apply Thailand-land-masked fast preview PNG directly to CanvasSource until decoded grid pack takes over
  useEffect(() => {
    const map = mapRef.current;
    const canvas = overlayCanvasRef.current;
    if (!map || !mapReady || !manifest || !lut || !canvas || activePackRef.current) return;
    let cancelled = false;
    drawMaskedOverlayToCanvas(manifest.paths.latest_overlay_png, lut, canvas)
      .then((drawn) => {
        if (cancelled || !drawn || activePackRef.current) return;
        refreshCanvasSource(map, 'pm25-overlay', lut.coordinates);
      })
      .catch(() => {
        // Decoded grid pack will render the masked layer once loaded
      });
    return () => {
      cancelled = true;
    };
  }, [mapReady, manifest, lut]);

  // Render active decoded channel directly onto MapLibre CanvasSource
  useEffect(() => {
    activePackRef.current = effectivePack;
    const map = mapRef.current;
    const canvas = overlayCanvasRef.current;
    if (!map || !mapReady || !effectivePack || !lut || !canvas) return;

    if (renderLayerToCanvas(effectivePack, renderLayerId, lut, canvas)) {
      refreshCanvasSource(map, 'pm25-overlay', lut.coordinates);
    }
  }, [mapReady, effectivePack, renderLayerId, lut]);

  // Update user GPS marker GeoJSON
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;
    const src = map.getSource('user-location') as maplibregl.GeoJSONSource | undefined;
    if (!src) return;
    if (!userLocation) {
      src.setData({ type: 'FeatureCollection', features: [] });
      return;
    }
    src.setData({
      type: 'FeatureCollection',
      features: [
        {
          type: 'Feature',
          geometry: { type: 'Point', coordinates: [userLocation.lon, userLocation.lat] },
          properties: {},
        },
      ],
    });
  }, [mapReady, userLocation]);

  const findNearestStation = useCallback(
    (lat: number, lon: number): { station: StationLatestRecord; distKm: number } | undefined => {
      let best: StationLatestRecord | null = null;
      let bestDist = Infinity;
      for (const s of stationsRef.current) {
        const d = haversineKm(lat, lon, s.lat, s.lon);
        if (d < bestDist) {
          bestDist = d;
          best = s;
        }
      }
      return best ? { station: best, distKm: bestDist } : undefined;
    },
    []
  );

  const inspectStation = useCallback(
    (found: StationLatestRecord, flyToStation = false) => {
      const rc = gridSpec ? latLonToGridRC(found.lat, found.lon, gridSpec) : null;
      const cellValues =
        rc?.inBounds && activePackRef.current
          ? sampleCellDetails(activePackRef.current, rc.row, rc.col)
          : undefined;
      if (flyToStation && mapRef.current) {
        mapRef.current.flyTo({
          center: [found.lon, found.lat],
          zoom: Math.max(mapRef.current.getZoom(), 10.5),
          duration: 700,
        });
      }
      setInspected({
        kind: 'station',
        lat: found.lat,
        lon: found.lon,
        row: rc?.row,
        col: rc?.col,
        cellValues,
        station: found,
      });
    },
    [gridSpec]
  );

  const inspectGpsCoords = useCallback(
    (lat: number, lon: number, accuracyM: number) => {
      if (mapRef.current) {
        mapRef.current.flyTo({
          center: [lon, lat],
          zoom: Math.max(mapRef.current.getZoom(), 10.8),
          duration: 750,
        });
      }
      const rc = gridSpec ? latLonToGridRC(lat, lon, gridSpec) : null;
      const inLand = Boolean(
        rc?.inBounds && gridSpec && isThailandLandCell(rc.row, rc.col, gridSpec)
      );
      const cellValues =
        inLand && activePackRef.current && rc
          ? sampleCellDetails(activePackRef.current, rc.row, rc.col)
          : undefined;
      setInspected({
        kind: 'grid',
        lat,
        lon,
        row: rc?.row,
        col: rc?.col,
        cellValues,
        isGps: true,
        accuracyM,
        nearestStation: findNearestStation(lat, lon),
      });
    },
    [gridSpec, findNearestStation]
  );

  const handleLocateMe = useCallback(() => {
    setGpsError(null);
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setGpsError(t.map.gpsUnsupported);
      return;
    }
    setGpsLoading(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const next = {
          lat: pos.coords.latitude,
          lon: pos.coords.longitude,
          accuracyM: pos.coords.accuracy,
        };
        setUserLocation(next);
        setGpsLoading(false);
        inspectGpsCoords(next.lat, next.lon, next.accuracyM);
      },
      () => {
        setGpsLoading(false);
        setGpsError(t.map.gpsDenied);
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 }
    );
  }, [inspectGpsCoords, t.map.gpsDenied, t.map.gpsUnsupported]);

  // Click handler: station dot (with generous 36x36px mobile touch box) OR 2km grid cell
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;

    const handleClick = (e: maplibregl.MapMouseEvent) => {
      const hitPad = 18;
      const hitBox: [maplibregl.PointLike, maplibregl.PointLike] = [
        [e.point.x - hitPad, e.point.y - hitPad],
        [e.point.x + hitPad, e.point.y + hitPad],
      ];
      const stationFeatures = map.getLayer('air4thai-circles')
        ? map.queryRenderedFeatures(hitBox, { layers: ['air4thai-circles'] })
        : [];

      if (stationFeatures.length > 0) {
        let bestStation: StationLatestRecord | null = null;
        let bestPxDist = Infinity;
        for (const feat of stationFeatures) {
          const sid = feat.properties?.station_id;
          const found = stationsRef.current.find((s) => s.station_id === sid);
          if (!found) continue;
          const pt = map.project([found.lon, found.lat]);
          const d = Math.hypot(pt.x - e.point.x, pt.y - e.point.y);
          if (d < bestPxDist) {
            bestPxDist = d;
            bestStation = found;
          }
        }
        if (bestStation) {
          inspectStation(bestStation, false);
          return;
        }
      }

      if (!gridSpec) return;
      const { lng, lat } = e.lngLat;
      const rc = latLonToGridRC(lat, lng, gridSpec);
      if (!rc.inBounds || !activePackRef.current) return;
      if (!isThailandLandCell(rc.row, rc.col, gridSpec)) return; // Outside Thailand land mask
      const cellValues = sampleCellDetails(activePackRef.current, rc.row, rc.col);
      if (cellValues.ensemble_p50 == null) return;
      setInspected({
        kind: 'grid',
        lat,
        lon: lng,
        row: rc.row,
        col: rc.col,
        cellValues,
        nearestStation: findNearestStation(lat, lng),
      });
    };

    map.on('click', handleClick);
    return () => {
      map.off('click', handleClick);
    };
  }, [mapReady, gridSpec, inspectStation, findNearestStation]);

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
            hasStage1Layer={hasStage1Layer}
            hasStage1Quantiles={hasStage1Quantiles}
            showStations={showStations}
            onToggleStations={() => setShowStations((s) => !s)}
            stations={stationsLatest?.stations ?? []}
            onSelectStation={(st) => inspectStation(st, true)}
            userLocation={userLocation}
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

          {/* GPS Locate Button (Top-Right below Zoom Controls) */}
          {!inspected && (
            <button
              type="button"
              onClick={handleLocateMe}
              disabled={gpsLoading}
              title={t.map.gpsBtnLabel}
              aria-label={t.map.gpsBtnLabel}
              className={`absolute top-[86px] right-2.5 z-20 w-10 h-10 rounded-xl border shadow-sm flex items-center justify-center cursor-pointer transition-colors ${
                userLocation
                  ? 'border-[#2563EB] bg-[var(--bg-overlay)] text-[#2563EB] ring-2 ring-[#2563EB]/20'
                  : 'border-[var(--border-hairline)] bg-[var(--bg-overlay)] text-[var(--text-primary)] hover:bg-[var(--bg-surface)]'
              } backdrop-blur-sm`}
            >
              {gpsLoading ? (
                <Loader2 className="w-4 h-4 animate-spin text-[var(--accent)]" />
              ) : (
                <LocateFixed className="w-4 h-4" />
              )}
            </button>
          )}

          {/* Active GPS Coordinates Pill (Tap to re-inspect your location) */}
          {userLocation && !inspected && (
            <button
              type="button"
              onClick={() =>
                inspectGpsCoords(userLocation.lat, userLocation.lon, userLocation.accuracyM)
              }
              className="absolute top-[134px] right-2.5 z-10 px-2.5 py-1.5 rounded-lg border border-[#2563EB]/40 bg-[var(--bg-overlay)] backdrop-blur-sm shadow-sm text-2xs font-mono-num text-[var(--text-primary)] cursor-pointer hover:border-[#2563EB]"
            >
              {userLocation.lat.toFixed(4)}°N, {userLocation.lon.toFixed(4)}°E
            </button>
          )}

          {gpsError && (
            <div
              role="status"
              onClick={() => setGpsError(null)}
              className="absolute bottom-44 sm:bottom-20 left-3 right-3 sm:left-auto sm:right-3 sm:max-w-xs z-20 px-3 py-2 rounded-lg border border-rose-500/40 bg-[var(--bg-surface)] shadow-md text-xs text-[#E11D48] cursor-pointer"
            >
              {gpsError}
            </div>
          )}

          {/* Subtle status hint on wide desktop when inspector is closed */}
          {!inspected && (
            <div className="hidden xl:flex absolute top-3 right-14 z-10 px-3 py-1.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-overlay)] backdrop-blur-sm text-xs text-[var(--text-secondary)]">
              {latestGridPack ? t.map.gridReady : t.map.loadingGrid}
            </div>
          )}

          <InspectorPanel
            target={inspected}
            activeTsUtc={activeTsUtc}
            activeStage={activeStage}
            activePack={effectivePack}
            onSelectStation={(st) => inspectStation(st, true)}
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
