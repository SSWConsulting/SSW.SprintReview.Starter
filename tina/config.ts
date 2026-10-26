import { defineConfig } from "tinacms";
import settings from "./collections/settings";
import sprintForecast from "./collections/sprintForecast";
import sprintReview from "./collections/sprintReview";

export default defineConfig({
  clientId: process.env.NEXT_PUBLIC_TINA_CLIENT_ID,
  branch:
    process.env.NEXT_PUBLIC_TINA_BRANCH ||
    process.env.NEXT_PUBLIC_VERCEL_GIT_COMMIT_REF ||
    process.env.HEAD,
  token: process.env.TINA_TOKEN,
  // NOTE: [26 Oct 2026] EK - Tina joins this onto tina/, so it must be relative to that folder. An absolute path makes
  // Tina serve this repo's own content, and an empty string stops startup. scripts/dev-team.mjs sets both variables.
  localContentPath: process.env.SPRINT_CONTENT_TINA_PATH || undefined,
  media: {
    tina: {
      publicFolder: process.env.SPRINT_CONTENT_PUBLIC_PATH || "public",
      mediaRoot: "uploads",
    },
  },
  build: {
    publicFolder: "public",
    outputFolder: "admin",
  },
  schema: {
    collections: [sprintReview, sprintForecast, settings],
  },
});
