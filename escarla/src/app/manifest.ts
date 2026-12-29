import type { MetadataRoute } from "next";

/** The installed name and icon are plain on purpose: nothing on a home screen says "dating". */
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/home",
    name: "Escarla",
    short_name: "Escarla",
    start_url: "/home",
    scope: "/",
    display: "standalone",
    orientation: "portrait-primary",
    background_color: "#F7F3ED",
    theme_color: "#101010",
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
