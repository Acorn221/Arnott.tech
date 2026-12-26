import typography from "@tailwindcss/typography";
import daisyui from "daisyui";

export default {
  content: ["./index.html", "./src/**/*.{js,ts,jsx,tsx}"],
  theme: {
    extend: {
      // The page's own colours, which are set in index.css and swap in the dark
      colors: {
        page: "var(--page)",
        ink: "var(--ink)",
        quiet: "var(--quiet)",
        line: "var(--line)",
      },
      fontFamily: {
        mono: ['"IBM Plex Mono"', "monospace"],
      },
      keyframes: {
        "fade-in": { from: { opacity: "0" }, to: { opacity: "1" } },
      },
      animation: {
        "fade-in": "fade-in 600ms ease-out both",
        tooltip: "fade-in 150ms ease-out both",
        page: "fade-in 350ms ease-out",
      },
    },
  },
  plugins: [typography, daisyui],
};
