import "dotenv/config";
import cors from "cors";
import express from "express";
import approvalsRoutes from "./routes/approvals.routes";
import auditRoutes from "./routes/audit.routes";
import authRoutes from "./routes/auth.routes";
import documentsRoutes from "./routes/documents.routes";
import notificationsRoutes from "./routes/notifications.routes";
import projectsRoutes from "./routes/projects.routes";
import reportsRoutes from "./routes/reports.routes";
import workspaceRoutes from "./routes/workspace.routes";
import { startNotificationScheduler } from "./services/notificationScheduler";

const app = express();

app.use(cors());
app.use(express.json({ limit: process.env.API_BODY_LIMIT || "25mb" }));
app.use(express.urlencoded({ extended: true, limit: process.env.API_BODY_LIMIT || "25mb" }));

app.get("/health", (_req, res) => res.json({ ok: true }));

app.use("/auth", authRoutes);
app.use("/workspace", workspaceRoutes);
app.use("/projects", projectsRoutes);
app.use("/documents", documentsRoutes);
app.use("/approvals", approvalsRoutes);
app.use("/notifications", notificationsRoutes);
app.use("/reports", reportsRoutes);
app.use("/audit", auditRoutes);

app.use((error: unknown, _req: express.Request, res: express.Response, next: express.NextFunction) => {
  if (
    typeof error === "object" &&
    error !== null &&
    "type" in error &&
    (error as { type?: string }).type === "entity.too.large"
  ) {
    return res.status(413).json({
      error:
        "Payload demasiado grande. Reduce el tamano del archivo o aumenta API_BODY_LIMIT en el backend.",
    });
  }
  return next(error);
});

const PORT = 4000;

app.listen(PORT, () => {
  console.log(`ADX API running on http://localhost:${PORT}`);
  startNotificationScheduler();
});
