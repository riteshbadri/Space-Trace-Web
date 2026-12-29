package com.ritesh.space_debris_collision.dto;

import lombok.AllArgsConstructor;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.io.Serializable;
import java.util.Map;

@Data
@AllArgsConstructor
@NoArgsConstructor
public class FilterCountsDTO implements Serializable {

    private String effectiveOrbit;

    private String effectiveGroup;

    private Map<String, Long> orbitCounts;

    private Map<String, Long> groupCounts;
}
