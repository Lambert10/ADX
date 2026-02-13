import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  fetchNotificationSummary,
  fetchNotifications,
  markAllNotificationsAsRead,
  markNotificationAsRead,
} from "../api/workspace";
import { useAuth } from "../auth/AuthContext";
import { useWorkspaceSettings } from "../settings/WorkspaceSettingsContext";

type NotificationItem = {
  id: string;
  title: string;
  message: string;
  type: string;
  status: "PENDING" | "SENT" | "READ";
  dueAt: string | null;
  projectId?: string | null;
  createdAt?: string;
};

type Summary = {
  pending: number;
  sent: number;
  read: number;
  total: number;
};

type HttpError = {
  response?: {
    status?: number;
    data?: { error?: string };
  };
};

export default function NotificationsPage() {
  const navigate = useNavigate();
  const { logout } = useAuth();
  const { settings } = useWorkspaceSettings();

  const [items, setItems] = useState<NotificationItem[]>([]);
  const [summary, setSummary] = useState<Summary | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [autoMarked, setAutoMarked] = useState(false);

  const unreadCount = useMemo(() => items.filter((item) => item.status !== "READ").length, [items]);

  async function load() {
    setLoading(true);
    setError("");
    try {
      const [summaryData, itemsData] = await Promise.all([fetchNotificationSummary(), fetchNotifications()]);
      setSummary(summaryData);
      setItems(itemsData as NotificationItem[]);
    } catch (err: unknown) {
      const details = err as HttpError;
      if (details.response?.status === 401) {
        logout();
        navigate("/login");
        return;
      }
      setError(details.response?.data?.error ?? "No se pudieron cargar notificaciones");
    } finally {
      setLoading(false);
    }
  }

  async function readOne(id: string) {
    setBusy(true);
    try {
      await markNotificationAsRead(id);
      await load();
    } catch (err: unknown) {
      const details = err as HttpError;
      setError(details.response?.data?.error ?? "No se pudo marcar como leida");
    } finally {
      setBusy(false);
    }
  }

  async function readAll() {
    setBusy(true);
    try {
      await markAllNotificationsAsRead();
      await load();
    } catch (err: unknown) {
      const details = err as HttpError;
      setError(details.response?.data?.error ?? "No se pudo marcar todo como leido");
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!settings.notifications.autoMarkAllReadOnOpen) return;
    if (autoMarked) return;
    if (items.length === 0) return;
    if (!items.some((item) => item.status !== "READ")) return;
    setAutoMarked(true);
    void readAll();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [settings.notifications.autoMarkAllReadOnOpen, autoMarked, items]);

  useEffect(() => {
    const seconds = settings.notifications.refreshIntervalSec;
    if (!seconds || seconds <= 0) return;
    const timer = window.setInterval(() => {
      void load();
    }, seconds * 1000);
    return () => window.clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [settings.notifications.refreshIntervalSec]);

  return (
    <div className="notif-page">
      <header className="notif-header">
        <div>
          <div className="notif-title-row">
            <Link to="/projects" className="home-anchor notif-brand" title="Volver al home">
              ADX
            </Link>
            <h1 className="notif-title">Centro de Notificaciones</h1>
          </div>
          <div className="notif-sub">
            <Link to="/projects">Volver a Proyectos</Link>
          </div>
        </div>

        <div className="notif-header-actions">
          <button disabled={busy} onClick={() => void load()} className="notif-btn-primary">
            Refrescar
          </button>
          <button disabled={busy || unreadCount === 0} onClick={() => void readAll()} className="notif-btn-primary">
            Marcar todo leido
          </button>
        </div>
      </header>

      {summary && (
        <section className="notif-kpi-grid">
          <Counter label="Pendientes" value={summary.pending} tone="pending" />
          <Counter label="Enviadas" value={summary.sent} tone="sent" />
          <Counter label="Leidas" value={summary.read} tone="read" />
          <Counter label="Total" value={summary.total} tone="total" />
        </section>
      )}

      {loading && <div className="notif-loading">Cargando...</div>}
      {error && <div className="notif-error">{error}</div>}

      {!loading && !error && (
        <section className="notif-list-shell">
          <div className="notif-list-head">
            <div className="notif-list-title">Bandeja de eventos</div>
            <div className="notif-list-count">
              {items.length} total | {unreadCount} sin leer
            </div>
          </div>

          <div className="notif-list">
            {items.map((notification) => (
              <article
                key={notification.id}
                className={`notif-card notif-status-${notification.status.toLowerCase()} ${
                  notification.status !== "READ" ? "unread" : ""
                }`}
              >
                <div className="notif-card-head">
                  <div className="notif-card-title">{notification.title}</div>
                  <span className={`notif-status-pill ${notification.status.toLowerCase()}`}>
                    {translateStatus(notification.status)}
                  </span>
                </div>

                <div className="notif-card-message">{notification.message}</div>

                <div className="notif-meta-row">
                  <span className="notif-chip">{notification.type}</span>
                  {notification.dueAt && (
                    <span className="notif-chip">Vence {new Date(notification.dueAt).toLocaleString()}</span>
                  )}
                  {notification.createdAt && (
                    <span className="notif-chip">Creada {new Date(notification.createdAt).toLocaleString()}</span>
                  )}
                </div>

                <div className="notif-card-actions">
                  {notification.projectId && (
                    <button onClick={() => navigate(`/projects/${notification.projectId}`)} className="notif-btn-primary small">
                      Ir a proyecto
                    </button>
                  )}
                  {notification.status !== "READ" && (
                    <button disabled={busy} onClick={() => void readOne(notification.id)} className="notif-btn-secondary small">
                      Marcar leida
                    </button>
                  )}
                </div>
              </article>
            ))}
            {items.length === 0 && <div className="notif-empty">No tienes notificaciones.</div>}
          </div>
        </section>
      )}
    </div>
  );
}

function translateStatus(status: "PENDING" | "SENT" | "READ"): string {
  if (status === "PENDING") return "Pendiente";
  if (status === "SENT") return "Enviada";
  return "Leida";
}

function Counter({
  label,
  value,
  tone,
}: {
  label: string;
  value: number;
  tone: "pending" | "sent" | "read" | "total";
}) {
  return (
    <article className={`notif-kpi-card ${tone}`}>
      <div className="notif-kpi-label">{label}</div>
      <div className="notif-kpi-value">{value}</div>
    </article>
  );
}
