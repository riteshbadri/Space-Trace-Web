package com.ritesh.space_debris_collision.dto;

import lombok.AllArgsConstructor;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.io.Serializable;

@Data
@AllArgsConstructor
@NoArgsConstructor
public class LocationSuggestionDTO implements Serializable {

    private String displayName;

    private double latitude;

    private double longitude;

    private String type;

    private String country;
}
