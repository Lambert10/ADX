import React, { createContext, useContext, useEffect, useMemo, useState } from "react";
import { api } from "../api/client";
import type { AuthUser } from "../api/workspace";
import { clearToken, getToken, setToken } from "./token";

interface AuthContextType {
  token: string | null;
  user: AuthUser | null;
  login: (token: string, user: AuthUser) => void;
  logout: () => void;
  hasPermission: (permission: string) => boolean;
  switchTenant: (tenantId: string) => Promise<void>;
}

const USER_KEY = "adx_user";

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [token, setTokenState] = useState<string | null>(null);
  const [user, setUser] = useState<AuthUser | null>(null);

  useEffect(() => {
    const savedToken = getToken();
    const savedUser = localStorage.getItem(USER_KEY);

    if (savedToken) {
      setTokenState(savedToken);
    }

    if (savedUser) {
      try {
        setUser(JSON.parse(savedUser) as AuthUser);
      } catch {
        localStorage.removeItem(USER_KEY);
      }
    }
  }, []);

  const login = (newToken: string, newUser: AuthUser) => {
    setTokenState(newToken);
    setUser(newUser);
    setToken(newToken);
    localStorage.setItem(USER_KEY, JSON.stringify(newUser));
  };

  const logout = () => {
    setTokenState(null);
    setUser(null);
    clearToken();
    localStorage.removeItem(USER_KEY);
  };

  const hasPermission = (permission: string) => {
    return Boolean(user?.permissions?.includes(permission));
  };

  const switchTenant = async (tenantId: string) => {
    const response = await api.post("/auth/switch-tenant", { tenantId });
    const nextToken = response.data?.token as string | undefined;
    const nextUser = response.data?.user as AuthUser | undefined;

    if (!nextToken || !nextUser) {
      throw new Error("No se pudo cambiar de tenant");
    }

    login(nextToken, nextUser);
  };

  const value = useMemo(
    () => ({ token, user, login, logout, hasPermission, switchTenant }),
    [token, user]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error("useAuth must be used within AuthProvider");
  }
  return context;
}
