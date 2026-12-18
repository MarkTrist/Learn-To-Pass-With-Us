import type { MetadataRoute } from "next";

/** Installable PWA manifest (Dec 2026). Navy matches the header. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Learn To Pass With Us",
    short_name: "Learn To Pass",
    description: "Book driving lessons, track your progress and message your instructor.",
    start_url: "/schedule",
    scope: "/",
    display: "standalone",
    background_color: "#0f2a44",
    theme_color: "#0f2a44",
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
