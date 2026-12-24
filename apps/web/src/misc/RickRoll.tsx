import { useEffect } from "react";

export const RickRoll = () => {
  useEffect(() => {
    window.location.href = "https://www.youtube.com/watch?v=dQw4w9WgXcQ";
  });
  return <div>you know the rules and so do i</div>;
};
