import { useEffect, useMemo, useState } from "react";
import {
  Activity,
  ArrowLeft,
  Download,
  Eye,
  EyeOff,
  FilterX,
  Globe,
  Loader2,
  LocateFixed,
  MapPin,
  Menu,
  Orbit,
  Radar,
  RefreshCw,
  Search,
  SquareStack,
  X
} from "lucide-react";
import {
  fetchFilterCounts,
  fetchFilteredSatellites,
  fetchOrbitPath,
  fetchOverheadSatellites,
  fetchPosition,
  fetchPositionsBatch,
  geocodeLocations,
  searchSatellites,
  syncSatelliteGroup
} from "./api";
import {
  classifyOrbit,
  GROUPS,
  groupColor,
  groupLabel,
  ORBIT_REGIMES,
  orbitColor,
  orbitLabel
} from "./constants";
import { AssistantChatbot } from "./components/AssistantChatbot";
import { GlobeView } from "./components/GlobeView";
import { OverheadSearchPage } from "./components/OverheadSearchPage";
import type {
  AppPage,
  ChatAction,
  FilterCounts,
  GroupFilter,
  LocationSuggestion,
  OrbitPoint,
  OrbitRegime,
  OverheadSatellite,
  Satellite,
  SatellitePosition
} from "./types";

const OVERHEAD_STORAGE_KEY = "space-trace:overhead-state";
const LIST_PAGE_SIZE = 150;

interface StoredOverheadState {
  query: string;
  selectedLocation: LocationSuggestion | null;
  results: OverheadSatellite[];
  updatedAt: string | null;
}

function loadStoredOverheadState(): StoredOverheadState {
  try {
    const raw = window.sessionStorage.getItem(OVERHEAD_STORAGE_KEY);
    if (!raw) return { query: "", selectedLocation: null, results: [], updatedAt: null };
    const parsed = JSON.parse(raw) as Partial<StoredOverheadState>;
    return {
      query: typeof parsed.query === "string" ? parsed.query : "",
      selectedLocation: parsed.selectedLocation ?? null,
      results: Array.isArray(parsed.results) ? parsed.results : [],
      updatedAt: typeof parsed.updatedAt === "string" ? parsed.updatedAt : null
    };
  } catch {
    return { query: "", selectedLocation: null, results: [], updatedAt: null };
  }
}

// Enforce rule: ALL-ALL is never allowed and redirects to LEO-ALL.
function resolveFilter(nextOrbit: OrbitRegime, nextGroup: GroupFilter): {
  orbit: OrbitRegime;
  group: GroupFilter;
} {
  if (nextOrbit === "all" && nextGroup === "all") {
    return { orbit: "leo", group: "all" };
  }
  return { orbit: nextOrbit, group: nextGroup };
}

export function App() {
  const [activePage, setActivePage] = useState<AppPage>("track");
  const [activeOrbit, setActiveOrbit] = useState<OrbitRegime>("all");
  const [activeGroup, setActiveGroup] = useState<GroupFilter>("latest");
  const [satellites, setSatellites] = useState<Satellite[]>([]);
  const [remoteSearchResults, setRemoteSearchResults] = useState<Satellite[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const [positions, setPositions] = useState<Map<number, SatellitePosition>>(new Map());
  const [selected, setSelected] = useState<Satellite | null>(null);
  const [orbitPath, setOrbitPath] = useState<OrbitPoint[]>([]);
  const [filterCounts, setFilterCounts] = useState<FilterCounts | null>(null);
  const [query, setQuery] = useState("");
  const [visibleListLimit, setVisibleListLimit] = useState(LIST_PAGE_SIZE);
  const [isSidebarOpen, setSidebarOpen] = useState(() =>
    typeof window !== "undefined" ? window.innerWidth > 1024 : true
  );
  const [isDetailsOpen, setDetailsOpen] = useState(() =>
    typeof window !== "undefined" ? window.innerWidth > 1100 : true
  );
  const [showOrbit, setShowOrbit] = useState(true);
  const [showAllSatellites, setShowAllSatellites] = useState(true);
  const [loading, setLoading] = useState(true);
  const [isSyncingStarlink, setIsSyncingStarlink] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [utcNow, setUtcNow] = useState(new Date());
  const [resetCount, setResetCount] = useState(0);
  const [focusCount, setFocusCount] = useState(0);

  // Overhead Search state (retained across page switches and tab refreshes)
  const initialOverhead = useMemo(() => loadStoredOverheadState(), []);
  const [overheadQuery, setOverheadQuery] = useState(initialOverhead.query);
  const [overheadLocation, setOverheadLocation] = useState<LocationSuggestion | null>(
    initialOverhead.selectedLocation
  );
  const [overheadResults, setOverheadResults] = useState<OverheadSatellite[]>(initialOverhead.results);
  const [overheadUpdatedAt, setOverheadUpdatedAt] = useState<string | null>(initialOverhead.updatedAt);
  const [overheadLoading, setOverheadLoading] = useState(false);
  const [overheadError, setOverheadError] = useState<string | null>(null);

  useEffect(() => {
    try {
      const payload: StoredOverheadState = {
        query: overheadQuery,
        selectedLocation: overheadLocation,
        results: overheadResults,
        updatedAt: overheadUpdatedAt
      };
      window.sessionStorage.setItem(OVERHEAD_STORAGE_KEY, JSON.stringify(payload));
    } catch {
      // Ignore storage quota errors
    }
  }, [overheadLocation, overheadQuery, overheadResults, overheadUpdatedAt]);

  useEffect(() => {
    const timer = window.setInterval(() => setUtcNow(new Date()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  const refreshFilterCounts = (orbit: OrbitRegime, group: GroupFilter) => {
    fetchFilterCounts(orbit, group)
      .then((counts) => setFilterCounts(counts))
      .catch(() => {
        // Leave existing counts as-is if backend is unreachable
      });
  };

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    setSelected(null);
    setOrbitPath([]);
    setShowAllSatellites(true);
    setPositions(new Map());
    setVisibleListLimit(LIST_PAGE_SIZE);

    refreshFilterCounts(activeOrbit, activeGroup);

    fetchFilteredSatellites(activeOrbit, activeGroup)
      .then((items) => {
        if (cancelled) return;
        setSatellites(items);
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : "Unable to load satellites");
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [activeOrbit, activeGroup]);

  useEffect(() => {
    if (!selected) return;
    let cancelled = false;
    setShowOrbit(true);

    fetchPosition(selected.noradId)
      .then((position) => {
        if (cancelled) return;
        setPositions((current) => new Map(current).set(position.noradId, position));
      })
      .catch(() => {
        // Keep last known position if the request fails
      });

    fetchOrbitPath(selected.noradId)
      .then((path) => {
        if (!cancelled) setOrbitPath(path);
      })
      .catch(() => {
        if (!cancelled) setOrbitPath([]);
      });

    return () => {
      cancelled = true;
    };
  }, [selected]);

  const trimmedQuery = query.trim();

  useEffect(() => {
    setVisibleListLimit(LIST_PAGE_SIZE);
    if (!trimmedQuery) {
      setRemoteSearchResults([]);
      setIsSearching(false);
      return;
    }

    let cancelled = false;
    setIsSearching(true);
    const timer = window.setTimeout(() => {
      searchSatellites(trimmedQuery)
        .then((items) => {
          if (!cancelled) setRemoteSearchResults(items);
        })
        .catch(() => {
          if (!cancelled) setRemoteSearchResults([]);
        })
        .finally(() => {
          if (!cancelled) setIsSearching(false);
        });
    }, 250);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [trimmedQuery]);

  const filteredSatellites = useMemo(() => {
    const normalized = trimmedQuery.toLowerCase();
    if (!normalized) return satellites;

    const merged = new Map<number, Satellite>();

    const matchesQuery = (satellite: Satellite) =>
      satellite.name.toLowerCase().includes(normalized) || String(satellite.noradId).includes(normalized);

    // Prioritize matches inside the active orbit/group filter first.
    satellites.forEach((satellite) => {
      if (matchesQuery(satellite)) merged.set(satellite.noradId, satellite);
    });

    // Then include global search matches across all groups/orbits.
    remoteSearchResults.forEach((satellite) => {
      if (!merged.has(satellite.noradId) && matchesQuery(satellite)) {
        merged.set(satellite.noradId, satellite);
      }
    });

    return Array.from(merged.values()).sort((a, b) => {
      const aExact = String(a.noradId) === normalized ? 0 : String(a.noradId).startsWith(normalized) ? 1 : 2;
      const bExact = String(b.noradId) === normalized ? 0 : String(b.noradId).startsWith(normalized) ? 1 : 2;
      if (aExact !== bExact) return aExact - bExact;
      return a.name.localeCompare(b.name);
    });
  }, [remoteSearchResults, satellites, trimmedQuery]);

  const globeSatellites = useMemo(() => {
    if (selected && !showAllSatellites) {
      return [selected];
    }
    return filteredSatellites;
  }, [filteredSatellites, selected, showAllSatellites]);

  const positionTargets = useMemo(() => {
    const targetMap = new Map<number, Satellite>();
    if (!selected || showAllSatellites) {
      filteredSatellites.slice(0, 700).forEach((satellite) => targetMap.set(satellite.noradId, satellite));
    }
    if (selected) targetMap.set(selected.noradId, selected);
    return Array.from(targetMap.values());
  }, [filteredSatellites, selected, showAllSatellites]);

  useEffect(() => {
    if (activePage !== "track" || !positionTargets.length) return;
    let cancelled = false;
    const ids = positionTargets.map((satellite) => satellite.noradId);

    const refreshPositions = () => {
      fetchPositionsBatch(ids)
        .then((batch) => {
          if (cancelled) return;
          setPositions((current) => {
            const next = new Map(current);
            batch.forEach((pos) => next.set(pos.noradId, pos));
            return next;
          });
        })
        .catch(() => {
          // Keep last known positions on transient errors
        });
    };

    refreshPositions();
    const timer = window.setInterval(refreshPositions, selected ? 3000 : 6000);

    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [activePage, positionTargets, selected]);

  const handleOrbitSelect = (nextOrbit: OrbitRegime) => {
    const resolved = resolveFilter(nextOrbit, activeGroup);
    setActiveOrbit(resolved.orbit);
    setActiveGroup(resolved.group);
    setResetCount((value) => value + 1);
  };

  const handleGroupSelect = (nextGroup: GroupFilter) => {
    const resolved = resolveFilter(activeOrbit, nextGroup);
    setActiveOrbit(resolved.orbit);
    setActiveGroup(resolved.group);
    setResetCount((value) => value + 1);
  };

  const handleRemoveAllFilters = () => {
    setQuery("");
    setSelected(null);
    setOrbitPath([]);
    setShowOrbit(true);
    setShowAllSatellites(true);
    // ALL-ALL is disallowed -> resets directly to LEO-ALL.
    setActiveOrbit("leo");
    setActiveGroup("all");
    setResetCount((value) => value + 1);
  };

  const handleLoadStarlink = async () => {
    if (isSyncingStarlink) return;
    setIsSyncingStarlink(true);
    setError(null);
    try {
      await syncSatelliteGroup("starlink");
      const items = await fetchFilteredSatellites(activeOrbit, "starlink");
      if (activeGroup === "starlink") {
        setSatellites(items);
        setResetCount((value) => value + 1);
      }
      refreshFilterCounts(activeOrbit, activeGroup);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Failed to load Starlink catalog");
    } finally {
      setIsSyncingStarlink(false);
    }
  };

  const runOverheadQuery = (location: LocationSuggestion) => {
    setOverheadLoading(true);
    setOverheadError(null);
    fetchOverheadSatellites(location.latitude, location.longitude, 10)
      .then((items) => {
        setOverheadResults(items);
        setOverheadUpdatedAt(new Date().toISOString().replace("T", " ").slice(0, 19) + " UTC");
      })
      .catch((err: unknown) => {
        setOverheadError(err instanceof Error ? err.message : "Unable to calculate overhead satellites");
      })
      .finally(() => {
        setOverheadLoading(false);
      });
  };

  const handleSelectOverheadLocation = (location: LocationSuggestion) => {
    setOverheadLocation(location);
    runOverheadQuery(location);
  };

  const handleClearOverhead = () => {
    setOverheadQuery("");
    setOverheadLocation(null);
    setOverheadResults([]);
    setOverheadUpdatedAt(null);
    setOverheadError(null);
  };

  const handleTrackFromOverhead = (sat: OverheadSatellite) => {
    const satellite: Satellite = {
      noradAndGroup: sat.noradAndGroup || `${sat.noradId}${sat.groupName}`,
      noradId: sat.noradId,
      name: sat.name,
      groupName: sat.groupName,
      tleLine1: sat.tleLine1,
      tleLine2: sat.tleLine2
    };
    setPositions((current) =>
      new Map(current).set(sat.noradId, {
        noradId: sat.noradId,
        name: sat.name,
        latitude: sat.latitude,
        longitude: sat.longitude,
        altitude: sat.altitude,
        x: 0,
        y: 0,
        z: 0
      })
    );
    setSelected(satellite);
    setDetailsOpen(true);
    setSidebarOpen(false);
    setFocusCount((value) => value + 1);
    setActivePage("track");
  };

  const handleConfirmAssistantAction = async (action: ChatAction) => {
    switch (action.type) {
      case "FILTER": {
        const nextOrbit = (action.orbit ?? "leo") as OrbitRegime;
        const nextGroup = (action.group ?? "all") as GroupFilter;
        const resolved = resolveFilter(nextOrbit, nextGroup);
        setQuery("");
        setActiveOrbit(resolved.orbit);
        setActiveGroup(resolved.group);
        setShowAllSatellites(true);
        setActivePage("track");
        setResetCount((value) => value + 1);
        break;
      }
      case "RESET_FILTERS": {
        handleRemoveAllFilters();
        setActivePage("track");
        break;
      }
      case "LOAD_STARLINK": {
        setActiveGroup("starlink");
        setActivePage("track");
        await handleLoadStarlink();
        break;
      }
      case "TRACK_SATELLITE": {
        if (action.satellite) {
          setSelected(action.satellite);
          setFocusCount((value) => value + 1);
          setActivePage("track");
        } else if (action.query) {
          setQuery(action.query);
          setSelected(null);
          setActivePage("track");
        }
        break;
      }
      case "SEARCH_SATELLITE": {
        if (action.query) {
          setQuery(action.query);
          setSelected(null);
          setActivePage("track");
        }
        break;
      }
      case "OVERHEAD_SEARCH": {
        const fallbackLabel = action.resolvedName || action.location || "";
        if (
          typeof action.latitude === "number" &&
          typeof action.longitude === "number" &&
          fallbackLabel
        ) {
          const location: LocationSuggestion = {
            displayName: fallbackLabel,
            latitude: action.latitude,
            longitude: action.longitude,
            type: "place",
            country: action.country ?? ""
          };
          setOverheadQuery(location.displayName);
          setOverheadLocation(location);
          setActivePage("overhead");
          runOverheadQuery(location);
        } else if (action.location) {
          setOverheadQuery(action.location);
          setActivePage("overhead");
          try {
            const matches = await geocodeLocations(action.location);
            if (matches.length > 0) {
              setOverheadQuery(matches[0].displayName);
              setOverheadLocation(matches[0]);
              runOverheadQuery(matches[0]);
            } else {
              setOverheadError(`No location found for "${action.location}". Try refining the place name.`);
            }
          } catch {
            setOverheadError(`Location lookup failed for "${action.location}".`);
          }
        }
        break;
      }
    }
  };

  const selectedPosition = selected ? positions.get(selected.noradId) ?? null : null;
  const selectedOrbitRegime = selected ? classifyOrbit(selected.tleLine2) : null;
  const activeFilterLabel = `${orbitLabel(activeOrbit)} · ${groupLabel(activeGroup)}`;
  const starlinkTotalForOrbit = filterCounts?.groupCounts?.starlink ?? 0;
  const showStarlinkPrompt = activeGroup === "starlink" && !loading && satellites.length === 0;
  const isDefaultClearedState = activeOrbit === "leo" && activeGroup === "all" && !trimmedQuery;

  // Hide ALL option in the opposite selector so ALL-ALL is never available in the UI.
  const availableOrbitRegimes = ORBIT_REGIMES.filter((regime) => !(activeGroup === "all" && regime.id === "all"));
  const showAllGroupsOption = activeOrbit !== "all";

  const clearSelection = () => {
    setSelected(null);
    setOrbitPath([]);
    setShowOrbit(true);
    setShowAllSatellites(true);
    setResetCount((value) => value + 1);
  };
  const handleSelectSatellite = (satellite: Satellite | null) => {
    setSelected(satellite);
    if (satellite && typeof window !== "undefined" && window.innerWidth <= 1100) {
      setDetailsOpen(true);
      setSidebarOpen(false);
    }
  };
  const handleSearchKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Enter" && filteredSatellites.length > 0) {
      handleSelectSatellite(filteredSatellites[0]);
    }
  };

  const displayedList = filteredSatellites.slice(0, visibleListLimit);
  const remainingCount = filteredSatellites.length - displayedList.length;

  return (
    <main className="app-shell">
      <header className="topbar">
        <div className="brand">
          <Radar size={24} />
          <div>
            <p>Space Trace</p>
            <span>Real-time satellite operations</span>
          </div>
        </div>

        <nav className="nav-tabs" aria-label="Primary navigation">
          <button
            type="button"
            className={activePage === "track" ? "nav-tab active" : "nav-tab"}
            onClick={() => setActivePage("track")}
          >
            <Radar size={16} />
            Track
          </button>
          <button
            type="button"
            className={activePage === "overhead" ? "nav-tab active" : "nav-tab"}
            onClick={() => setActivePage("overhead")}
          >
            <MapPin size={16} />
            Overhead Search
          </button>
        </nav>

        {activePage === "track" ? (
          <label className="search-box">
            <Search size={17} />
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              onKeyDown={handleSearchKeyDown}
              placeholder="Search by satellite name or NORAD ID"
            />
            {query ? (
              <button type="button" onClick={() => setQuery("")} aria-label="Clear search">
                <X size={16} />
              </button>
            ) : null}
          </label>
        ) : (
          <div className="topbar-spacer" />
        )}

        {activePage === "track" ? (
          <div className="topbar-actions">
            <button
              className={isSidebarOpen ? "icon-button active-toggle" : "icon-button"}
              type="button"
              onClick={() => {
                setSidebarOpen((value) => {
                  const next = !value;
                  if (next && window.innerWidth <= 1024) setDetailsOpen(false);
                  return next;
                });
              }}
            >
              <Menu size={18} />
              <span>Filters</span>
            </button>
            <button
              className={isDetailsOpen ? "icon-button details-toggle active-toggle" : "icon-button details-toggle"}
              type="button"
              onClick={() => {
                setDetailsOpen((value) => {
                  const next = !value;
                  if (next && window.innerWidth <= 1024) setSidebarOpen(false);
                  return next;
                });
              }}
            >
              <Activity size={18} />
              <span>{selected ? "Details" : "List"}</span>
            </button>
          </div>
        ) : null}
      </header>

      <section
        className={[
          activePage === "track" ? "dashboard" : "dashboard hidden-page",
          isSidebarOpen ? "" : "sidebar-closed"
        ]
          .filter(Boolean)
          .join(" ")}
      >
        {(isSidebarOpen || isDetailsOpen) ? (
          <button
            type="button"
            className="drawer-backdrop"
            aria-label="Close side panel"
            onClick={() => {
              setSidebarOpen(false);
              setDetailsOpen(false);
            }}
          />
        ) : null}
        <aside className={isSidebarOpen ? "sidebar" : "sidebar collapsed"}>
          <div className="mobile-drawer-bar">
            <span>Filters</span>
            <button type="button" onClick={() => setSidebarOpen(false)} aria-label="Close filters">
              <X size={16} />
            </button>
          </div>
          <div className="sidebar-filter-header">
            <div className="panel-heading compact">
              <Orbit size={17} />
              <span>Orbit Regime</span>
            </div>
            <button
              type="button"
              className="reset-filters-btn"
              onClick={handleRemoveAllFilters}
              disabled={isDefaultClearedState && !selected}
              title="Clear search and reset filters to LEO · ALL"
            >
              <FilterX size={14} />
              Remove All Filters
            </button>
          </div>

          <div className="orbit-grid">
            {availableOrbitRegimes.map((regime) => {
              const isActive = regime.id === activeOrbit;
              const count = filterCounts?.orbitCounts?.[regime.id];
              return (
                <button
                  key={regime.id}
                  type="button"
                  className={isActive ? "orbit-pill active" : "orbit-pill"}
                  onClick={() => handleOrbitSelect(regime.id)}
                  title={regime.hint}
                >
                  <span className="orbit-pill-top">
                    <span className="color-dot" style={{ backgroundColor: regime.color }} />
                    {regime.label}
                  </span>
                  <strong>{typeof count === "number" ? count : "--"}</strong>
                </button>
              );
            })}
          </div>

          <div className="panel-heading">
            <SquareStack size={17} />
            <span>Satellite Groups</span>
          </div>

          <div className="group-list">
            {showAllGroupsOption ? (
              <button
                className={activeGroup === "all" ? "group-row active" : "group-row"}
                type="button"
                title={`All loaded satellites in ${orbitLabel(activeOrbit)}`}
                onClick={() => handleGroupSelect("all")}
              >
                <span className="color-key" style={{ backgroundColor: "#dce8f5" }} />
                <span>All Groups</span>
                <strong>{filterCounts?.groupCounts?.all ?? "--"}</strong>
              </button>
            ) : null}

            {GROUPS.map((group) => {
              const count = filterCounts?.groupCounts?.[group.id];
              return (
                <button
                  className={group.id === activeGroup ? "group-row active" : "group-row"}
                  key={group.id}
                  type="button"
                  title={
                    group.id === "latest"
                      ? "30 most recently launched satellites"
                      : group.onDemand
                        ? "Large constellation — loaded on demand"
                        : `${orbitLabel(activeOrbit)} · ${group.label}`
                  }
                  onClick={() => handleGroupSelect(group.id)}
                >
                  <span className="color-key" style={{ backgroundColor: group.color }} />
                  <span>{group.label}</span>
                  <strong>
                    {group.onDemand && (count ?? 0) === 0 ? "Load" : count ?? "--"}
                  </strong>
                </button>
              );
            })}
          </div>

          {activeGroup === "starlink" ? (
            <div className="starlink-sidebar-action">
              <button
                type="button"
                className={satellites.length === 0 ? "primary-button" : "secondary-button"}
                disabled={isSyncingStarlink}
                onClick={handleLoadStarlink}
              >
                {isSyncingStarlink ? (
                  <>
                    <Loader2 size={16} className="spin" />
                    Downloading Starlink...
                  </>
                ) : satellites.length === 0 ? (
                  <>
                    <Download size={16} />
                    Load Starlink Catalog
                  </>
                ) : (
                  <>
                    <RefreshCw size={15} />
                    Refresh Starlink ({starlinkTotalForOrbit})
                  </>
                )}
              </button>
              <small>
                {satellites.length > 700
                  ? `Showing 700 of ${satellites.length} on globe.`
                  : "On-demand catalog."}
              </small>
            </div>
          ) : null}
        </aside>

        <section className="globe-stage">
          <GlobeView
            satellites={globeSatellites}
            positions={positions}
            selected={selected}
            orbitPath={showOrbit ? orbitPath : []}
            onSelect={handleSelectSatellite}
            resetSignal={`${activeOrbit}-${activeGroup}-${resetCount}`}
            focusSignal={focusCount}
            visible={activePage === "track"}
          />
          {loading ? <div className="status-banner">Loading {activeFilterLabel}...</div> : null}
          {error ? <div className="status-banner error">{error}</div> : null}
          {showStarlinkPrompt ? (
            <div className="on-demand-overlay">
              <SquareStack size={28} />
              <h2>Starlink Constellation</h2>
              <button
                type="button"
                className="primary-button"
                onClick={handleLoadStarlink}
                disabled={isSyncingStarlink}
              >
                {isSyncingStarlink ? (
                  <>
                    <Loader2 size={17} className="spin" />
                    Loading Starlink...
                  </>
                ) : (
                  <>
                    <Download size={17} />
                    Load Starlink
                  </>
                )}
              </button>
            </div>
          ) : null}
        </section>

        <aside className={isDetailsOpen ? "details-panel" : "details-panel collapsed"}>
          <div className="mobile-drawer-bar">
            <span>{selected ? "Object Details" : "Satellites"}</span>
            <button type="button" onClick={() => setDetailsOpen(false)} aria-label="Close panel">
              <X size={16} />
            </button>
          </div>
          {selected ? (
            <div className="details-view">
              <button
                type="button"
                className="back-to-list-btn"
                onClick={clearSelection}
              >
                <ArrowLeft size={16} />
                Back to {trimmedQuery ? `Search (${filteredSatellites.length})` : activeFilterLabel}
              </button>

              <div className="panel-heading">
                <Activity size={18} />
                <span>Object Details</span>
              </div>

              <div className="identity-block">
                <div className="badge-row">
                  <span style={{ backgroundColor: groupColor(selected.groupName) }}>
                    {groupLabel(selected.groupName)}
                  </span>
                  {selectedOrbitRegime && selectedOrbitRegime !== "unknown" ? (
                    <span
                      className="orbit-badge"
                      style={{
                        borderColor: orbitColor(selectedOrbitRegime),
                        color: orbitColor(selectedOrbitRegime)
                      }}
                    >
                      {orbitLabel(selectedOrbitRegime)}
                    </span>
                  ) : null}
                </div>
                <h1>{selected.name}</h1>
                <p>NORAD {selected.noradId}</p>
              </div>

              <div className="metric-grid">
                <Metric label="Latitude" value={selectedPosition ? selectedPosition.latitude.toFixed(4) : "--"} />
                <Metric label="Longitude" value={selectedPosition ? selectedPosition.longitude.toFixed(4) : "--"} />
                <Metric label="Altitude" value={selectedPosition ? `${selectedPosition.altitude.toFixed(1)} km` : "--"} />
                <Metric label="Path points" value={String(orbitPath.length)} />
              </div>

              <div className="action-stack">
                <button className="secondary-button" type="button" onClick={() => setFocusCount((value) => value + 1)}>
                  <LocateFixed size={17} />
                  Center on Satellite
                </button>
                <button className="secondary-button" type="button" onClick={() => setShowOrbit((value) => !value)}>
                  <Eye size={17} />
                  {showOrbit ? "Hide Orbit Path" : "Show Orbit Path"}
                </button>
                <button
                  className="secondary-button"
                  type="button"
                  onClick={() => setShowAllSatellites((value) => !value)}
                  title={
                    showAllSatellites
                      ? "Hide other satellites and show only the tracked satellite"
                      : "Show all satellites matching the active filter"
                  }
                >
                  {showAllSatellites ? <EyeOff size={17} /> : <Globe size={17} />}
                  {showAllSatellites ? "Hide All Satellites" : "Show All Satellites"}
                </button>
                <button className="secondary-button" type="button" onClick={clearSelection}>
                  <ArrowLeft size={17} />
                  Back to {activeFilterLabel}
                </button>
              </div>
            </div>
          ) : (
            <div className="right-list-view">
              <div className="right-list-header">
                <div className="panel-heading compact">
                  <Activity size={17} />
                  <span>{trimmedQuery ? "Search Results" : activeFilterLabel}</span>
                </div>
                <div className="right-list-meta">
                  <span>
                    {loading || (isSearching && filteredSatellites.length === 0)
                      ? "Loading..."
                      : `${filteredSatellites.length} satellite${filteredSatellites.length === 1 ? "" : "s"}`}
                  </span>
                  {!isDefaultClearedState ? (
                    <button type="button" className="text-clear-btn" onClick={handleRemoveAllFilters}>
                      <FilterX size={13} />
                      Reset
                    </button>
                  ) : null}
                </div>
              </div>

              <div className="right-results-scroll">
                {displayedList.map((satellite) => {
                  const regime = classifyOrbit(satellite.tleLine2);
                  const gColor = groupColor(satellite.groupName);
                  return (
                    <button
                      className="result-row"
                      key={satellite.noradAndGroup}
                      type="button"
                      onClick={() => handleSelectSatellite(satellite)}
                    >
                      <div className="result-row-top">
                        <span className="result-name">{satellite.name}</span>
                        {regime !== "unknown" ? (
                          <em
                            className="mini-orbit-pill"
                            style={{ borderColor: orbitColor(regime), color: orbitColor(regime) }}
                          >
                            {orbitLabel(regime)}
                          </em>
                        ) : null}
                      </div>
                      <small>
                        <i className="tiny-dot" style={{ backgroundColor: gColor }} />
                        NORAD {satellite.noradId} · {groupLabel(satellite.groupName)}
                      </small>
                    </button>
                  );
                })}

                {remainingCount > 0 ? (
                  <button
                    type="button"
                    className="show-more-btn"
                    onClick={() => setVisibleListLimit((value) => value + LIST_PAGE_SIZE)}
                  >
                    Show more ({remainingCount} remaining)
                  </button>
                ) : null}

                {!loading && !isSearching && filteredSatellites.length === 0 ? (
                  <div className="search-empty">
                    {trimmedQuery
                      ? `No satellite found matching "${trimmedQuery}".`
                      : `No satellites match ${activeFilterLabel}.`}
                  </div>
                ) : null}
              </div>
            </div>
          )}
        </aside>
      </section>

      {activePage === "overhead" ? (
        <OverheadSearchPage
          query={overheadQuery}
          selectedLocation={overheadLocation}
          results={overheadResults}
          updatedAt={overheadUpdatedAt}
          loading={overheadLoading}
          error={overheadError}
          onQueryChange={setOverheadQuery}
          onSelectLocation={handleSelectOverheadLocation}
          onRefresh={() => {
            if (overheadLocation) runOverheadQuery(overheadLocation);
          }}
          onClear={handleClearOverhead}
          onTrackSatellite={handleTrackFromOverhead}
        />
      ) : null}

      <AssistantChatbot
        currentPage={activePage}
        currentOrbit={activeOrbit}
        currentGroup={activeGroup}
        onConfirmAction={handleConfirmAssistantAction}
      />

      <footer className="stats-bar">
        <span>Total shown: {filteredSatellites.length}</span>
        <span>Filter: {activeFilterLabel}</span>
        <span>Selected: {selected?.name ?? "None"}</span>
        <span>UTC: {utcNow.toISOString().replace("T", " ").slice(0, 19)}</span>
      </footer>
    </main>
  );
}

function Metric({ label, value }: { label: string; value: string }) {
  return (
    <div className="metric">
      <span>{label}</span>
      <strong>{value}</strong>
    </div>
  );
}
