import typography from "@tailwindcss/typography";
import daisyui from "daisyui";

export default {
  content: ["./index.html", "./src/**/*.{js,ts,jsx,tsx}"],
  theme: {
    extend: {
      keyframes: {
        "fade-in": { from: { opacity: "0" }, to: { opacity: "1" } },
        "upgrade-flash": { from: { opacity: "1" }, to: { opacity: "0" } },
        "upgrade-pop": {
          "0%, 100%": { transform: "scale(1)" },
          "35%": { transform: "scale(1.5) rotate(20deg)" },
        },
        "upgrade-float": {
          "0%": { opacity: "0", transform: "translate(-50%, -60%)" },
          "20%": { opacity: "1" },
          "100%": { opacity: "0", transform: "translate(-50%, -190%)" },
        },
      },
      animation: {
        "fade-in": "fade-in 600ms ease-out both",
        "upgrade-flash": "upgrade-flash 500ms ease-out both",
        "upgrade-pop": "upgrade-pop 400ms ease-out",
        "upgrade-float": "upgrade-float 900ms ease-out both",
      },
    },
  },
  plugins: [typography, daisyui],
};
