import proj4 from 'proj4';
import type { GridSpec } from '../types/r2';

const UTM47N_PROJ = '+proj=utm +zone=47 +datum=WGS84 +units=m +no_defs';
const WGS84_PROJ = 'EPSG:4326';
const MERCATOR_PROJ = 'EPSG:3857';

/**
 * Canonical 2km Thailand master grid specification matching `dust-predtion-inference/assets/grid_spec.json`.
 * Used automatically if remote `v1/meta/grid_spec.json` is missing or mismatched with packed binary byte lengths.
 */
export const CANONICAL_THAILAND_GRID_SPEC: GridSpec = {
  version: '1.0',
  crs: 'EPSG:32647',
  width: 437,
  height: 825,
  dx: 2000.0,
  dy: -2000.0,
  origin_x: 327670.4,
  origin_y_top: 2268201.8,
  n_valid_cells: 276317,
  bbox_wgs84: {
    lat_min: 5.60332,
    lat_max: 20.39996,
    lon_min: 97.40006,
    lon_max: 105.59986,
  },
};

export function resolveGridSpec(remote: GridSpec | null, channelByteLength?: number): GridSpec {
  if (remote && remote.width > 0 && remote.height > 0) {
    const expectedBytes = remote.width * remote.height * 2;
    if (!channelByteLength || expectedBytes === channelByteLength) {
      return remote;
    }
  }
  return CANONICAL_THAILAND_GRID_SPEC;
}

export function latLonToGridRC(
  lat: number,
  lon: number,
  spec: GridSpec
): { row: number; col: number; inBounds: boolean } {
  const [ux, uy] = proj4(WGS84_PROJ, UTM47N_PROJ, [lon, lat]);
  const col = Math.round((ux - spec.origin_x) / spec.dx);
  const row = Math.round((uy - spec.origin_y_top) / spec.dy);
  const inBounds = row >= 0 && row < spec.height && col >= 0 && col < spec.width;
  return { row, col, inBounds };
}

export function gridRCToLatLon(row: number, col: number, spec: GridSpec): [number, number] {
  const ux = spec.origin_x + col * spec.dx;
  const uy = spec.origin_y_top + row * spec.dy;
  const [lon, lat] = proj4(UTM47N_PROJ, WGS84_PROJ, [ux, uy]);
  return [lat, lon];
}

export interface MercatorProjectionLUT {
  outWidth: number;
  outHeight: number;
  /** MapLibre image coordinates: [topLeft, topRight, bottomRight, bottomLeft] as [lon, lat] */
  coordinates: [[number, number], [number, number], [number, number], [number, number]];
  /** Flat index into (height * width) raster, or -1 if out of bounds */
  srcIndices: Int32Array;
}

/**
 * Precomputes an exact Web Mercator (EPSG:3857) -> UTM47N (row, col) lookup table once per GridSpec,
 * mirroring `render_overlay_png_3857()` in `dust-predtion-inference/src/export/grid_outputs.py`.
 * Subsequent layer/channel/timeline renders take <10ms on CPU.
 */
export function buildMercatorProjectionLUT(spec: GridSpec, outWidth = 512): MercatorProjectionLUT {
  const { width: w, height: h, origin_x: ox, origin_y_top: oyTop, dx, dy } = spec;
  const cornersUx = [ox - dx * 0.5, ox + (w - 0.5) * dx, ox - dx * 0.5, ox + (w - 0.5) * dx];
  const cornersUy = [oyTop - dy * 0.5, oyTop - dy * 0.5, oyTop + (h - 0.5) * dy, oyTop + (h - 0.5) * dy];

  let xMin = Infinity;
  let xMax = -Infinity;
  let yMin = Infinity;
  let yMax = -Infinity;

  for (let i = 0; i < 4; i++) {
    const [lon, lat] = proj4(UTM47N_PROJ, WGS84_PROJ, [cornersUx[i], cornersUy[i]]);
    const [mx, my] = proj4(WGS84_PROJ, MERCATOR_PROJ, [lon, lat]);
    if (mx < xMin) xMin = mx;
    if (mx > xMax) xMax = mx;
    if (my < yMin) yMin = my;
    if (my > yMax) yMax = my;
  }

  const aspect = (yMax - yMin) / Math.max(xMax - xMin, 1);
  const outHeight = Math.max(16, Math.round(outWidth * aspect));
  const pxStep = (xMax - xMin) / outWidth;
  const pyStep = (yMax - yMin) / outHeight;

  const srcIndices = new Int32Array(outWidth * outHeight);
  srcIndices.fill(-1);

  for (let pyIdx = 0; pyIdx < outHeight; pyIdx++) {
    const my = yMax - (pyIdx + 0.5) * pyStep;
    const rowBase = pyIdx * outWidth;
    for (let pxIdx = 0; pxIdx < outWidth; pxIdx++) {
      const mx = xMin + (pxIdx + 0.5) * pxStep;
      const [ux, uy] = proj4(MERCATOR_PROJ, UTM47N_PROJ, [mx, my]);
      const qCol = Math.round((ux - ox) / dx);
      const qRow = Math.round((uy - oyTop) / dy);
      if (qRow >= 0 && qRow < h && qCol >= 0 && qCol < w) {
        srcIndices[rowBase + pxIdx] = qRow * w + qCol;
      }
    }
  }

  const [swLon, swLat] = proj4(MERCATOR_PROJ, WGS84_PROJ, [xMin, yMin]);
  const [neLon, neLat] = proj4(MERCATOR_PROJ, WGS84_PROJ, [xMax, yMax]);

  return {
    outWidth,
    outHeight,
    coordinates: [
      [swLon, neLat],
      [neLon, neLat],
      [neLon, swLat],
      [swLon, swLat],
    ],
    srcIndices,
  };
}

export function haversineKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const toRad = Math.PI / 180;
  const dLat = (lat2 - lat1) * toRad;
  const dLon = (lon2 - lon1) * toRad;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(lat1 * toRad) * Math.cos(lat2 * toRad) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
  return 6371 * (2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)));
}
