import type { OfflinePhotoCapability, OfflinePhotoStatus } from './offlinePhoto';
import { studioFetch } from './studioCredits';

async function checked(response: Response) {
  if (!response.ok) { const data = await response.json().catch(() => ({})); throw new Error(data.error || `Offline renderer returned ${response.status}.`); }
  return response;
}
export async function offlinePhotoCapability(): Promise<OfflinePhotoCapability> {
  return (await checked(await fetch('/api/photo-render/capabilities'))).json();
}
export async function startOfflinePhoto(bytes: Uint8Array): Promise<OfflinePhotoStatus> {
  return (await checked(await studioFetch('/api/photo-render/jobs', { method: 'POST', headers: { 'Content-Type': 'application/zip' }, body: bytes as Uint8Array<ArrayBuffer> }, 'photo.render'))).json();
}
export async function readOfflinePhoto(id: string): Promise<OfflinePhotoStatus> {
  return (await checked(await fetch(`/api/photo-render/jobs/${encodeURIComponent(id)}`))).json();
}
export async function cancelOfflinePhoto(id: string): Promise<OfflinePhotoStatus> {
  return (await checked(await fetch(`/api/photo-render/jobs/${encodeURIComponent(id)}`, { method: 'DELETE' }))).json();
}
export function offlinePhotoDownload(id: string, artifact: 'image' | 'report') {
  return `/api/photo-render/jobs/${encodeURIComponent(id)}/${artifact}`;
}
export interface OfflinePhotoRequest { id: number; signal: AbortSignal; resolve: (bytes: Uint8Array) => void; reject: (error: Error) => void; }
