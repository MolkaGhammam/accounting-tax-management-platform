import "dotenv/config";
import express from "express";
import cors from "cors";
import helmet from "helmet";
import cookieParser from "cookie-parser";
import rateLimit from "express-rate-limit";
import mongoose from "mongoose";
import authRoutes from "./routes/auth.js";
import contentRoutes from "./routes/content.js";
import companyAccessRoutes from "./routes/company-access.js";
import companyPortalRoutes from "./routes/company-portal.js";
import { failure } from "./utils.js";
import { createCorsOriginValidator } from "./middleware/cors-origin.js";

const app = express();
const port = Number(process.env.API_PORT || process.env.PORT || 4000);
const mongoUri = process.env.MONGODB_URI || "mongodb://127.0.0.1:27017/lango";
const allowedOrigins = new Set(
  (process.env.CLIENT_URL || "http://localhost:5173,http://127.0.0.1:5173")
    .split(",")
    .map((origin) => origin.trim())
    .filter(Boolean),
);

app.use(helmet({ crossOriginResourcePolicy: { policy: "cross-origin" } }));
app.use(
  cors({
    origin: createCorsOriginValidator(allowedOrigins),
    credentials: true,
  }),
);
app.use(express.json({ limit: "16mb" }));
app.use(cookieParser());
app.use(rateLimit({ windowMs: 60_000, limit: 180 }));

app.get("/api/v1/health", (_req, res) => {
  res.json({ ok: true, db: mongoose.connection.readyState === 1 ? "connected" : "disconnected" });
});

app.use("/api/v1/auth", authRoutes);
app.use("/api/v1", companyAccessRoutes);
app.use("/api/v1", companyPortalRoutes);
app.use("/api/v1", contentRoutes);

app.use((req, res) => {
  res.status(404).json(failure("NOT_FOUND", `Route not found: ${req.method} ${req.path}`));
});

app.use((err, _req, res, _next) => {
  const status = err.status || 500;
  if (status >= 500) console.error(err);
  res
    .status(status)
    .json(failure(err.code || "SERVER_ERROR", status === 500 ? "Erreur serveur." : err.message));
});

await mongoose.connect(mongoUri);
console.log(`API connected to MongoDB: ${mongoUri}`);
app.listen(port, () => {
  console.log(`MERN API listening on http://localhost:${port}/api/v1`);
});
