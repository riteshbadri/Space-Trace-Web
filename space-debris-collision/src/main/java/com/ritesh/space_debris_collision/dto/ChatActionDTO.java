package com.ritesh.space_debris_collision.dto;

import com.ritesh.space_debris_collision.entity.Satellite;
import lombok.AllArgsConstructor;
import lombok.Data;
import lombok.NoArgsConstructor;

@Data
@AllArgsConstructor
@NoArgsConstructor
public class ChatActionDTO {

    /**
     * Supported values:
     * FILTER, SEARCH_SATELLITE, TRACK_SATELLITE, OVERHEAD_SEARCH, RESET_FILTERS, LOAD_STARLINK
     */
    private String type;

    private String label;

    private String orbit;

    private String group;

    private String query;

    private String location;

    private Long noradId;

    private String resolvedName;

    private Double latitude;

    private Double longitude;

    private String country;

    private Satellite satellite;
}
