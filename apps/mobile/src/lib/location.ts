import * as Location from 'expo-location';
import * as TaskManager from 'expo-task-manager';
import * as Notifications from 'expo-notifications';
import { api } from './api';

export const TRIP_TASK = 'wayla-trip-location';

export interface Pos { lat: number; lng: number; accuracyM?: number }

/** Approximate position for discovery (no precise location needed). */
export async function currentPos(): Promise<Pos | null> {
  const perm = await Location.getForegroundPermissionsAsync();
  if (!perm.granted) return null;
  const last = await Location.getLastKnownPositionAsync({ maxAge: 5 * 60000 });
  const p = last ?? (await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }).catch(() => null));
  return p ? { lat: p.coords.latitude, lng: p.coords.longitude, accuracyM: p.coords.accuracy ?? undefined } : null;
}

export async function askForeground(): Promise<boolean> {
  const r = await Location.requestForegroundPermissionsAsync();
  return r.granted;
}

async function onPing(p: Pos) {
  try {
    const r = await api.tripPing(p.lat, p.lng, p.accuracyM);
    if (r.options?.length && r.prompt) {
      await Notifications.scheduleNotificationAsync({ content: { title: 'Wayla', body: r.prompt, data: { url: '/trip' } }, trigger: null });
    } else if (r.signal.type === 'covered') {
      const s = r.stops.find((x) => x.seq === r.signal.seq);
      if (s) await Notifications.scheduleNotificationAsync({ content: { title: `✅ ${s.name} covered`, body: r.progress.label, data: { url: '/trip' } }, trigger: null });
    }
    return r;
  } catch { return null; }
}

// Must be defined at module scope (imported from the root layout).
TaskManager.defineTask<{ locations: Location.LocationObject[] }>(TRIP_TASK, async ({ data, error }) => {
  if (error || !data?.locations?.length) return;
  const l = data.locations[data.locations.length - 1];
  await onPing({ lat: l.coords.latitude, lng: l.coords.longitude, accuracyM: l.coords.accuracy ?? undefined });
});

let watcher: Location.LocationSubscription | null = null;

/**
 * Trip tracking, started only by the user's "Start trip" tap.
 * Android: foreground service with a visible notification (Play policy: no always-on background location).
 * If the service can't start, we track while the app is open and the server sends push reminders as backup.
 */
export async function startTracking(onUpdate: (r: Awaited<ReturnType<typeof onPing>>) => void): Promise<'service' | 'foreground' | 'denied'> {
  if (!(await askForeground())) return 'denied';
  try {
    await Location.startLocationUpdatesAsync(TRIP_TASK, {
      accuracy: Location.Accuracy.High,
      timeInterval: 90_000,
      distanceInterval: 40,
      deferredUpdatesInterval: 60_000,
      pausesUpdatesAutomatically: true,
      foregroundService: { notificationTitle: 'Wayla trip is running', notificationBody: 'Marking your stops as covered. End the trip to stop.', notificationColor: '#7A1131', killServiceOnDestroy: true },
    });
  } catch {
    /* fall through to foreground watcher */
  }
  watcher?.remove();
  watcher = await Location.watchPositionAsync({ accuracy: Location.Accuracy.High, timeInterval: 60_000, distanceInterval: 40 }, async (l) => {
    onUpdate(await onPing({ lat: l.coords.latitude, lng: l.coords.longitude, accuracyM: l.coords.accuracy ?? undefined }));
  });
  return (await Location.hasStartedLocationUpdatesAsync(TRIP_TASK).catch(() => false)) ? 'service' : 'foreground';
}

export async function stopTracking() {
  watcher?.remove();
  watcher = null;
  if (await Location.hasStartedLocationUpdatesAsync(TRIP_TASK).catch(() => false)) await Location.stopLocationUpdatesAsync(TRIP_TASK);
}
