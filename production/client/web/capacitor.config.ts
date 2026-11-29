import type { CapacitorConfig } from "@capacitor/cli";

const serverUrl = process.env.CAPACITOR_SERVER_URL?.trim() || "https://app.sonrat.com";
const usesLocalDevelopmentServer = serverUrl.startsWith("http://");

const config: CapacitorConfig = {
  appId: "com.sonrat.app",
  appName: "Sonrat",
  webDir: "native-shell",
  server: {
    url: serverUrl,
    androidScheme: "https",
    cleartext: usesLocalDevelopmentServer,
    allowNavigation: ["app.sonrat.com", "localhost"],
  },
  android: {
    backgroundColor: "#010409",
    allowMixedContent: false,
  },
  plugins: {
    SystemBars: {
      insetsHandling: "native",
      initialViewportFitValueHint: "cover",
      style: "DARK",
      hidden: false,
      animation: "NONE",
    },
  },
};

export default config;
