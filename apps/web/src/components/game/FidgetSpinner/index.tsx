import { Environment,OrbitControls } from "@react-three/drei";
import { Canvas } from "@react-three/fiber";
import {
  type InputHTMLAttributes,
  Suspense,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";

import { useSyncRoom } from "@/lib/sync";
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
import {
  decodeSpinnerEvent,
  encodeSpinnerEvent,
  spinnerConflictResolver,
  type SpinnerEvent,
  type SpinnerState,
  spinnerStateComputer,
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

const TRANSPORT_LABELS = {
  mixed: "WebRTC + WebSocket",
  webrtc: "WebRTC",
  websocket: "WebSocket",
};

const PLAYER_ID = crypto.getRandomValues(new Uint32Array(1))[0];
const DRAG_BROADCAST_INTERVAL_MS = 16;
const HOLD_BROADCAST_INTERVAL_MS = 250;
const TUG_RESULT_MS = 2000;

type TugStatus = "idle" | "pulling" | "tug" | "won" | "lost";

const TUG_LABELS = {
  pulling: "Someone's pulling!",
  tug: "Tug of war!",
  won: "You won!",
  lost: "You lost your grip!",
};

/** Welcome spin velocity (radians/second) */
const WELCOME_SPIN_VELOCITY = 8;
/** Minimum time between welcome spins (ms) - short to allow rapid peer joins */
const WELCOME_SPIN_DEBOUNCE_MS = 500;
/** Velocity threshold - don't trigger welcome spin if already moving faster */
const WELCOME_SPIN_VELOCITY_THRESHOLD = 2;
/** Delay before sending welcome spin (ms) - gives connection time to stabilize */
const WELCOME_SPIN_DELAY_MS = 100;
/** Retry delay for welcome spin broadcast (ms) */
const WELCOME_SPIN_RETRY_DELAY_MS = 200;

/** Cooldown after user spin before auto-spin kicks in (ms) */
const AUTO_SPIN_COOLDOWN = 5000;
/** Auto spin intervals by level (ms) - faster at higher levels */
const AUTO_SPIN_INTERVALS = [1000, 800, 650, 500, 400, 300, 200, 150];
/** Auto spin velocity boosts by level (radians/second) - top 3 levels exceed manual spinning */
const AUTO_SPIN_BOOSTS = [4, 5, 6, 8, 10, 25, 35, 50];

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
      <Environment files="/empty_warehouse_01_1k.hdr" background={false} />
      <ambientLight intensity={0.2} />
      <OrbitControls
        enableZoom={false}
        enablePan={false}
        enableRotate={false}
        minPolarAngle={Math.PI / 4}
        maxPolarAngle={Math.PI / 4}
      />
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
  /** Hide the status bar with spin count and sync info */
  hideStatusBar?: boolean;
  /** Enable auto-spin feature (requires upgrade) */
  enableAutoSpin?: boolean;
  /** Enable high-speed renderer with frame caching and motion blur */
  enableHighSpeedRenderer?: boolean;
}

export const FidgetSpinner = ({
  disableSync = false,
  hideStatusBar = false,
  enableAutoSpin = false,
  enableHighSpeedRenderer = false,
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

  // Current CRDT event (source of truth for spinner state)
  const currentEventRef = useRef<SpinnerEvent | null>(null);

  const tugRef = useRef(new TugOfWar(PLAYER_ID));
  const [tugStatus, setTugStatus] = useState<TugStatus>("idle");
  const tugResultUntilRef = useRef(0);
  const lastDragSentRef = useRef({ at: 0, rotation: 0 });

  const computeState = useCallback((now: number): SpinnerState => {
    const event = currentEventRef.current;
    if (!event) return spinnerStateComputer.initialState();
    const state = spinnerStateComputer.compute(event, now);
    const held = tugRef.current.rotation(now);
    return held === null ? state : { ...state, rotation: held };
  }, []);

  // Ref for broadcast function (avoids circular dependency with useSyncRoom)
  const broadcastRef = useRef<((data: ArrayBuffer) => void) | null>(null);

  // Debounce welcome spins
  const lastWelcomeSpinRef = useRef(0);

  // Handle incoming spinner events from peers
  const handleMessage = useCallback(
    (_data: ArrayBuffer, _peerId: string, timeOffset: number) => {
      const event = decodeSpinnerEvent(_data);
      if (!event) return;

      const now = Date.now();
      tugRef.current.update(
        event.player,
        event,
        computeState(now).rotation,
        now,
      );

      const adjustedEvent = spinnerConflictResolver.adjustTimestamp(
        event,
        timeOffset,
      );

      if (
        spinnerConflictResolver.shouldReplace(
          currentEventRef.current,
          adjustedEvent,
          timeOffset,
        )
      ) {
        currentEventRef.current = adjustedEvent;
      }
    },
    [computeState],
  );

  // Share current state when any peer joins (local or remote)
  const handlePeerJoin = useCallback((_peerId: string, _isLocal: boolean) => {
    // Debounce to prevent spam when many peers join at once
    const joinTime = Date.now();
    if (joinTime - lastWelcomeSpinRef.current < WELCOME_SPIN_DEBOUNCE_MS)
      return;
    lastWelcomeSpinRef.current = joinTime;

    // Small delay to ensure connection is stable before sending
    setTimeout(() => {
      // Determine what to send: existing state or welcome spin
      let eventToSend: SpinnerEvent;

      if (currentEventRef.current) {
        const state = spinnerStateComputer.compute(
          currentEventRef.current,
          Date.now(),
        );
        // Only use existing event if spinner is still moving meaningfully
        if (Math.abs(state.velocity) > WELCOME_SPIN_VELOCITY_THRESHOLD) {
          eventToSend = currentEventRef.current;
        } else {
          // Spinner stopped, send a welcome spin
          eventToSend = {
            type: "release",
            timestamp: Date.now(),
            rotation: state.rotation, // Start from current position
            velocity: WELCOME_SPIN_VELOCITY,
            player: PLAYER_ID,
          };
          currentEventRef.current = eventToSend;
        }
      } else {
        // No state, send a welcome spin
        eventToSend = {
          type: "release",
          timestamp: Date.now(),
          rotation: 0,
          velocity: WELCOME_SPIN_VELOCITY,
          player: PLAYER_ID,
        };
        currentEventRef.current = eventToSend;
      }

      // Send immediately
      broadcastRef.current?.(encodeSpinnerEvent(eventToSend));

      // Retry once after delay for reliability (same event, same timestamp)
      setTimeout(() => {
        broadcastRef.current?.(encodeSpinnerEvent(eventToSend));
      }, WELCOME_SPIN_RETRY_DELAY_MS);
    }, WELCOME_SPIN_DELAY_MS);
  }, []);

  const { broadcast, isConnected, connectionState, peerInfo } = useSyncRoom({
    autoConnect: !disableSync,
    onMessage: handleMessage,
    onPeerJoin: handlePeerJoin,
  });

  // Keep broadcast ref updated
  broadcastRef.current = broadcast;

  // Emit CRDT events to all peers (binary encoded)
  const handleEventEmit = useCallback(
    (event: SpinnerEvent, shouldBroadcast = true) => {
      const now = Date.now();
      tugRef.current.update(
        PLAYER_ID,
        event,
        computeState(now).rotation,
        now,
      );
      currentEventRef.current = event;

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
        timestamp: Date.now(),
        rotation,
        player: PLAYER_ID,
      });
    },
    [handleEventEmit],
  );

  const drag = useCallback(
    (rotation: number, velocity: number) => {
      const now = Date.now();
      const last = lastDragSentRef.current;
      const interval =
        rotation === last.rotation
          ? HOLD_BROADCAST_INTERVAL_MS
          : DRAG_BROADCAST_INTERVAL_MS;
      const shouldBroadcast = now - last.at >= interval;
      if (shouldBroadcast) lastDragSentRef.current = { at: now, rotation };

      handleEventEmit(
        { type: "drag", timestamp: now, rotation, velocity, player: PLAYER_ID },
        shouldBroadcast,
      );
    },
    [handleEventEmit],
  );

  const release = useCallback(
    (rotation: number, velocity: number) => {
      // Track user spin time for auto-spin cooldown
      lastUserSpinRef.current = Date.now();
      handleEventEmit({
        type: "release",
        timestamp: Date.now(),
        rotation,
        velocity,
        player: PLAYER_ID,
      });
    },
    [handleEventEmit],
  );

  // Internal boost for auto-spin (doesn't trigger cooldown)
  const autoSpinBoost = useCallback(
    (rotation: number, velocity: number) => {
      handleEventEmit({
        type: "release",
        timestamp: Date.now(),
        rotation,
        velocity,
        player: PLAYER_ID,
      });
    },
    [handleEventEmit],
  );

  const onTugFrame = useCallback(() => {
    const now = Date.now();
    const holders = tugRef.current.holders(now);
    const result = tugRef.current.takeResult(now);

    if (result) {
      tugResultUntilRef.current = now + TUG_RESULT_MS;
      setTugStatus(result);
    } else if (now > tugResultUntilRef.current) {
      const isHolding = holders.includes(PLAYER_ID);
      const others = holders.length - (isHolding ? 1 : 0);
      setTugStatus(others === 0 ? "idle" : isHolding ? "tug" : "pulling");
    }

    return { holders: holders.length, lostGrip: result === "lost" };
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
      if (Date.now() - lastUserSpinRef.current < AUTO_SPIN_COOLDOWN) return;

      const state = computeState(Date.now());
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
        return computeState(Date.now());
      };
      window.__spinner_event__ = currentEventRef.current;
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
      {!hideStatusBar && (
        <div className="grid grid-cols-2 gap-4 w-full h-8 items-center text-sm">
          <span className="text-right tabular-nums">
            Spins: {spinCount.toLocaleString()}
          </span>
          {isConnected && (
            <span
              className="flex items-center gap-1.5 text-left text-zinc-300 animate-fade-in"
              title={
                peerInfo.remoteTransport
                  ? TRANSPORT_LABELS[peerInfo.remoteTransport]
                  : undefined
              }
            >
              <span className="w-2 h-2 shrink-0 rounded-full bg-green-500" />
              {tugStatus !== "idle"
                ? TUG_LABELS[tugStatus]
                : peerInfo.total > 0
                ? `Synced with ${peerInfo.total} other${peerInfo.total !== 1 ? "s" : ""}`
                : "Synced"}
            </span>
          )}
        </div>
      )}
      <Canvas
        camera={{
          position: [0, 4, 0],
          fov: 24,
          rotation: [-Math.PI / 2, 0, 0],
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
