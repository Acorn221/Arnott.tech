import { Tooltip } from "@/misc/Tooltip";

import { type IconInterface } from "./Icons";

interface IconContainerProps {
  icon: IconInterface;
  iconStyles?: string;
}

export const IconContainer = ({ icon, iconStyles }: IconContainerProps) => (
  <Tooltip title={icon.tooltipText} placement="top">
    <img src={icon.icon} alt={icon.tooltipText} className={iconStyles} />
  </Tooltip>
);
