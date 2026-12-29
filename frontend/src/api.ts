import type {
  AssistantStatus,
  ChatHistoryItem,
  ChatResponse,
  FilterCounts,
  GroupFilter,
  GroupSyncResponse,
  LocationSuggestion,
  OrbitPoint,
  OrbitRegime,
  OverheadSatellite,
  Satellite,
  SatelliteGroup,
  SatellitePosition
} from "./types";

const headers = { Accept: "application/json" };

async function readJson<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(path, {
    ...init,
    headers: {
      ...headers,
      ...init?.headers
    }
  });
  if (!response.ok) {
    throw new Error(`Request failed: ${response.status} ${response.statusText}`);
  }

  return response.json() as Promise<T>;
}

export function fetchGroupCounts(): Promise<Record<string, number>> {
  return readJson<Record<string, number>>("/satellites/counts");
}

export function fetchFilteredSatellites(orbit: OrbitRegime, group: GroupFilter): Promise<Satellite[]> {
  return readJson<Satellite[]>(
    `/satellites/filter?orbit=${encodeURIComponent(orbit)}&group=${encodeURIComponent(group)}`
  );
}

export function fetchFilterCounts(orbit: OrbitRegime, group: GroupFilter): Promise<FilterCounts> {
  return readJson<FilterCounts>(
    `/satellites/filter/counts?orbit=${encodeURIComponent(orbit)}&group=${encodeURIComponent(group)}`
  );
}

export function fetchSatellites(group: SatelliteGroup): Promise<Satellite[]> {
  return readJson<Satellite[]>(`/satellites/fetch/${group}`);
}

export function syncSatelliteGroup(group: SatelliteGroup): Promise<GroupSyncResponse> {
  return readJson<GroupSyncResponse>(`/satellites/sync/${group}`, { method: "POST" });
}

export function searchSatellites(query: string): Promise<Satellite[]> {
  return readJson<Satellite[]>(`/satellites/search?q=${encodeURIComponent(query)}`);
}

export function fetchPosition(noradId: number): Promise<SatellitePosition> {
  return readJson<SatellitePosition>(`/satellites/${noradId}/position`);
}

export function fetchPositionsBatch(noradIds: number[]): Promise<SatellitePosition[]> {
  return readJson<SatellitePosition[]>("/satellites/positions", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(noradIds)
  });
}

export function fetchOrbitPath(noradId: number): Promise<OrbitPoint[]> {
  return readJson<OrbitPoint[]>(`/satellites/${noradId}/path`);
}

export function geocodeLocations(query: string): Promise<LocationSuggestion[]> {
  return readJson<LocationSuggestion[]>(`/satellites/geocode?q=${encodeURIComponent(query)}`);
}

export function fetchOverheadSatellites(
  lat: number,
  lon: number,
  limit = 10
): Promise<OverheadSatellite[]> {
  return readJson<OverheadSatellite[]>(
    `/satellites/overhead?lat=${encodeURIComponent(String(lat))}&lon=${encodeURIComponent(String(lon))}&limit=${limit}`
  );
}

export function fetchAssistantStatus(): Promise<AssistantStatus> {
  return readJson<AssistantStatus>("/satellites/assistant/status");
}

export function sendAssistantChat(payload: {
  message: string;
  history: ChatHistoryItem[];
  currentPage: string;
  currentOrbit: string;
  currentGroup: string;
}): Promise<ChatResponse> {
  return readJson<ChatResponse>("/satellites/assistant/chat", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload)
  });
}
