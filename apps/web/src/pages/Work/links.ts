import type { IconType } from "react-icons";
import {
  FaChrome,
  FaCube,
  FaFirefoxBrowser,
  FaGithub,
  FaGlobe,
  FaRegFileLines,
  FaRegNewspaper,
} from "react-icons/fa6";

import type { LinkKind } from "@/content/work/projects";

export const LINK_KINDS: Record<LinkKind, { name: string; Icon: IconType }> = {
  website: { name: "Website", Icon: FaGlobe },
  research: { name: "Research", Icon: FaRegNewspaper },
  paper: { name: "Paper", Icon: FaRegFileLines },
  chrome: { name: "Chrome", Icon: FaChrome },
  firefox: { name: "Firefox", Icon: FaFirefoxBrowser },
  github: { name: "GitHub", Icon: FaGithub },
  npm: { name: "npm", Icon: FaCube },
};
