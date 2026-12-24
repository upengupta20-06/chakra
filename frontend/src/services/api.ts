import {
  Alert, AnalogResult, CycloneDetail, CycloneSummary, Explanation, ForecastResult, NoaaRecord, Performance,
  PredictionResult, SatelliteFrame, Structure, SystemStatus, Timeline
} from '../types';

const BASE = '/api';

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(BASE + path, init);
  } catch {
    throw new Error('Cannot reach the Chakra API. Is the backend running?');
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
