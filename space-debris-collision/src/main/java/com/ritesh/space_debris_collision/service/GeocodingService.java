package com.ritesh.space_debris_collision.service;

import com.ritesh.space_debris_collision.dto.LocationSuggestionDTO;
import lombok.RequiredArgsConstructor;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.core.ParameterizedTypeReference;
import org.springframework.http.HttpHeaders;
import org.springframework.stereotype.Service;
import org.springframework.web.reactive.function.client.WebClient;
import org.springframework.web.util.UriComponentsBuilder;

import java.net.URI;
import java.time.Duration;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

@Service
@RequiredArgsConstructor
public class GeocodingService {

    private static final Logger log = LoggerFactory.getLogger(GeocodingService.class);

    private static final Pattern COORDINATE_PATTERN = Pattern.compile(
            "^\\s*(-?\\d+(?:\\.\\d+)?)\\s*[,\\s]+\\s*(-?\\d+(?:\\.\\d+)?)\\s*$"
    );

    private final WebClient webClient;

    public List<LocationSuggestionDTO> searchLocations(String rawQuery) {
        if (rawQuery == null || rawQuery.trim().length() < 2) {
            return List.of();
        }
        String query = rawQuery.trim();

        LocationSuggestionDTO directCoords = tryParseCoordinates(query);
        if (directCoords != null) {
            return List.of(directCoords);
        }

        List<LocationSuggestionDTO> nominatimResults = queryNominatim(query);
        if (!nominatimResults.isEmpty()) {
            return nominatimResults;
        }

        return queryPhoton(query);
    }

    private LocationSuggestionDTO tryParseCoordinates(String query) {
        Matcher matcher = COORDINATE_PATTERN.matcher(query);
        if (!matcher.matches()) {
            return null;
        }
        try {
            double lat = Double.parseDouble(matcher.group(1));
            double lon = Double.parseDouble(matcher.group(2));
            if (lat < -90.0 || lat > 90.0 || lon < -180.0 || lon > 180.0) {
                return null;
            }
            return new LocationSuggestionDTO(
                    String.format("Coordinates (%.4f, %.4f)", lat, lon),
                    lat,
                    lon,
                    "coordinates",
                    ""
            );
        } catch (NumberFormatException ex) {
            return null;
        }
    }

    private List<LocationSuggestionDTO> queryNominatim(String query) {
        try {
            URI uri = UriComponentsBuilder
                    .fromUriString("https://nominatim.openstreetmap.org/search")
                    .queryParam("q", query)
                    .queryParam("format", "jsonv2")
                    .queryParam("limit", 6)
                    .queryParam("addressdetails", 1)
                    .build()
                    .encode()
                    .toUri();

            List<Map<String, Object>> response = webClient.get()
                    .uri(uri)
                    .header(HttpHeaders.USER_AGENT, "SpaceTrace/1.0 (satellite-tracking)")
                    .header(HttpHeaders.ACCEPT_LANGUAGE, "en")
                    .retrieve()
                    .bodyToMono(new ParameterizedTypeReference<List<Map<String, Object>>>() {})
                    .block(Duration.ofSeconds(10));

            if (response == null || response.isEmpty()) {
                return List.of();
            }

            List<LocationSuggestionDTO> suggestions = new ArrayList<>();
            for (Map<String, Object> item : response) {
                String displayName = asString(item.get("display_name"));
                Double lat = asDouble(item.get("lat"));
                Double lon = asDouble(item.get("lon"));
                if (displayName.isEmpty() || lat == null || lon == null) {
                    continue;
                }
                String type = asString(item.get("type"));
                if (type.isEmpty()) {
                    type = asString(item.get("class"));
                }
                String country = "";
                Object addressObj = item.get("address");
                if (addressObj instanceof Map<?, ?> addressMap) {
                    country = asString(addressMap.get("country"));
                }
                suggestions.add(new LocationSuggestionDTO(displayName, lat, lon, type, country));
            }
            return suggestions;
        } catch (Exception ex) {
            log.warn("Nominatim geocoding failed for '{}': {}", query, ex.getMessage());
            return List.of();
        }
    }

    private List<LocationSuggestionDTO> queryPhoton(String query) {
        try {
            URI uri = UriComponentsBuilder
                    .fromUriString("https://photon.komoot.io/api/")
                    .queryParam("q", query)
                    .queryParam("limit", 6)
                    .build()
                    .encode()
                    .toUri();

            Map<String, Object> response = webClient.get()
                    .uri(uri)
                    .header(HttpHeaders.USER_AGENT, "SpaceTrace/1.0 (satellite-tracking)")
                    .retrieve()
                    .bodyToMono(new ParameterizedTypeReference<Map<String, Object>>() {})
                    .block(Duration.ofSeconds(10));

            if (response == null || !(response.get("features") instanceof List<?> features)) {
                return List.of();
            }

            List<LocationSuggestionDTO> suggestions = new ArrayList<>();
            for (Object featureObj : features) {
                if (!(featureObj instanceof Map<?, ?> feature)) {
                    continue;
                }
                if (!(feature.get("geometry") instanceof Map<?, ?> geometry)
                        || !(geometry.get("coordinates") instanceof List<?> coords)
                        || coords.size() < 2) {
                    continue;
                }
                Double lon = asDouble(coords.get(0));
                Double lat = asDouble(coords.get(1));
                if (lat == null || lon == null) {
                    continue;
                }

                String name = "";
                String city = "";
                String state = "";
                String country = "";
                String type = "";
                if (feature.get("properties") instanceof Map<?, ?> props) {
                    name = asString(props.get("name"));
                    city = asString(props.get("city"));
                    state = asString(props.get("state"));
                    country = asString(props.get("country"));
                    type = asString(props.get("type"));
                }

                List<String> parts = new ArrayList<>();
                if (!name.isEmpty()) parts.add(name);
                if (!city.isEmpty() && !city.equalsIgnoreCase(name)) parts.add(city);
                if (!state.isEmpty() && !state.equalsIgnoreCase(name)) parts.add(state);
                if (!country.isEmpty()) parts.add(country);

                String displayName = parts.isEmpty()
                        ? String.format("%.4f, %.4f", lat, lon)
                        : String.join(", ", parts);

                suggestions.add(new LocationSuggestionDTO(displayName, lat, lon, type, country));
            }
            return suggestions;
        } catch (Exception ex) {
            log.warn("Photon geocoding failed for '{}': {}", query, ex.getMessage());
            return List.of();
        }
    }

    private String asString(Object value) {
        return value == null ? "" : String.valueOf(value).trim();
    }

    private Double asDouble(Object value) {
        if (value instanceof Number number) {
            return number.doubleValue();
        }
        if (value instanceof String str && !str.isBlank()) {
            try {
                return Double.parseDouble(str.trim());
            } catch (NumberFormatException ignored) {
                return null;
            }
        }
        return null;
    }
}
