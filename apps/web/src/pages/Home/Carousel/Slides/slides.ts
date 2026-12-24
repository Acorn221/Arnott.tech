import { Text } from "@/misc/Text";

import { type IconSlideProps } from "./IconSlide";
import {
  BackendIcons,
  DevToolsIcons,
  FrontendIcons,
  OtherProgramsIcons,
} from "./util/Icons";

const txt = Text.home.slides;

export const slides: Omit<IconSlideProps, "index">[] = [
  {
    icons: FrontendIcons,
    text: txt.frontend.text,
    className: "from-pink-700 to-fuchsia-700",
  },
  {
    icons: BackendIcons,
    text: txt.backend.text,
    className: "from-fuchsia-700 to-blue-700",
    iconsClassName: "md:flex-1 flex-2",
    gridClassName: "gap-2 md:p-auto p-1",
    iconStyles: "h-[9vmin] max-h-[8vmin] min-h-[6vmin] max-w-[8vmin]",
  },
  {
    icons: DevToolsIcons,
    text: txt.devTools.text,
    className: "from-blue-700 to-purple-700",
  },
  {
    icons: OtherProgramsIcons,
    text: txt.otherPrograms.text,
    className: "from-purple-700 to-pink-700",
  },
];
