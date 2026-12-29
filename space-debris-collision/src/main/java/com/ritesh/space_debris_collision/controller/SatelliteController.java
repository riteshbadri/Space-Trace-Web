package com.ritesh.space_debris_collision.controller;

import com.ritesh.space_debris_collision.dto.ChatRequestDTO;
import com.ritesh.space_debris_collision.dto.ChatResponseDTO;
import com.ritesh.space_debris_collision.dto.FilterCountsDTO;
import com.ritesh.space_debris_collision.dto.LocationSuggestionDTO;
import com.ritesh.space_debris_collision.dto.OrbitPointDTO;
import com.ritesh.space_debris_collision.dto.OverheadSatelliteDTO;
import com.ritesh.space_debris_collision.dto.SatellitePositionDTO;
import com.ritesh.space_debris_collision.entity.Satellite;
import com.ritesh.space_debris_collision.service.GeocodingService;
import com.ritesh.space_debris_collision.service.LlmAssistantService;
import com.ritesh.space_debris_collision.service.OrbitPropagationService;
import com.ritesh.space_debris_collision.service.SatelliteService;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

import java.io.IOException;
import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/satellites")
@RequiredArgsConstructor
public class SatelliteController {

    private static final int ORBIT_PATH_INTERVAL_SECONDS = 120;

    private final SatelliteService satelliteService;
    private final OrbitPropagationService orbitPropagationService;
    private final GeocodingService geocodingService;
    private final LlmAssistantService llmAssistantService;

    @GetMapping("/assistant/status")
    public Map<String, Object> getAssistantStatus() {
        return Map.of(
                "configured", llmAssistantService.isConfigured(),
                "model", llmAssistantService.getModelName()
        );
    }

    @PostMapping("/assistant/chat")
    public ChatResponseDTO chatWithAssistant(@RequestBody ChatRequestDTO request) {
        return llmAssistantService.chat(request);
    }

    @GetMapping("/counts")
    public Map<String, Long> getGroupCounts() {
        return satelliteService.getGroupCounts();
    }

    @GetMapping("/filter")
    public List<Satellite> filterSatellites(
            @RequestParam(value = "orbit", defaultValue = "all") String orbit,
            @RequestParam(value = "group", defaultValue = "latest") String group
    ) {
        return satelliteService.fetchSatellitesByFilter(orbit, group);
    }

    @GetMapping("/filter/counts")
    public FilterCountsDTO getFilterCounts(
            @RequestParam(value = "orbit", defaultValue = "all") String orbit,
            @RequestParam(value = "group", defaultValue = "latest") String group
    ) {
        return satelliteService.getFilterCounts(orbit, group);
    }

    @PostMapping("/sync/{group}")
    public Map<String, Object> syncGroup(@PathVariable String group) {
        try {
            int syncedCount = satelliteService.syncSatelliteGroup(group);
            return Map.of(
                    "group", group,
                    "count", syncedCount,
                    "synced", true
            );
        } catch (Exception ex) {
            throw new ResponseStatusException(
                    HttpStatus.BAD_GATEWAY,
                    "Failed to sync group '" + group + "': " + ex.getMessage(),
                    ex
            );
        }
    }

    @GetMapping("/search")
    public List<Satellite> searchSatellites(@RequestParam("q") String query) {
        return satelliteService.searchSatellites(query);
    }

    @GetMapping("/geocode")
    public List<LocationSuggestionDTO> geocodeLocations(@RequestParam("q") String query) {
        return geocodingService.searchLocations(query);
    }

    @GetMapping("/overhead")
    public List<OverheadSatelliteDTO> getClosestOverhead(
            @RequestParam("lat") double lat,
            @RequestParam("lon") double lon,
            @RequestParam(value = "limit", defaultValue = "10") int limit
    ) {
        if (lat < -90.0 || lat > 90.0 || lon < -180.0 || lon > 180.0) {
            throw new ResponseStatusException(
                    HttpStatus.BAD_REQUEST,
                    "Latitude must be between -90 and 90, and longitude between -180 and 180."
            );
        }
        int boundedLimit = Math.max(1, Math.min(limit, 50));
        List<Satellite> distinctSatellites = satelliteService.getAllDistinctSatellites();
        return orbitPropagationService.getClosestSatellites(distinctSatellites, lat, lon, boundedLimit);
    }

    @PostMapping("/positions")
    public List<SatellitePositionDTO> getPositionsBatch(@RequestBody List<Long> noradIds) {
        List<Satellite> satellites = satelliteService.fetchDistinctSatellitesByNoradIds(noradIds);
        return orbitPropagationService.getPositionsBatch(satellites);
    }

    @GetMapping("/fetch/{group}")
    public List<Satellite> fetchSatellitesByGroup(@PathVariable String group) throws IOException {
        return satelliteService.fetchSatelliteDataByGroup(group);
    }

    @GetMapping("/fetch/id/{id}")
    public Satellite fetchSatelliteById(@PathVariable Long id) {
        return requireSatellite(id);
    }

    @GetMapping("/{noradId}/position")
    public SatellitePositionDTO getPosition(@PathVariable Long noradId) {
        Satellite satellite = requireSatellite(noradId);
        return orbitPropagationService.getCurrentPosition(satellite);
    }

    @GetMapping("/{noradId}/path")
    public List<OrbitPointDTO> getPath(@PathVariable Long noradId) {
        Satellite satellite = requireSatellite(noradId);
        return orbitPropagationService.getOrbitPath(satellite, ORBIT_PATH_INTERVAL_SECONDS);
    }

    private Satellite requireSatellite(Long noradId) {
        Satellite satellite = satelliteService.fetchSatelliteDataById(noradId);
        if (satellite == null) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Satellite not found for NORAD ID " + noradId);
        }
        return satellite;
    }

}
