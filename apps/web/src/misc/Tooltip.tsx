import { type ReactNode, type SyntheticEvent, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

const GAP_PX = 10;
const EDGE_PX = 8;

interface TooltipProps {
  title: string;
  placement?: "top" | "bottom";
  onOpen?: () => void;
  children: ReactNode;
}

export const Tooltip = ({ title, placement = "bottom", onOpen, children }: TooltipProps) => {
  const [target, setTarget] = useState<DOMRect | null>(null);
  const tipRef = useRef<HTMLDivElement>(null);
  const arrowRef = useRef<HTMLDivElement>(null);

  const open = (e: SyntheticEvent) => {
    const child = e.currentTarget.firstElementChild;
    if (!child || target) return;
    setTarget(child.getBoundingClientRect());
    onOpen?.();
  };
  const close = () => setTarget(null);

  useLayoutEffect(() => {
    const tip = tipRef.current;
    if (!tip || !target) return;
    const { offsetWidth: width, offsetHeight: height } = tip;
    const middle = target.left + target.width / 2;
    const furthest = document.documentElement.clientWidth - width - EDGE_PX;
    const left = Math.max(EDGE_PX, Math.min(middle - width / 2, furthest));
    const top = placement === "top" ? target.top - height - GAP_PX : target.bottom + GAP_PX;
    tip.style.translate = `${left}px ${top}px`;
    if (arrowRef.current) arrowRef.current.style.left = `${middle - left}px`;
  }, [target, title, placement]);

  useEffect(() => {
    if (!target) return;
    window.addEventListener("scroll", close, { passive: true });
    return () => window.removeEventListener("scroll", close);
  }, [target]);

  return (
    <span
      className="contents"
      onPointerEnter={(e) => e.pointerType === "mouse" && open(e)}
      onPointerLeave={close}
      onFocus={open}
      onBlur={close}
    >
      {children}
      {target &&
        createPortal(
          <div
            ref={tipRef}
            role="tooltip"
            className="fixed left-0 top-0 z-50 max-w-[300px] rounded bg-zinc-600 px-2 py-1 font-sans text-lg leading-snug text-white pointer-events-none animate-tooltip"
          >
            {title}
            <div
              ref={arrowRef}
              className={`absolute h-2.5 w-2.5 -translate-x-1/2 rotate-45 bg-zinc-600 ${
                placement === "top" ? "-bottom-1" : "-top-1"
              }`}
            />
          </div>,
          document.body,
        )}
    </span>
  );
};
