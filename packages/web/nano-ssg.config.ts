import type { SsgOptions } from "nano-ssg";

export default {
  metadata: {
    title: "XYZ",
    description: "Sign in to ask the XYZ AI assistant about accounts, features, and local setup.",
    favicon: "/favicon.svg",
  },
  publicEnv: ["API_URL"],
} satisfies SsgOptions;
