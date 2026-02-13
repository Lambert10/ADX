import { useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { api } from "../api/client";
import type { AuthUser, LoginResponse } from "../api/workspace";
import { useAuth } from "../auth/AuthContext";

type HttpError = {
  response?: {
    data?: {
      error?: string;
    };
  };
};

export default function Login() {
  const navigate = useNavigate();
  const { login } = useAuth();

  const [email, setEmail] = useState("admin@adx.local");
  const [password, setPassword] = useState("Admin1234!");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const onSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setError("");
    setLoading(true);

    try {
      const response = await api.post<LoginResponse>("/auth/login", { email, password });
      const token = response.data?.token;
      const user = response.data?.user as AuthUser | undefined;

      if (!token || !user) {
        throw new Error("Login response incomplete");
      }

      login(token, user);
      navigate("/projects");
    } catch (err: unknown) {
      const message = (err as HttpError)?.response?.data?.error ?? "No se pudo iniciar sesion";
      setError(message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="login-page">
      <section className="login-hero">
        <div className="login-kicker">ADX // CHANGE OPS ENGINE</div>
        <h1 className="login-title">Gestiona proyectos complejos con ritmo digital.</h1>
        <p className="login-copy">
          Controla aprobaciones, trazabilidad, documentos y reportes en un solo espacio colaborativo para equipos de
          consultoria y clientes.
        </p>
        <div className="login-grid">
          <div>RBAC</div>
          <div>MULTI-TENANT</div>
          <div>AUDIT READY</div>
          <div>APPROVAL FLOWS</div>
        </div>
      </section>

      <section className="login-card">
        <div className="login-brand">
          <Link to="/projects" className="login-brand-link" title="Volver al home">
            ADX
          </Link>
        </div>
        <div className="login-sub">Acceso seguro al workspace</div>

        <form onSubmit={onSubmit} className="login-form">
          <label className="login-label">
            <span>Email</span>
            <input value={email} onChange={(event) => setEmail(event.target.value)} />
          </label>

          <label className="login-label">
            <span>Password</span>
            <input type="password" value={password} onChange={(event) => setPassword(event.target.value)} />
          </label>

          {error && <div className="login-error">{error}</div>}

          <button disabled={loading} className="login-button">
            {loading ? "Ingresando..." : "Entrar"}
          </button>
        </form>
      </section>
    </div>
  );
}
