import {
  Alert, AnalogResult, CycloneDetail, CycloneSummary, DetectionResult, Explanation, ForecastResult, HistoryStorm, HistoryTrack,
  LiveStatus, NoaaRecord, PathForecast, Performance, PredictionResult, Regions, SatelliteFrame, Structure, SystemStatus, Timeline
} from '../types';

const BASE = '/api';

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(BASE + path, init);
  } catch {
    throw new Error('Cannot reach the analysis server. Is the backend running?');
  }
  if (!res.ok) {
    const body = await res.json().catch(() => null);
    throw new Error(typeof body?.detail === 'string' ? body.detail : `Request failed (${res.status})`);
  }
  return res.json();
}

const post = <T>(path: string, body: object) =>
  request<T>(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });

const storm = (id: string, sub = '', at?: string) =>
  `/cyclones/${encodeURIComponent(id)}${sub}${at ? `?at=${encodeURIComponent(at)}` : ''}`;

export const fetchStatus = () => request<SystemStatus>('/status');
export const fetchCyclones = () => request<{ total: number; cyclones: CycloneSummary[] }>('/cyclones?limit=500');
export const fetchAlerts = () => request<{ total: number; alerts: Alert[]; disclaimer: string }>('/alerts');
export const fetchPerformance = () => request<Performance>('/performance');

export const fetchDetail = (id: string, at?: string) => request<CycloneDetail>(storm(id, '', at));
export const fetchSatellite = (id: string, at?: string) => request<{ frames: SatelliteFrame[] }>(storm(id, '/satellite', at));
export const fetchTimeline = (id: string) => request<Timeline>(storm(id, '/timeline'));
export const fetchStructure = (id: string, at?: string) =>
  request<{ measured: Structure; noaa_adt_hursat: NoaaRecord }>(storm(id, '/structure', at));

export const predictIntensity = (cyclone_id: string, at?: string, active_channels?: string[]) =>
  post<PredictionResult>('/predict/intensity', { cyclone_id, at, active_channels });
export const predictForecast = (cyclone_id: string, at?: string) => post<ForecastResult>('/predict/forecast', { cyclone_id, at });
export const fetchExplanation = (cyclone_id: string, at: string | undefined, base_channel: number) =>
  post<Explanation>('/explain', { cyclone_id, at, base_channel });
export const fetchAnalogs = (cyclone_id: string, at?: string, limit = 5) =>
  post<AnalogResult>('/similar', { cyclone_id, at, limit });

export const predictPath = (cyclone_id: string, at?: string) => post<PathForecast>('/predict/path', { cyclone_id, at });
export const fetchArchiveDetection = (id: string, at?: string) => request<DetectionResult>(storm(id, '/detection', at));
export const cloudUrl = (id: string, at: string) => BASE + storm(id, '/cloud.png', at);

export const fetchRegions = (at: string) => request<Regions>(`/regions?at=${encodeURIComponent(at)}`);
export const fetchHistory = () => request<{ storms: HistoryStorm[] }>('/history');
export const fetchHistoryTrack = (id: string) => request<HistoryTrack>(`/history/${encodeURIComponent(id)}`);

export const detectImage = (file: Blob) =>
  request<DetectionResult>('/detect', { method: 'POST', headers: { 'Content-Type': file.type || 'application/octet-stream' }, body: file });

export const fetchLive = () => request<LiveStatus>('/live');
export const startScan = (at?: string) =>
  request<LiveStatus>(`/live/scan${at ? `?at=${encodeURIComponent(at)}` : ''}`, { method: 'POST' });
export const mosaicUrl = (time: string) => `${BASE}/live/mosaic.jpg?t=${encodeURIComponent(time)}`;
export const thumbUrl = (id: string) => `${BASE}/cyclones/${encodeURIComponent(id)}/thumb.jpg`;
