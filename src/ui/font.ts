import localFont from "next/font/local";

/**
 * Inter, self-hosted (ADR-0025): one variable file, weights 400–800, Latin
 * with Polish (fonts/README.md). `next/font` preloads it and adds a fallback
 * with adjusted metrics, so swapping fonts doesn't shift the layout.
 */
export const inter = localFont({
  src: "./fonts/inter-latin.woff2",
  weight: "400 800",
  style: "normal",
  display: "swap",
  variable: "--font-inter",
  fallback: ["ui-sans-serif", "system-ui", "sans-serif"],
});
