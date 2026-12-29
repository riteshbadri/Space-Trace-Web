package com.ritesh.space_debris_collision.parser;

import com.ritesh.space_debris_collision.entity.Satellite;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;

import java.util.ArrayList;
import java.util.List;

@Component
@RequiredArgsConstructor
public class TleParser {

    public List<Satellite> parse(String tleData, String group) {

        List<Satellite> satellites = new ArrayList<>();
        if (tleData == null || tleData.isBlank()) {
            return satellites;
        }

        List<String> lines = new ArrayList<>();
        for (String rawLine : tleData.split("\\r?\\n")) {
            String trimmed = rawLine.trim();
            if (!trimmed.isEmpty()) {
                lines.add(trimmed);
            }
        }

        for (int i = 0; i + 2 < lines.size(); i += 3) {

            String name = lines.get(i);
            String line1 = lines.get(i + 1);
            String line2 = lines.get(i + 2);

            if (!line1.startsWith("1 ") || !line2.startsWith("2 ") || line1.length() < 7) {
                continue;
            }

            Long noradId = Long.parseLong(
                    line1.substring(2, 7).trim()
            );

            Satellite satellite = new Satellite();

            satellite.setNoradId(noradId);
            satellite.setName(name);
            satellite.setGroupName(group);
            satellite.setTleLine1(line1);
            satellite.setTleLine2(line2);
            satellite.setNoradAndGroup(String.valueOf(noradId) + group);

            satellites.add(satellite);
        }

        return satellites;
    }
}