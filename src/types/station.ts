export type FuelType =
  | '91'
  | '95'
  | '92'
  | '80'
  | 'ديزل'
  | 'سولار'
  | 'غاز طبيعي'
  | 'شحن كهربائي';

export const ALL_FUEL_TYPES: FuelType[] = [
  '91',
  '95',
  'ديزل',
  'غاز طبيعي',
  'شحن كهربائي',
];

export interface LatLng {
  lat: number;
  lng: number;
}

export interface GasStation {
  id: string;
  name: string;
  lat: number;
  lng: number;
  address?: string;
  fuelTypes: FuelType[];
  notes?: string;
  imageUrl?: string;
  createdAt: number;
  lastVisitedAt?: number;
}

export interface StationAd {
  id: string;
  stationId: string;
  title: string;
  description?: string;
  imageUrl?: string;
  isActive: boolean;
  createdAt: number;
  updatedAt: number;
}

export type SponsoredMediaType = 'image' | 'video';

export interface SponsoredAd {
  id: string;
  mediaType: SponsoredMediaType;
  mediaUrl: string;
  title?: string;
  isActive: boolean;
  createdAt: number;
  updatedAt: number;
}

export interface NavigationStep {
  instructions: string;
  maneuver: string;
  distanceMeters: number;
  durationMillis: number;
  startLocation: LatLng;
  endLocation: LatLng;
}

export interface ActiveRouteData {
  path: LatLng[];
  totalDistanceMeters: number;
  totalDurationMillis: number;
  steps: NavigationStep[];
  viewport?: google.maps.LatLngBounds;
}

export interface GpsPosition {
  lat: number;
  lng: number;
  heading: number | null;
  speedKmh: number | null;
  accuracy: number | null;
  timestamp: number;
}

export interface EmergencyContact {
  id: string;
  name: string;
  phone: string;
}

export interface SavedOfflineRoute {
  id: string;
  stationId: string;
  stationName: string;
  origin: LatLng;
  destination: LatLng;
  path: LatLng[];
  totalDistanceMeters: number;
  totalDurationMillis: number;
  steps: NavigationStep[];
  savedAt: number;
}

export interface OfflineRegionPack {
  id: string;
  name: string;
  bounds: {
    north: number;
    south: number;
    west: number;
    east: number;
  };
  center: LatLng;
  stationsCount: number;
  routesCount: number;
  downloadedAt: number;
}

export interface MovementTrip {
  id: string;
  title: string;
  stationId?: string;
  startedAt: number;
  endedAt: number;
  durationMillis: number;
  distanceMeters: number;
  startLocation: LatLng;
  endLocation: LatLng;
  path: LatLng[];
}

export type LiveShareDurationMode = '15m' | '1h' | '3h' | 'manual';

export interface LiveShareSession {
  shareId: string;
  ownerKey: string;
  durationMode: LiveShareDurationMode;
  startedAt: number;
  expiresAtMs: number | null;
  lastUpdatedAt: number | null;
  lastPosition: GpsPosition | null;
}

export interface LiveSharePublicState {
  shareId: string;
  lat: number;
  lng: number;
  accuracy: number;
  heading: number | null;
  speedKmh: number | null;
  durationMode: LiveShareDurationMode;
  isActive: boolean;
  expiresAtMs: number | null;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface SafeArrivalConfig {
  id: string;
  userName: string;
  destinationName: string;
  destination: LatLng;
  stationId?: string;
  radiusMeters: number;
  contactName: string;
  contactPhone: string;
  consentGranted: boolean;
  startedAt: number;
  arrivedAt: number | null;
  status: 'monitoring' | 'verifying' | 'arrived';
}

export interface SpeedRadar {
  id: string;
  lat: number;
  lng: number;
  speedLimitKmh: number;
  recommendedSpeedKmh: number;
  label?: string;
  source: 'admin' | 'osm';
  isActive: boolean;
  createdAt: number;
  updatedAt: number;
}
