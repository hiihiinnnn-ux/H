import * as Location from 'expo-location';
import * as TaskManager from 'expo-task-manager';
import * as SecureStore from 'expo-secure-store';
import * as Crypto from 'expo-crypto';
import { ApiError } from '@darb/shared';
import { backgroundApi, getStoredToken } from './session';

const task = 'darb-authorized-trip-gps';
const activeKey = 'darb.gps.active';
const queueKey = 'darb.gps.queue';
type Active = { id: string; expires: number };
type Sample = { id:string; latitude:number; longitude:number; accuracy:number; recordedAt:string };
let pipeline = Promise.resolve();

export async function stopGps() {
  await SecureStore.deleteItemAsync(activeKey);
  if (await Location.hasStartedLocationUpdatesAsync(task)) await Location.stopLocationUpdatesAsync(task);
  await SecureStore.deleteItemAsync(queueKey);
}

async function send(points: Location.LocationObject[]) {
  const token = await getStoredToken();
  const record = await SecureStore.getItemAsync(activeKey);
  const trip = record ? JSON.parse(record) as Active : null;
  if (!trip || !token || trip.expires <= Date.now()) { await stopGps(); return; }
  const previous = JSON.parse(await SecureStore.getItemAsync(queueKey) ?? '[]') as Sample[];
  const next = points.filter(p=>p.coords.accuracy!==null && p.coords.accuracy<=10_000).map(p=>({
    id: Crypto.randomUUID(), latitude:p.coords.latitude, longitude:p.coords.longitude,
    accuracy: p.coords.accuracy!, recordedAt: new Date(p.timestamp).toISOString(),
  }));
  // Store only the most recent points in the encrypted native store.
  const pending = [...previous, ...next].slice(-10);
  if (!pending.length) return;
  const stillActive = await SecureStore.getItemAsync(activeKey);
  if (stillActive !== record) return;
  await SecureStore.setItemAsync(queueKey,JSON.stringify(pending));
  try {
    await backgroundApi(token)(`driver/trips/${trip.id}/location`,'POST',{samples:pending});
    await SecureStore.deleteItemAsync(queueKey);
  } catch (error) {
    if (error instanceof ApiError && [401,403,404].includes(error.status)) await stopGps();
  }
}
export function queueGps(points: Location.LocationObject[]) {
  pipeline = pipeline.catch(()=>undefined).then(()=>send(points));
  return pipeline;
}
TaskManager.defineTask<{locations:Location.LocationObject[]}>(task,async ({data,error})=>{
  if (!error && data?.locations.length) await queueGps(data.locations);
});

export async function startGps(id: string) {
  const foreground = await Location.requestForegroundPermissionsAsync();
  if (!foreground.granted) return 'denied';
  await stopGps();
  const background = await Location.requestBackgroundPermissionsAsync();
  await SecureStore.setItemAsync(activeKey, JSON.stringify({ id, expires:Date.now()+12*3_600_000 }));
  if (!background.granted) return 'foreground';
  try {
    await Location.startLocationUpdatesAsync(task, {
      accuracy:Location.Accuracy.Balanced, timeInterval:8000,distanceInterval:20,
      showsBackgroundLocationIndicator:true,pausesUpdatesAutomatically:true,
      foregroundService:{ notificationTitle:'DARB | درب', notificationBody:'Trip location sharing · مشاركة موقع الرحلة',
        notificationColor:'#D62839',killServiceOnDestroy:true },
    });
    return 'background';
  } catch { return 'foreground'; }
}
