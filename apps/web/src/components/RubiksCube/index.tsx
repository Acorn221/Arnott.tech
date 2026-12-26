import { Canvas } from "@react-three/fiber";
import { useCallback } from "react";
import { ACESFilmicToneMapping, PCFShadowMap } from "three";

import { useAppDispatch } from "@/store/hooks";
import { addSpins } from "@/store/slices/gameSlice";

import type { CubeController } from "./CubeController";
import { CubeScene } from "./CubeScene";

declare global {
  interface Window {
    __cube__?: CubeController;
  }
}

const SOLVE_REWARD = 1_000_000;

/** Drawn larger than shown, as that smooths edges better than antialiasing alone */
const PIXEL_RATIO =
  window.devicePixelRatio > 1 && !matchMedia("(pointer: coarse)").matches ? 3 : 2;

export const RubiksCube = ({ className }: { className?: string }) => {
  const dispatch = useAppDispatch();
  const handleSolve = useCallback(() => {
    dispatch(addSpins(SOLVE_REWARD));
  }, [dispatch]);

  return (
    <div className={className} role="img" aria-label="Playable Rubik's cube">
      <Canvas
        frameloop="demand"
        shadows={{ type: PCFShadowMap }}
        dpr={PIXEL_RATIO}
        camera={{ position: [0, 0.4, 12.8], fov: 25 }}
        gl={{ antialias: true, toneMapping: ACESFilmicToneMapping, toneMappingExposure: 1.12 }}
      >
        <CubeScene onSolve={handleSolve} />
      </Canvas>
    </div>
  );
};
