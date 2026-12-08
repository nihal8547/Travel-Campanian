// Live location while the app is OPEN (foreground only, Play policy: no background location outside a user-started trip).
// Watches position every ~45 s / 75 m, pauses when the app goes to the background, and names the area for the Home screen.
import { useEffect, useState } from 'react';
import { AppState, type AppStateStatus } from 'react-native';
import * as Location from 'expo-location';

export interface Live { lat: number; lng: number; accuracyM?: number; at: number; area?: string; granted: boolean }

let live: Live | null = null;
let sub: Location.LocationSubscription | null = null;
let lastGeo = 0;
const listeners = new Set<(l: Live | null) => void>();
const emit = () => listeners.forEach((f) => f(live));

async function name(lat: number, lng: number) {
  if (Date.now() - lastGeo < 5 * 60_000 && live?.area) return live.area;
  lastGeo = Date.now();
  try {
    const [g] = await Location.reverseGeocodeAsync({ latitude: lat, longitude: lng });
    const area = g?.district || g?.subregion || g?.city || g?.region || undefined;
    return area && g?.city && area !== g.city ? `${area}, ${g.city}` : area;
  } catch { return live?.area; }
}

async function update(p: Location.LocationObject) {
  const { latitude: lat, longitude: lng, accuracy } = p.coords;
  live = { lat, lng, accuracyM: accuracy ?? undefined, at: p.timestamp || Date.now(), area: live?.area, granted: true };
  emit();
  const area = await name(lat, lng);
  if (live && area !== live.area) { live = { ...live, area }; emit(); }
}

export async function startLive() {
  const perm = await Location.getForegroundPermissionsAsync();
  if (!perm.granted) { live = live ? { ...live, granted: false } : null; emit(); return false; }
  if (sub) return true;
  const last = await Location.getLastKnownPositionAsync({ maxAge: 10 * 60_000 }).catch(() => null);
  if (last) await update(last);
  sub = await Location.watchPositionAsync({ accuracy: Location.Accuracy.Balanced, timeInterval: 45_000, distanceInterval: 75 }, (p) => { update(p); }).catch(() => null);
  return true;
}

export function stopLive() { sub?.remove(); sub = null; }

/** Freshest position: live watcher if under 2 min old, else a quick new fix (max ~6 s), else last known. */
export async function freshPos(): Promise<Live | null> {
  if (live?.granted && Date.now() - live.at < 2 * 60_000) return live;
  const perm = await Location.getForegroundPermissionsAsync();
  if (!perm.granted) return null;
  const fix = await Promise.race([
    Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }).catch(() => null),
    new Promise<null>((r) => setTimeout(() => r(null), 6000)),
  ]);
  const p = fix ?? (await Location.getLastKnownPositionAsync({ maxAge: 30 * 60_000 }).catch(() => null));
  if (p) await update(p);
  return live;
}

/** Starts/stops the watcher with the app's foreground state. Call once from the root layout. */
export function useLiveLocationLifecycle() {
  useEffect(() => {
    startLive();
    const s = AppState.addEventListener('change', (st: AppStateStatus) => { if (st === 'active') startLive(); else stopLive(); });
    return () => { s.remove(); stopLive(); };
  }, []);
}

export function useLiveLocation() {
  const [l, setL] = useState<Live | null>(live);
  useEffect(() => { listeners.add(setL); setL(live); return () => { listeners.delete(setL); }; }, []);
  return l;
}
