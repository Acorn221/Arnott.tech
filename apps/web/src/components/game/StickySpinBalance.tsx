import { type RefObject, useEffect, useState } from "react";

import { useAppSelector } from "@/store/hooks";
import { selectShopUnlocked, selectSpinCount } from "@/store/slices/gameSlice";

const compact = new Intl.NumberFormat("en", {
  notation: "compact",
  maximumFractionDigits: 1,
});

interface StickySpinBalanceProps {
  spinnerRef: RefObject<HTMLElement | null>;
}

export const StickySpinBalance = ({ spinnerRef }: StickySpinBalanceProps) => {
  const spinCount = useAppSelector(selectSpinCount);
  const shopUnlocked = useAppSelector(selectShopUnlocked);
  const [spinnerVisible, setSpinnerVisible] = useState(true);

  useEffect(() => {
    if (!spinnerRef.current) return;
    const observer = new IntersectionObserver(([entry]) =>
      setSpinnerVisible(entry.isIntersecting),
    );
    observer.observe(spinnerRef.current);
    return () => observer.disconnect();
  }, [spinnerRef]);

  const isShown = shopUnlocked && !spinnerVisible;

  return (
    <div
      aria-hidden={!isShown}
      className={`fixed top-0 inset-x-0 z-50 h-14 flex items-center justify-center gap-2 pointer-events-none transition-opacity duration-300 ${
        isShown ? "opacity-100" : "opacity-0"
      }`}
    >
      <span
        className={`font-bold tabular-nums ${spinCount < 0 ? "text-red-400" : ""}`}
      >
        {spinCount < 100_000
          ? spinCount.toLocaleString()
          : compact.format(spinCount)}
      </span>
      <span className="hidden sm:inline text-zinc-400">spins</span>
    </div>
  );
};
