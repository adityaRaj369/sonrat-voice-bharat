import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Sonrat AI Operations",
    short_name: "Sonrat",
    description: "Manage AI agents, calls, campaigns, support, commerce, and WhatsApp.",
    start_url: "/dashboard",
    scope: "/",
    display: "standalone",
    background_color: "#010409",
    theme_color: "#010409",
    orientation: "portrait-primary",
    categories: ["business", "productivity"],
    icons: [
      { src: "/sonrat-mark-hd.png", sizes: "any", type: "image/png", purpose: "any" },
      { src: "/sonrat-mark-hd.png", sizes: "any", type: "image/png", purpose: "maskable" },
    ],
  };
}
