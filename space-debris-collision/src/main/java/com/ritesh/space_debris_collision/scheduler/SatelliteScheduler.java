package com.ritesh.space_debris_collision.scheduler;

import com.ritesh.space_debris_collision.repository.SatelliteRepository;
import com.ritesh.space_debris_collision.service.SatelliteService;
import jakarta.annotation.PostConstruct;
import lombok.RequiredArgsConstructor;
import lombok.SneakyThrows;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.context.event.EventListener;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

import java.io.IOException;
import java.util.List;

@Component
@RequiredArgsConstructor
public class SatelliteScheduler {

    private static final Logger log = LoggerFactory.getLogger(SatelliteScheduler.class);

    private final SatelliteService satelliteService;
    private final SatelliteRepository satelliteRepository;

    private final List<String> groups = List.of(
            "last-30-days",
            "stations",
            "weather",
            "geo",
            // "starlink", // Loaded on demand from the UI due to catalog size
            "planet",
            "analyst",
            "visual",
            "resource",
            "sar",
            "sarsat",
            "dmc",
            "tdrss",
            "argos",
            "spire",
            "MOVERS",
            "gnss",
            "galileo",
            "sbas",
            "science",
            "engineering",
            "cubesat"

    );

//    @PostConstruct

    @EventListener(ApplicationReadyEvent.class)
    public void initialSatelliteLoad() {

        int syncedGroups = 0;
        int alreadyPresent = 0;
        for (String group : groups) {
            if (satelliteRepository.countByGroupName(group) > 0) {
                alreadyPresent++;
                continue;
            }
            try {
                satelliteService.syncSatelliteGroup(group);
                syncedGroups++;
            } catch (Exception ex) {
                log.warn("Failed to sync CelesTrak group '{}': {}", group, ex.getMessage());
            }
        }

        log.info(
                "Initial synchronization completed ({} already present, {} newly synced, {} total groups).",
                alreadyPresent,
                syncedGroups,
                groups.size()
        );

    }

//    TODO: UNCOMMENT THE BELOW CODE !! IT IS FOR REFRESHING EVERY 10 MIN

//    @SneakyThrows
//    @Scheduled(fixedRate = 600000)
//    public void refreshSatelliteData() throws IOException {
//
////        groups.forEach(
////                satelliteService::syncSatelliteGroup
////        );
//        for(String group : groups) {
//            satelliteService.syncSatelliteGroup(group);
//        }
//
//        System.out.println("Satellite data refreshed");
//
//    }


}
