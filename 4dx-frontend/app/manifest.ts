import type { MetadataRoute } from "next";

/** What makes 4DX installable, on phones and computers. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/dashboard",
    name: "4DX",
    short_name: "4DX",
    description: "Goals, weekly targets and tasks for your team, in one place.",
    start_url: "/dashboard",
    scope: "/",
    display: "standalone",
    background_color: "#fafafa",
    theme_color: "#ffffff",
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
    shortcuts: [
      { name: "New task", url: "/dashboard?new=1" },
      { name: "Progress", url: "/dashboard/scoreboard" },
    ],
  };
}
