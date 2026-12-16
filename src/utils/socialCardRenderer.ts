import type { DecodedGridPack, GridSpec, StationLatestRecord } from '../types/r2';
import type { OpenMeteoWeatherSnapshot } from '../services/openMeteoClient';
import { getAqiBand } from './aqi';
import { latLonToGridRC } from './geo';
import {
  findChannel,
  getPm25Rgba,
  readCellValue,
  type InferenceStage,
} from './gridRenderer';
import {
  getThailandLandMask,
  isThailandLandCell,
  THAILAND_LAND_MASK_HEIGHT,
  THAILAND_LAND_MASK_WIDTH,
} from './thailandLandMask';

export type SocialCardAspect = '4:5' | '9:16';
export type SocialCardTheme = 'light' | 'dark';

export interface SocialCardModelRow {
  label: string;
  value: number;
}

export interface SocialCardData {
  kind: 'station' | 'grid';
  isGps?: boolean;
  lat: number;
  lon: number;
  row?: number;
  col?: number;
  eyebrow: string;
  title: string;
  subtitle: string;
  pm25Headline: number | null;
  headlineLabel: string;
  obsPm25?: number | null;
  predP50?: number | null;
  predP10?: number | null;
  predP90?: number | null;
  stage1P50?: number | null;
  gistdaPm25?: number | null;
  activeStage: InferenceStage;
  timestampLabel: string;
  isNight: boolean;
  weather?: OpenMeteoWeatherSnapshot | null;
  nearestStationName?: string;
  nearestStationDistKm?: number;
  modelRows?: SocialCardModelRow[];
  cellValues?: Record<string, number | null>;
  gridSpec?: GridSpec | null;
  gridPack?: DecodedGridPack | null;
  stations?: StationLatestRecord[];
  locale: 'th' | 'en';
  theme: SocialCardTheme;
  aspect: SocialCardAspect;
}

interface CardPalette {
  bgPage: string;
  bgSurface: string;
  bgSubtle: string;
  bgRadar: string;
  border: string;
  textPrimary: string;
  textSecondary: string;
  textMuted: string;
  accent: string;
  accentSoft: string;
  landSilhouette: string;
  landSilhouetteStroke: string;
}

const LIGHT_PALETTE: CardPalette = {
  bgPage: '#F6F6F4',
  bgSurface: '#FFFFFF',
  bgSubtle: '#EFECE6',
  bgRadar: '#11161D',
  border: '#E2E2DC',
  textPrimary: '#141413',
  textSecondary: '#575752',
  textMuted: '#8A8A82',
  accent: '#0F4C5C',
  accentSoft: 'rgba(15, 76, 92, 0.10)',
  landSilhouette: 'rgba(255, 255, 255, 0.14)',
  landSilhouetteStroke: 'rgba(255, 255, 255, 0.34)',
};

const DARK_PALETTE: CardPalette = {
  bgPage: '#0E1116',
  bgSurface: '#161B22',
  bgSubtle: '#1F2630',
  bgRadar: '#090C10',
  border: '#2A313C',
  textPrimary: '#F0F2F5',
  textSecondary: '#9BA3B0',
  textMuted: '#6E7681',
  accent: '#38BDF8',
  accentSoft: 'rgba(56, 189, 248, 0.14)',
  landSilhouette: 'rgba(255, 255, 255, 0.13)',
  landSilhouetteStroke: 'rgba(255, 255, 255, 0.30)',
};

const SANS_FONT = '"IBM Plex Sans Thai", "Inter", system-ui, sans-serif';
const MONO_FONT = '"JetBrains Mono", ui-monospace, monospace';

function roundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}

function drawRoundedCard(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
  fill: string,
  stroke?: string,
  lineWidth = 1.5
) {
  roundRect(ctx, x, y, w, h, r);
  ctx.fillStyle = fill;
  ctx.fill();
  if (stroke) {
    ctx.lineWidth = lineWidth;
    ctx.strokeStyle = stroke;
    ctx.stroke();
  }
}

function truncateText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string {
  if (ctx.measureText(text).width <= maxWidth) return text;
  let end = text.length;
  while (end > 1 && ctx.measureText(`${text.slice(0, end)}…`).width > maxWidth) {
    end--;
  }
  return `${text.slice(0, end)}…`;
}

function wrapTextLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number
): string[] {
  const trimmed = text.trim();
  if (!trimmed) return [];
  if (ctx.measureText(trimmed).width <= maxWidth) return [trimmed];

  // Use Intl.Segmenter for proper Thai/English line breaking when available
  const tokens: string[] = [];
  if (typeof Intl !== 'undefined' && 'Segmenter' in Intl) {
    const seg = new Intl.Segmenter('th', { granularity: 'word' });
    for (const part of seg.segment(trimmed)) {
      tokens.push(part.segment);
    }
  } else {
    tokens.push(...trimmed.split(/(\s+)/));
  }

  const lines: string[] = [];
  let current = '';
  for (let i = 0; i < tokens.length; i++) {
    const tok = tokens[i];
    const candidate = current + tok;
    if (ctx.measureText(candidate).width <= maxWidth || current.length === 0) {
      current = candidate;
    } else {
      lines.push(current.trimEnd());
      if (lines.length >= maxLines) {
        lines[maxLines - 1] = truncateText(ctx, `${lines[maxLines - 1]} ${tok.trimStart()}`, maxWidth);
        return lines;
      }
      current = tok.trimStart();
    }
  }
  if (current.trim()) {
    if (lines.length < maxLines) {
      lines.push(current.trimEnd());
    } else {
      lines[maxLines - 1] = truncateText(ctx, `${lines[maxLines - 1]} ${current.trim()}`, maxWidth);
    }
  }
  return lines;
}

let cachedThailandInsetCanvas: HTMLCanvasElement | null = null;

function getThailandInsetCanvas(): HTMLCanvasElement {
  if (cachedThailandInsetCanvas) return cachedThailandInsetCanvas;
  const stride = 4;
  const w = Math.ceil(THAILAND_LAND_MASK_WIDTH / stride);
  const h = Math.ceil(THAILAND_LAND_MASK_HEIGHT / stride);
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');
  if (ctx) {
    const mask = getThailandLandMask();
    const img = ctx.createImageData(w, h);
    for (let y = 0; y < h; y++) {
      const srcY = y * stride;
      for (let x = 0; x < w; x++) {
        const srcX = x * stride;
        if (mask[srcY * THAILAND_LAND_MASK_WIDTH + srcX] === 1) {
          const p = (y * w + x) * 4;
          img.data[p] = 226;
          img.data[p + 1] = 232;
          img.data[p + 2] = 240;
          img.data[p + 3] = 95;
        }
      }
    }
    ctx.putImageData(img, 0, 0);
  }
  cachedThailandInsetCanvas = c;
  return c;
}

function drawLocalRadarPanel(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  data: SocialCardData,
  pal: CardPalette,
  bandDotColor: string
) {
  ctx.save();
  roundRect(ctx, x, y, w, h, 24);
  ctx.fillStyle = pal.bgRadar;
  ctx.fill();
  ctx.clip();

  // Subtle radar grid lines
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.06)';
  ctx.lineWidth = 1;
  for (let gx = x + 48; gx < x + w; gx += 48) {
    ctx.beginPath();
    ctx.moveTo(gx, y);
    ctx.lineTo(gx, y + h);
    ctx.stroke();
  }
  for (let gy = y + 48; gy < y + h; gy += 48) {
    ctx.beginPath();
    ctx.moveTo(x, gy);
    ctx.lineTo(x + w, gy);
    ctx.stroke();
  }

  const spec = data.gridSpec;
  const pack = data.gridPack;
  const rc = spec ? latLonToGridRC(data.lat, data.lon, spec) : null;

  if (spec && pack && rc) {
    const chName =
      data.activeStage === 'stage1' ? 'stage1_ensemble_p50' : 'ensemble_p50';
    const ch = findChannel(pack, chName) ?? findChannel(pack, 'ensemble_p50');

    const radiusCols = 32; // ~130 km width (65 * 2km)
    const radiusRows = Math.round((radiusCols * h) / w);
    const gridW = radiusCols * 2 + 1;
    const gridH = radiusRows * 2 + 1;

    if (ch) {
      const mini = document.createElement('canvas');
      mini.width = gridW;
      mini.height = gridH;
      const mctx = mini.getContext('2d');
      if (mctx) {
        const img = mctx.createImageData(gridW, gridH);
        for (let dy = -radiusRows; dy <= radiusRows; dy++) {
          const r = rc.row + dy;
          const py = dy + radiusRows;
          for (let dx = -radiusCols; dx <= radiusCols; dx++) {
            const c = rc.col + dx;
            const px = dx + radiusCols;
            const pIdx = (py * gridW + px) * 4;
            if (!isThailandLandCell(r, c, spec)) {
              img.data[pIdx] = 255;
              img.data[pIdx + 1] = 255;
              img.data[pIdx + 2] = 255;
              img.data[pIdx + 3] = 8;
              continue;
            }
            const val = readCellValue(pack, ch, r, c);
            if (val == null) continue;
            const [cr, cg, cb, ca] = getPm25Rgba(val);
            img.data[pIdx] = cr;
            img.data[pIdx + 1] = cg;
            img.data[pIdx + 2] = cb;
            img.data[pIdx + 3] = Math.min(245, ca + 20);
          }
        }
        mctx.putImageData(img, 0, 0);
        ctx.imageSmoothingEnabled = false;
        ctx.drawImage(mini, x, y, w, h);
        ctx.imageSmoothingEnabled = true;
      }
    }

    // Nearby Air4Thai station markers within the local radar window
    if (data.stations && data.stations.length > 0) {
      for (const st of data.stations) {
        const srcRc = latLonToGridRC(st.lat, st.lon, spec);
        const dCol = srcRc.col - rc.col;
        const dRow = srcRc.row - rc.row;
        if (Math.abs(dCol) > radiusCols || Math.abs(dRow) > radiusRows) continue;
        const sx = x + ((dCol + radiusCols + 0.5) / gridW) * w;
        const sy = y + ((dRow + radiusRows + 0.5) / gridH) * h;
        const stVal = st.observed?.pm25 ?? st.predicted?.ensemble?.p50 ?? null;
        const stColor = getAqiBand(stVal).mapColor;
        ctx.beginPath();
        ctx.arc(sx, sy, 5.5, 0, Math.PI * 2);
        ctx.fillStyle = stColor;
        ctx.fill();
        ctx.lineWidth = 1.8;
        ctx.strokeStyle = '#FFFFFF';
        ctx.stroke();
      }
    }

    // Center target crosshair & pin
    const cx = x + w / 2;
    const cy = y + h / 2;
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.55)';
    ctx.lineWidth = 1.5;
    ctx.setLineDash([5, 5]);
    ctx.beginPath();
    ctx.arc(cx, cy, 34, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.beginPath();
    ctx.arc(cx, cy, 16, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.22)';
    ctx.fill();

    ctx.beginPath();
    ctx.arc(cx, cy, 8.5, 0, Math.PI * 2);
    ctx.fillStyle = bandDotColor;
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = '#FFFFFF';
    ctx.stroke();
  } else {
    // Fallback: National Thailand silhouette + target pin
    const inset = getThailandInsetCanvas();
    const scale = Math.min((w - 56) / inset.width, (h - 72) / inset.height);
    const drawW = inset.width * scale;
    const drawH = inset.height * scale;
    const ox = x + (w - drawW) / 2;
    const oy = y + (h - drawH) / 2 - 10;
    ctx.drawImage(inset, ox, oy, drawW, drawH);

    if (spec && rc && rc.inBounds) {
      const px = ox + (rc.col / spec.width) * drawW;
      const py = oy + (rc.row / spec.height) * drawH;
      ctx.beginPath();
      ctx.arc(px, py, 14, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(255,255,255,0.22)';
      ctx.fill();
      ctx.beginPath();
      ctx.arc(px, py, 7, 0, Math.PI * 2);
      ctx.fillStyle = bandDotColor;
      ctx.fill();
      ctx.lineWidth = 2.5;
      ctx.strokeStyle = '#FFFFFF';
      ctx.stroke();
    }
  }

  // Top-right Thailand mini-locator inset (when showing zoomed radar)
  if (spec && pack && rc) {
    const inset = getThailandInsetCanvas();
    const boxW = 86;
    const boxH = 152;
    const bx = x + w - boxW - 14;
    const by = y + 14;
    drawRoundedCard(ctx, bx, by, boxW, boxH, 12, 'rgba(14, 17, 22, 0.78)', 'rgba(255,255,255,0.16)', 1);
    const pad = 8;
    const s = Math.min((boxW - pad * 2) / inset.width, (boxH - pad * 2) / inset.height);
    const iw = inset.width * s;
    const ih = inset.height * s;
    const ix = bx + (boxW - iw) / 2;
    const iy = by + (boxH - ih) / 2;
    ctx.drawImage(inset, ix, iy, iw, ih);

    if (rc.inBounds) {
      const px = ix + (rc.col / spec.width) * iw;
      const py = iy + (rc.row / spec.height) * ih;
      ctx.beginPath();
      ctx.arc(px, py, 5, 0, Math.PI * 2);
      ctx.fillStyle = bandDotColor;
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = '#FFFFFF';
      ctx.stroke();
    }
  }

  // Bottom radar caption pill
  const caption =
    data.gridPack && data.gridSpec
      ? data.locale === 'th'
        ? 'ดาวเทียม 2×2 กม. (รอบจุด 130 กม.)'
        : '2×2 km Satellite Field (130 km)'
      : data.locale === 'th'
        ? 'ตำแหน่งบนแผนที่ประเทศไทย'
        : 'Location in Thailand';
  drawRoundedCard(
    ctx,
    x + 14,
    y + h - 48,
    w - 28,
    34,
    10,
    'rgba(14, 17, 22, 0.80)',
    'rgba(255, 255, 255, 0.14)',
    1
  );
  ctx.font = `500 17px ${SANS_FONT}`;
  ctx.fillStyle = '#E2E8F0';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(caption, x + w / 2, y + h - 31);
  ctx.textAlign = 'left';

  ctx.restore();
  // Outer crisp border
  roundRect(ctx, x, y, w, h, 24);
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = pal.border;
  ctx.stroke();
}

function drawAqiScaleBar(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  pm25: number | null,
  locale: 'th' | 'en',
  pal: CardPalette,
  bandDotColor: string
) {
  drawRoundedCard(ctx, x, y, w, h, 18, pal.bgSurface, pal.border);

  const innerX = x + 28;
  const innerW = w - 56;
  const barY = y + 38;
  const barH = 14;

  ctx.font = `600 17px ${SANS_FONT}`;
  ctx.fillStyle = pal.textSecondary;
  ctx.textBaseline = 'middle';
  ctx.fillText(
    locale === 'th' ? 'เกณฑ์มาตรฐาน PM2.5 ประเทศไทย (µg/m³)' : 'Thailand PCD PM2.5 Scale (µg/m³)',
    innerX,
    y + 20
  );

  // Gradient matching PM25_STOPS across 0..150
  const grad = ctx.createLinearGradient(innerX, 0, innerX + innerW, 0);
  grad.addColorStop(0.0, '#00B0F0');
  grad.addColorStop(15 / 150, '#92D050');
  grad.addColorStop(25 / 150, '#FACC15');
  grad.addColorStop(37.5 / 150, '#FF7C00');
  grad.addColorStop(75 / 150, '#EF4444');
  grad.addColorStop(1.0, '#8C004B');

  roundRect(ctx, innerX, barY, innerW, barH, 7);
  ctx.fillStyle = grad;
  ctx.fill();

  const ticks = [0, 15, 25, 37.5, 75, 150];
  ctx.font = `500 16px ${MONO_FONT}`;
  ctx.fillStyle = pal.textMuted;
  ctx.textBaseline = 'top';
  for (let i = 0; i < ticks.length; i++) {
    const val = ticks[i];
    const tx = innerX + (val / 150) * innerW;
    ctx.textAlign = i === 0 ? 'left' : i === ticks.length - 1 ? 'right' : 'center';
    ctx.fillText(i === ticks.length - 1 ? '150+' : String(val), tx, barY + barH + 8);
  }
  ctx.textAlign = 'left';

  if (pm25 != null && Number.isFinite(pm25)) {
    const clamped = Math.max(0, Math.min(150, pm25));
    const mx = innerX + (clamped / 150) * innerW;
    ctx.beginPath();
    ctx.arc(mx, barY + barH / 2, 11, 0, Math.PI * 2);
    ctx.fillStyle = bandDotColor;
    ctx.fill();
    ctx.lineWidth = 3.5;
    ctx.strokeStyle = pal.bgSurface;
    ctx.stroke();
  }
}

export async function renderSocialCardCanvas(data: SocialCardData): Promise<HTMLCanvasElement> {
  if (typeof document !== 'undefined' && document.fonts?.ready) {
    await document.fonts.ready;
  }

  const width = 1080;
  const height = data.aspect === '9:16' ? 1920 : 1350;
  const pal = data.theme === 'dark' ? DARK_PALETTE : LIGHT_PALETTE;
  const band = getAqiBand(data.pm25Headline);

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;

  // 1. Page Background + Top AQI Accent Strip
  ctx.fillStyle = pal.bgPage;
  ctx.fillRect(0, 0, width, height);
  ctx.fillStyle = band.dotColor;
  ctx.fillRect(0, 0, width, 10);

  const padX = 64;
  const contentW = width - padX * 2; // 952

  // 2. Brand & Timestamp Header
  const headerY = 42;
  drawRoundedCard(ctx, padX, headerY + 4, 46, 46, 13, pal.bgSurface, pal.border);
  ctx.beginPath();
  ctx.arc(padX + 23, headerY + 27, 9, 0, Math.PI * 2);
  ctx.fillStyle = pal.accent;
  ctx.fill();

  ctx.textBaseline = 'top';
  ctx.font = `700 26px ${SANS_FONT}`;
  ctx.fillStyle = pal.textPrimary;
  ctx.fillText('Dust Nowcast TH', padX + 60, headerY + 2);

  ctx.font = `500 18px ${SANS_FONT}`;
  ctx.fillStyle = pal.textMuted;
  ctx.fillText(
    data.locale === 'th' ? 'แผนที่ฝุ่น PM2.5 จากดาวเทียม 24 ชม.' : '24/7 Satellite PM2.5 Observatory',
    padX + 60,
    headerY + 32
  );

  // Right timestamp pill
  const modeText = data.isNight
    ? data.locale === 'th'
      ? 'กลางคืน'
      : 'Night'
    : data.locale === 'th'
      ? 'กลางวัน'
      : 'Day';
  const tsBadgeText = `${data.timestampLabel}  ·  ${modeText}`;
  ctx.font = `600 19px ${MONO_FONT}`;
  const tsW = Math.min(430, ctx.measureText(tsBadgeText).width + 44);
  drawRoundedCard(ctx, width - padX - tsW, headerY + 6, tsW, 44, 14, pal.bgSurface, pal.border);
  ctx.beginPath();
  ctx.arc(width - padX - tsW + 20, headerY + 28, 5, 0, Math.PI * 2);
  ctx.fillStyle = '#10B981';
  ctx.fill();
  ctx.fillStyle = pal.textPrimary;
  ctx.textBaseline = 'middle';
  ctx.fillText(tsBadgeText, width - padX - tsW + 34, headerY + 28);

  // 3. Location Title Block
  let curY = 122;
  ctx.font = `700 17px ${SANS_FONT}`;
  const eyeW = ctx.measureText(data.eyebrow).width + 28;
  drawRoundedCard(ctx, padX, curY, Math.min(contentW, eyeW), 34, 10, pal.accentSoft);
  ctx.fillStyle = pal.accent;
  ctx.textBaseline = 'middle';
  ctx.fillText(data.eyebrow, padX + 14, curY + 17);

  curY += 48;
  ctx.font = `700 42px ${SANS_FONT}`;
  ctx.fillStyle = pal.textPrimary;
  ctx.textBaseline = 'top';
  const titleLines = wrapTextLines(ctx, data.title, contentW, 2);
  for (const line of titleLines) {
    ctx.fillText(line, padX, curY);
    curY += 52;
  }

  ctx.font = `500 22px ${SANS_FONT}`;
  ctx.fillStyle = pal.textSecondary;
  ctx.fillText(truncateText(ctx, data.subtitle, contentW), padX, curY + 2);
  curY += 44;

  // 4. Hero Split: Left PM2.5 Card + Right 2x2 km Satellite Radar Map
  const heroY = Math.max(curY + 8, data.aspect === '9:16' ? 320 : 306);
  const heroH = data.aspect === '9:16' ? 460 : 426;
  const leftW = 532;
  const gapW = 24;
  const rightW = contentW - leftW - gapW; // 396

  drawRoundedCard(ctx, padX, heroY, leftW, heroH, 24, pal.bgSurface, pal.border);

  // Top label + stage badge
  ctx.font = `600 21px ${SANS_FONT}`;
  ctx.fillStyle = pal.textSecondary;
  ctx.textBaseline = 'top';
  ctx.fillText(truncateText(ctx, data.headlineLabel, leftW - 140), padX + 30, heroY + 28);

  const stageLabel = data.activeStage === 'stage1' ? '1-Stage' : '2-Stage';
  ctx.font = `700 17px ${MONO_FONT}`;
  const stgW = ctx.measureText(stageLabel).width + 24;
  drawRoundedCard(ctx, padX + leftW - 28 - stgW, heroY + 24, stgW, 32, 9, pal.accentSoft);
  ctx.fillStyle = pal.accent;
  ctx.textBaseline = 'middle';
  ctx.fillText(stageLabel, padX + leftW - 28 - stgW + 12, heroY + 40);

  // Giant PM2.5 number
  const pmText = data.pm25Headline != null ? data.pm25Headline.toFixed(1) : '—';
  ctx.font = `700 116px ${MONO_FONT}`;
  ctx.fillStyle = pal.textPrimary;
  ctx.textBaseline = 'alphabetic';
  const numY = heroY + 196;
  ctx.fillText(pmText, padX + 28, numY);
  const numW = ctx.measureText(pmText).width;
  ctx.font = `500 26px ${SANS_FONT}`;
  ctx.fillStyle = pal.textMuted;
  ctx.fillText('µg/m³', padX + 38 + numW, numY - 6);

  // AQI Status Pill
  const bandLabel = data.locale === 'th' ? band.nameTh : band.nameEn;
  const pillY = heroY + 224;
  ctx.font = `700 23px ${SANS_FONT}`;
  const pillW = Math.min(leftW - 56, ctx.measureText(bandLabel).width + 64);
  const pillBg = data.theme === 'dark' ? band.badgeDarkBg : band.badgeLightBg;
  const pillFg = data.theme === 'dark' ? band.badgeDarkText : band.badgeLightText;
  drawRoundedCard(ctx, padX + 30, pillY, pillW, 46, 23, pillBg);
  ctx.beginPath();
  ctx.arc(padX + 52, pillY + 23, 7, 0, Math.PI * 2);
  ctx.fillStyle = band.dotColor;
  ctx.fill();
  ctx.fillStyle = pillFg;
  ctx.textBaseline = 'middle';
  ctx.fillText(truncateText(ctx, bandLabel, pillW - 46), padX + 68, pillY + 23);

  // Bottom divider & sub-metrics inside Hero Card
  const divY = heroY + heroH - 114;
  ctx.strokeStyle = pal.border;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(padX + 28, divY);
  ctx.lineTo(padX + leftW - 28, divY);
  ctx.stroke();

  const colMidX = padX + leftW / 2;
  ctx.textBaseline = 'top';
  if (data.kind === 'station') {
    const aiStr = data.predP50 != null ? `${data.predP50.toFixed(1)} µg/m³` : '—';
    const rangeStr =
      data.predP10 != null && data.predP90 != null
        ? `${data.predP10.toFixed(0)}–${data.predP90.toFixed(0)} µg/m³`
        : data.gistdaPm25 != null
          ? `${data.gistdaPm25.toFixed(1)} µg/m³`
          : '—';
    const rightSubLabel =
      data.gistdaPm25 != null
        ? 'GISTDA'
        : data.locale === 'th'
          ? 'ช่วง P10–P90'
          : 'P10–P90 Range';
    const rightSubVal =
      data.gistdaPm25 != null ? `${data.gistdaPm25.toFixed(1)} µg/m³` : rangeStr;

    ctx.font = `500 18px ${SANS_FONT}`;
    ctx.fillStyle = pal.textMuted;
    ctx.fillText(
      data.locale === 'th' ? 'AI คาดการณ์ (2-Stage)' : 'AI Forecast (2-Stage)',
      padX + 30,
      divY + 18
    );
    ctx.fillText(rightSubLabel, colMidX + 12, divY + 18);

    ctx.font = `700 28px ${MONO_FONT}`;
    ctx.fillStyle = pal.accent;
    ctx.fillText(aiStr, padX + 30, divY + 48);
    ctx.fillStyle = data.gistdaPm25 != null ? '#E11D48' : pal.textPrimary;
    ctx.fillText(rightSubVal, colMidX + 12, divY + 48);
  } else {
    const rangeStr =
      data.predP10 != null && data.predP90 != null
        ? `${data.predP10.toFixed(1)}–${data.predP90.toFixed(1)}`
        : '—';
    const s1Str = data.stage1P50 != null ? `${data.stage1P50.toFixed(1)} µg/m³` : '—';
    ctx.font = `500 18px ${SANS_FONT}`;
    ctx.fillStyle = pal.textMuted;
    ctx.fillText(
      data.locale === 'th' ? 'ช่วงที่เป็นไปได้ (P10–P90)' : 'Likely Range (P10–P90)',
      padX + 30,
      divY + 18
    );
    ctx.fillText(
      data.locale === 'th' ? '1-Stage (ดาวเทียมล้วน)' : '1-Stage (Satellite Prior)',
      colMidX + 12,
      divY + 18
    );

    ctx.font = `700 28px ${MONO_FONT}`;
    ctx.fillStyle = pal.textPrimary;
    ctx.fillText(rangeStr, padX + 30, divY + 48);
    ctx.fillStyle = pal.accent;
    ctx.fillText(s1Str, colMidX + 12, divY + 48);
  }

  // Right Mini Radar Panel
  drawLocalRadarPanel(ctx, padX + leftW + gapW, heroY, rightW, heroH, data, pal, band.dotColor);

  // 5. AQI Scale Bar
  let nextY = heroY + heroH + 22;
  drawAqiScaleBar(ctx, padX, nextY, contentW, 86, data.pm25Headline, data.locale, pal, band.dotColor);
  nextY += 108;

  // 6. Health Advice Banner
  const adviceH = 112;
  drawRoundedCard(ctx, padX, nextY, contentW, adviceH, 18, pal.bgSurface, pal.border);
  drawRoundedCard(ctx, padX + 18, nextY + 18, 7, adviceH - 36, 4, band.dotColor);

  ctx.font = `600 17px ${SANS_FONT}`;
  ctx.fillStyle = pal.textMuted;
  ctx.textBaseline = 'top';
  ctx.fillText(
    data.locale === 'th' ? 'คำแนะนำด้านสุขภาพ' : 'Health Guidance',
    padX + 42,
    nextY + 20
  );

  const adviceStr = data.locale === 'th' ? band.adviceTh : band.adviceEn;
  ctx.font = `600 23px ${SANS_FONT}`;
  ctx.fillStyle = pal.textPrimary;
  const adviceLines = wrapTextLines(ctx, adviceStr, contentW - 72, 2);
  let ay = nextY + 48;
  for (const line of adviceLines) {
    ctx.fillText(line, padX + 42, ay);
    ay += 30;
  }
  nextY += adviceH + 22;

  // 7. 4-Column Context Metrics Strip
  const metricH = 122;
  const metricGap = 16;
  const metricW = (contentW - metricGap * 3) / 4;
  const fourthCard =
    data.gistdaPm25 != null
      ? {
          label: 'GISTDA',
          value: `${data.gistdaPm25.toFixed(1)}`,
          unit: 'µg/m³',
          color: '#E11D48',
        }
      : data.nearestStationDistKm != null
        ? {
            label: data.locale === 'th' ? 'สถานีใกล้สุด' : 'Nearest Stn',
            value: `${data.nearestStationDistKm.toFixed(1)}`,
            unit: data.locale === 'th' ? 'กม.' : 'km',
            color: pal.accent,
          }
        : {
            label: 'AI 2-Stage',
            value: data.predP50 != null ? data.predP50.toFixed(1) : '—',
            unit: 'µg/m³',
            color: pal.accent,
          };

  const metrics = [
    {
      label: data.locale === 'th' ? 'ลม 10 ม.' : '10m Wind',
      value: data.weather?.windSpeed != null ? data.weather.windSpeed.toFixed(1) : '—',
      unit: data.weather?.windSpeed != null ? 'm/s' : '',
      color: pal.textPrimary,
    },
    {
      label: data.locale === 'th' ? 'เพดานอากาศ' : 'BLH',
      value: data.weather?.blh != null ? `${Math.round(data.weather.blh)}` : '—',
      unit: data.weather?.blh != null ? 'm' : '',
      color: pal.textPrimary,
    },
    {
      label: data.locale === 'th' ? 'เมฆปกคลุม' : 'Cloud',
      value: data.weather?.cloud != null ? `${Math.round(data.weather.cloud)}` : '—',
      unit: data.weather?.cloud != null ? '%' : '',
      color: pal.textPrimary,
    },
    fourthCard,
  ];

  for (let i = 0; i < metrics.length; i++) {
    const m = metrics[i];
    const mx = padX + i * (metricW + metricGap);
    drawRoundedCard(ctx, mx, nextY, metricW, metricH, 18, pal.bgSurface, pal.border);
    ctx.font = `500 17px ${SANS_FONT}`;
    ctx.fillStyle = pal.textMuted;
    ctx.textBaseline = 'top';
    ctx.fillText(truncateText(ctx, m.label, metricW - 32), mx + 20, nextY + 20);

    ctx.font = `700 34px ${MONO_FONT}`;
    ctx.fillStyle = m.color;
    ctx.textBaseline = 'alphabetic';
    ctx.fillText(m.value, mx + 20, nextY + 90);
    if (m.unit) {
      const vw = ctx.measureText(m.value).width;
      ctx.font = `500 17px ${SANS_FONT}`;
      ctx.fillStyle = pal.textMuted;
      ctx.fillText(m.unit, mx + 26 + vw, nextY + 89);
    }
  }
  nextY += metricH + 22;

  // 8. 9:16 Extended Sections (4-Model Breakdown + Satellite IR Physics / Nearest Station)
  if (data.aspect === '9:16') {
    const models = (data.modelRows ?? []).slice(0, 5);
    if (models.length > 0) {
      const modH = 82 + models.length * 50;
      drawRoundedCard(ctx, padX, nextY, contentW, modH, 20, pal.bgSurface, pal.border);
      ctx.font = `700 21px ${SANS_FONT}`;
      ctx.fillStyle = pal.textPrimary;
      ctx.textBaseline = 'top';
      ctx.fillText(
        data.locale === 'th' ? 'เปรียบเทียบค่าคาดการณ์รายโมเดล (AI Ensemble)' : 'Model-by-Model PM2.5 Breakdown',
        padX + 28,
        nextY + 24
      );

      const maxV = Math.max(50, ...models.map((m) => m.value));
      let ry = nextY + 68;
      for (const m of models) {
        ctx.font = `500 19px ${SANS_FONT}`;
        ctx.fillStyle = pal.textSecondary;
        ctx.fillText(truncateText(ctx, m.label, 420), padX + 28, ry);

        ctx.font = `700 20px ${MONO_FONT}`;
        ctx.fillStyle = pal.textPrimary;
        ctx.textAlign = 'right';
        ctx.fillText(`${m.value.toFixed(1)} µg/m³`, padX + contentW - 28, ry);
        ctx.textAlign = 'left';

        const barY = ry + 28;
        const barW = contentW - 56;
        roundRect(ctx, padX + 28, barY, barW, 8, 4);
        ctx.fillStyle = pal.bgSubtle;
        ctx.fill();

        const fillW = Math.max(8, Math.min(1, m.value / maxV) * barW);
        roundRect(ctx, padX + 28, barY, fillW, 8, 4);
        ctx.fillStyle = pal.accent;
        ctx.fill();

        ry += 50;
      }
      nextY += modH + 22;
    }

    // Satellite IR & Location Info card in remaining space
    const irCardH = Math.max(150, height - 92 - nextY);
    if (irCardH >= 140) {
      drawRoundedCard(ctx, padX, nextY, contentW, irCardH, 20, pal.bgSurface, pal.border);
      ctx.font = `700 21px ${SANS_FONT}`;
      ctx.fillStyle = pal.textPrimary;
      ctx.textBaseline = 'top';
      ctx.fillText(
        data.locale === 'th' ? 'ข้อมูลพิกัด & สัญญาณดาวเทียม Himawari-9' : 'Coordinates & Himawari-9 IR Telemetry',
        padX + 28,
        nextY + 24
      );

      const items: { k: string; v: string }[] = [
        {
          k: data.locale === 'th' ? 'พิกัดภูมิศาสตร์' : 'Coordinates',
          v: `${data.lat.toFixed(4)}°N, ${data.lon.toFixed(4)}°E`,
        },
        ...(data.nearestStationName
          ? [
              {
                k: data.locale === 'th' ? 'สถานี Air4Thai ใกล้สุด' : 'Nearest Air4Thai',
                v: `${data.nearestStationName} (${data.nearestStationDistKm?.toFixed(1) ?? '—'} km)`,
              },
            ]
          : []),
        ...(data.cellValues?.bt_b13 != null
          ? [
              { k: 'BT13 (10.4 µm)', v: `${data.cellValues.bt_b13.toFixed(1)} K` },
              {
                k: 'BTD 15−13 / 13−07',
                v: `${data.cellValues.btd_15_13?.toFixed(2) ?? '—'} / ${data.cellValues.btd_13_07?.toFixed(2) ?? '—'} K`,
              },
            ]
          : []),
      ];

      let iy = nextY + 68;
      for (const it of items.slice(0, 4)) {
        ctx.font = `500 19px ${SANS_FONT}`;
        ctx.fillStyle = pal.textMuted;
        ctx.fillText(it.k, padX + 28, iy);

        ctx.font = `600 19px ${MONO_FONT}`;
        ctx.fillStyle = pal.textPrimary;
        ctx.textAlign = 'right';
        ctx.fillText(truncateText(ctx, it.v, contentW - 280), padX + contentW - 28, iy);
        ctx.textAlign = 'left';
        iy += 38;
      }
    }
  } else {
    // 4:5 compact coordinate + source strip before footer
    const stripY = nextY;
    const stripH = 54;
    if (stripY + stripH < height - 74) {
      drawRoundedCard(ctx, padX, stripY, contentW, stripH, 14, pal.bgSurface, pal.border);
      ctx.font = `500 18px ${MONO_FONT}`;
      ctx.fillStyle = pal.textSecondary;
      ctx.textBaseline = 'middle';
      ctx.fillText(
        `${data.lat.toFixed(4)}°N, ${data.lon.toFixed(4)}°E${
          data.row != null && data.col != null ? `  ·  Cell (${data.row}, ${data.col})` : ''
        }`,
        padX + 22,
        stripY + stripH / 2
      );
      if (data.nearestStationName) {
        ctx.textAlign = 'right';
        ctx.font = `500 18px ${SANS_FONT}`;
        ctx.fillText(
          truncateText(
            ctx,
            `${data.locale === 'th' ? 'ใกล้สุด' : 'Nearest'}: ${data.nearestStationName}`,
            430
          ),
          padX + contentW - 22,
          stripY + stripH / 2
        );
        ctx.textAlign = 'left';
      }
    }
  }

  // 9. Editorial Footer
  const footerY = height - 62;
  ctx.strokeStyle = pal.border;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(padX, footerY);
  ctx.lineTo(width - padX, footerY);
  ctx.stroke();

  ctx.font = `500 17px ${SANS_FONT}`;
  ctx.fillStyle = pal.textMuted;
  ctx.textBaseline = 'middle';
  ctx.fillText('Himawari-9 IR · ECMWF IFS · NASA FIRMS · Air4Thai', padX, footerY + 26);

  ctx.textAlign = 'right';
  ctx.fillStyle = pal.textSecondary;
  ctx.fillText(
    data.locale === 'th' ? 'ความละเอียด 2×2 กม. · อัปเดตทุกชั่วโมง' : '2×2 km Resolution · Hourly Nowcast',
    width - padX,
    footerY + 26
  );
  ctx.textAlign = 'left';

  return canvas;
}
