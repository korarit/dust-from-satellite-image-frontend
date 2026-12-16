import type { DecodedGridPack, GridChannelSpec } from '../types/r2';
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

export function renderLayerToDataUrl(
  pack: DecodedGridPack,
  layerId: MapLayerId,
  lut: MercatorProjectionLUT
): string | null {
  const canvas = document.createElement('canvas');
  canvas.width = lut.outWidth;
  canvas.height = lut.outHeight;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  const imgData = ctx.createImageData(lut.outWidth, lut.outHeight);
  const pixels = imgData.data;

  if (layerId === 'ensemble_uncertainty' || layerId === 'stage1_ensemble_uncertainty') {
    const prefix = layerId === 'stage1_ensemble_uncertainty' ? 'stage1_ensemble' : 'ensemble';
    const ch10 = findChannel(pack, `${prefix}_p10`);
    const ch90 = findChannel(pack, `${prefix}_p90`);
    if (!ch10 || !ch90) return null;
    const off10 = ch10.byte_offset / 2;
    const off90 = ch90.byte_offset / 2;
    for (let p = 0; p < lut.srcIndices.length; p++) {
      const src = lut.srcIndices[p];
      if (src < 0) continue;
      const r10 = pack.buffer[off10 + src];
      const r90 = pack.buffer[off90 + src];
      if (r10 === ch10.nodata || r90 === ch90.nodata) continue;
      const v10 = r10 / ch10.scale + ch10.offset;
      const v90 = r90 / ch90.scale + ch90.offset;
      const spread = Math.max(0, v90 - v10);
      const [r, g, b, a] = interpColor(spread, UNCERTAINTY_STOPS);
      const px = p * 4;
      pixels[px] = r;
      pixels[px + 1] = g;
      pixels[px + 2] = b;
      pixels[px + 3] = a;
    }
    ctx.putImageData(imgData, 0, 0);
    return canvas.toDataURL('image/png');
  }

  const ch = findChannel(pack, layerId);
  if (!ch) return null;

  const off = ch.byte_offset / 2;
  const stops =
    layerId === 'btd_15_13'
      ? BTD_15_13_STOPS
      : layerId === 'btd_13_07'
        ? BTD_13_07_STOPS
        : layerId === 'bt_b13'
          ? BT13_STOPS
          : PM25_STOPS;

  const isCloudMask = layerId === 'cloud_occluded_flag';

  for (let p = 0; p < lut.srcIndices.length; p++) {
    const src = lut.srcIndices[p];
    if (src < 0) continue;
    const raw = pack.buffer[off + src];
    if (raw === ch.nodata) continue;
    const val = raw / ch.scale + ch.offset;

    const px = p * 4;
    if (isCloudMask) {
      if (val >= 0.5) {
        pixels[px] = 148;
        pixels[px + 1] = 163;
        pixels[px + 2] = 184;
        pixels[px + 3] = 180;
      }
      continue;
    }

    const [r, g, b, a] = interpColor(val, stops);
    pixels[px] = r;
    pixels[px + 1] = g;
    pixels[px + 2] = b;
    pixels[px + 3] = a;
  }

  ctx.putImageData(imgData, 0, 0);
  return canvas.toDataURL('image/png');
}
