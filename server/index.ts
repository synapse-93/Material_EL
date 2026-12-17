import "dotenv/config";
import express from "express";
import cors from "cors";
import {
  handleExplainTradeoffs,
  handleHealth,
  handleParseMission,
} from "./handlers.js";

const app = express();
app.use(cors());
app.use(express.json({ limit: "1mb" }));

const PORT = Number(process.env.PORT?.trim() || 3001);

app.get("/api/health", (_req, res) => {
  const result = handleHealth();
  res.status(result.status).json(result.body);
});

app.post("/api/parse-mission", async (req, res) => {
  const result = await handleParseMission(req.body);
  res.status(result.status).json(result.body);
});

app.post("/api/explain-tradeoffs", async (req, res) => {
  const result = await handleExplainTradeoffs(req.body);
  res.status(result.status).json(result.body);
});

app.listen(PORT, () => {
  const health = handleHealth();
  console.log(
    `[AeroMat API v2.0] http://localhost:${PORT} (${String(health.body.statusLabel)})`
  );
});
