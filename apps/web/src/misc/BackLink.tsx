import type { MouseEvent } from "react";
import { FaArrowLeft } from "react-icons/fa6";
import { Link, useLocation, useNavigate } from "react-router";

interface BackLinkProps {
  /** The list it's in */
  to: string;
  children: string;
}

export const BackLink = ({ to, children }: BackLinkProps) => {
  const { state } = useLocation() as { state: { isFromList?: boolean } | null };
  const navigate = useNavigate();

  // Goes back to the same place in the list, if that's where they came from
  const goBack = (event: MouseEvent) => {
    const isNewTab = event.metaKey || event.ctrlKey || event.shiftKey || event.altKey;
    if (!state?.isFromList || isNewTab) return;
    event.preventDefault();
    void navigate(-1);
  };

  return (
    <Link to={to} onClick={goBack} className="tap group inline-flex items-center gap-2 self-start text-quiet hover:text-ink">
      <FaArrowLeft aria-hidden className="text-[0.8em] transition-transform motion-safe:group-hover:-translate-x-0.5" />
      {children}
    </Link>
  );
};
