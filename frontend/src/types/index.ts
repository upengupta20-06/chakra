export interface CycloneSummary {
  cyclone_id: string;
  name: string | null;
  season: number;
  basin: string;
  observations_count: number;
  start_time: string;
  end_time: string;
  peak_vmax: number;
  had_ri: boolean;
  current_time: string;
  current_vmax: number;
  current_latitude: number;
  current_longitude: number;
  current_mslp: number;
  current_r35: number | null;
  intensity_class: string;
  intensity_short: string;
  intensity_color: string;
  trend: string;
  is_ri: boolean;
  latest_image_index: number;
  track: [number, number][];
}

export interface HistoryPoint {
  time: string;
  latitude: number;
  longitude: number;
  vmax: number;
  mslp: number;
  r35: number | null;
  image_index: number;
  intensity_class: string;
  is_ri: boolean;
}

export interface CycloneDetail {
  cyclone_id: string;
  name: string | null;
  season: number;
  basin: string;
  observations_count: number;
  start_time: string;
  end_time: string;
  peak_vmax: number;
  peak_time: string;
  min_mslp: number;
  held_out: boolean;
  fix_index: number;
  history: HistoryPoint[];
  current_time: string;
  current_latitude: number;
  current_longitude: number;
  current_vmax: number;
  current_mslp: number;
  mslp_estimated: boolean;
  current_r35: number | null;
  current_rmw: number | null;
  intensity_class: string;
  intensity_short: string;
  intensity_color: string;
  severity: string;
  lifecycle_stage: string;
  lifecycle_desc: string;
  trend: string;
  is_ri: boolean;
  trend_desc: string;
  delta_vmax: number;
  trend_window_hours: number;
  movement: { speed_kmh: number; speed_knots: number; bearing_degrees: number; cardinal_direction: string };
}

export interface SatelliteChannel {
  code: string;
  name: string;
  image_url: string;
  min: number | null;
  max: number | null;
  mean: number | null;
  has_data: boolean;
}

export interface SatelliteFrame {
  image_index: number;
  time: string;
  timestep_label: string;
  channels: Record<string, SatelliteChannel>;
}

export interface PredictionResult {
  cyclone_id: string;
  ai_vmax: number;
  estimated_range: [number, number] | null;
  coverage: number | null;
  ai_mslp: number | null;
  ai_r34: number | null;
  intensity_class: string;
  intensity_short: string;
  intensity_color: string;
  channels_used: Record<string, boolean>;
  active_channels_count: number;
  model: string;
  reference_vmax: number;
  error_delta: number;
}

export interface ForecastLead {
  lead_h: number;
  valid_time: string;
  vmax: number;
  low: number;
  high: number;
  delta: number;
  intensity_class: string;
  intensity_color: string;
  observed: number | null;
}

export interface ForecastResult {
  cyclone_id: string;
  initial_time: string;
  initial_vmax: number;
  coverage: number;
  leads: ForecastLead[];
  ri: { probability: number; base_rate: number; times_climatology: number; level: 'HIGH' | 'ELEVATED' | 'LOW' };
}

export interface TimelinePoint {
  time: string;
  fix_index: number;
  observed: number;
  ai: number;
  low: number;
  high: number;
  ri_probability: number;
}

export interface Timeline {
  cyclone_id: string;
  points: TimelinePoint[];
  mae: number;
  bias: number;
  inside_interval_pct: number;
}

export interface Structure {
  available: boolean;
  has_eye: boolean;
  eye_temp_c: number | null;
  coldest_ring_c: number;
  coldest_ring_radius_km: number;
  ring_asymmetry_c: number;
  cold_cloud_pct: number;
  cold_cloud_offset: { km: number; toward: string } | null;
  peak_rain_ring_mm_h: number | null;
  peak_rain_radius_km: number | null;
  profile: { radius_km: number; ir_c: number | null; rain_mm_h: number | null }[];
  methodology: string;
}

export interface NoaaRecord {
  layer_connected: boolean;
  matched: boolean;
  message?: string;
  observation_time?: string;
  ci_number?: number;
  raw_t?: number;
  eye_scene?: string;
  cloud_scene?: string;
}

export interface Explanation {
  cyclone_id: string;
  ai_vmax: number;
  baseline_vmax: number;
  sensors: { code: string; effect_kt: number; share_pct: number; observed: boolean }[];
  highest_contributor: string;
  peak_effect_kt: number;
  peak_distance_km: number;
  base_channel: string;
  overlay_image_url: string;
  methodology: string;
  disclaimer: string;
}

export interface Analog {
  cyclone_id: string;
  name: string | null;
  basin: string;
  year: number;
  time: string;
  vmax: number;
  peak_vmax: number;
  intensity_class: string;
  similarity: number;
  change_24h: number | null;
  in_archive: boolean;
}

export interface AnalogResult {
  library_size: number;
  matches: Analog[];
  outcomes: {
    analogs: number;
    median_change_24h: number;
    p25: number;
    p75: number;
    intensified_pct: number;
    rapid_pct: number;
  } | null;
  disclaimer: string;
}

export interface Alert {
  alert_id: string;
  type: string;
  severity: 'CRITICAL' | 'HIGH' | 'MODERATE';
  title: string;
  cyclone_id: string;
  name: string | null;
  basin: string;
  timestamp: string;
  current_vmax: number;
  reason: string;
}

export interface SystemStatus {
  version: string;
  model: string | null;
  model_message: string | null;
  frame_step_hours: number;
  storms: number;
  fixes: number;
  first_time: string | null;
  last_time: string | null;
  imagery: boolean;
  analog_library: boolean;
}

type CI = [number, number];

export interface Performance {
  test_seasons: [number, number];
  evaluation_samples: number;
  evaluation_storms: number;
  training_samples: number;
  training_seasons: [number, number];
  metrics: {
    mae: number;
    mae_ci: CI;
    rmse: number;
    rmse_ci: CI;
    bias: number;
    r2: number;
    pearson_corr: number;
    within_5kt_pct: number;
    within_10kt_pct: number;
    within_15kt_pct: number;
    within_20kt_pct: number;
    exact_class_accuracy_pct: number;
    within_1class_accuracy_pct: number;
    interval_coverage_pct: number;
    interval_width_kt: number;
  };
  structure: Record<'mslp' | 'r34', { mae: number; samples: number }>;
  ablation: { model: string; mae: number; mae_ci: CI; rmse: number; rmse_ci: CI }[];
  full_history: { samples: number; rmse_single: number; rmse_chakra: number; rmse_ci: CI };
  scatter_data: { actual: number; predicted: number }[];
  residual_distribution: { bin: string; midpoint: number; count: number }[];
  mae_by_intensity: { category: string; mae: number; bias: number; count: number }[];
  confusion_matrix: { classes: string[]; matrix: number[][] };
  performance_by_basin: { basin: string; basin_name: string; samples: number; mae: number; rmse: number }[];
  sensor_subsets: { sensors: string; mae: number; rmse: number; bias: number; coverage_pct: number; mean_width_kt: number }[];
  forecast: {
    leads: {
      lead_h: number;
      samples: number;
      mae_persistence: number;
      mae_trend: number;
      mae_track_only: number;
      mae_chakra: number;
      skill_vs_persistence_pct: number;
      skill_ci: CI;
      coverage_pct: number;
    }[];
    ri: {
      auc: number;
      brier: number;
      brier_skill_pct: number;
      track_only: { auc: number; brier: number; brier_skill_pct: number };
      events: number;
      samples: number;
      base_rate: number;
      reliability: { forecast: number; observed: number; count: number }[];
    };
  };
}
