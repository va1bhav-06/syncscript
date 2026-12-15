import express from "express";
import { createDocumentsRouter } from "./routes/documents.js";

/**
 * Builds the Express application with CORS middleware, JSON parsing,
 * health check endpoint, and document/snapshot REST routes.
 */
export function createApp({ store, yjsDocs, getPresenceStats } = {}) {
  const app = express();

  app.use((req, res, next) => {
    res.header("Access-Control-Allow-Origin", "*");
    res.header(
      "Access-Control-Allow-Methods",
      "GET, POST, PATCH, PUT, DELETE, OPTIONS"
    );
    res.header("Access-Control-Allow-Headers", "Content-Type, Authorization");
    if (req.method === "OPTIONS") {
      return res.sendStatus(204);
    }
    next();
  });

  app.use(express.json({ limit: "2mb" }));

  app.get("/api/health", (_req, res) => {
    const storeHealth = store ? store.getHealth() : { ok: true, persistence: "unknown" };
    const presence = getPresenceStats ? getPresenceStats() : { activeRooms: 0 };
    res.json({
      ...storeHealth,
      activeDocs: yjsDocs ? yjsDocs.size : 0,
      ...presence,
      timestamp: new Date().toISOString(),
    });
  });

  app.use("/api/documents", createDocumentsRouter({ store, yjsDocs }));

  app.use((err, _req, res, _next) => {
    console.error("Unhandled API error:", err);
    res.status(500).json({ error: "Internal server error" });
  });

  return app;
}
