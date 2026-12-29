package com.ritesh.space_debris_collision.service;

import com.ritesh.space_debris_collision.dto.OrbitPointDTO;
import com.ritesh.space_debris_collision.dto.OverheadSatelliteDTO;
import com.ritesh.space_debris_collision.dto.SatellitePositionDTO;
import com.ritesh.space_debris_collision.entity.Satellite;
import org.hipparchus.geometry.euclidean.threed.Vector3D;
import org.hipparchus.util.FastMath;
import org.orekit.bodies.GeodeticPoint;
import org.orekit.bodies.OneAxisEllipsoid;
import org.orekit.frames.Frame;
import org.orekit.frames.FramesFactory;
import org.orekit.propagation.SpacecraftState;
import org.orekit.propagation.analytical.tle.TLE;
import org.orekit.propagation.analytical.tle.TLEPropagator;
import org.orekit.time.AbsoluteDate;
import org.orekit.time.TimeScalesFactory;
import org.orekit.utils.Constants;
import org.orekit.utils.IERSConventions;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.cache.annotation.Cacheable;
import org.springframework.stereotype.Service;

import java.time.Instant;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.Date;
import java.util.List;

@Service
public class OrbitPropagationService {

    private static final double EARTH_MEAN_RADIUS_KM = 6371.0088;

    private static final Logger log =
            LoggerFactory.getLogger(OrbitPropagationService.class);

    @Cacheable(
            value = "current-position",
            key = "#satellite.noradId + '_' + #satellite.tleLine1.hashCode() + '_' + #satellite.tleLine2.hashCode()"
    )
    public SatellitePositionDTO getCurrentPosition(Satellite satellite) {

        TLE tle = new TLE(
                satellite.getTleLine1(),
                satellite.getTleLine2());

        TLEPropagator propagator =
                TLEPropagator.selectExtrapolator(tle);

        AbsoluteDate date =
                new AbsoluteDate(
                        new Date(),
                        TimeScalesFactory.getUTC());

        SpacecraftState state =
                propagator.propagate(date);

        Vector3D position =
                state.getPVCoordinates().getPosition();

        Frame earthFrame =
                FramesFactory.getITRF(
                        IERSConventions.IERS_2010,
                        true);

        OneAxisEllipsoid earth =
                new OneAxisEllipsoid(
                        Constants.WGS84_EARTH_EQUATORIAL_RADIUS,
                        Constants.WGS84_EARTH_FLATTENING,
                        earthFrame);

        GeodeticPoint point =
                earth.transform(
                        position,
                        FramesFactory.getTEME(),
                        date);

        return new SatellitePositionDTO(
                satellite.getNoradId(),
                satellite.getName(),
                FastMath.toDegrees(point.getLatitude()),
                FastMath.toDegrees(point.getLongitude()),
                point.getAltitude()/1000,
                position.getX()/1000,
                position.getY()/1000,
                position.getZ()/1000
        );
    }


    @Cacheable(
            value = "orbit-paths",
            key = "#satellite.noradId + '_' + #satellite.tleLine1.hashCode() + '_' + #satellite.tleLine2.hashCode() + '_' + #intervalSeconds"
    )
    public List<OrbitPointDTO> getOrbitPath(Satellite satellite, int intervalSeconds) {

        log.info("Computing one-revolution orbit path for NORAD {}", satellite.getNoradId());
        List<OrbitPointDTO> path = new ArrayList<>();

        TLE tle = new TLE(
                satellite.getTleLine1(),
                satellite.getTleLine2());

        int orbitalPeriodSeconds =
                (int) FastMath.ceil((2.0 * FastMath.PI) / tle.getMeanMotion());

        TLEPropagator propagator =
                TLEPropagator.selectExtrapolator(tle);

        AbsoluteDate now =
                new AbsoluteDate(
                        new Date(),
                        TimeScalesFactory.getUTC());

        Frame earthFrame =
                FramesFactory.getITRF(
                        IERSConventions.IERS_2010,
                        true);

        OneAxisEllipsoid earth =
                new OneAxisEllipsoid(
                        Constants.WGS84_EARTH_EQUATORIAL_RADIUS,
                        Constants.WGS84_EARTH_FLATTENING,
                        earthFrame);

        for (int seconds = 0;
             seconds <= orbitalPeriodSeconds;
             seconds += intervalSeconds) {

            AbsoluteDate futureDate =
                    now.shiftedBy(seconds);

            SpacecraftState state =
                    propagator.propagate(futureDate);

            Vector3D position =
                    state.getPVCoordinates().getPosition();

            GeodeticPoint point =
                    earth.transform(
                            position,
                            FramesFactory.getTEME(),
                            futureDate);

            path.add(
                    new OrbitPointDTO(
                            Instant.ofEpochMilli(
                                    futureDate.toDate(
                                                    TimeScalesFactory.getUTC())
                                            .getTime()),
                            FastMath.toDegrees(point.getLatitude()),
                            FastMath.toDegrees(point.getLongitude()),
                            point.getAltitude() / 1000.0
                    )
            );
        }

        if ((orbitalPeriodSeconds % intervalSeconds) != 0) {
            AbsoluteDate finalDate =
                    now.shiftedBy(orbitalPeriodSeconds);

            SpacecraftState state =
                    propagator.propagate(finalDate);

            Vector3D position =
                    state.getPVCoordinates().getPosition();

            GeodeticPoint point =
                    earth.transform(
                            position,
                            FramesFactory.getTEME(),
                            finalDate);

            path.add(
                    new OrbitPointDTO(
                            Instant.ofEpochMilli(
                                    finalDate.toDate(
                                                    TimeScalesFactory.getUTC())
                                            .getTime()),
                            FastMath.toDegrees(point.getLatitude()),
                            FastMath.toDegrees(point.getLongitude()),
                            point.getAltitude() / 1000.0
                    )
            );
        }

        return path;
    }

    public List<SatellitePositionDTO> getPositionsBatch(List<Satellite> satellites) {
        if (satellites == null || satellites.isEmpty()) {
            return List.of();
        }

        AbsoluteDate now = new AbsoluteDate(new Date(), TimeScalesFactory.getUTC());
        Frame temeFrame = FramesFactory.getTEME();
        Frame earthFrame = FramesFactory.getITRF(IERSConventions.IERS_2010, true);
        OneAxisEllipsoid earth = new OneAxisEllipsoid(
                Constants.WGS84_EARTH_EQUATORIAL_RADIUS,
                Constants.WGS84_EARTH_FLATTENING,
                earthFrame
        );

        List<SatellitePositionDTO> results = new ArrayList<>(satellites.size());
        for (Satellite satellite : satellites) {
            try {
                TLE tle = new TLE(satellite.getTleLine1(), satellite.getTleLine2());
                TLEPropagator propagator = TLEPropagator.selectExtrapolator(tle);
                SpacecraftState state = propagator.propagate(now);
                Vector3D position = state.getPVCoordinates().getPosition();
                GeodeticPoint point = earth.transform(position, temeFrame, now);

                results.add(new SatellitePositionDTO(
                        satellite.getNoradId(),
                        satellite.getName(),
                        FastMath.toDegrees(point.getLatitude()),
                        FastMath.toDegrees(point.getLongitude()),
                        point.getAltitude() / 1000.0,
                        position.getX() / 1000.0,
                        position.getY() / 1000.0,
                        position.getZ() / 1000.0
                ));
            } catch (Exception ex) {
                log.debug("Skipping NORAD {} in batch propagation: {}", satellite.getNoradId(), ex.getMessage());
            }
        }
        return results;
    }

    public List<OverheadSatelliteDTO> getClosestSatellites(
            List<Satellite> satellites,
            double targetLat,
            double targetLon,
            int limit
    ) {
        if (satellites == null || satellites.isEmpty() || limit <= 0) {
            return List.of();
        }

        Instant timestamp = Instant.now();
        AbsoluteDate now = new AbsoluteDate(Date.from(timestamp), TimeScalesFactory.getUTC());
        Frame temeFrame = FramesFactory.getTEME();
        Frame earthFrame = FramesFactory.getITRF(IERSConventions.IERS_2010, true);
        OneAxisEllipsoid earth = new OneAxisEllipsoid(
                Constants.WGS84_EARTH_EQUATORIAL_RADIUS,
                Constants.WGS84_EARTH_FLATTENING,
                earthFrame
        );

        List<OverheadSatelliteDTO> candidates = new ArrayList<>(satellites.size());
        for (Satellite satellite : satellites) {
            try {
                TLE tle = new TLE(satellite.getTleLine1(), satellite.getTleLine2());
                TLEPropagator propagator = TLEPropagator.selectExtrapolator(tle);
                SpacecraftState state = propagator.propagate(now);
                Vector3D position = state.getPVCoordinates().getPosition();
                GeodeticPoint point = earth.transform(position, temeFrame, now);

                double satLat = FastMath.toDegrees(point.getLatitude());
                double satLon = FastMath.toDegrees(point.getLongitude());
                double satAltKm = point.getAltitude() / 1000.0;

                // Surface great-circle distance strictly using latitude and longitude (ignoring altitude/height).
                double distanceKm = haversineDistanceKm(targetLat, targetLon, satLat, satLon);
                double bearingDeg = initialBearingDeg(targetLat, targetLon, satLat, satLon);

                candidates.add(new OverheadSatelliteDTO(
                        satellite.getNoradAndGroup(),
                        satellite.getNoradId(),
                        satellite.getName(),
                        satellite.getGroupName(),
                        satellite.getTleLine1(),
                        satellite.getTleLine2(),
                        satLat,
                        satLon,
                        satAltKm,
                        distanceKm,
                        bearingDeg,
                        timestamp
                ));
            } catch (Exception ex) {
                log.debug("Skipping NORAD {} in overhead calculation: {}", satellite.getNoradId(), ex.getMessage());
            }
        }

        candidates.sort(Comparator.comparingDouble(OverheadSatelliteDTO::getDistanceKm));
        return candidates.size() > limit
                ? new ArrayList<>(candidates.subList(0, limit))
                : candidates;
    }

    private static double haversineDistanceKm(double lat1Deg, double lon1Deg, double lat2Deg, double lon2Deg) {
        double lat1 = FastMath.toRadians(lat1Deg);
        double lat2 = FastMath.toRadians(lat2Deg);
        double dLat = FastMath.toRadians(lat2Deg - lat1Deg);
        double dLon = FastMath.toRadians(lon2Deg - lon1Deg);

        double sinHalfLat = FastMath.sin(dLat / 2.0);
        double sinHalfLon = FastMath.sin(dLon / 2.0);
        double a = sinHalfLat * sinHalfLat
                + FastMath.cos(lat1) * FastMath.cos(lat2) * sinHalfLon * sinHalfLon;
        double c = 2.0 * FastMath.atan2(FastMath.sqrt(a), FastMath.sqrt(Math.max(0.0, 1.0 - a)));
        return EARTH_MEAN_RADIUS_KM * c;
    }

    private static double initialBearingDeg(double lat1Deg, double lon1Deg, double lat2Deg, double lon2Deg) {
        double lat1 = FastMath.toRadians(lat1Deg);
        double lat2 = FastMath.toRadians(lat2Deg);
        double dLon = FastMath.toRadians(lon2Deg - lon1Deg);

        double y = FastMath.sin(dLon) * FastMath.cos(lat2);
        double x = FastMath.cos(lat1) * FastMath.sin(lat2)
                - FastMath.sin(lat1) * FastMath.cos(lat2) * FastMath.cos(dLon);
        double bearing = FastMath.toDegrees(FastMath.atan2(y, x));
        return (bearing + 360.0) % 360.0;
    }
}
