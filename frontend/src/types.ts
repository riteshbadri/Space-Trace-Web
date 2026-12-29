export type SatelliteGroup =
  | "latest"
  | "stations"
  | "weather"
  | "starlink"
  | "science"
  | "engineering"
  | "gnss"
  | "galileo"
  | "cubesat"
  | "geo"
  | "resource"
  | "analyst"
  | "sarsat"
  | "dmc"
  | "spire";

export type OrbitRegime = "all" | "leo" | "meo" | "geo" | "heo";

export type GroupFilter = "all" | SatelliteGroup;

export type AppPage = "track" | "overhead";

export interface Satellite {
  noradAndGroup: string;
  noradId: number;
  name: string;
  groupName: string;
  tleLine1: string;
  tleLine2: string;
}

export interface SatellitePosition {
  noradId: number;
  name: string;
  latitude: number;
  longitude: number;
  altitude: number;
  x: number;
  y: number;
  z: number;
}

export interface OrbitPoint {
  timestamp: string;
  latitude: number;
  longitude: number;
  altitude: number;
}

export interface GroupSyncResponse {
  group: string;
  count: number;
  synced: boolean;
}

export interface FilterCounts {
  effectiveOrbit: OrbitRegime;
  effectiveGroup: GroupFilter;
  orbitCounts: Record<string, number>;
  groupCounts: Record<string, number>;
}

export interface LocationSuggestion {
  displayName: string;
  latitude: number;
  longitude: number;
  type: string;
  country: string;
}

export interface OverheadSatellite extends Satellite {
  latitude: number;
  longitude: number;
  altitude: number;
  distanceKm: number;
  bearingDeg: number;
  timestamp: string;
}

export type ChatActionType =
  | "FILTER"
  | "SEARCH_SATELLITE"
  | "TRACK_SATELLITE"
  | "OVERHEAD_SEARCH"
  | "RESET_FILTERS"
  | "LOAD_STARLINK";

export interface ChatAction {
  type: ChatActionType;
  label: string;
  orbit?: string;
  group?: string;
  query?: string;
  location?: string;
  noradId?: number;
  resolvedName?: string;
  latitude?: number;
  longitude?: number;
  country?: string;
  satellite?: Satellite;
}

export interface ChatHistoryItem {
  role: "user" | "assistant";
  content: string;
}

export interface ChatResponse {
  reply: string;
  action: ChatAction | null;
  configured: boolean;
  model: string;
}

export interface AssistantStatus {
  configured: boolean;
  model: string;
}
