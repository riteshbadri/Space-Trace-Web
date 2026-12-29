import { useEffect, useRef, useState } from "react";
import {
  Compass,
  Crosshair,
  Loader2,
  MapPin,
  Navigation,
  RefreshCw,
  Search,
  X
} from "lucide-react";
import { geocodeLocations } from "../api";
import { groupColor } from "../constants";
import type { LocationSuggestion, OverheadSatellite } from "../types";

export interface OverheadSearchPageProps {
  query: string;
  selectedLocation: LocationSuggestion | null;
  results: OverheadSatellite[];
  updatedAt: string | null;
  loading: boolean;
  error: string | null;
  onQueryChange: (query: string) => void;
  onSelectLocation: (location: LocationSuggestion) => void;
  onRefresh: () => void;
  onClear: () => void;
  onTrackSatellite: (satellite: OverheadSatellite) => void;
}

const QUICK_LOCATIONS: LocationSuggestion[] = [
  { displayName: "New Delhi, Delhi, India", latitude: 28.6139, longitude: 77.209, type: "city", country: "India" },
  { displayName: "Bengaluru, Karnataka, India", latitude: 12.9716, longitude: 77.5946, type: "city", country: "India" },
  { displayName: "Mumbai, Maharashtra, India", latitude: 19.076, longitude: 72.8777, type: "city", country: "India" },
  { displayName: "London, United Kingdom", latitude: 51.5074, longitude: -0.1278, type: "city", country: "United Kingdom" },
  { displayName: "New York, United States", latitude: 40.7128, longitude: -74.006, type: "city", country: "United States" },
  { displayName: "Tokyo, Japan", latitude: 35.6762, longitude: 139.6503, type: "city", country: "Japan" }
];

function compassLabel(deg: number) {
  const dirs = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"];
  const index = Math.round(((deg % 360) + 360) % 360 / 45) % 8;
  return `${dirs[index]} ${Math.round(deg)}°`;
}

export function OverheadSearchPage({
  query,
  selectedLocation,
  results,
  updatedAt,
  loading,
  error,
  onQueryChange,
  onSelectLocation,
  onRefresh,
  onClear,
  onTrackSatellite
}: OverheadSearchPageProps) {
  const [suggestions, setSuggestions] = useState<LocationSuggestion[]>([]);
  const [isSuggesting, setIsSuggesting] = useState(false);
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [highlightedIndex, setHighlightedIndex] = useState(-1);
  const [geoError, setGeoError] = useState<string | null>(null);
  const [isLocating, setIsLocating] = useState(false);
  const searchWrapRef = useRef<HTMLDivElement | null>(null);
  const skipNextSuggestRef = useRef(false);

  useEffect(() => {
    const handleOutsideClick = (event: MouseEvent) => {
      if (searchWrapRef.current && !searchWrapRef.current.contains(event.target as Node)) {
        setDropdownOpen(false);
      }
    };
    document.addEventListener("mousedown", handleOutsideClick);
    return () => document.removeEventListener("mousedown", handleOutsideClick);
  }, []);

  useEffect(() => {
    const trimmed = query.trim();
    if (skipNextSuggestRef.current) {
      skipNextSuggestRef.current = false;
      return;
    }
    if (trimmed.length < 2) {
      setSuggestions([]);
      setIsSuggesting(false);
      setHighlightedIndex(-1);
      return;
    }

    let cancelled = false;
    setIsSuggesting(true);
    const timer = window.setTimeout(() => {
      geocodeLocations(trimmed)
        .then((items) => {
          if (cancelled) return;
          setSuggestions(items);
          setHighlightedIndex(items.length > 0 ? 0 : -1);
          setDropdownOpen(true);
        })
        .catch(() => {
          if (!cancelled) {
            setSuggestions([]);
            setHighlightedIndex(-1);
          }
        })
        .finally(() => {
          if (!cancelled) setIsSuggesting(false);
        });
    }, 300);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [query]);

  const chooseLocation = (location: LocationSuggestion) => {
    skipNextSuggestRef.current = true;
    setGeoError(null);
    setDropdownOpen(false);
    setSuggestions([]);
    setHighlightedIndex(-1);
    onQueryChange(location.displayName);
    onSelectLocation(location);
  };

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    if (highlightedIndex >= 0 && suggestions[highlightedIndex]) {
      chooseLocation(suggestions[highlightedIndex]);
      return;
    }
    if (suggestions.length > 0) {
      chooseLocation(suggestions[0]);
      return;
    }
    const trimmed = query.trim();
    if (trimmed.length < 2) return;
    setIsSuggesting(true);
    geocodeLocations(trimmed)
      .then((items) => {
        if (items.length > 0) {
          chooseLocation(items[0]);
        } else {
          setGeoError(`No location found for "${trimmed}". Try a city name or coordinates like 28.6139, 77.2090.`);
        }
      })
      .catch(() => {
        setGeoError("Location search failed. Check your connection or enter coordinates like 28.6139, 77.2090.");
      })
      .finally(() => setIsSuggesting(false));
  };

  const handleKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (!dropdownOpen || suggestions.length === 0) return;
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setHighlightedIndex((prev) => (prev + 1) % suggestions.length);
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setHighlightedIndex((prev) => (prev <= 0 ? suggestions.length - 1 : prev - 1));
    } else if (event.key === "Escape") {
      setDropdownOpen(false);
    }
  };

  const handleUseMyLocation = () => {
    if (!navigator.geolocation) {
      setGeoError("Geolocation is not supported by your browser.");
      return;
    }
    setGeoError(null);
    setIsLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setIsLocating(false);
        chooseLocation({
          displayName: `My Location (${pos.coords.latitude.toFixed(4)}, ${pos.coords.longitude.toFixed(4)})`,
          latitude: pos.coords.latitude,
          longitude: pos.coords.longitude,
          type: "gps",
          country: ""
        });
      },
      (err) => {
        setIsLocating(false);
        setGeoError(err.message || "Unable to read your location.");
      },
      { enableHighAccuracy: false, timeout: 10000 }
    );
  };

  return (
    <section className="overhead-page">
      <div className="overhead-container">
        <div className="overhead-hero">
          <h1>Overhead Satellite Search</h1>
          <p>Search any location or coordinates to find the 10 closest satellites.</p>
        </div>

        <form className="location-search-form" onSubmit={handleSubmit}>
          <div className="location-search-wrap" ref={searchWrapRef}>
            <div className="location-input-box">
              <Search size={18} />
              <input
                value={query}
                onChange={(event) => {
                  setGeoError(null);
                  onQueryChange(event.target.value);
                  setDropdownOpen(true);
                }}
                onFocus={() => {
                  if (suggestions.length > 0) setDropdownOpen(true);
                }}
                onKeyDown={handleKeyDown}
                placeholder="Search a place (e.g. Bengaluru, Eiffel Tower, Tokyo, or 28.6139, 77.2090)"
                aria-label="Search location"
              />
              {isSuggesting ? <Loader2 size={16} className="spin" /> : null}
              {query ? (
                <button
                  type="button"
                  className="inline-clear-btn"
                  onClick={() => {
                    setGeoError(null);
                    setSuggestions([]);
                    setDropdownOpen(false);
                    onClear();
                  }}
                  aria-label="Clear location"
                >
                  <X size={16} />
                </button>
              ) : null}
            </div>

            {dropdownOpen && suggestions.length > 0 ? (
              <ul className="autocomplete-menu" role="listbox">
                {suggestions.map((item, idx) => (
                  <li key={`${item.displayName}-${item.latitude}-${item.longitude}`}>
                    <button
                      type="button"
                      className={idx === highlightedIndex ? "autocomplete-item active" : "autocomplete-item"}
                      onMouseEnter={() => setHighlightedIndex(idx)}
                      onClick={() => chooseLocation(item)}
                    >
                      <MapPin size={16} />
                      <div>
                        <strong>{item.displayName}</strong>
                        <small>
                          {item.latitude.toFixed(4)}, {item.longitude.toFixed(4)}
                          {item.type ? ` · ${item.type}` : ""}
                        </small>
                      </div>
                    </button>
                  </li>
                ))}
              </ul>
            ) : null}
          </div>

          <button className="primary-button" type="submit" disabled={loading || !query.trim()}>
            {loading ? <Loader2 size={16} className="spin" /> : <Search size={16} />}
            Find Closest
          </button>

          <button
            className="secondary-button"
            type="button"
            onClick={handleUseMyLocation}
            disabled={isLocating}
            title="Use browser location"
          >
            {isLocating ? <Loader2 size={16} className="spin" /> : <Navigation size={16} />}
            My Location
          </button>
        </form>

        <div className="quick-chips">
          <span>Quick picks:</span>
          {QUICK_LOCATIONS.map((loc) => (
            <button
              key={loc.displayName}
              type="button"
              className="chip-button"
              onClick={() => chooseLocation(loc)}
            >
              {loc.displayName.split(",")[0]}
            </button>
          ))}
        </div>

        {geoError ? <div className="overhead-alert error">{geoError}</div> : null}
        {error ? <div className="overhead-alert error">{error}</div> : null}

        {selectedLocation ? (
          <div className="location-summary-card">
            <div className="location-summary-info">
              <MapPin size={20} />
              <div>
                <h2>{selectedLocation.displayName}</h2>
                <p>
                  Lat <strong>{selectedLocation.latitude.toFixed(4)}°</strong> · Lon{" "}
                  <strong>{selectedLocation.longitude.toFixed(4)}°</strong>
                  {updatedAt ? ` · Computed ${updatedAt}` : ""}
                </p>
              </div>
            </div>
            <div className="location-summary-actions">
              <button className="secondary-button" type="button" onClick={onRefresh} disabled={loading}>
                <RefreshCw size={15} className={loading ? "spin" : ""} />
                Refresh
              </button>
              <button
                className="secondary-button"
                type="button"
                onClick={() => {
                  setGeoError(null);
                  setSuggestions([]);
                  onClear();
                }}
              >
                <X size={15} />
                Clear
              </button>
            </div>
          </div>
        ) : null}

        {loading ? (
          <div className="overhead-loading-card">
            <Loader2 size={24} className="spin" />
            <span>Computing current surface distances across tracked satellites...</span>
          </div>
        ) : results.length > 0 ? (
          <div className="overhead-results-wrap">
            <div className="overhead-results-header">
              <span>Top {results.length} Closest Satellites</span>
            </div>
            <div className="overhead-grid">
              {results.map((sat, index) => {
                const color = groupColor(sat.groupName);
                return (
                  <button
                    key={`${sat.noradId}-${index}`}
                    type="button"
                    className="overhead-row"
                    onClick={() => onTrackSatellite(sat)}
                  >
                    <div className="overhead-rank">#{index + 1}</div>
                    <div className="overhead-main">
                      <div className="overhead-title">
                        <strong>{sat.name}</strong>
                        <span className="group-pill" style={{ borderColor: color, color }}>
                          {sat.groupName}
                        </span>
                      </div>
                      <small className="overhead-meta">
                        NORAD {sat.noradId} · {sat.latitude.toFixed(2)}°, {sat.longitude.toFixed(2)}° · Alt{" "}
                        {sat.altitude.toFixed(0)} km
                      </small>
                    </div>
                    <div className="overhead-distance">
                      <strong>{sat.distanceKm.toFixed(1)} km</strong>
                      <small>
                        <Compass size={12} />
                        {compassLabel(sat.bearingDeg)}
                      </small>
                    </div>
                    <div className="overhead-track-cta">
                      <Crosshair size={16} />
                      Track
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        ) : selectedLocation ? (
          <div className="overhead-empty">
            <Crosshair size={28} />
            <h3>No satellites available in catalog yet</h3>
            <p>Make sure the backend has finished syncing at least one satellite group, then click Refresh.</p>
          </div>
        ) : (
          <div className="overhead-empty">
            <MapPin size={30} />
            <h3>Search a location</h3>
            <p>Enter a city, place, or coordinates above.</p>
          </div>
        )}
      </div>
    </section>
  );
}
