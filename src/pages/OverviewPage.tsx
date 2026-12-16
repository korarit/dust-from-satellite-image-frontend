import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import maplibregl from 'maplibre-gl';
import { ArrowRight } from 'lucide-react';
import { useData } from '../contexts/DataContext';
import { useI18n } from '../contexts/I18nContext';
import { useTheme } from '../contexts/ThemeContext';
import type { RegionKey } from '../types/r2';
import { getAqiBand, REGION_META } from '../utils/aqi';
import { buildMercatorProjectionLUT } from '../utils/geo';
import { drawMaskedOverlayToCanvas, refreshCanvasSource } from '../utils/gridRenderer';
import { AqiBadge } from '../components/ui/AqiBadge';
import { GistdaWinRateSection } from '../components/ui/GistdaWinRateSection';

function OverviewMapPreview() {
  const { manifest, gridSpec, stationsLatest } = useData();
  const { theme } = useTheme();
  const { t, formatBangkokTime } = useI18n();
  const navigate = useNavigate();
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const overlayCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const [mapReady, setMapReady] = useState(false);
  const [previewBasemap, setPreviewBasemap] = useState<'osm' | 'satellite'>('osm');

  const lut = useMemo(
    () => (gridSpec ? buildMercatorProjectionLUT(gridSpec, 512) : null),
    [gridSpec]
  );

  useEffect(() => {
    const el = containerRef.current;
    if (!el || mapRef.current) return;

    const map = new maplibregl.Map({
      container: el,
      interactive: false,
      attributionControl: false,
      style: {
        version: 8,
        sources: {
          osm: {
            type: 'raster',
            tiles: ['https://tile.openstreetmap.org/{z}/{x}/{y}.png'],
            tileSize: 256,
          },
          'esri-satellite': {
            type: 'raster',
            tiles: [
              'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
            ],
            tileSize: 256,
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
      },
      center: [101.2, 13.1],
      zoom: 4.7,
    });

    let cancelled = false;

    map.on('load', () => {
      if (cancelled) return;
      if (manifest) {
        const coords = lut?.coordinates ?? (() => {
          const [[swLat, swLon], [neLat, neLon]] = manifest.overlay_bounds_wgs84;
          return [
            [swLon, neLat],
            [neLon, neLat],
            [neLon, swLat],
            [swLon, swLat],
          ] as [[number, number], [number, number], [number, number], [number, number]];
        })();
        if (!overlayCanvasRef.current) {
          const canvas = document.createElement('canvas');
          canvas.width = lut?.outWidth ?? 512;
          canvas.height = lut?.outHeight ?? 942;
          overlayCanvasRef.current = canvas;
        }
        map.addSource('preview-overlay', {
          type: 'canvas',
          canvas: overlayCanvasRef.current,
          animate: false,
          coordinates: coords,
        });
        map.addLayer({
          id: 'preview-overlay-layer',
          type: 'raster',
          source: 'preview-overlay',
          paint: { 'raster-opacity': 0.82 },
        });
      }
      if (stationsLatest) {
        map.addSource('preview-stations', {
          type: 'geojson',
          data: {
            type: 'FeatureCollection',
            features: stationsLatest.stations.map((s) => ({
              type: 'Feature',
              geometry: { type: 'Point', coordinates: [s.lon, s.lat] },
              properties: {
                color: getAqiBand(s.observed?.pm25 ?? s.predicted?.ensemble?.p50).mapColor,
              },
            })),
          },
        });
        map.addLayer({
          id: 'preview-stations-layer',
          type: 'circle',
          source: 'preview-stations',
          paint: {
            'circle-radius': 2.5,
            'circle-color': ['get', 'color'],
            'circle-stroke-width': 0.8,
            'circle-stroke-color': '#ffffff',
          },
        });
      }
      map.setLayoutProperty(
        'basemap-osm',
        'visibility',
        previewBasemap === 'osm' ? 'visible' : 'none'
      );
      map.setLayoutProperty(
        'basemap-satellite',
        'visibility',
        previewBasemap === 'satellite' ? 'visible' : 'none'
      );
      if (theme === 'dark') {
        map.setPaintProperty('basemap-osm', 'raster-brightness-max', 0.68);
        map.setPaintProperty('basemap-osm', 'raster-saturation', -0.25);
      }
      setMapReady(true);
    });

    mapRef.current = map;
    return () => {
      cancelled = true;
      map.remove();
      mapRef.current = null;
      setMapReady(false);
    };
  }, [manifest, stationsLatest]);

  useEffect(() => {
    const map = mapRef.current;
    const canvas = overlayCanvasRef.current;
    if (!map || !mapReady || !manifest || !lut || !canvas) return;
    let cancelled = false;
    drawMaskedOverlayToCanvas(manifest.paths.latest_overlay_png, lut, canvas)
      .then((drawn) => {
        if (cancelled || !drawn) return;
        refreshCanvasSource(map, 'preview-overlay', lut.coordinates);
      })
      .catch(() => {
        // Ignore preview fetch errors
      });
    return () => {
      cancelled = true;
    };
  }, [mapReady, manifest, lut]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !map.isStyleLoaded()) return;
    if (map.getLayer('basemap-osm') && map.getLayer('basemap-satellite')) {
      map.setLayoutProperty(
        'basemap-osm',
        'visibility',
        previewBasemap === 'osm' ? 'visible' : 'none'
      );
      map.setLayoutProperty(
        'basemap-satellite',
        'visibility',
        previewBasemap === 'satellite' ? 'visible' : 'none'
      );
      map.setPaintProperty('basemap-osm', 'raster-brightness-max', theme === 'dark' ? 0.68 : 1.0);
      map.setPaintProperty('basemap-osm', 'raster-saturation', theme === 'dark' ? -0.25 : 0.0);
    }
  }, [theme, previewBasemap]);

  return (
    <div
      onClick={() => navigate('/map')}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => e.key === 'Enter' && navigate('/map')}
      className="group relative rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] overflow-hidden cursor-pointer"
    >
      <div className="px-4 py-3 border-b border-[var(--border-hairline)] flex items-center justify-between gap-2">
        <div>
          <h2 className="text-sm font-semibold">{t.overview.mapPreviewTitle}</h2>
          <p className="text-xs text-[var(--text-secondary)] mt-0.5">
            {t.overview.mapPreviewSubtitle}
          </p>
        </div>
        <ArrowRight className="w-4 h-4 text-[var(--text-muted)] group-hover:translate-x-0.5 transition-transform shrink-0" />
      </div>
      <div className="relative h-[340px] sm:h-[400px] w-full">
        <div ref={containerRef} className="w-full h-full" />
        <div
          className="absolute top-3 right-3 z-10 p-0.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-overlay)] inline-flex gap-0.5"
          onClick={(e) => e.stopPropagation()}
        >
          <button
            type="button"
            onClick={() => setPreviewBasemap('osm')}
            className={`px-2 py-1 rounded-md text-[11px] font-medium cursor-pointer ${
              previewBasemap === 'osm'
                ? 'bg-[var(--btn-primary-bg)] text-[var(--btn-primary-fg)]'
                : 'text-[var(--text-secondary)]'
            }`}
          >
            OSM
          </button>
          <button
            type="button"
            onClick={() => setPreviewBasemap('satellite')}
            className={`px-2 py-1 rounded-md text-[11px] font-medium cursor-pointer ${
              previewBasemap === 'satellite'
                ? 'bg-[var(--btn-primary-bg)] text-[var(--btn-primary-fg)]'
                : 'text-[var(--text-secondary)]'
            }`}
          >
            Esri
          </button>
        </div>
        {manifest && (
          <div className="absolute bottom-3 left-3 px-2.5 py-1 rounded-md border border-[var(--border-hairline)] bg-[var(--bg-overlay)] text-[11px] font-mono-num">
            {formatBangkokTime(manifest.grid_ts_utc, true)} ICT
          </div>
        )}
      </div>
    </div>
  );
}

export function OverviewPage() {
  const { manifest, adminSummary, stationsLatest, loading, error, reloadAll } = useData();
  const { locale, t, formatBangkokTime } = useI18n();

  if (loading && !manifest) {
    return (
      <div className="max-w-[1280px] mx-auto px-4 sm:px-6 py-12 text-sm text-[var(--text-secondary)]">
        {t.controls.loading}
      </div>
    );
  }

  if (error && !manifest) {
    return (
      <div className="max-w-[1280px] mx-auto px-4 sm:px-6 py-16 text-center space-y-3">
        <p className="text-sm font-medium">{t.controls.errorTitle}</p>
        <p className="text-xs text-[var(--text-muted)] font-mono-num">{error}</p>
        <button
          type="button"
          onClick={reloadAll}
          className="px-4 py-2 rounded-lg bg-[var(--btn-primary-bg)] text-[var(--btn-primary-fg)] text-xs font-medium cursor-pointer"
        >
          {t.controls.retry}
        </button>
      </div>
    );
  }

  const kpis = manifest?.national_kpis;
  const meanBand = getAqiBand(kpis?.mean);
  const regionsObj = adminSummary?.models?.ensemble?.regions;
  const regionEntries = regionsObj
    ? (Object.entries(regionsObj) as [RegionKey, NonNullable<typeof regionsObj>[RegionKey]][]).sort(
        (a, b) => b[1].mean - a[1].mean
      )
    : [];

  return (
    <div className="max-w-[1280px] mx-auto px-4 sm:px-6 py-6 sm:py-10 space-y-12">
      {/* Asymmetric Editorial Hero */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-8 items-start">
        <div className="lg:col-span-7 space-y-6">
          <div className="space-y-3">
            <div className="text-xs font-medium tracking-wide text-[var(--accent)]">
              {t.overview.eyebrow}
            </div>
            <h1 className="text-2xl sm:text-4xl font-bold tracking-tight leading-tight">
              {t.overview.headline}
            </h1>
            <p className="text-sm sm:text-base text-[var(--text-secondary)] leading-relaxed max-w-2xl">
              {t.overview.subheadline}
            </p>
          </div>

          {/* Primary National Status Card */}
          {kpis && (
            <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] divide-y divide-[var(--border-hairline)]">
              <div className="p-4 sm:p-5 flex flex-wrap items-center justify-between gap-4">
                <div>
                  <div className="text-xs text-[var(--text-secondary)]">
                    {t.overview.nationalMeanLabel}
                  </div>
                  <div className="mt-1 flex items-baseline gap-2">
                    <span className="text-4xl sm:text-5xl font-bold font-mono-num tracking-tight">
                      {kpis.mean.toFixed(1)}
                    </span>
                    <span className="text-sm text-[var(--text-muted)]">µg/m³</span>
                  </div>
                </div>
                <div className="space-y-1.5 text-left sm:text-right">
                  <AqiBadge pm25={kpis.mean} />
                  <div className="text-xs text-[var(--text-secondary)] max-w-[260px]">
                    {locale === 'th' ? meanBand.adviceTh : meanBand.adviceEn}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 divide-x divide-y sm:divide-y-0 divide-[var(--border-hairline)]">
                <div className="p-3.5 sm:p-4">
                  <div className="text-[11px] text-[var(--text-muted)]">
                    {t.overview.nationalP95Label}
                  </div>
                  <div className="mt-1 text-lg font-semibold font-mono-num">
                    {kpis.p95.toFixed(1)} <span className="text-[11px] font-normal text-[var(--text-muted)]">µg/m³</span>
                  </div>
                </div>
                <div className="p-3.5 sm:p-4">
                  <div className="text-[11px] text-[var(--text-muted)]">
                    {t.overview.nationalMaxLabel}
                  </div>
                  <div className="mt-1 text-lg font-semibold font-mono-num">
                    {kpis.max.toFixed(1)} <span className="text-[11px] font-normal text-[var(--text-muted)]">µg/m³</span>
                  </div>
                </div>
                <div className="p-3.5 sm:p-4">
                  <div className="text-[11px] text-[var(--text-muted)]">
                    {t.overview.highRiskPctLabel}
                  </div>
                  <div className="mt-1 text-lg font-semibold font-mono-num">
                    {kpis.pct_high_risk_gt_37_5.toFixed(1)}%
                  </div>
                </div>
                <div className="p-3.5 sm:p-4">
                  <div className="text-[11px] text-[var(--text-muted)]">
                    {t.overview.stationsCountLabel}
                  </div>
                  <div className="mt-1 text-lg font-semibold font-mono-num">
                    {stationsLatest?.n_stations ?? '—'}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Action Buttons + Timestamp */}
          <div className="flex flex-wrap items-center gap-3">
            <Link
              to="/map"
              className="h-11 px-5 rounded-lg bg-[var(--btn-primary-bg)] text-[var(--btn-primary-fg)] text-sm font-medium inline-flex items-center gap-2 hover:opacity-90 transition-opacity"
            >
              <span>{t.overview.ctaMap}</span>
              <ArrowRight className="w-4 h-4" />
            </Link>
            <Link
              to="/validation"
              className="h-11 px-5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-sm font-medium inline-flex items-center hover:bg-[var(--bg-subtle)] transition-colors"
            >
              {t.overview.ctaValidation}
            </Link>
            {manifest && (
              <span className="text-xs text-[var(--text-muted)] font-mono-num">
                {t.controls.updatedAt}: {formatBangkokTime(manifest.updated_at_utc, true)} ICT
              </span>
            )}
          </div>
        </div>

        {/* Right Preview Map */}
        <div className="lg:col-span-5">
          <OverviewMapPreview />
        </div>
      </section>

      {/* Live Win Rate vs. GISTDA (Current + 24h Station-Hours) */}
      <GistdaWinRateSection showValidationLink />

      {/* Regional Breakdown Section */}
      {regionEntries.length > 0 && (
        <section className="space-y-4">
          <div>
            <h2 className="text-lg sm:text-xl font-semibold tracking-tight">
              {t.overview.regionalTitle}
            </h2>
            <p className="text-xs sm:text-sm text-[var(--text-secondary)] mt-0.5">
              {t.overview.regionalSubtitle}
            </p>
          </div>

          {/* Desktop Table */}
          <div className="hidden md:block rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] overflow-hidden">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-[var(--border-hairline)] text-left text-xs text-[var(--text-muted)] bg-[var(--bg-page)]/50">
                  <th className="py-3 px-4 font-medium">{t.overview.regionCol}</th>
                  <th className="py-3 px-4 font-medium">{t.overview.statusCol}</th>
                  <th className="py-3 px-4 font-medium text-right">{t.overview.meanCol}</th>
                  <th className="py-3 px-4 font-medium text-right">{t.overview.p95Col}</th>
                  <th className="py-3 px-4 font-medium text-right">{t.overview.maxCol}</th>
                  <th className="py-3 px-4 font-medium text-right">{t.overview.riskCol}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-hairline)]">
                {regionEntries.map(([rKey, stats]) => (
                  <tr key={rKey} className="hover:bg-[var(--bg-page)]/60 transition-colors">
                    <td className="py-3.5 px-4 font-medium">
                      {locale === 'th' ? REGION_META[rKey].nameTh : REGION_META[rKey].nameEn}
                    </td>
                    <td className="py-3.5 px-4">
                      <AqiBadge pm25={stats.mean} compact />
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono-num font-semibold">
                      {stats.mean.toFixed(1)}
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono-num text-[var(--text-secondary)]">
                      {stats.p95.toFixed(1)}
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono-num text-[var(--text-secondary)]">
                      {stats.max.toFixed(1)}
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono-num">
                      {stats.pct_high_risk_gt_37_5.toFixed(1)}%
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Mobile Card Stack */}
          <div className="md:hidden grid grid-cols-1 gap-2.5">
            {regionEntries.map(([rKey, stats]) => (
              <div
                key={rKey}
                className="p-3.5 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] space-y-2"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-sm">
                    {locale === 'th' ? REGION_META[rKey].nameTh : REGION_META[rKey].nameEn}
                  </span>
                  <AqiBadge pm25={stats.mean} compact />
                </div>
                <div className="grid grid-cols-4 gap-2 pt-1 text-xs">
                  <div>
                    <div className="text-[10px] text-[var(--text-muted)]">{t.overview.meanCol}</div>
                    <div className="font-mono-num font-semibold">{stats.mean.toFixed(1)}</div>
                  </div>
                  <div>
                    <div className="text-[10px] text-[var(--text-muted)]">{t.overview.p95Col}</div>
                    <div className="font-mono-num">{stats.p95.toFixed(1)}</div>
                  </div>
                  <div>
                    <div className="text-[10px] text-[var(--text-muted)]">{t.overview.maxCol}</div>
                    <div className="font-mono-num">{stats.max.toFixed(1)}</div>
                  </div>
                  <div>
                    <div className="text-[10px] text-[var(--text-muted)]">{t.overview.riskCol}</div>
                    <div className="font-mono-num">{stats.pct_high_risk_gt_37_5.toFixed(1)}%</div>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Editorial 3-Column Narrative (Hairline Top Rules, Zero Icon Slop) */}
      <section className="space-y-5">
        <h2 className="text-lg sm:text-xl font-semibold tracking-tight">{t.overview.storyTitle}</h2>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          {t.overview.storyCards.map((card, idx) => (
            <div
              key={card.title}
              className="pt-4 border-t border-[var(--border-strong)] space-y-2"
            >
              <div className="text-xs font-mono-num text-[var(--text-muted)]">
                0{idx + 1}
              </div>
              <h3 className="text-base font-semibold">{card.title}</h3>
              <p className="text-sm text-[var(--text-secondary)] leading-relaxed">{card.body}</p>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
