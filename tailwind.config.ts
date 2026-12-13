import type { Config } from "tailwindcss";

const config: Config = {
  content: ["./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        sand: "#F4F1EA",
        card: "#FBF9F4",
        line: "#E2DDD0",
        olive: { DEFAULT: "#3D4D39", dark: "#2F3C2C" },
        muted: "#6F7A69",
        fill: "#ECE8DD",
        sage: "#7A9A5C",
        ok: "#2F9E1F",
        warn: "#D99A1E",
        bad: "#C0392B",
        closed: "#7A5AF8",
      },
      fontFamily: { sans: ["var(--font-inter)", "Inter", "system-ui", "sans-serif"] },
    },
  },
  plugins: [],
};
export default config;
