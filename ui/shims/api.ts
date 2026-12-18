import { invoke } from '@tauri-apps/api/core';
export interface ApiResult<T> { ok: boolean; data?: T; message?: string; code?: string }
export const apiUrl = (path: string) => `https://api.itsmarwan.xyz${path}`;
export const getAccessToken = async () => null;
export async function apiFetch<T = Record<string, unknown>>(path: string, options: { method?: string; body?: Record<string, unknown> } = {}): Promise<ApiResult<T>> {
  try {
    const response = await invoke<{ status: number; body: any }>('api', { path, method: options.method ?? 'GET', body: options.body ?? null });
    return response.status < 400 ? { ok: true, data: response.body } : { ok: false, message: response.body.message, code: response.body.code };
  } catch (error) { return { ok: false, message: String(error) }; }
}
