import { Environment } from "@react-three/drei";
import { Canvas, useThree } from "@react-three/fiber";
import {
  type InputHTMLAttributes,
  Suspense,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";

import { ErrorBoundary } from "@/components/ErrorBoundary";
import { getTime, useSyncRoom } from "@/lib/sync";
import { useAppDispatch, useAppSelector } from "@/store/hooks";
import {
  addSpins,
  selectAutoSpinLevel,
  selectAutoSpinUnlocked,
  selectSpinCount,
  selectUpgradeEffect,
  selectUpgradeLevel,
} from "@/store/slices/gameSlice";

import { HighSpeedRenderer } from "./HighSpeedRenderer";
import { InteractiveSpinner } from "./InteractiveSpinner";
import { SharedSpin } from "./shared-spin";
import {
  decodeSpinnerEvent,
  encodeSpinnerEvent,
  type SpinnerAction,
  type SpinnerEvent,
  type SpinnerState,
} from "./spinner-codec";
import { TugOfWar } from "./tug-of-war";

// Test instrumentation
declare global {
  interface Window {
    __spinner_state__?: SpinnerState;
    __spinner_event__?: SpinnerEvent | null;
    __spinner_get_state__?: () => SpinnerState;
  }
}

const ENVIRONMENT = ["/warehouse.webp", "/warehouse-gainmap.webp", "/warehouse.json"];

const PLAYER_ID = crypto.getRandomValues(new Uint32Array(1))[0];
const DRAG_BROADCAST_INTERVAL_MS = 16;
const HOLD_BROADCAST_INTERVAL_MS = 250;

/** Welcome spin velocity (radians/second) */
const WELCOME_SPIN_VELOCITY = 8;
/** Velocity threshold - don't trigger welcome spin if already moving faster */
const WELCOME_SPIN_VELOCITY_THRESHOLD = 2;
/** Delay before sending welcome spin (ms) - gives connection time to stabilize */
const WELCOME_SPIN_DELAY_MS = 100;
/** How long to wait for the spin that's already going, when we don't have one (ms) */
const EXISTING_SPIN_WAIT_MS = 1500;
/** Retry delay for welcome spin broadcast (ms) */
const WELCOME_SPIN_RETRY_DELAY_MS = 200;

/** Cooldown after user spin before auto-spin kicks in (ms) */
const AUTO_SPIN_COOLDOWN = 5000;
/** Auto spin intervals by level (ms) - faster at higher levels */
const AUTO_SPIN_INTERVALS = [1000, 800, 650, 500, 400, 300, 200, 150];
/** Auto spin velocity boosts by level (radians/second) - top 3 levels exceed manual spinning */
const AUTO_SPIN_BOOSTS = [4, 5, 6, 8, 10, 25, 35, 50];

const FOV = 24;
/** From its middle to the end of an arm, with a little to spare */
const REACH = 1;
const CLOSEST = 4;

/** Looks down at 45 degrees, from far enough to see it all as it spins, whatever shape the canvas is */
const Framing = () => {
  const camera = useThree((state) => state.camera);
  const { width, height } = useThree((state) => state.size);

  useLayoutEffect(() => {
    const slope = Math.tan((FOV * Math.PI) / 360);
    const tilted = REACH * Math.SQRT1_2;
    const toFitWidth = Math.hypot((REACH * height) / (slope * width), tilted);
    const toFitHeight = tilted * (1 + 1 / slope);
    camera.position.set(0, 1, 1).setLength(Math.max(CLOSEST, toFitWidth, toFitHeight));
    camera.lookAt(0, 0, 0);
  }, [camera, width, height]);

  return null;
};

/** Scene content wrapper - conditionally uses HighSpeedRenderer */
interface SceneContentProps {
  enableHighSpeedRenderer: boolean;
  velocityRef: React.MutableRefObject<number>;
  setSpinCount: (updater: React.SetStateAction<number>) => void;
  computeState: (now: number) => SpinnerState;
  grab: (rotation: number) => void;
  drag: (rotation: number, velocity: number) => void;
  release: (rotation: number, velocity: number) => void;
  onTugFrame: () => { holders: number; lostGrip: boolean };
  isSynced: boolean;
  speedMultiplier: number;
  rgbLevel: number;
  isDraggingRef: React.MutableRefObject<boolean>;
  autoSpinPulse: boolean;
  handleVelocityChange: (velocity: number) => void;
}

const SceneContent = ({
  enableHighSpeedRenderer,
  velocityRef,
  setSpinCount,
  computeState,
  grab,
  drag,
  release,
  onTugFrame,
  isSynced,
  speedMultiplier,
  rgbLevel,
  isDraggingRef,
  autoSpinPulse,
  handleVelocityChange,
}: SceneContentProps) => {
  const content = (
    <>
      <ErrorBoundary fallback={null}>
        <Environment files={ENVIRONMENT} />
      </ErrorBoundary>
      <ambientLight intensity={0.2} />
      <Framing />
      <ErrorBoundary fallback={null}>
        <Suspense fallback={null}>
          <InteractiveSpinner
            position={[0, 0, 0]}
            scale={20}
            setSpinCount={setSpinCount}
            computeState={computeState}
            onGrab={grab}
            onDrag={drag}
            onRelease={release}
            onTugFrame={onTugFrame}
            isSynced={isSynced}
            speedMultiplier={speedMultiplier}
            rgbLevel={rgbLevel}
            isDraggingRef={isDraggingRef}
            autoSpinPulse={autoSpinPulse}
            onVelocityChange={handleVelocityChange}
          />
        </Suspense>
      </ErrorBoundary>
    </>
  );

  if (enableHighSpeedRenderer) {
    return (
      <HighSpeedRenderer speed={velocityRef} speedThreshold={30}>
        {content}
      </HighSpeedRenderer>
    );
  }

  return content;
};

interface FidgetSpinnerProps extends InputHTMLAttributes<HTMLDivElement> {
  /** Disable WebRTC sync (for standalone/stimulation mode) */
  disableSync?: boolean;
  /** Enable auto-spin feature (requires upgrade) */
  enableAutoSpin?: boolean;
  /** Enable high-speed renderer with frame caching and motion blur */
  enableHighSpeedRenderer?: boolean;
  /** Called with how many others it's synced with, or null while it isn't */
  onPeersChange?: (peers: number | null) => void;
}

export const FidgetSpinner = ({
  disableSync = false,
  enableAutoSpin = false,
  enableHighSpeedRenderer = false,
  onPeersChange,
  ...props
}: FidgetSpinnerProps) => {
  const dispatch = useAppDispatch();
  const spinCount = useAppSelector(selectSpinCount);
  const speedMultiplier = useAppSelector(selectUpgradeEffect("bearingUpgrade"));
  const rgbLevel = useAppSelector(selectUpgradeLevel("rgbMode"));
  const rgbMultiplier = useAppSelector(selectUpgradeEffect("rgbMode"));
  const theoMultiplier = useAppSelector(selectUpgradeEffect("theoMode"));
  const spinMultiplier = rgbMultiplier * theoMultiplier; // Stack multipliers
  const autoSpinUnlocked = useAppSelector(selectAutoSpinUnlocked);
  const autoSpinLevel = useAppSelector(selectAutoSpinLevel);

  // Track if user is currently dragging (to avoid interfering with auto-spin)
  const isDraggingRef = useRef(false);
  // Track last user spin time (to cooldown auto-spin after user interaction)
  const lastUserSpinRef = useRef(0);
  // Visual pulse when auto-spin triggers
  const [autoSpinPulse, setAutoSpinPulse] = useState(false);
  // Track previous auto-spin level to detect upgrades
  const prevAutoSpinLevelRef = useRef(autoSpinLevel);
  // Track current angular velocity for high-speed renderer (ref to avoid re-renders)
  const velocityRef = useRef(0);

  // Update velocity ref (no re-renders needed - HighSpeedRenderer reads from useFrame)
  const handleVelocityChange = useCallback((velocity: number) => {
    velocityRef.current = velocity;
  }, []);

  // Reset cooldown and trigger immediate spin when auto-spin is upgraded
  useEffect(() => {
    if (autoSpinLevel > prevAutoSpinLevelRef.current && enableAutoSpin) {
      // Reset cooldown so auto-spin starts immediately
      lastUserSpinRef.current = 0;
    }
    prevAutoSpinLevelRef.current = autoSpinLevel;
  }, [autoSpinLevel, enableAutoSpin]);

  // Wrapper for InteractiveSpinner compatibility
  const setSpinCount = useCallback(
    (updater: React.SetStateAction<number>) => {
      if (typeof updater === "function") {
        // Extract the delta from the functional update
        const next = updater(spinCount);
        const delta = next - spinCount;
        if (delta > 0) dispatch(addSpins(Math.floor(delta * spinMultiplier)));
      }
    },
    [spinCount, dispatch, spinMultiplier],
  );

  // Source of truth for spinner state
  const spinRef = useRef(new SharedSpin());

  const tugRef = useRef(new TugOfWar(PLAYER_ID));
  const lastDragSentRef = useRef({ at: 0, rotation: 0 });

  const computeState = useCallback((now: number): SpinnerState => {
    const state = spinRef.current.compute(now);
    const held = tugRef.current.rotation(now);
    return held === null ? state : { ...state, rotation: held };
  }, []);

  // Ref for broadcast function (avoids circular dependency with useSyncRoom)
  const broadcastRef = useRef<((data: ArrayBuffer) => void) | null>(null);

  const joinTimerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  // Handle incoming spinner events from peers
  const handleMessage = useCallback(
    (data: ArrayBuffer) => {
      const event = decodeSpinnerEvent(data);
      if (!event) return;

      const now = getTime();
      tugRef.current.update(
        event.player,
        event,
        computeState(now).rotation,
        now,
      );

      spinRef.current.receive(event, now);
    },
    [computeState],
  );

  // Share current state when any peer joins (local or remote)
  const handlePeerJoin = useCallback(() => {
    // One message goes to everyone who's joined by then
    if (joinTimerRef.current) return;

    const share = () => {
      joinTimerRef.current = undefined;
      const spin = spinRef.current;
      const now = getTime();
      const { rotation, velocity } = spin.compute(now);
      if (Math.abs(velocity) <= WELCOME_SPIN_VELOCITY_THRESHOLD) {
        spin.set(
          {
            type: "release",
            timestamp: spin.nextTimestamp(now),
            rotation,
            velocity: WELCOME_SPIN_VELOCITY,
            player: PLAYER_ID,
          },
          now,
        );
      }
      const event = spin.toShare(now);
      if (!event) return;
      broadcastRef.current?.(encodeSpinnerEvent(event));

      // Retry once after delay for reliability (same event, same timestamp)
      setTimeout(() => {
        broadcastRef.current?.(encodeSpinnerEvent(event));
      }, WELCOME_SPIN_RETRY_DELAY_MS);
    };

    // If we've only just arrived too, theirs should win
    joinTimerRef.current = setTimeout(
      share,
      spinRef.current.event ? WELCOME_SPIN_DELAY_MS : EXISTING_SPIN_WAIT_MS,
    );
  }, []);

  useEffect(
    () => () => {
      clearTimeout(joinTimerRef.current);
      joinTimerRef.current = undefined;
    },
    [],
  );

  const { broadcast, isConnected, isShared, connectionState, peerInfo } = useSyncRoom({
    autoConnect: !disableSync,
    onMessage: handleMessage,
    onPeerJoin: handlePeerJoin,
  });

  const peers = isShared ? peerInfo.total : null;
  useEffect(() => onPeersChange?.(peers), [onPeersChange, peers]);

  // Keep broadcast ref updated
  broadcastRef.current = broadcast;

  // Emit CRDT events to all peers (binary encoded)
  const handleEventEmit = useCallback(
    (action: SpinnerAction, shouldBroadcast = true) => {
      const now = getTime();
      const event = { ...action, timestamp: spinRef.current.nextTimestamp(now), player: PLAYER_ID };
      tugRef.current.update(
        PLAYER_ID,
        event,
        computeState(now).rotation,
        now,
      );
      spinRef.current.set(event, now);

      // Broadcast to all peers (transport manager handles local tabs + remote)
      if (isConnected && shouldBroadcast) {
        broadcast(encodeSpinnerEvent(event));
      }
    },
    [isConnected, broadcast, computeState],
  );

  // CRDT action methods
  const grab = useCallback(
    (rotation: number) => {
      handleEventEmit({
        type: "grab",
        rotation,
      });
    },
    [handleEventEmit],
  );

  const drag = useCallback(
    (rotation: number, velocity: number) => {
      const now = getTime();
      const last = lastDragSentRef.current;
      const interval =
        rotation === last.rotation
          ? HOLD_BROADCAST_INTERVAL_MS
          : DRAG_BROADCAST_INTERVAL_MS;
      const shouldBroadcast = now - last.at >= interval;
      if (shouldBroadcast) lastDragSentRef.current = { at: now, rotation };

      handleEventEmit(
        { type: "drag", rotation, velocity },
        shouldBroadcast,
      );
    },
    [handleEventEmit],
  );

  const release = useCallback(
    (rotation: number, velocity: number) => {
      // Track user spin time for auto-spin cooldown
      lastUserSpinRef.current = getTime();
      handleEventEmit({
        type: "release",
        rotation,
        velocity,
      });
    },
    [handleEventEmit],
  );

  // Internal boost for auto-spin (doesn't trigger cooldown)
  const autoSpinBoost = useCallback(
    (rotation: number, velocity: number) => {
      handleEventEmit({
        type: "release",
        rotation,
        velocity,
      });
    },
    [handleEventEmit],
  );

  const onTugFrame = useCallback(() => {
    const now = getTime();
    return {
      holders: tugRef.current.holders(now).length,
      lostGrip: tugRef.current.hasLost(now),
    };
  }, []);

  const isSynced = connectionState === "connected";

  // Auto-spin effect - boosts velocity periodically without interfering with user
  useEffect(() => {
    if (!enableAutoSpin || !autoSpinUnlocked || autoSpinLevel === 0) return;

    const levelIndex = Math.min(autoSpinLevel - 1, AUTO_SPIN_INTERVALS.length - 1);
    const spinInterval = AUTO_SPIN_INTERVALS[levelIndex];
    const velocityBoost = AUTO_SPIN_BOOSTS[levelIndex];

    const interval = setInterval(() => {
      // Don't interfere if user is dragging
      if (isDraggingRef.current) return;

      // Don't boost if user recently spun (10s cooldown)
      if (getTime() - lastUserSpinRef.current < AUTO_SPIN_COOLDOWN) return;

      const state = computeState(getTime());
      // Boost velocity in the current direction, or start spinning if stopped
      const currentVelocity = state.velocity || 0;
      const wasStatic = Math.abs(currentVelocity) < 1;
      const newVelocity = currentVelocity + velocityBoost * (currentVelocity >= 0 ? 1 : -1);
      autoSpinBoost(state.rotation, newVelocity);

      // Only show wind animation when going from static to spinning
      if (wasStatic) {
        setAutoSpinPulse(true);
        setTimeout(() => setAutoSpinPulse(false), 500);
      }
    }, spinInterval);

    return () => clearInterval(interval);
  }, [enableAutoSpin, autoSpinUnlocked, autoSpinLevel, computeState, autoSpinBoost]);

  // Test instrumentation - expose spinner state for E2E tests
  useEffect(() => {
    if (typeof window !== "undefined") {
      window.__spinner_get_state__ = () => {
        return computeState(getTime());
      };
      window.__spinner_event__ = spinRef.current.event;
    }
    return () => {
      if (typeof window !== "undefined") {
        delete window.__spinner_state__;
        delete window.__spinner_event__;
        delete window.__spinner_get_state__;
      }
    };
  }, [computeState]);

  return (
    <div {...props}>
      <Canvas
        camera={{
          fov: FOV,
        }}
        shadows
        dpr={[1, 1.5]}
        gl={{ antialias: true, powerPreference: "high-performance" }}
      >
        <SceneContent
          enableHighSpeedRenderer={enableHighSpeedRenderer}
          velocityRef={velocityRef}
          setSpinCount={setSpinCount}
          computeState={computeState}
          grab={grab}
          drag={drag}
          release={release}
          onTugFrame={onTugFrame}
          isSynced={isSynced}
          speedMultiplier={speedMultiplier}
          rgbLevel={rgbLevel}
          isDraggingRef={isDraggingRef}
          autoSpinPulse={autoSpinPulse}
          handleVelocityChange={handleVelocityChange}
        />
      </Canvas>
    </div>
  );
};
