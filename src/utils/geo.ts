import proj4 from 'proj4';
import type { GridSpec } from '../types/r2';
import { getThailandLandMask, isThailandLandMaskApplicable } from './thailandLandMask';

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
  /** Flat index into (height * width) raster, or -1 if out of bounds / outside Thailand land */
  srcIndices: Int32Array;
  /** Compacted output pixel indices (within [0, outWidth * outHeight)) inside Thailand land */
  activeOutPixels: Uint32Array;
  /** Compacted source raster indices matching activeOutPixels 1:1 */
  activeSrcIndices: Uint32Array;
}

const lutCache = new Map<string, MercatorProjectionLUT>();

// WGS84 -> UTM Zone 47N (EPSG:32647) scalar projection constants
const MERCATOR_R = 6378137.0;
const DEG2RAD = Math.PI / 180;
const WGS84_A = 6378137.0;
const WGS84_F = 1 / 298.257223563;
const WGS84_E2 = 2 * WGS84_F - WGS84_F * WGS84_F;
const WGS84_EP2 = WGS84_E2 / (1 - WGS84_E2);
const UTM_K0 = 0.9996;
const UTM47_LON0 = 99.0 * DEG2RAD;
const E4 = WGS84_E2 * WGS84_E2;
const E6 = E4 * WGS84_E2;
const M0 = 1 - WGS84_E2 / 4 - (3 * E4) / 64 - (5 * E6) / 256;
const M2 = (3 * WGS84_E2) / 8 + (3 * E4) / 32 + (45 * E6) / 1024;
const M4 = (15 * E4) / 256 + (45 * E6) / 1024;
const M6 = (35 * E6) / 3072;

/**
 * Precomputes an exact Web Mercator (EPSG:3857) -> UTM47N (row, col) lookup table once per GridSpec,
 * cached across views and pre-compacted to Thailand terrestrial cells for sub-3ms frame renders.
 */
export function buildMercatorProjectionLUT(spec: GridSpec, outWidth = 512): MercatorProjectionLUT {
  const cacheKey = `${spec.width}x${spec.height}:${spec.origin_x}:${spec.origin_y_top}:${spec.dx}:${spec.dy}:${spec.crs ?? 'EPSG:32647'}:${outWidth}`;
  const cached = lutCache.get(cacheKey);
  if (cached) return cached;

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

  const totalPixels = outWidth * outHeight;
  const srcIndices = new Int32Array(totalPixels);
  srcIndices.fill(-1);
  const tmpOut = new Uint32Array(totalPixels);
  const tmpSrc = new Uint32Array(totalPixels);
  let activeCount = 0;

  const applyLandMask = isThailandLandMaskApplicable(spec);
  const landMask = applyLandMask ? getThailandLandMask() : null;
  const useFastScalarUtm47 = !spec.crs || spec.crs === 'EPSG:32647';

  if (useFastScalarUtm47) {
    const dLon = new Float64Array(outWidth);
    for (let pxIdx = 0; pxIdx < outWidth; pxIdx++) {
      dLon[pxIdx] = (xMin + (pxIdx + 0.5) * pxStep) / MERCATOR_R - UTM47_LON0;
    }

    for (let pyIdx = 0; pyIdx < outHeight; pyIdx++) {
      const my = yMax - (pyIdx + 0.5) * pyStep;
      const phi = 2 * Math.atan(Math.exp(my / MERCATOR_R)) - Math.PI / 2;
      const sinP = Math.sin(phi);
      const cosP = Math.cos(phi);
      const tanP = sinP / cosP;
      const N = WGS84_A / Math.sqrt(1 - WGS84_E2 * sinP * sinP);
      const T = tanP * tanP;
      const C = WGS84_EP2 * cosP * cosP;
      const M =
        WGS84_A *
        (M0 * phi - M2 * Math.sin(2 * phi) + M4 * Math.sin(4 * phi) - M6 * Math.sin(6 * phi));
      const rowBase = pyIdx * outWidth;

      for (let pxIdx = 0; pxIdx < outWidth; pxIdx++) {
        const A = dLon[pxIdx] * cosP;
        const A2 = A * A;
        const A3 = A2 * A;
        const A4 = A2 * A2;
        const A5 = A4 * A;
        const A6 = A4 * A2;
        const ux =
          500000.0 +
          UTM_K0 *
            N *
            (A +
              ((1 - T + C) * A3) / 6 +
              ((5 - 18 * T + T * T + 72 * C - 58 * WGS84_EP2) * A5) / 120);
        const uy =
          UTM_K0 *
          (M +
            N *
              tanP *
              (A2 / 2 +
                ((5 - T + 9 * C + 4 * C * C) * A4) / 24 +
                ((61 - 58 * T + T * T + 600 * C - 330 * WGS84_EP2) * A6) / 720));
        const qCol = Math.round((ux - ox) / dx);
        const qRow = Math.round((uy - oyTop) / dy);
        if (qRow >= 0 && qRow < h && qCol >= 0 && qCol < w) {
          const idx = qRow * w + qCol;
          if (!landMask || landMask[idx] === 1) {
            const outIdx = rowBase + pxIdx;
            srcIndices[outIdx] = idx;
            tmpOut[activeCount] = outIdx;
            tmpSrc[activeCount] = idx;
            activeCount++;
          }
        }
      }
    }
  } else {
    for (let pyIdx = 0; pyIdx < outHeight; pyIdx++) {
      const my = yMax - (pyIdx + 0.5) * pyStep;
      const rowBase = pyIdx * outWidth;
      for (let pxIdx = 0; pxIdx < outWidth; pxIdx++) {
        const mx = xMin + (pxIdx + 0.5) * pxStep;
        const [ux, uy] = proj4(MERCATOR_PROJ, UTM47N_PROJ, [mx, my]);
        const qCol = Math.round((ux - ox) / dx);
        const qRow = Math.round((uy - oyTop) / dy);
        if (qRow >= 0 && qRow < h && qCol >= 0 && qCol < w) {
          const idx = qRow * w + qCol;
          if (!landMask || landMask[idx] === 1) {
            const outIdx = rowBase + pxIdx;
            srcIndices[outIdx] = idx;
            tmpOut[activeCount] = outIdx;
            tmpSrc[activeCount] = idx;
            activeCount++;
          }
        }
      }
    }
  }

  const [swLon, swLat] = proj4(MERCATOR_PROJ, WGS84_PROJ, [xMin, yMin]);
  const [neLon, neLat] = proj4(MERCATOR_PROJ, WGS84_PROJ, [xMax, yMax]);

  const result: MercatorProjectionLUT = {
    outWidth,
    outHeight,
    coordinates: [
      [swLon, neLat],
      [neLon, neLat],
      [neLon, swLat],
      [swLon, swLat],
    ],
    srcIndices,
    activeOutPixels: tmpOut.slice(0, activeCount),
    activeSrcIndices: tmpSrc.slice(0, activeCount),
  };

  lutCache.set(cacheKey, result);
  if (lutCache.size > 4) {
    const oldest = lutCache.keys().next().value;
    if (oldest) lutCache.delete(oldest);
  }
  return result;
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
