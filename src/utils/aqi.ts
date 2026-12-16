import type { RegionKey } from '../types/r2';

export interface AqiBand {
  tierIndex: 0 | 1 | 2 | 3 | 4;
  key: 'very_good' | 'good' | 'moderate' | 'unhealthy_sensitive' | 'hazardous';
  maxInclusive: number;
  mapColor: string;
  badgeLightBg: string;
  badgeLightText: string;
  badgeDarkBg: string;
  badgeDarkText: string;
  dotColor: string;
  nameEn: string;
  nameTh: string;
  adviceEn: string;
  adviceTh: string;
}

export const PCD_AQI_BANDS: readonly AqiBand[] = [
  {
    tierIndex: 0,
    key: 'very_good',
    maxInclusive: 15.0,
    mapColor: '#00B0F0',
    badgeLightBg: '#E0F2FE',
    badgeLightText: '#0369A1',
    badgeDarkBg: 'rgba(2, 132, 199, 0.22)',
    badgeDarkText: '#38BDF8',
    dotColor: '#0284C7',
    nameEn: 'Very Good',
    nameTh: 'ดีมาก',
    adviceEn: 'Clean air — ideal for all outdoor activities.',
    adviceTh: 'อากาศสะอาด เหมาะกับกิจกรรมกลางแจ้งทุกประเภท',
  },
  {
    tierIndex: 1,
    key: 'good',
    maxInclusive: 25.0,
    mapColor: '#92D050',
    badgeLightBg: '#ECFCCB',
    badgeLightText: '#3F6212',
    badgeDarkBg: 'rgba(101, 163, 13, 0.22)',
    badgeDarkText: '#A3E635',
    dotColor: '#4D9A2A',
    nameEn: 'Good',
    nameTh: 'ดี',
    adviceEn: 'Safe for outdoor activities as usual.',
    adviceTh: 'คุณภาพอากาศดี ทำกิจกรรมกลางแจ้งได้ตามปกติ',
  },
  {
    tierIndex: 2,
    key: 'moderate',
    maxInclusive: 37.5,
    mapColor: '#FACC15',
    badgeLightBg: '#FEF3C7',
    badgeLightText: '#92400E',
    badgeDarkBg: 'rgba(217, 119, 6, 0.22)',
    badgeDarkText: '#FBBF24',
    dotColor: '#CA8A04',
    nameEn: 'Moderate',
    nameTh: 'ปานกลาง',
    adviceEn: 'Sensitive groups should watch for mild symptoms.',
    adviceTh: 'ทำกิจกรรมกลางแจ้งได้ปกติ กลุ่มเสี่ยงควรสังเกตอาการ',
  },
  {
    tierIndex: 3,
    key: 'unhealthy_sensitive',
    maxInclusive: 75.0,
    mapColor: '#FF7C00',
    badgeLightBg: '#FFEDD5',
    badgeLightText: '#9A3412',
    badgeDarkBg: 'rgba(234, 88, 12, 0.24)',
    badgeDarkText: '#FB923C',
    dotColor: '#EA580C',
    nameEn: 'Unhealthy for Sensitive Groups',
    nameTh: 'เริ่มมีผลกระทบต่อสุขภาพ',
    adviceEn: 'Reduce prolonged outdoor exertion and wear a mask.',
    adviceTh: 'ลดเวลาอยู่กลางแจ้งและสวมหน้ากากป้องกันฝุ่น',
  },
  {
    tierIndex: 4,
    key: 'hazardous',
    maxInclusive: Infinity,
    mapColor: '#EF4444',
    badgeLightBg: '#FEE2E2',
    badgeLightText: '#991B1B',
    badgeDarkBg: 'rgba(220, 38, 38, 0.26)',
    badgeDarkText: '#F87171',
    dotColor: '#DC2626',
    nameEn: 'Unhealthy',
    nameTh: 'มีผลกระทบต่อสุขภาพ',
    adviceEn: 'Avoid outdoor activity; stay indoors with air filtration.',
    adviceTh: 'งดกิจกรรมกลางแจ้งและสวมหน้ากาก N95 เมื่อออกนอกอาคาร',
  },
] as const;

export function getAqiBand(pm25: number | null | undefined): AqiBand {
  if (pm25 == null || !Number.isFinite(pm25)) return PCD_AQI_BANDS[0];
  const v = Math.max(0, pm25);
  if (v <= 15.0) return PCD_AQI_BANDS[0];
  if (v <= 25.0) return PCD_AQI_BANDS[1];
  if (v <= 37.5) return PCD_AQI_BANDS[2];
  if (v <= 75.0) return PCD_AQI_BANDS[3];
  return PCD_AQI_BANDS[4];
}

export const REGION_META: Record<
  RegionKey,
  { nameTh: string; nameEn: string; center: [number, number]; zoom: number }
> = {
  north: { nameTh: 'ภาคเหนือ', nameEn: 'Northern', center: [99.2, 18.8], zoom: 6.8 },
  northeast: { nameTh: 'ภาคอีสาน', nameEn: 'Northeastern', center: [103.1, 16.4], zoom: 6.7 },
  central: { nameTh: 'ภาคกลางและตะวันตก', nameEn: 'Central & West', center: [100.3, 14.5], zoom: 6.8 },
  east: { nameTh: 'ภาคตะวันออก', nameEn: 'Eastern', center: [101.6, 13.1], zoom: 7.4 },
  south: { nameTh: 'ภาคใต้', nameEn: 'Southern', center: [99.6, 8.6], zoom: 6.6 },
};

export const MODEL_DISPLAY_INFO: Record<
  string,
  { labelEn: string; labelTh: string; roleEn: string; roleTh: string }
> = {
  ensemble: {
    labelEn: '2-Stage Ensemble (Spatial Assimilation)',
    labelTh: '2-Stage Ensemble (ปรับแก้เชิงพื้นที่)',
    roleEn: 'Prod-4 satellite prior + Stage-2 topography-aware residual assimilation with CQR',
    roleTh: 'ผสานดาวเทียม 4 โมเดล + Stage-2 ปรับแก้ตามสถานีรอบข้างและภูมิประเทศ พร้อม CQR',
  },
  stage1_ensemble: {
    labelEn: '1-Stage Ensemble (Prod-4 Satellite)',
    labelTh: '1-Stage Ensemble (ดาวเทียมล้วน 4 โมเดล)',
    roleEn: 'Pure satellite + ECMWF + FIRMS prior before Stage-2 station assimilation',
    roleTh: 'ค่าพยากรณ์จากดาวเทียมและอากาศล้วน ก่อนปรับแก้เชิงพื้นที่ Stage-2',
  },
  ir_pinball: {
    labelEn: 'IR-Pinball Net',
    labelTh: 'IR-Pinball Net',
    roleEn: 'Quantile regression neural network for P10/P50/P90 bounds',
    roleTh: 'ประเมินทั้งค่ากลางและขอบเขตบน-ล่างของฝุ่น',
  },
  ir_hybrid: {
    labelEn: 'IR-Hybrid Net',
    labelTh: 'IR-Hybrid Net',
    roleEn: 'Gated residual + attention architecture on 55 atmospheric features',
    roleTh: 'วิเคราะห์ความสัมพันธ์คลื่นอินฟราเรดและลม-ความกดอากาศ',
  },
  temporal_ir_net: {
    labelEn: 'Temporal IR-Net',
    labelTh: 'Temporal IR-Net',
    roleEn: '48-hour causal sequence model tracking haze buildup over time',
    roleTh: 'ติดตามการสะสมตัวของฝุ่นย้อนหลัง 48 ชั่วโมง',
  },
  st_sat_gnn: {
    labelEn: 'ST-SatGNN',
    labelTh: 'ST-SatGNN',
    roleEn: 'Spatio-temporal graph network modeling cross-region transport',
    roleTh: 'แบบจำลองกราฟเชื่อมโยงการพัดพาฝุ่นข้ามพื้นที่',
  },
};
