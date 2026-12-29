package com.ritesh.space_debris_collision.dto;

import lombok.AllArgsConstructor;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.io.Serializable;
import java.time.Instant;

@Data
@AllArgsConstructor
@NoArgsConstructor
public class OverheadSatelliteDTO implements Serializable {

    private String noradAndGroup;

    private Long noradId;

    private String name;

    private String groupName;

    private String tleLine1;

    private String tleLine2;

    private double latitude;

    private double longitude;

    private double altitude;

    private double distanceKm;

    private double bearingDeg;

    private Instant timestamp;
}
