package com.ritesh.space_debris_collision.service;

import com.ritesh.space_debris_collision.entity.Satellite;

public final class OrbitClassifier {

    private static final double EARTH_MU_KM3_S2 = 398600.4418;
    private static final double EARTH_RADIUS_KM = 6378.137;
    private static final double SECONDS_PER_DAY = 86400.0;

    private OrbitClassifier() {
    }

    public static String classify(Satellite satellite) {
        if (satellite == null) {
            return "unknown";
        }
        return classify(satellite.getTleLine2());
    }

    public static String classify(String tleLine2) {
        if (tleLine2 == null || tleLine2.length() < 63) {
            return "unknown";
        }
        try {
            double eccentricity = Double.parseDouble("0." + tleLine2.substring(26, 33).trim());
            double meanMotionRevPerDay = Double.parseDouble(tleLine2.substring(52, 63).trim());
            if (meanMotionRevPerDay <= 0.0) {
                return "unknown";
            }

            if (eccentricity >= 0.25) {
                return "heo";
            }

            double nRadPerSec = (meanMotionRevPerDay * 2.0 * Math.PI) / SECONDS_PER_DAY;
            double semiMajorAxisKm = Math.cbrt(EARTH_MU_KM3_S2 / (nRadPerSec * nRadPerSec));
            double meanAltitudeKm = semiMajorAxisKm - EARTH_RADIUS_KM;

            if (meanAltitudeKm < 2000.0) {
                return "leo";
            }
            if (meanAltitudeKm < 35000.0) {
                return "meo";
            }
            return "geo";
        } catch (NumberFormatException ex) {
            return "unknown";
        }
    }
}
