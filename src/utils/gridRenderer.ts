import type maplibregl from 'maplibre-gl';
import type { DecodedGridPack, GridChannelSpec } from '../types/r2';
import { fetchBufferWithFallback } from '../services/r2Client';
import type { MercatorProjectionLUT } from './geo';

export type MapLayerId =
  | 'ensemble_p50'
  | 'ensemble_uncertainty'
  | 'stage1_ensemble_p50'
  | 'stage1_ensemble_uncertainty'
  | 'ir_pinball_p50'
  | 'ir_hybrid_p50'
  | 'temporal_ir_net_p50'
  | 'st_sat_gnn_p50'
  | 'btd_15_13'
  | 'btd_13_07'
  | 'bt_b13'
  | 'cloud_occluded_flag';

export type InferenceStage = 'stage2' | 'stage1';

export function getStageForLayer(layerId: MapLayerId): InferenceStage {
  return layerId === 'stage1_ensemble_p50' || layerId === 'stage1_ensemble_uncertainty'
    ? 'stage1'
    : 'stage2';
}

export function isUncertaintyLayer(layerId: MapLayerId): boolean {
  return layerId === 'ensemble_uncertainty' || layerId === 'stage1_ensemble_uncertainty';
}

export interface ColorStop {
  value: number;
  rgba: [number, number, number, number];
}

const PM25_STOPS: ColorStop[] = [
  { value: 0, rgba: [0, 176, 240, 185] },
  { value: 15, rgba: [146, 208, 80, 195] },
  { value: 25, rgba: [250, 204, 21, 205] },
  { value: 37.5, rgba: [255, 124, 0, 220] },
  { value: 75, rgba: [239, 68, 68, 232] },
  { value: 150, rgba: [140, 0, 75, 242] },
];

const UNCERTAINTY_STOPS: ColorStop[] = [
  { value: 0, rgba: [20, 184, 166, 150] },
  { value: 12, rgba: [56, 189, 248, 175] },
  { value: 25, rgba: [245, 158, 11, 205] },
  { value: 45, rgba: [220, 38, 38, 230] },
];

// Dust RGB Red Index style: negative BTD (dust/smoke) -> warm amber/crimson
const BTD_15_13_STOPS: ColorStop[] = [
  { value: -6.0, rgba: [220, 38, 38, 220] },
  { value: -2.0, rgba: [249, 115, 22, 200] },
  { value: 0.0, rgba: [250, 204, 21, 175] },
  { value: 3.0, rgba: [56, 189, 248, 155] },
  { value: 8.0, rgba: [30, 64, 175, 155] },
];

// Hotspot / fire thermal contrast (BT13 - BT07): negative values = hotter 3.9um hotspot
const BTD_13_07_STOPS: ColorStop[] = [
  { value: -20.0, rgba: [239, 68, 68, 230] },
  { value: -8.0, rgba: [249, 115, 22, 205] },
  { value: -2.0, rgba: [250, 204, 21, 180] },
  { value: 2.0, rgba: [100, 116, 139, 130] },
  { value: 10.0, rgba: [15, 23, 42, 130] },
];

// Brightness temp BT13 (Kelvin): cold cloud tops bright cyan-white, warm surface dark amber
const BT13_STOPS: ColorStop[] = [
  { value: 210, rgba: [224, 242, 254, 220] },
  { value: 250, rgba: [56, 189, 248, 195] },
  { value: 280, rgba: [100, 116, 139, 165] },
  { value: 295, rgba: [217, 119, 6, 175] },
  { value: 315, rgba: [185, 28, 28, 210] },
];

function interpColor(val: number, stops: ColorStop[]): [number, number, number, number] {
  if (val <= stops[0].value) return stops[0].rgba;
  const last = stops[stops.length - 1];
  if (val >= last.value) return last.rgba;
  for (let i = 0; i < stops.length - 1; i++) {
    const a = stops[i];
    const b = stops[i + 1];
    if (val <= b.value) {
      const t = (val - a.value) / (b.value - a.value);
      return [
        Math.round(a.rgba[0] + (b.rgba[0] - a.rgba[0]) * t),
        Math.round(a.rgba[1] + (b.rgba[1] - a.rgba[1]) * t),
        Math.round(a.rgba[2] + (b.rgba[2] - a.rgba[2]) * t),
        Math.round(a.rgba[3] + (b.rgba[3] - a.rgba[3]) * t),
      ];
    }
  }
  return last.rgba;
}

export function getPm25Rgba(val: number): [number, number, number, number] {
  return interpColor(val, PM25_STOPS);
}

const COLOR_LUT_SIZE = 1024;
const COLOR_LUT_LAST = COLOR_LUT_SIZE - 1;
const IS_LITTLE_ENDIAN =
  new Uint8Array(new Uint32Array([0x01020304]).buffer)[0] === 0x04;

function packRgba32(r: number, g: number, b: number, a: number): number {
  if (IS_LITTLE_ENDIAN) {
    return (((a & 0xff) << 24) | ((b & 0xff) << 16) | ((g & 0xff) << 8) | (r & 0xff)) >>> 0;
  }
  return (((r & 0xff) << 24) | ((g & 0xff) << 16) | ((b & 0xff) << 8) | (a & 0xff)) >>> 0;
}

const CLOUD_MASK_COLOR32 = packRgba32(148, 163, 184, 180);

interface CompiledColorLut {
  minVal: number;
  maxVal: number;
  invSpan: number;
  table: Uint32Array;
}

const compiledColorLutCache = new WeakMap<ColorStop[], CompiledColorLut>();

function getCompiledColorLut(stops: ColorStop[]): CompiledColorLut {
  const cached = compiledColorLutCache.get(stops);
  if (cached) return cached;

  const minVal = stops[0].value;
  const maxVal = stops[stops.length - 1].value;
  const span = Math.max(maxVal - minVal, 1e-6);
  const invSpan = COLOR_LUT_LAST / span;
  const table = new Uint32Array(COLOR_LUT_SIZE);

  for (let i = 0; i < COLOR_LUT_SIZE; i++) {
    const val = minVal + (i / COLOR_LUT_LAST) * span;
    const [r, g, b, a] = interpColor(val, stops);
    table[i] = packRgba32(r, g, b, a);
  }

  const compiled: CompiledColorLut = { minVal, maxVal, invSpan, table };
  compiledColorLutCache.set(stops, compiled);
  return compiled;
}

let scratchWidth = 0;
let scratchHeight = 0;
let scratchImageData: ImageData | null = null;
let scratchBuf32: Uint32Array | null = null;

function getScratchBuffer(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number
): { imgData: ImageData; buf32: Uint32Array } {
  if (scratchImageData && scratchBuf32 && scratchWidth === width && scratchHeight === height) {
    return { imgData: scratchImageData, buf32: scratchBuf32 };
  }
  const imgData = ctx.createImageData(width, height);
  const buf32 = new Uint32Array(imgData.data.buffer);
  scratchWidth = width;
  scratchHeight = height;
  scratchImageData = imgData;
  scratchBuf32 = buf32;
  return { imgData, buf32 };
}

export function findChannel(pack: DecodedGridPack, name: string): GridChannelSpec | undefined {
  return pack.channels.find((c) => c.name === name);
}

export function readCellValue(
  pack: DecodedGridPack,
  channel: GridChannelSpec,
  row: number,
  col: number
): number | null {
  const cellCount = pack.width * pack.height;
  const elemOffset = channel.byte_offset / 2;
  const idx = row * pack.width + col;
  if (idx < 0 || idx >= cellCount) return null;
  const raw = pack.buffer[elemOffset + idx];
  if (raw === channel.nodata) return null;
  return raw / channel.scale + channel.offset;
}

export function sampleCellDetails(
  pack: DecodedGridPack,
  row: number,
  col: number
): Record<string, number | null> {
  const out: Record<string, number | null> = {};
  for (const ch of pack.channels) {
    out[ch.name] = readCellValue(pack, ch, row, col);
  }
  return out;
}

/**
 * Renders a decoded grid layer directly into an existing HTMLCanvasElement in ~2ms:
 * iterates only Thailand terrestrial pixels (`lut.activeOutPixels`), uses a 1024-entry
 * 32-bit Color LUT, and avoids PNG encoding/base64 overhead when used with MapLibre CanvasSource.
 */
export function renderLayerToCanvas(
  pack: DecodedGridPack,
  layerId: MapLayerId,
  lut: MercatorProjectionLUT,
  canvas: HTMLCanvasElement
): boolean {
  if (canvas.width !== lut.outWidth) canvas.width = lut.outWidth;
  if (canvas.height !== lut.outHeight) canvas.height = lut.outHeight;
  const ctx = canvas.getContext('2d');
  if (!ctx) return false;

  const { imgData, buf32 } = getScratchBuffer(ctx, lut.outWidth, lut.outHeight);
  const activeOut = lut.activeOutPixels;
  const activeSrc = lut.activeSrcIndices;
  const nActive = activeOut.length;

  if (layerId === 'ensemble_uncertainty' || layerId === 'stage1_ensemble_uncertainty') {
    const prefix = layerId === 'stage1_ensemble_uncertainty' ? 'stage1_ensemble' : 'ensemble';
    const ch10 = findChannel(pack, `${prefix}_p10`);
    const ch90 = findChannel(pack, `${prefix}_p90`);
    if (!ch10 || !ch90) return false;

    buf32.fill(0);
    const off10 = ch10.byte_offset / 2;
    const off90 = ch90.byte_offset / 2;
    const nodata10 = ch10.nodata;
    const nodata90 = ch90.nodata;
    const invScale10 = 1 / ch10.scale;
    const invScale90 = 1 / ch90.scale;
    const offset10 = ch10.offset;
    const offset90 = ch90.offset;
    const { minVal, maxVal, invSpan, table } = getCompiledColorLut(UNCERTAINTY_STOPS);
    const buf = pack.buffer;

    for (let i = 0; i < nActive; i++) {
      const src = activeSrc[i];
      const r10 = buf[off10 + src];
      const r90 = buf[off90 + src];
      if (r10 === nodata10 || r90 === nodata90) continue;
      const v10 = r10 * invScale10 + offset10;
      const v90 = r90 * invScale90 + offset90;
      const spread = v90 > v10 ? v90 - v10 : 0;
      const ci =
        spread <= minVal
          ? 0
          : spread >= maxVal
            ? COLOR_LUT_LAST
            : ((spread - minVal) * invSpan + 0.5) | 0;
      buf32[activeOut[i]] = table[ci];
    }

    ctx.putImageData(imgData, 0, 0);
    return true;
  }

  const ch = findChannel(pack, layerId);
  if (!ch) return false;

  buf32.fill(0);
  const off = ch.byte_offset / 2;
  const nodata = ch.nodata;
  const invScale = 1 / ch.scale;
  const chOffset = ch.offset;
  const buf = pack.buffer;

  if (layerId === 'cloud_occluded_flag') {
    for (let i = 0; i < nActive; i++) {
      const raw = buf[off + activeSrc[i]];
      if (raw === nodata) continue;
      if (raw * invScale + chOffset >= 0.5) {
        buf32[activeOut[i]] = CLOUD_MASK_COLOR32;
      }
    }
    ctx.putImageData(imgData, 0, 0);
    return true;
  }

  const stops =
    layerId === 'btd_15_13'
      ? BTD_15_13_STOPS
      : layerId === 'btd_13_07'
        ? BTD_13_07_STOPS
        : layerId === 'bt_b13'
          ? BT13_STOPS
          : PM25_STOPS;
  const { minVal, maxVal, invSpan, table } = getCompiledColorLut(stops);

  for (let i = 0; i < nActive; i++) {
    const raw = buf[off + activeSrc[i]];
    if (raw === nodata) continue;
    const val = raw * invScale + chOffset;
    const ci =
      val <= minVal
        ? 0
        : val >= maxVal
          ? COLOR_LUT_LAST
          : ((val - minVal) * invSpan + 0.5) | 0;
    buf32[activeOut[i]] = table[ci];
  }

  ctx.putImageData(imgData, 0, 0);
  return true;
}

let dataUrlCanvas: HTMLCanvasElement | null = null;

export function renderLayerToDataUrl(
  pack: DecodedGridPack,
  layerId: MapLayerId,
  lut: MercatorProjectionLUT
): string | null {
  if (!dataUrlCanvas) {
    dataUrlCanvas = document.createElement('canvas');
  }
  if (!renderLayerToCanvas(pack, layerId, lut, dataUrlCanvas)) return null;
  return dataUrlCanvas.toDataURL('image/png');
}

const maskedOverlayImageCache = new Map<string, ImageData>();

async function decodeImageToCanvas(
  blob: Blob,
  width: number,
  height: number
): Promise<HTMLCanvasElement | null> {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.imageSmoothingEnabled = false;

  if (typeof createImageBitmap !== 'undefined') {
    const bmp = await createImageBitmap(blob);
    try {
      ctx.drawImage(bmp, 0, 0, width, height);
    } finally {
      bmp.close();
    }
    return canvas;
  }

  const objUrl = URL.createObjectURL(blob);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Failed to decode overlay PNG'));
      el.src = objUrl;
    });
    ctx.drawImage(img, 0, 0, width, height);
    return canvas;
  } finally {
    URL.revokeObjectURL(objUrl);
  }
}

async function fetchMaskedOverlayImageData(
  relPath: string,
  lut: MercatorProjectionLUT
): Promise<ImageData | null> {
  const cacheKey = `${relPath}:${lut.outWidth}x${lut.outHeight}`;
  const cached = maskedOverlayImageCache.get(cacheKey);
  if (cached) return cached;

  const buf = await fetchBufferWithFallback(relPath);
  const blob = new Blob([buf], { type: 'image/png' });
  const decodeCanvas = await decodeImageToCanvas(blob, lut.outWidth, lut.outHeight);
  if (!decodeCanvas) return null;

  const ctx = decodeCanvas.getContext('2d');
  if (!ctx) return null;
  const rawImgData = ctx.getImageData(0, 0, lut.outWidth, lut.outHeight);
  const maskedImgData = ctx.createImageData(lut.outWidth, lut.outHeight);
  const src32 = new Uint32Array(rawImgData.data.buffer);
  const dst32 = new Uint32Array(maskedImgData.data.buffer);
  const activeOut = lut.activeOutPixels;

  for (let i = 0; i < activeOut.length; i++) {
    const p = activeOut[i];
    dst32[p] = src32[p];
  }

  maskedOverlayImageCache.set(cacheKey, maskedImgData);
  if (maskedOverlayImageCache.size > 2) {
    const oldest = maskedOverlayImageCache.keys().next().value;
    if (oldest) maskedOverlayImageCache.delete(oldest);
  }
  return maskedImgData;
}

/**
 * Fetches a pre-rendered R2 overlay PNG, masks to Thailand terrestrial pixels,
 * and paints it directly onto the provided canvas without PNG re-compression.
 */
export async function drawMaskedOverlayToCanvas(
  relPath: string,
  lut: MercatorProjectionLUT,
  canvas: HTMLCanvasElement
): Promise<boolean> {
  const masked = await fetchMaskedOverlayImageData(relPath, lut);
  if (!masked) return false;
  if (canvas.width !== lut.outWidth) canvas.width = lut.outWidth;
  if (canvas.height !== lut.outHeight) canvas.height = lut.outHeight;
  const ctx = canvas.getContext('2d');
  if (!ctx) return false;
  ctx.putImageData(masked, 0, 0);
  return true;
}

/** Triggers a direct GPU texture upload from a MapLibre CanvasSource (`animate: false`). */
export function refreshCanvasSource(
  map: maplibregl.Map,
  sourceId: string,
  coordinates?: [[number, number], [number, number], [number, number], [number, number]]
): void {
  const src = map.getSource(sourceId) as maplibregl.CanvasSource | undefined;
  if (!src) return;
  if (coordinates) {
    src.setCoordinates(coordinates);
  }
  src.play();
  if (Object.keys(src.tiles).length > 0 || !src.texture) {
    src.pause();
  } else {
    map.once('render', () => {
      src.pause();
    });
  }
}
