import { LatLng } from '../types/station';

const EARTH_RADIUS_M = 6371000;

function toRad(deg: number): number {
  return (deg * Math.PI) / 180;
}

function toDeg(rad: number): number {
  return (rad * 180) / Math.PI;
}

export function haversineDistanceMeters(a: LatLng, b: LatLng): number {
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const lat1 = toRad(a.lat);
  const lat2 = toRad(b.lat);

  const sinDLat = Math.sin(dLat / 2);
  const sinDLng = Math.sin(dLng / 2);

  const h =
    sinDLat * sinDLat + Math.cos(lat1) * Math.cos(lat2) * sinDLng * sinDLng;
  const c = 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
  return EARTH_RADIUS_M * c;
}

export function computeBearing(from: LatLng, to: LatLng): number {
  const lat1 = toRad(from.lat);
  const lat2 = toRad(to.lat);
  const dLng = toRad(to.lng - from.lng);

  const y = Math.sin(dLng) * Math.cos(lat2);
  const x =
    Math.cos(lat1) * Math.sin(lat2) -
    Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLng);
  const brng = toDeg(Math.atan2(y, x));
  return (brng + 360) % 360;
}

export function closestPointOnPath(
  point: LatLng,
  path: LatLng[]
): {
  nearestIndex: number;
  distanceToPathMeters: number;
  remainingMeters: number;
} {
  if (path.length === 0) {
    return { nearestIndex: 0, distanceToPathMeters: 0, remainingMeters: 0 };
  }
  if (path.length === 1) {
    const dist = haversineDistanceMeters(point, path[0]);
    return { nearestIndex: 0, distanceToPathMeters: dist, remainingMeters: dist };
  }

  let minDist = Infinity;
  let nearestIdx = 0;

  for (let i = 0; i < path.length; i++) {
    const d = haversineDistanceMeters(point, path[i]);
    if (d < minDist) {
      minDist = d;
      nearestIdx = i;
    }
  }

  let remaining = haversineDistanceMeters(point, path[nearestIdx]);
  for (let i = nearestIdx; i < path.length - 1; i++) {
    remaining += haversineDistanceMeters(path[i], path[i + 1]);
  }

  return {
    nearestIndex: nearestIdx,
    distanceToPathMeters: minDist,
    remainingMeters: remaining,
  };
}

export function formatDistanceAr(meters: number): string {
  if (!Number.isFinite(meters) || meters < 0) return '—';
  if (meters < 1000) {
    return `${Math.round(meters)} م`;
  }
  const km = meters / 1000;
  if (km < 10) {
    return `${km.toFixed(1)} كم`;
  }
  return `${Math.round(km)} كم`;
}

export function formatDurationAr(millis: number): string {
  if (!Number.isFinite(millis) || millis <= 0) return 'أقل من دقيقة';
  const totalMinutes = Math.max(1, Math.round(millis / 60000));
  if (totalMinutes < 60) {
    return `${totalMinutes} دقيقة`;
  }
  const hours = Math.floor(totalMinutes / 60);
  const mins = totalMinutes % 60;
  if (mins === 0) {
    return `${hours} ساعة`;
  }
  return `${hours} س ${mins} د`;
}

export function formatEtaTimeAr(remainingMillis: number): string {
  const eta = new Date(Date.now() + Math.max(0, remainingMillis));
  return eta.toLocaleTimeString('ar-EG', {
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function isQuotaOrAuthError(err: unknown): boolean {
  if (!err) return false;
  const text =
    err instanceof Error
      ? `${err.name} ${err.message}`
      : typeof err === 'object'
        ? JSON.stringify(err)
        : String(err);
  const upper = text.toUpperCase();
  return (
    upper.includes('429') ||
    upper.includes('RESOURCE_EXHAUSTED') ||
    upper.includes('OVER_QUERY_LIMIT') ||
    upper.includes('OVERQUOTAMAPERROR') ||
    upper.includes('QUOTAEXCEEDEDERROR')
  );
}

export function notifyQuotaExceededIfNeeded(err: unknown): boolean {
  if (isQuotaOrAuthError(err)) {
    window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
    return true;
  }
  return false;
}
