import { XyzTransitionGroup } from "@animxyz/react";
import { useContext, useEffect, useState } from "react";

import { CarouselContext } from "@/pages/Home/Carousel/";

import { Slide } from "./Slide";
import { IconContainer } from "./util/IconContainer";
import { type IconInterface } from "./util/Icons";

export interface IconSlideProps {
  index: number;
  icons: IconInterface[];
  text: string;
  className: string;
  iconsClassName?: string;
  gridClassName?: string;
  iconStyles?: string;
}

export const IconSlide = ({
  index,
  icons,
  text,
  className,
  iconsClassName = "flex-auto",
  gridClassName = "md:p-10 gap-4",
  iconStyles = "h-[12vmin] max-h-[8vh] max-w-[8vmin]",
}: IconSlideProps) => {
  const currentSlide = useContext(CarouselContext);
  const [seen, setSeen] = useState(false);

  useEffect(() => {
    if (!seen && currentSlide === index) {
      setSeen(true);
    }
  }, [currentSlide, index, seen]);

  return (
    <Slide className={`bg-gradient-to-r ${className} text-white text-3xl`}>
      <div className="flex w-full h-full md:flex-row flex-col-reverse">
        <div
          className={`${iconsClassName} h-full flex justify-center align-middle`}
        >
          {seen && (
            <XyzTransitionGroup
              appear
              xyz="fade flip-up flip-left delay-5 stagger"
              className={`m-auto brightness-0 invert grid grid-cols-4 ${gridClassName}`}
            >
              {/* animXYZ only animates direct children, so the wrapper div must live here */}
              {icons.map((icon) => (
                <div key={icon.tooltipText}>
                  <IconContainer icon={icon} iconStyles={iconStyles} />
                </div>
              ))}
            </XyzTransitionGroup>
          )}
        </div>

        <div className="md:flex-1 flex-none align-middle m-auto">
          <div className="p-3 mr-6 md:mr-12 text-xl md:text-3xl">{text}</div>
        </div>
      </div>
    </Slide>
  );
};
