import { Environment, Lightformer } from "@react-three/drei";
import { Canvas, useThree } from "@react-three/fiber";
import {
  type HTMLAttributes,
  Suspense,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { Vector3 } from "three";

import { useAppDispatch, useAppSelector } from "@/store/hooks";
import { addSpins, selectGamblingMultiplier,selectGamblingUnlocked, selectSpinCount, spendSpins } from "@/store/slices/gameSlice";

import { calculateSpinsWon,SPIN_COST } from "./config/gambling";
import { InteractiveSlotMachine } from "./InteractiveSlotMachine";
import { ShareDialog } from "./ShareDialog";
import { SlotMachineProvider, type SpinResult } from "./SlotMachineContext";

const STUDIO: {
  position: [number, number, number];
  scale: [number, number];
  intensity: number;
}[] = [
  // Either side of straight up, which is what the sloped front reflects
  { position: [0, 7, -2.5], scale: [9, 1.6], intensity: 4 },
  { position: [0, 5.5, 6.5], scale: [9, 0.5], intensity: 3.5 },
  { position: [0, 3, 8], scale: [7, 0.5], intensity: 2.5 },
  { position: [-7, 1, 3], scale: [1.2, 7], intensity: 3.5 },
  { position: [7, 1, 2], scale: [1.2, 7], intensity: 3 },
  // Dim and wide, so the chrome isn't black between the lights
  { position: [0, 3, 9], scale: [14, 4], intensity: 0.4 },
  { position: [0, -5, 7], scale: [14, 6], intensity: 0.2 },
];

/** Keeps the whole machine in view, however wide the canvas is */
const Framing = () => {
  const camera = useThree((state) => state.camera);
  const { width, height } = useThree((state) => state.size);

  useLayoutEffect(() => {
    const middle = new Vector3(0.08, -0.23, 0);
    const distance = Math.max(2.65, (2.75 * height) / width);
    camera.position.set(0, 0.24, 1).setLength(distance).add(middle);
    camera.lookAt(middle);
  }, [camera, width, height]);

  return null;
};

/** Main component with Canvas - Provider is INSIDE Canvas for R3F compatibility */
export const TechStackSlotMachine = ({
  startsWithFreeSpin = false,
  ...props
}: HTMLAttributes<HTMLDivElement> & { startsWithFreeSpin?: boolean }) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [screenshot, setScreenshot] = useState<string | null>(null);
  const [dialogResult, setDialogResult] = useState<SpinResult | null>(null);

  const dispatch = useAppDispatch();
  const spinCount = useAppSelector(selectSpinCount);
  const gamblingUnlocked = useAppSelector(selectGamblingUnlocked);
  const gamblingMultiplier = useAppSelector(selectGamblingMultiplier);
  const prevMultiplierRef = useRef(gamblingMultiplier);
  const [freeSpinPending, setFreeSpinPending] = useState(startsWithFreeSpin);

  const actualSpinCost = SPIN_COST * gamblingMultiplier;

  // Detect when gambling multiplier increases (upgrade purchased)
  useEffect(() => {
    if (gamblingMultiplier > prevMultiplierRef.current && gamblingUnlocked) {
      // Multiplier increased - trigger free spin
      setFreeSpinPending(true);
    }
    prevMultiplierRef.current = gamblingMultiplier;
  }, [gamblingMultiplier, gamblingUnlocked]);

  const handleFreeSpinConsumed = useCallback(() => {
    setFreeSpinPending(false);
  }, []);

  const handleAttemptSpin = useCallback(() => {
    if (spinCount < actualSpinCost) return false;
    dispatch(spendSpins(actualSpinCost));
    return true;
  }, [spinCount, dispatch, actualSpinCost]);

  const handleSpinComplete = useCallback((score: number) => {
    const winnings = calculateSpinsWon(score) * gamblingMultiplier;
    if (winnings > 0) dispatch(addSpins(winnings));
  }, [dispatch, gamblingMultiplier]);

  const captureScreenshot = useCallback(() => {
    if (!canvasRef.current) return null;

    const sourceCanvas = canvasRef.current;

    // Create a canvas same size - overlay branding on existing space
    const brandedCanvas = document.createElement("canvas");
    brandedCanvas.width = sourceCanvas.width;
    brandedCanvas.height = sourceCanvas.height;

    const ctx = brandedCanvas.getContext("2d");
    if (!ctx) return sourceCanvas.toDataURL("image/png");

    // Fill with black background first (no transparency)
    ctx.fillStyle = "#000000";
    ctx.fillRect(0, 0, brandedCanvas.width, brandedCanvas.height);

    // Draw the original canvas on top
    ctx.drawImage(sourceCanvas, 0, 0);

    // Overlay branding bar at top (semi-transparent)
    const barHeight = 44;
    ctx.fillStyle = "rgba(5, 5, 10, 0.85)";
    ctx.fillRect(0, 0, brandedCanvas.width, barHeight);

    // Add subtle bottom border to the bar
    ctx.strokeStyle = "rgba(0, 255, 136, 0.3)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, barHeight);
    ctx.lineTo(brandedCanvas.width, barHeight);
    ctx.stroke();

    // Add branding text
    const fontSize = Math.max(14, Math.floor(brandedCanvas.width / 40));
    ctx.font = `bold ${fontSize}px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";

    // Gradient text effect
    const gradient = ctx.createLinearGradient(0, 0, brandedCanvas.width, 0);
    gradient.addColorStop(0, "#00FF88");
    gradient.addColorStop(0.5, "#00AAFF");
    gradient.addColorStop(1, "#00FF88");
    ctx.fillStyle = gradient;

    ctx.fillText(
      "🎰 Tech Stack Slot Machine  •  a.rno.tt",
      brandedCanvas.width / 2,
      barHeight / 2,
    );

    return brandedCanvas.toDataURL("image/png");
  }, []);

  const openShareDialog = useCallback(
    (result: SpinResult) => {
      // Capture screenshot from canvas
      const dataUrl = captureScreenshot();
      if (dataUrl) {
        setScreenshot(dataUrl);
      }
      setDialogResult(result);
      setDialogOpen(true);
    },
    [captureScreenshot],
  );

  const closeShareDialog = useCallback(() => {
    setDialogOpen(false);
  }, []);

  return (
    <div {...props} data-slot-machine>
      <Canvas
        ref={canvasRef}
        camera={{ fov: 25 }}
        shadows
        dpr={[1.5, 2]}
        gl={{ antialias: true, preserveDrawingBuffer: true, toneMappingExposure: 1.1 }}
      >
        {/* Provider MUST be inside Canvas for R3F reconciler */}
        <SlotMachineProvider
          onShareDialog={openShareDialog}
          captureScreenshot={captureScreenshot}
          onAttemptSpin={gamblingUnlocked ? handleAttemptSpin : undefined}
          onSpinComplete={gamblingUnlocked ? handleSpinComplete : undefined}
          gamblingEnabled={gamblingUnlocked}
          gamblingMultiplier={gamblingMultiplier}
          freeSpinPending={freeSpinPending}
          onFreeSpinConsumed={handleFreeSpinConsumed}
        >
          <Framing />
          <hemisphereLight args={["#ffffff", "#8a90a0", 1]} />
          <Environment resolution={512} frames={1}>
            {STUDIO.map(({ position, scale, intensity }) => (
              <Lightformer
                key={position.join()}
                form="rect"
                position={position}
                scale={scale}
                intensity={intensity}
                target={[0, 0, 0]}
              />
            ))}
          </Environment>
          <spotLight
            castShadow
            position={[-1.6, 2.6, 3]}
            intensity={30}
            color="#fff4e6"
            angle={0.4}
            penumbra={1}
            shadow-mapSize={[2048, 2048]}
            shadow-camera-near={2}
            shadow-camera-far={7}
            shadow-bias={-0.0004}
            shadow-normalBias={0.004}
            shadow-radius={5}
          />

          {/* Scene content */}
          <Suspense fallback={null}>
            <InteractiveSlotMachine position={[0, 0, 0]} scale={25} />
          </Suspense>
        </SlotMachineProvider>
      </Canvas>

      {/* Share Dialog - outside Canvas */}
      <ShareDialog
        isOpen={dialogOpen}
        onClose={closeShareDialog}
        result={dialogResult}
        screenshot={screenshot}
      />
    </div>
  );
};
