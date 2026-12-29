import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "Sadhana – Sacred Daily Practice",
    short_name: "Sadhana",
    description: "Keep your daily sloka chanting on a digital rudraksha mala.",
    start_url: "/",
    scope: "/",
    display: "standalone",
    background_color: "#fbf4e2",
    theme_color: "#fbf4e2",
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
    shortcuts: [{ name: "Chant", url: "/practice" }],
  };
}
