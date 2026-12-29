package com.ritesh.space_debris_collision.service;

import com.ritesh.space_debris_collision.client.CelesTrakClient;
import com.ritesh.space_debris_collision.dto.FilterCountsDTO;
import com.ritesh.space_debris_collision.entity.Satellite;
import com.ritesh.space_debris_collision.parser.TleParser;
import com.ritesh.space_debris_collision.repository.SatelliteRepository;
import lombok.RequiredArgsConstructor;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;

import java.io.IOException;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.HashSet;

@Service
@RequiredArgsConstructor
public class SatelliteService {

    public static final int LATEST_LIMIT = 30;
    private static final String ON_DEMAND_STARLINK_GROUP = "starlink";

    private static final Logger log = LoggerFactory.getLogger(SatelliteService.class);

    private static final Comparator<Satellite> LAUNCH_RECENCY_COMPARATOR =
            Comparator.comparingInt(SatelliteService::extractLaunchYear).reversed()
                    .thenComparing(Comparator.comparingInt(SatelliteService::extractLaunchNumber).reversed())
                    .thenComparing(Comparator.comparingLong((Satellite s) -> s.getNoradId() == null ? 0L : s.getNoradId()).reversed())
                    .thenComparing(SatelliteService::extractLaunchPiece, Comparator.reverseOrder());

    private final CelesTrakClient celesTrakClient;
    private final TleParser tleParser;
    private final SatelliteRepository satelliteRepository;

    public int syncSatelliteGroup(String group) throws IOException {
        String normalizedGroup = normalizeGroupName(group);
        String tleData = celesTrakClient.fetchTleData(normalizedGroup);
        List<Satellite> satelliteList = tleParser.parse(tleData, normalizedGroup);
        if (!satelliteList.isEmpty()) {
            satelliteRepository.saveAll(satelliteList);
            log.info("Synced {} satellites for group '{}'.", satelliteList.size(), normalizedGroup);
        } else {
            log.warn("No TLE records parsed for group '{}'.", normalizedGroup);
        }
        return satelliteList.size();
    }

    public List<Satellite> fetchSatelliteDataByGroup(String group) {
        String requested = group == null ? "" : group.trim().toLowerCase(Locale.ROOT);
        String normalizedGroup = normalizeGroupName(requested);

        // Starlink is strictly on-demand: never auto-sync on a plain GET request.
        if (ON_DEMAND_STARLINK_GROUP.equals(normalizedGroup)) {
            return satelliteRepository.findByGroupName(normalizedGroup);
        }

        if ("latest".equals(requested) || "last-30-days".equals(requested)) {
            List<Satellite> recentGroup = satelliteRepository.findByGroupName("last-30-days");
            if (recentGroup.isEmpty()) {
                try {
                    syncSatelliteGroup("last-30-days");
                    recentGroup = satelliteRepository.findByGroupName("last-30-days");
                } catch (Exception ex) {
                    log.warn("On-demand sync failed for 'last-30-days': {}", ex.getMessage());
                }
            }

            if (!recentGroup.isEmpty()) {
                return selectLatestLaunched(recentGroup, LATEST_LIMIT);
            }

            // Fallback: pick the 30 most recently launched objects across all stored groups.
            List<Satellite> allStored = satelliteRepository.findAll();
            if (!allStored.isEmpty()) {
                log.info("Using fallback latest {} satellites from {} stored catalog records.",
                        LATEST_LIMIT, allStored.size());
                return selectLatestLaunched(allStored, LATEST_LIMIT);
            }
            return List.of();
        }

        List<Satellite> satellites = satelliteRepository.findByGroupName(normalizedGroup);
        if (satellites.isEmpty()) {
            try {
                syncSatelliteGroup(normalizedGroup);
                satellites = satelliteRepository.findByGroupName(normalizedGroup);
            } catch (Exception ex) {
                log.warn("On-demand sync failed for group '{}': {}", normalizedGroup, ex.getMessage());
            }
        }
        return satellites;
    }

    public Map<String, Long> getGroupCounts() {
        Map<String, Long> counts = new LinkedHashMap<>();
        long totalRows = 0L;
        for (Object[] row : satelliteRepository.countGroupedByGroupName()) {
            if (row == null || row.length < 2 || row[0] == null || row[1] == null) {
                continue;
            }
            String dbGroup = String.valueOf(row[0]).toLowerCase(Locale.ROOT);
            long count = ((Number) row[1]).longValue();
            totalRows += count;
            if ("last-30-days".equals(dbGroup)) {
                counts.put("latest", Math.min(count, LATEST_LIMIT));
            } else {
                counts.put(dbGroup, count);
            }
        }

        // Reflect the fallback latest-30 count when last-30-days is empty but other groups exist.
        if (counts.getOrDefault("latest", 0L) == 0L && totalRows > 0L) {
            long distinctTotal = satelliteRepository.countDistinctNoradIds();
            counts.put("latest", Math.min(distinctTotal, LATEST_LIMIT));
        }

        counts.putIfAbsent(ON_DEMAND_STARLINK_GROUP, 0L);
        return counts;
    }

    public Satellite fetchSatelliteDataById(Long id) {
        return satelliteRepository.findTopByNoradId(id);
    }

    public List<Satellite> fetchDistinctSatellitesByNoradIds(List<Long> noradIds) {
        if (noradIds == null || noradIds.isEmpty()) {
            return List.of();
        }
        List<Long> boundedIds = noradIds.stream()
                .filter(id -> id != null && id > 0)
                .distinct()
                .limit(1000)
                .toList();
        if (boundedIds.isEmpty()) {
            return List.of();
        }
        Map<Long, Satellite> unique = new LinkedHashMap<>();
        for (Satellite satellite : satelliteRepository.findByNoradIdIn(boundedIds)) {
            unique.putIfAbsent(satellite.getNoradId(), satellite);
        }
        return new ArrayList<>(unique.values());
    }

    public List<Satellite> getAllDistinctSatellites() {
        Map<Long, Satellite> unique = new LinkedHashMap<>();
        for (Satellite satellite : satelliteRepository.findAll()) {
            if (satellite.getNoradId() != null) {
                unique.putIfAbsent(satellite.getNoradId(), satellite);
            }
        }
        return new ArrayList<>(unique.values());
    }

    public List<Satellite> searchSatellites(String rawQuery) {
        if (rawQuery == null || rawQuery.trim().isEmpty()) {
            return List.of();
        }
        String query = rawQuery.trim();
        Map<Long, Satellite> uniqueByNoradId = new LinkedHashMap<>();
        for (Satellite satellite : satelliteRepository.searchByNameOrNoradId(query)) {
            uniqueByNoradId.putIfAbsent(satellite.getNoradId(), satellite);
            if (uniqueByNoradId.size() >= 100) {
                break;
            }
        }
        return new ArrayList<>(uniqueByNoradId.values());
    }

    public List<Satellite> fetchSatellitesByFilter(String orbitParam, String groupParam) {
        String orbit = normalizeOrbitParam(orbitParam);
        String group = normalizeFilterGroupParam(groupParam);

        // Disallow ALL-ALL: redirect to LEO-ALL.
        if ("all".equals(orbit) && "all".equals(group)) {
            orbit = "leo";
        }

        List<Satellite> source;
        if ("all".equals(group)) {
            source = getAllDistinctSatellites();
        } else {
            source = fetchSatelliteDataByGroup(group);
        }

        final String selectedOrbit = orbit;
        List<Satellite> filtered;
        if ("all".equals(selectedOrbit)) {
            filtered = source;
        } else {
            filtered = source.stream()
                    .filter(sat -> selectedOrbit.equals(OrbitClassifier.classify(sat)))
                    .toList();
        }

        if ("latest".equals(group)) {
            return selectLatestLaunched(filtered, LATEST_LIMIT);
        }

        return filtered.stream()
                .sorted(Comparator.comparing(s -> s.getName() == null ? "" : s.getName(), String.CASE_INSENSITIVE_ORDER))
                .toList();
    }

    public FilterCountsDTO getFilterCounts(String orbitParam, String groupParam) {
        String orbit = normalizeOrbitParam(orbitParam);
        String group = normalizeFilterGroupParam(groupParam);

        // Enforce ALL-ALL -> LEO-ALL invariant.
        if ("all".equals(orbit) && "all".equals(group)) {
            orbit = "leo";
        }

        List<Satellite> allRows = satelliteRepository.findAll();

        // Deduplicate all distinct satellites and pre-classify orbit regimes once.
        Map<Long, Satellite> distinctMap = new LinkedHashMap<>();
        Map<Long, String> noradToOrbit = new LinkedHashMap<>();
        Map<String, List<Satellite>> byDbGroup = new LinkedHashMap<>();

        for (Satellite sat : allRows) {
            Long noradId = sat.getNoradId();
            if (noradId == null) {
                continue;
            }
            distinctMap.putIfAbsent(noradId, sat);
            noradToOrbit.computeIfAbsent(noradId, ignored -> OrbitClassifier.classify(sat));
            String g = sat.getGroupName() == null ? "" : sat.getGroupName().toLowerCase(Locale.ROOT);
            byDbGroup.computeIfAbsent(g, ignored -> new ArrayList<>()).add(sat);
        }

        // Latest-30 set (uses last-30-days, or fallback to newest 30 from all stored objects).
        List<Satellite> latestSource = byDbGroup.getOrDefault("last-30-days", List.of());
        List<Satellite> latest30 = !latestSource.isEmpty()
                ? selectLatestLaunched(latestSource, LATEST_LIMIT)
                : selectLatestLaunched(new ArrayList<>(distinctMap.values()), LATEST_LIMIT);

        // 1. Orbit counts for the currently selected group.
        List<Satellite> groupUniverse;
        if ("all".equals(group)) {
            groupUniverse = new ArrayList<>(distinctMap.values());
        } else if ("latest".equals(group)) {
            groupUniverse = latest30;
        } else {
            Map<Long, Satellite> groupUnique = new LinkedHashMap<>();
            for (Satellite s : byDbGroup.getOrDefault(normalizeGroupName(group), List.of())) {
                groupUnique.putIfAbsent(s.getNoradId(), s);
            }
            groupUniverse = new ArrayList<>(groupUnique.values());
        }

        Map<String, Long> orbitCounts = new LinkedHashMap<>();
        orbitCounts.put("leo", 0L);
        orbitCounts.put("meo", 0L);
        orbitCounts.put("geo", 0L);
        orbitCounts.put("heo", 0L);
        for (Satellite s : groupUniverse) {
            String regime = noradToOrbit.getOrDefault(s.getNoradId(), OrbitClassifier.classify(s));
            if (orbitCounts.containsKey(regime)) {
                orbitCounts.put(regime, orbitCounts.get(regime) + 1L);
            }
        }
        orbitCounts.put("all", (long) groupUniverse.size());

        // 2. Group counts for the currently selected orbit regime.
        Map<String, Long> groupCounts = new LinkedHashMap<>();
        long allForOrbit = 0L;
        for (Satellite s : distinctMap.values()) {
            String regime = noradToOrbit.getOrDefault(s.getNoradId(), "unknown");
            if ("all".equals(orbit) || orbit.equals(regime)) {
                allForOrbit++;
            }
        }
        groupCounts.put("all", allForOrbit);

        final String selectedOrbit = orbit;
        long latestForOrbit = latest30.stream()
                .filter(s -> "all".equals(selectedOrbit) || selectedOrbit.equals(noradToOrbit.getOrDefault(s.getNoradId(), "unknown")))
                .count();
        groupCounts.put("latest", latestForOrbit);

        for (Map.Entry<String, List<Satellite>> entry : byDbGroup.entrySet()) {
            String dbGroup = entry.getKey();
            if ("last-30-days".equals(dbGroup)) {
                continue;
            }
            Set<Long> seen = new HashSet<>();
            long count = 0L;
            for (Satellite s : entry.getValue()) {
                if (!seen.add(s.getNoradId())) {
                    continue;
                }
                if ("all".equals(selectedOrbit) || selectedOrbit.equals(noradToOrbit.getOrDefault(s.getNoradId(), "unknown"))) {
                    count++;
                }
            }
            groupCounts.put(dbGroup, count);
        }
        groupCounts.putIfAbsent(ON_DEMAND_STARLINK_GROUP, 0L);

        return new FilterCountsDTO(orbit, group, orbitCounts, groupCounts);
    }

    private String normalizeOrbitParam(String orbit) {
        if (orbit == null || orbit.isBlank()) {
            return "all";
        }
        String normalized = orbit.trim().toLowerCase(Locale.ROOT);
        return switch (normalized) {
            case "leo", "meo", "geo", "heo", "all" -> normalized;
            default -> "all";
        };
    }

    private String normalizeFilterGroupParam(String group) {
        if (group == null || group.isBlank()) {
            return "all";
        }
        String normalized = group.trim().toLowerCase(Locale.ROOT);
        return switch (normalized) {
            case "all" -> "all";
            case "latest", "last-30-days" -> "latest";
            default -> normalized;
        };
    }

    private List<Satellite> selectLatestLaunched(List<Satellite> source, int limit) {
        Map<Long, Satellite> uniqueByNorad = new LinkedHashMap<>();
        for (Satellite satellite : source) {
            if (satellite.getNoradId() != null) {
                uniqueByNorad.putIfAbsent(satellite.getNoradId(), satellite);
            }
        }
        return uniqueByNorad.values().stream()
                .sorted(LAUNCH_RECENCY_COMPARATOR)
                .limit(limit)
                .toList();
    }

    private static int extractLaunchYear(Satellite satellite) {
        String line1 = satellite.getTleLine1();
        if (line1 == null || line1.length() < 11) {
            return 0;
        }
        String yearStr = line1.substring(9, 11).trim();
        if (yearStr.isEmpty()) {
            return 0;
        }
        try {
            int twoDigit = Integer.parseInt(yearStr);
            return twoDigit >= 57 ? 1900 + twoDigit : 2000 + twoDigit;
        } catch (NumberFormatException ex) {
            return 0;
        }
    }

    private static int extractLaunchNumber(Satellite satellite) {
        String line1 = satellite.getTleLine1();
        if (line1 == null || line1.length() < 14) {
            return 0;
        }
        String numStr = line1.substring(11, 14).trim();
        if (numStr.isEmpty()) {
            return 0;
        }
        try {
            return Integer.parseInt(numStr);
        } catch (NumberFormatException ex) {
            return 0;
        }
    }

    private static String extractLaunchPiece(Satellite satellite) {
        String line1 = satellite.getTleLine1();
        if (line1 == null || line1.length() < 17) {
            return "";
        }
        return line1.substring(14, 17).trim();
    }

    private String normalizeGroupName(String group) {
        if ("latest".equalsIgnoreCase(group)) {
            return "last-30-days";
        }
        return group == null ? "" : group.trim().toLowerCase(Locale.ROOT);
    }

}
