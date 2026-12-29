import { useEffect, useRef } from "react";
import { Home, LocateFixed, Minus, Plus } from "lucide-react";
import {
  BoundingSphere,
  buildModuleUrl,
  CallbackPositionProperty,
  Cartesian3,
  Color,
  ConstantProperty,
  Entity,
  HeadingPitchRange,
  ImageryLayer,
  Ion,
  JulianDate,
  Math as CesiumMath,
  PolylineGlowMaterialProperty,
  TileMapServiceImageryProvider,
  UrlTemplateImageryProvider,
  Viewer
} from "cesium";
import { groupColor } from "../constants";
import type { OrbitPoint, Satellite, SatellitePosition } from "../types";

Ion.defaultAccessToken = "";

interface GlobeViewProps {
  satellites: Satellite[];
  positions: Map<number, SatellitePosition>;
  selected: Satellite | null;
  orbitPath: OrbitPoint[];
  onSelect: (satellite: Satellite) => void;
  resetSignal: string | number;
  focusSignal: number;
  visible: boolean;
}

interface MotionState {
  from: Cartesian3;
  to: Cartesian3;
  startMs: number;
  durationMs: number;
}

function interpolateMotion(motion: MotionState, result?: Cartesian3) {
  const elapsed = performance.now() - motion.startMs;
  const amount = Math.min(Math.max(elapsed / motion.durationMs, 0), 1);
  return Cartesian3.lerp(motion.from, motion.to, amount, result ?? new Cartesian3());
}

const OVERVIEW_DESTINATION = Cartesian3.fromDegrees(78.9629, 20.5937, 33000000);
const OVERVIEW_ORIENTATION = {
  heading: CesiumMath.toRadians(0),
  pitch: CesiumMath.toRadians(-90),
  roll: 0
};

function flyToOverview(viewer: Viewer, duration = 0.9) {
  viewer.trackedEntity = undefined;
  viewer.camera.flyTo({
    destination: OVERVIEW_DESTINATION,
    orientation: OVERVIEW_ORIENTATION,
    duration
  });
}

function flyToSatellite(viewer: Viewer, target: Cartesian3, altitudeKm: number, duration = 0.9) {
  viewer.trackedEntity = undefined;
  // Frame the satellite from a steep downward angle so the Earth and orbit path stay clearly visible
  const range = Math.min(Math.max(9500000 + altitudeKm * 300, 9500000), 20000000);
  viewer.camera.flyToBoundingSphere(new BoundingSphere(target, 1), {
    duration,
    offset: new HeadingPitchRange(0, CesiumMath.toRadians(-78), range)
  });
}

export function GlobeView({ satellites, positions, selected, orbitPath, onSelect, resetSignal, focusSignal, visible }: GlobeViewProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const viewerRef = useRef<Viewer | null>(null);
  const entityMapRef = useRef<Map<number, Entity>>(new Map());
  const satelliteMapRef = useRef<Map<number, Satellite>>(new Map());
  const motionMapRef = useRef<Map<number, MotionState>>(new Map());
  const selectedPathRef = useRef<Entity | null>(null);
  const lastSelectionRef = useRef<number | null>(null);
  const pendingFrameRef = useRef(true);
  const onSelectRef = useRef(onSelect);
  onSelectRef.current = onSelect;

  useEffect(() => {
    if (!containerRef.current || viewerRef.current) return;

    let disposed = false;

    const viewer = new Viewer(containerRef.current, {
      animation: false,
      baseLayer: false,
      baseLayerPicker: false,
      contextOptions: {
        webgl: {
          alpha: false,
          antialias: true,
          failIfMajorPerformanceCaveat: false,
          powerPreference: "default"
        }
      },
      fullscreenButton: false,
      geocoder: false,
      homeButton: false,
      infoBox: false,
      navigationHelpButton: false,
      sceneModePicker: false,
      selectionIndicator: false,
      timeline: false
    });

    viewer.scene.globe.show = true;
    viewer.scene.globe.baseColor = Color.fromCssColorString("#0e3a5c");

    // Local bundled Earth texture so the globe is always visible (even offline or before online tiles load)
    TileMapServiceImageryProvider.fromUrl(buildModuleUrl("Assets/Textures/NaturalEarthII"))
      .then((provider) => {
        if (disposed || viewer.isDestroyed()) return;
        viewer.imageryLayers.addImageryProvider(provider, 0);
      })
      .catch(() => {
        // Base color fallback keeps the globe visible
      });

    // High-resolution tokenless satellite basemap on top (matches the video imagery without Cesium Ion)
    viewer.imageryLayers.add(
      new ImageryLayer(
        new UrlTemplateImageryProvider({
          url: "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",
          maximumLevel: 19,
          credit: "Tiles © Esri"
        })
      )
    );

    viewer.scene.globe.enableLighting = true;
    if (viewer.scene.skyAtmosphere) {
      viewer.scene.skyAtmosphere.show = true;
    }
    viewer.scene.screenSpaceCameraController.enableCollisionDetection = false;
    viewer.scene.screenSpaceCameraController.minimumZoomDistance = 160000;
    viewer.scene.screenSpaceCameraController.maximumZoomDistance = 52000000;
    viewer.scene.screenSpaceCameraController.inertiaSpin = 0.85;
    viewer.scene.screenSpaceCameraController.inertiaTranslate = 0.75;
    viewer.scene.screenSpaceCameraController.inertiaZoom = 0.7;
    viewer.camera.setView({
      destination: OVERVIEW_DESTINATION,
      orientation: OVERVIEW_ORIENTATION
    });

    viewer.selectedEntityChanged.addEventListener((entity) => {
      if (!entity?.id) return;
      const satellite = satelliteMapRef.current.get(Number(entity.id));
      if (satellite) onSelectRef.current(satellite);
    });

    viewerRef.current = viewer;

    return () => {
      disposed = true;
      entityMapRef.current.clear();
      motionMapRef.current.clear();
      selectedPathRef.current = null;
      lastSelectionRef.current = null;
      if (!viewer.isDestroyed()) {
        viewer.destroy();
      }
      viewerRef.current = null;
    };
  }, []);

  useEffect(() => {
    pendingFrameRef.current = true;
  }, [resetSignal]);

  useEffect(() => {
    if (!visible) return;
    const viewer = viewerRef.current;
    if (!viewer || viewer.isDestroyed()) return;
    const frame = window.requestAnimationFrame(() => {
      if (!viewer.isDestroyed()) {
        viewer.resize();
      }
    });
    return () => window.cancelAnimationFrame(frame);
  }, [visible]);

  useEffect(() => {
    const visibleSatellites = new Map(satellites.slice(0, 700).map((satellite) => [satellite.noradId, satellite]));
    if (selected) visibleSatellites.set(selected.noradId, selected);
    satelliteMapRef.current = visibleSatellites;
  }, [satellites, selected]);

  useEffect(() => {
    const viewer = viewerRef.current;
    if (!viewer) return;

    const activeIds = new Set<number>();
    const renderedSatellites = Array.from(satelliteMapRef.current.values());
    renderedSatellites.forEach((satellite) => {
      const position = positions.get(satellite.noradId);
      if (!position) return;
      activeIds.add(satellite.noradId);

      const selectedObject = selected?.noradId === satellite.noradId;
      const cartesian = Cartesian3.fromDegrees(position.longitude, position.latitude, position.altitude * 1000);
      const color = Color.fromCssColorString(groupColor(satellite.groupName));
      const entityMap = entityMapRef.current;
      const existing = entityMap.get(satellite.noradId);
      const currentMotion = motionMapRef.current.get(satellite.noradId);
      const currentPosition = currentMotion ? interpolateMotion(currentMotion) : cartesian;

      motionMapRef.current.set(satellite.noradId, {
        from: currentPosition,
        to: cartesian,
        startMs: performance.now(),
        durationMs: selectedObject ? 2800 : 5600
      });

      if (existing) {
        if (existing.point) {
          existing.point.pixelSize = new ConstantProperty(selectedObject ? 11 : 6);
          existing.point.color = new ConstantProperty(selectedObject ? Color.WHITE : color);
          existing.point.outlineColor = new ConstantProperty(color);
        }
      } else {
        const entity = viewer.entities.add({
          id: String(satellite.noradId),
          name: satellite.name,
          position: new CallbackPositionProperty((_, result) => {
            const motion = motionMapRef.current.get(satellite.noradId);
            return motion ? interpolateMotion(motion, result as Cartesian3 | undefined) : cartesian;
          }, false),
          point: {
            color,
            outlineColor: Color.BLACK,
            outlineWidth: 1,
            pixelSize: 6
          }
        });
        entityMap.set(satellite.noradId, entity);
      }
    });

    entityMapRef.current.forEach((entity, noradId) => {
      if (!activeIds.has(noradId)) {
        viewer.entities.remove(entity);
        entityMapRef.current.delete(noradId);
        motionMapRef.current.delete(noradId);
      }
    });

    if (!selected && pendingFrameRef.current) {
      pendingFrameRef.current = false;
      lastSelectionRef.current = null;
      flyToOverview(viewer, 0.9);
    }
  }, [positions, satellites, selected, orbitPath]);

  useEffect(() => {
    const viewer = viewerRef.current;
    if (!viewer) return;

    if (selectedPathRef.current) {
      viewer.entities.remove(selectedPathRef.current);
      selectedPathRef.current = null;
    }

    if (!orbitPath.length) return;

    selectedPathRef.current = viewer.entities.add({
      name: "Selected orbit path",
      polyline: {
        positions: orbitPath.map((point) => Cartesian3.fromDegrees(point.longitude, point.latitude, point.altitude * 1000)),
        width: 2,
        material: new PolylineGlowMaterialProperty({
          color: Color.CYAN,
          glowPower: 0.12
        })
      }
    });
  }, [orbitPath]);

  useEffect(() => {
    const viewer = viewerRef.current;
    if (!viewer || !selected) return;

    const position = positions.get(selected.noradId);
    if (!position) return;

    if (lastSelectionRef.current !== selected.noradId) {
      lastSelectionRef.current = selected.noradId;
      const motion = motionMapRef.current.get(selected.noradId);
      const target = motion
        ? interpolateMotion(motion)
        : Cartesian3.fromDegrees(position.longitude, position.latitude, position.altitude * 1000);
      flyToSatellite(viewer, target, position.altitude, 0.9);
    }
  }, [selected, positions]);

  useEffect(() => {
    const viewer = viewerRef.current;
    if (!viewer || !selected || focusSignal === 0) return;

    const position = positions.get(selected.noradId);
    if (!position) return;

    const motion = motionMapRef.current.get(selected.noradId);
    const target = motion
      ? interpolateMotion(motion)
      : Cartesian3.fromDegrees(position.longitude, position.latitude, position.altitude * 1000);
    flyToSatellite(viewer, target, position.altitude, 0.9);
  }, [focusSignal]);

  useEffect(() => {
    const viewer = viewerRef.current;
    if (!viewer) return;
    const clock = viewer.clock;
    const tick = window.setInterval(() => {
      clock.currentTime = JulianDate.now();
    }, 1000);
    return () => window.clearInterval(tick);
  }, []);

  const handleZoom = (direction: "in" | "out") => {
    const viewer = viewerRef.current;
    if (!viewer || viewer.isDestroyed()) return;
    const height = viewer.camera.positionCartographic?.height ?? 10000000;
    const step = Math.min(Math.max(height * 0.4, 250000), 18000000);
    if (direction === "in") {
      if (height <= 200000) return;
      viewer.camera.zoomIn(Math.min(step, height - 180000));
    } else {
      if (height >= 50000000) return;
      viewer.camera.zoomOut(Math.min(step, 52000000 - height));
    }
  };

  const handleRecenter = () => {
    const viewer = viewerRef.current;
    if (!viewer || viewer.isDestroyed()) return;
    if (selected) {
      const position = positions.get(selected.noradId);
      if (position) {
        const motion = motionMapRef.current.get(selected.noradId);
        const target = motion
          ? interpolateMotion(motion)
          : Cartesian3.fromDegrees(position.longitude, position.latitude, position.altitude * 1000);
        flyToSatellite(viewer, target, position.altitude, 0.8);
        return;
      }
    }
    flyToOverview(viewer, 0.8);
  };

  const handleResetOverview = () => {
    const viewer = viewerRef.current;
    if (!viewer || viewer.isDestroyed()) return;
    flyToOverview(viewer, 0.9);
  };

  return (
    <div className="cesium-wrapper">
      <div className="cesium-host" ref={containerRef} />
      <div className="map-controls" aria-label="Map controls">
        <button type="button" onClick={() => handleZoom("in")} title="Zoom in" aria-label="Zoom in">
          <Plus size={18} />
        </button>
        <button type="button" onClick={() => handleZoom("out")} title="Zoom out" aria-label="Zoom out">
          <Minus size={18} />
        </button>
        <button
          type="button"
          onClick={handleRecenter}
          title={selected ? `Center on ${selected.name}` : "Center on default location"}
          aria-label={selected ? `Center on ${selected.name}` : "Center on default location"}
        >
          <LocateFixed size={18} />
        </button>
        <button
          type="button"
          onClick={handleResetOverview}
          title="Default globe overview"
          aria-label="Default globe overview"
        >
          <Home size={18} />
        </button>
      </div>
    </div>
  );
}
