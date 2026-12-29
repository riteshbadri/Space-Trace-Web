import type { GroupFilter, OrbitRegime, SatelliteGroup } from "./types";

export const ORBIT_REGIMES: Array<{ id: OrbitRegime; label: string; hint: string; color: string }> = [
  { id: "leo", label: "LEO", hint: "Low Earth Orbit (< 2,000 km)", color: "#21d4f3" },
  { id: "meo", label: "MEO", hint: "Medium Earth Orbit (2,000–35,000 km)", color: "#f6b13d" },
  { id: "geo", label: "GEO", hint: "Geostationary / Geosynchronous (≥ 35,000 km)", color: "#ff5a67" },
  { id: "heo", label: "HEO", hint: "Highly Elliptical Orbit (e ≥ 0.25)", color: "#d2a8ff" },
  { id: "all", label: "ALL", hint: "All orbit regimes", color: "#9cb2c8" }
];

export const GROUPS: Array<{ id: SatelliteGroup; label: string; color: string; onDemand?: boolean }> = [
  { id: "latest", label: "Latest (30)", color: "#21d4f3" },
  { id: "stations", label: "Stations", color: "#f6b13d" },
  { id: "weather", label: "Weather", color: "#61d394" },
  { id: "starlink", label: "Starlink", color: "#2e83ff", onDemand: true },
  { id: "science", label: "Science", color: "#d2a8ff" },
  { id: "engineering", label: "Engineering", color: "#ff8f6b" },
  { id: "gnss", label: "GNSS", color: "#8bd3ff" },
  { id: "galileo", label: "Galileo", color: "#93f0b7" },
  { id: "cubesat", label: "CubeSat", color: "#f9d66d" },
  { id: "geo", label: "GEO", color: "#ff5a67" },
  { id: "resource", label: "Resource", color: "#a0aec0" },
  { id: "analyst", label: "Analyst", color: "#6ee7f9" },
  { id: "sarsat", label: "SARSAT", color: "#f472b6" },
  { id: "dmc", label: "DMC", color: "#c7d2fe" },
  { id: "spire", label: "Spire", color: "#7dd3fc" }
];

export const groupColor = (groupName?: string) => {
  const normalized = groupName?.toLowerCase();
  if (normalized === "last-30-days") return "#21d4f3";
  const group = GROUPS.find((item) => item.id === normalized);
  return group?.color ?? "#21d4f3";
};

export const groupLabel = (group: GroupFilter | string) => {
  const normalized = group.toLowerCase();
  if (normalized === "all") return "ALL";
  if (normalized === "last-30-days") return "Latest (30)";
  return GROUPS.find((item) => item.id === normalized)?.label ?? group;
};

export const orbitLabel = (orbit: OrbitRegime | string) => {
  const normalized = orbit.toLowerCase();
  return ORBIT_REGIMES.find((item) => item.id === normalized)?.label ?? orbit.toUpperCase();
};

export const orbitColor = (orbit: OrbitRegime | string) => {
  const normalized = orbit.toLowerCase();
  return ORBIT_REGIMES.find((item) => item.id === normalized)?.color ?? "#9cb2c8";
};

const EARTH_MU_KM3_S2 = 398600.4418;
const EARTH_RADIUS_KM = 6378.137;
const SECONDS_PER_DAY = 86400.0;

export function classifyOrbit(tleLine2?: string): OrbitRegime | "unknown" {
  if (!tleLine2 || tleLine2.length < 63) return "unknown";
  const eccentricity = Number.parseFloat(`0.${tleLine2.slice(26, 33).trim()}`);
  const meanMotion = Number.parseFloat(tleLine2.slice(52, 63).trim());
  if (!Number.isFinite(eccentricity) || !Number.isFinite(meanMotion) || meanMotion <= 0) {
    return "unknown";
  }
  if (eccentricity >= 0.25) return "heo";
  const nRadPerSec = (meanMotion * 2 * Math.PI) / SECONDS_PER_DAY;
  const semiMajorAxisKm = Math.cbrt(EARTH_MU_KM3_S2 / (nRadPerSec * nRadPerSec));
  const meanAltitudeKm = semiMajorAxisKm - EARTH_RADIUS_KM;
  if (meanAltitudeKm < 2000) return "leo";
  if (meanAltitudeKm < 35000) return "meo";
  return "geo";
}
