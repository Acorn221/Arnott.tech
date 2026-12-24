import { useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router";

import { generateContinueUrl } from "@/lib/stateCodec";
import { useAppDispatch, useAppSelector } from "@/store/hooks";
import {
  purchaseUpgrade,
  selectIsUpgradeMaxed,
  selectSpinCount,
  selectUpgradeCost,
  selectUpgradeLevel,
  selectUpgrades,
} from "@/store/slices/gameSlice";

import {
  getMaxLevel,
  getUpgradeById,
  PURCHASE_FEEDBACK_MS,
} from "./upgrades";

const formatCost = (n: number): string => {
  if (n >= 1_000_000_000) return `${(n / 1_000_000_000).toFixed(0)}B`;
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(0)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(0)}K`;
  return n.toLocaleString();
};

interface UpgradeButtonProps {
  upgradeId: string;
  compact?: boolean;
}

export const UpgradeButton = ({
  upgradeId,
  compact = false,
}: UpgradeButtonProps) => {
  const dispatch = useAppDispatch();
  const navigate = useNavigate();
  const spinCount = useAppSelector(selectSpinCount);
  const level = useAppSelector(selectUpgradeLevel(upgradeId));
  const cost = useAppSelector(selectUpgradeCost(upgradeId));
  const isMaxed = useAppSelector(selectIsUpgradeMaxed(upgradeId));
  const upgrades = useAppSelector(selectUpgrades);

  const [purchases, setPurchases] = useState(0);
  const [justBought, setJustBought] = useState(false);

  useEffect(() => {
    if (purchases === 0) return;
    const timeout = setTimeout(() => setJustBought(false), PURCHASE_FEEDBACK_MS);
    return () => clearTimeout(timeout);
  }, [purchases]);

  const upgrade = getUpgradeById(upgradeId);

  const handlePurchase = useCallback(() => {
    // Special handling for "Continue on Desktop" - use Web Share API
    if (upgradeId === "continueOnDesktop") {
      const url = generateContinueUrl(spinCount, upgrades);

      if (navigator.share) {
        navigator
          .share({
            title: "Continue Fidget Spinner",
            text: "Continue my fidget spinner progress on desktop",
            url,
          })
          .catch(() => {
            // User cancelled or share failed - fallback to clipboard
            void navigator.clipboard.writeText(url);
          });
      } else {
        // Fallback for browsers without Share API
        void navigator.clipboard.writeText(url);
      }
      return;
    }

    dispatch(purchaseUpgrade(upgradeId));
    setPurchases((n) => n + 1);
    setJustBought(true);

    // Scroll to slot machine after purchasing gambling mode
    if (upgradeId === "gamblingMode") {
      setTimeout(() => {
        const slotMachine = document.querySelector("[data-slot-machine]");
        slotMachine?.scrollIntoView({ behavior: "smooth", block: "center" });
      }, 100);
    }

    // Navigate to stimulation spinner page after purchasing
    if (upgradeId === "stimulationMode") {
      setTimeout(() => {
        void navigate("/stimulation-spinner");
      }, 100);
    }
  }, [dispatch, upgradeId, navigate, spinCount, upgrades]);

  if (!upgrade) return null;

  // Maxed upgrades stay just long enough to show the last purchase
  if (isMaxed && !justBought && upgradeId !== "continueOnDesktop") return null;

  const isContinueOnDesktop = upgradeId === "continueOnDesktop";
  const canAfford = isContinueOnDesktop || (!isMaxed && spinCount >= cost);
  const isLit = canAfford || justBought;
  const Icon = upgrade.icon;
  const iconPop = justBought ? "animate-upgrade-pop motion-reduce:animate-none" : "";

  const feedback = justBought && (
    <span key={`feedback-${purchases}`} aria-hidden className="absolute inset-0 rounded-[inherit] pointer-events-none">
      <span className="absolute inset-0 rounded-[inherit] bg-emerald-400/50 animate-upgrade-flash" />
      <span className="absolute left-1/2 top-0 z-10 whitespace-nowrap text-sm font-bold text-emerald-300 animate-upgrade-float">
        {isMaxed ? "Maxed!" : `Lvl ${level}`}
      </span>
    </span>
  );

  if (compact) {
    return (
      <button
        onClick={handlePurchase}
        disabled={!canAfford}
        title={upgrade.description}
        className={`relative flex items-center gap-2 h-12 px-3 min-w-0 rounded-full text-left border transition duration-150 enabled:active:scale-95 ${
          isLit
            ? "bg-zinc-700/75 hover:bg-zinc-600/75 border-zinc-500/50"
            : "bg-zinc-800/50 border-transparent text-zinc-400 cursor-not-allowed"
        }`}
      >
        <span className="absolute inset-0 rounded-full overflow-hidden pointer-events-none">
          <span
            className="block h-full bg-emerald-500/20 transition-[width] duration-500"
            style={{ width: `${(level / getMaxLevel(upgrade)) * 100}%` }}
          />
        </span>
        {feedback}
        <Icon key={`icon-${purchases}`} className={`relative w-5 h-5 shrink-0 ${iconPop}`} />
        <span className="relative min-w-0 leading-tight">
          <span className="block truncate text-sm">{upgrade.name}</span>
          <span className="block truncate text-xs text-zinc-400">
            {isContinueOnDesktop
              ? "Share link"
              : isMaxed
                ? "Maxed"
                : `${formatCost(cost)} spins`}
          </span>
        </span>
      </button>
    );
  }

  // Special UI for "Continue on Desktop"
  if (isContinueOnDesktop) {
    return (
      <button
        onClick={handlePurchase}
        className="flex flex-col items-center gap-2 p-4 rounded-xl transition-all w-[160px] bg-blue-700 hover:bg-blue-600 cursor-pointer"
        title={upgrade.description}
      >
        <Icon className="w-8 h-8" />
        <span className="text-sm font-medium text-center leading-tight">{upgrade.name}</span>
        <span className="text-xs text-gray-300">{upgrade.description}</span>
      </button>
    );
  }

  return (
    <button
      onClick={handlePurchase}
      disabled={!canAfford}
      className={`
        relative flex flex-col items-center gap-2 p-4 rounded-xl transition-all duration-150 enabled:active:scale-95 w-[160px]
        ${
          isLit
            ? "bg-zinc-700 hover:bg-zinc-600 cursor-pointer"
            : "bg-zinc-800 opacity-50 cursor-not-allowed"
        }
      `}
      title={upgrade.description}
    >
      {feedback}
      <Icon key={`icon-${purchases}`} className={`w-8 h-8 ${iconPop}`} />
      <span className="text-sm font-medium text-center leading-tight">{upgrade.name}</span>
      <span className="text-xs text-gray-400">
        {isMaxed ? `Lvl ${level}` : `Lvl ${level} → ${level + 1}`}
      </span>
      <span
        className={`text-xs ${isLit ? "text-green-400" : "text-red-400"}`}
      >
        {isMaxed ? "Maxed" : `Cost: ${formatCost(cost)}`}
      </span>
    </button>
  );
};
