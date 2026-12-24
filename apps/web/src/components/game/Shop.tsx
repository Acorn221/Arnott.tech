import { useEffect, useState } from "react";
import { useLocation } from "react-router";

import { useAppSelector } from "@/store/hooks";
import {
  selectAllUpgradesMaxed,
  selectIsUpgradeMaxed,
  selectShopUnlocked,
  selectUpgradeLevel,
} from "@/store/slices/gameSlice";

import { UpgradeButton } from "./UpgradeButton";
import { PURCHASE_FEEDBACK_MS, UPGRADES } from "./upgrades";

// Holds back the next unlock until the maxed button has finished its animation
const useDelayedUnlock = (unlocked: boolean) => {
  const [delayed, setDelayed] = useState(unlocked);

  useEffect(() => {
    const timeout = setTimeout(
      () => setDelayed(unlocked),
      unlocked ? PURCHASE_FEEDBACK_MS : 0,
    );
    return () => clearTimeout(timeout);
  }, [unlocked]);

  return delayed;
};

export const Shop = ({ compact = false }: { compact?: boolean }) => {
  const location = useLocation();
  const isStimulationPage = location.pathname === "/stimulation-spinner";

  const shopUnlocked = useAppSelector(selectShopUnlocked);
  const allMaxed = useAppSelector(selectAllUpgradesMaxed);
  const bearingMaxed = useDelayedUnlock(
    useAppSelector(selectIsUpgradeMaxed("bearingUpgrade")),
  );
  const gamblingLevel = useAppSelector(selectUpgradeLevel("gamblingMode"));
  const stimulationMaxed = useAppSelector(selectIsUpgradeMaxed("stimulationMode"));
  const ftxLevel = useAppSelector(selectUpgradeLevel("ftxMode"));
  const vcLevel = useAppSelector(selectUpgradeLevel("vcMode"));

  if (!shopUnlocked) return null;

  // Mobile detection for "Continue on Desktop" feature
  const isMobile =
    typeof navigator !== "undefined" &&
    /iPhone|iPad|iPod|Android/i.test(navigator.userAgent);

  // Filter upgrades: show gambling only after bearings maxed,
  // show stimulation mode only after gambling level 2, show auto spin only on stimulation page
  const visibleUpgrades = UPGRADES.filter((upgrade) => {
    // Gambling mode: levels 1-2 on home page, levels 3-4 only on stimulation page
    if (upgrade.id === "gamblingMode") {
      if (!bearingMaxed) return false;
      // On home page, hide once level 2 is reached (levels 3-4 are stimulation page only)
      if (!isStimulationPage && gamblingLevel >= 2) return false;
      return true;
    }
    // Stimulation mode unlocks after gambling level 2 (not max level)
    if (upgrade.id === "stimulationMode") {
      return gamblingLevel >= 2;
    }
    // Auto spin only shows on stimulation page after stimulation mode is maxed
    if (upgrade.id === "autoSpin") {
      return isStimulationPage && stimulationMaxed;
    }
    // Theo mode shows alongside auto spin (after stimulation mode is maxed)
    if (upgrade.id === "theoMode") {
      return isStimulationPage && stimulationMaxed;
    }
    // FTX mode shows alongside auto spin (after stimulation mode is maxed)
    if (upgrade.id === "ftxMode") {
      return isStimulationPage && stimulationMaxed;
    }
    // VC mode shows after FTX mode is purchased
    if (upgrade.id === "vcMode") {
      return isStimulationPage && ftxLevel > 0;
    }
    // Final prize shows after VC mode is purchased
    if (upgrade.id === "finalPrize") {
      return isStimulationPage && vcLevel > 0;
    }
    // Continue on Desktop only shows on mobile after all upgrades are maxed
    if (upgrade.id === "continueOnDesktop") {
      return isMobile && allMaxed;
    }
    return true;
  });

  if (compact) {
    return (
      <div className="flex justify-center gap-2 w-full animate-fade-in">
        {visibleUpgrades.map((upgrade) => (
          <UpgradeButton key={upgrade.id} upgradeId={upgrade.id} compact />
        ))}
      </div>
    );
  }

  return (
    <div className="flex flex-col items-center gap-4 p-4 w-full">
      <div className="flex flex-wrap justify-center gap-4">
        {visibleUpgrades.map((upgrade) => (
          <UpgradeButton key={upgrade.id} upgradeId={upgrade.id} />
        ))}
      </div>
    </div>
  );
};
