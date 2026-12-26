import { lazy, Suspense, useState } from "react";

import { ErrorBoundary } from "@/components/ErrorBoundary";
import { FidgetSpinner } from "@/components/game/FidgetSpinner";
import { Shop } from "@/components/game/Shop";
import { useTitle } from "@/hooks/useTitle";
import { useAppSelector } from "@/store/hooks";
import { selectGamblingUnlocked, selectSpinCount } from "@/store/slices/gameSlice";

const SlotMachine = lazy(() =>
  import("@/components/game/SlotMachine").then((m) => ({
    default: m.TechStackSlotMachine,
  })),
);

const describePeers = (peers: number) => {
  if (peers === 0) return "Synced";
  return `Synced with ${peers} ${peers === 1 ? "other" : "others"}`;
};

export const Spinner = () => {
  useTitle("Spinner");
  const spinCount = useAppSelector(selectSpinCount);
  const isGamblingUnlocked = useAppSelector(selectGamblingUnlocked);
  const [wasUnlocked] = useState(isGamblingUnlocked);
  const [peers, setPeers] = useState<number | null>(null);

  return (
    <>
      <div className="relative z-10 flex w-fit flex-col gap-[1.1em]">
        <h1 className="sr-only">Spinner</h1>
        <div>
          <p className="tabular-nums">Spins: {spinCount.toLocaleString()}</p>
          <p className="min-h-[1.5em] text-quiet">{peers !== null && describePeers(peers)}</p>
        </div>
        <Shop compact />
      </div>
      <ErrorBoundary fallback={null}>
        <Suspense fallback={null}>
          <FidgetSpinner
            onPeersChange={setPeers}
            className="-mx-5 h-[90vw] select-none md:absolute md:mx-0 md:right-0 md:top-0 md:h-screen md:w-2/3"
          />
        </Suspense>
      </ErrorBoundary>
      {isGamblingUnlocked && (
        <div data-slot-machine className="h-[400px] md:mt-[70vh] md:h-[500px]">
          <ErrorBoundary fallback={null}>
            <Suspense fallback={null}>
              <SlotMachine className="h-full w-full" startsWithFreeSpin={!wasUnlocked} />
            </Suspense>
          </ErrorBoundary>
        </div>
      )}
    </>
  );
};
