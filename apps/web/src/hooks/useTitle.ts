import { useEffect } from "react";

const NAME = "James Arnott";

export const useTitle = (title?: string) => {
  useEffect(() => {
    document.title = title ? `${title} | ${NAME}` : NAME;
    return () => {
      document.title = NAME;
    };
  }, [title]);
};
