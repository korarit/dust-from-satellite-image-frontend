export type RegionKey = 'north' | 'northeast' | 'central' | 'east' | 'south';

export interface GridChannelSpec {
  index: number;
  name: string;
  model: string;
  quantile: string | null;
  unit: string;
  dtype: string;
  scale: number;
  offset: number;
  nodata: number;
  byte_offset: number;
  byte_length: number;
  note?: string;
}

export interface HistoryGridEntry {
  ts_utc: string;
  path: string;
}

export interface RegionalSliceSummary {
  n_cells: number;
  mean: number;
  median: number;
  p95: number;
  max: number;
  pct_high_risk_gt_37_5: number;
  aqi_tier_counts: Record<string, number>;
  label_th?: string;
}

export interface ManifestPayload {
  schema_version: string;
  updated_at_utc: string;
  models_config_sha256?: string;
  grid_ts_utc: string;
  station_ts_utc: string;
  ecmwf_fetched_at_utc?: string;
  regime_used?: string;
  active_model_weights: Record<string, number>;
  paths: {
    meta_grid_spec: string;
    meta_models_registry: string;
    meta_admin_grid_map?: string;
    meta_topo_grid_pack?: string;
    latest_grid_pack: string;
    latest_overlay_png: string;
    latest_admin_summary: string;
    latest_ecmwf: string;
    latest_firms?: string;
    stations_latest: string;
    stations_history_7d: string;
    latest_history_grid?: string;
  };
  grid_pack_channels: GridChannelSpec[];
  history_pack_channels: GridChannelSpec[];
  history_grid_index: HistoryGridEntry[];
  overlay_bounds_wgs84: [[number, number], [number, number]];
  national_kpis: RegionalSliceSummary;
  cqr_calibration?: {
    enabled: boolean;
    target_coverage: number;
    regime: string;
    ensemble?: { c_low: number; c_high: number };
    models?: Record<string, { c_low: number; c_high: number }>;
  };
  stage2?: {
    enabled: boolean;
    min_excl_km_grid?: number;
    min_excl_km_eval?: number;
    cqr?: { c_low: number; c_high: number };
    n_active_stations?: number;
    mean_active_nbrs_grid?: number;
    mean_active_nbrs_eval?: number | null;
  };
}

export interface GridSpec {
  version?: string;
  crs?: string;
  width: number;
  height: number;
  dx: number;
  dy: number;
  origin_x: number;
  origin_y_top: number;
  n_valid_cells?: number;
  bbox_wgs84?: {
    lat_min: number;
    lat_max: number;
    lon_min: number;
    lon_max: number;
  };
  topo_pack_channels?: GridChannelSpec[];
}

export interface ModelRegistryItem {
  name: string;
  suite_subdir: string;
  pipeline_key: string;
  routing: string;
  has_quantiles: boolean;
  configured_weight: number;
  enabled: boolean;
  role?: string;
  oot_mae_ref_2026_12_16?: number;
  oot_mae_ref_2026_12_9?: number;
  cqr?: {
    day: { c_low: number; c_high: number };
    night: { c_low: number; c_high: number };
  } | null;
}

export interface Stage2RegistryInfo {
  enabled: boolean;
  suite_subdir?: string;
  routing?: string;
  k_neighbors?: number;
  k_pool?: number;
  max_dist_km?: number;
  min_excl_km_grid?: number;
  min_excl_km_eval?: number;
  oot_mae_ref_2026_12_16?: number;
  cqr?: {
    target_coverage: number;
    day: { c_low: number; c_high: number };
    night: { c_low: number; c_high: number };
  } | null;
}

export interface ModelsRegistryPayload {
  schema_version: string;
  pollutant: string;
  quantiles: number[];
  models: ModelRegistryItem[];
  stage2?: Stage2RegistryInfo;
}

export interface AdminSummaryPayload {
  schema_version: string;
  grid_ts_utc: string;
  models: Record<
    string,
    {
      national: RegionalSliceSummary;
      regions: Record<RegionKey, RegionalSliceSummary>;
    }
  >;
}

export interface StationPredictedBundle {
  ensemble: {
    p50: number;
    p10?: number;
    p90?: number;
  };
  models: Record<
    string,
    {
      p50: number;
      p10?: number;
      p90?: number;
    }
  >;
}

export interface StationLatestRecord {
  station_id: string;
  name_th: string;
  name_en: string;
  area_th: string;
  area_en: string;
  station_type: string;
  lat: number;
  lon: number;
  region: RegionKey;
  grid_id: string | null;
  observed: {
    timestamp_utc: string;
    pm25: number | null;
    pm10: number | null;
    aqi_pm25: number | null;
    color_id: string;
  } | null;
  predicted: StationPredictedBundle | null;
}

export interface StationsLatestPayload {
  schema_version: string;
  generated_at_utc: string;
  latest_station_ts_utc: string | null;
  grid_ts_utc: string | null;
  n_stations: number;
  stations: StationLatestRecord[];
}

export interface ModelEvalMetrics {
  n_pairs: number;
  mae: number;
  rmse: number;
  bias: number;
  r2: number | null;
}

export interface StationsHistory7dPayload {
  schema_version: string;
  retention_days: number;
  generated_at_utc: string;
  n_stations: number;
  model_eval_7d: Record<string, ModelEvalMetrics>;
  stations: Record<
    string,
    {
      ts: number[];
      pm25: (number | null)[];
      pm10: (number | null)[];
    }
  >;
  pred_history: Record<
    string,
    {
      ts: number[];
      models: Record<string, (number | null)[]>;
    }
  >;
}

export interface EcmwfPayload {
  schema_version: string;
  model: string;
  wind_speed_unit: string;
  step_deg: number;
  bbox: {
    lat_min: number;
    lat_max: number;
    lon_min: number;
    lon_max: number;
  };
  fetched_at_utc: string;
  times_utc: string[];
  latitudes: number[];
  longitudes: number[];
  variables: Record<string, number[][][]>;
}

export interface DecodedGridPack {
  buffer: Uint16Array;
  channels: GridChannelSpec[];
  width: number;
  height: number;
}
