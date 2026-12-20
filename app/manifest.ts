import type { MetadataRoute } from "next";

// Lets the app be installed from the browser ("Add to home screen") and opened like an app, without the address bar.
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Interview Prep",
    short_name: "Interview Prep",
    description: "Track learning across all interview rounds.",
    start_url: "/",
    display: "standalone",
    background_color: "#070a12",
    theme_color: "#070a12",
    icons: [
      { src: "/icon.svg", sizes: "any", type: "image/svg+xml", purpose: "any" },
      { src: "/apple-icon.png", sizes: "180x180", type: "image/png" },
    ],
  };
}
