import type { Config } from "@netlify/functions";
import { app } from "../../server/app";

// Satu fungsi menangani seluruh /api/* (routing dilakukan Hono)
export default (req: Request) => app.fetch(req);
export const config: Config = { path: "/api/*" };
