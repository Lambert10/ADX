import type { RequestAuthContext } from "./auth";

declare global {
  namespace Express {
    interface Request {
      auth?: RequestAuthContext;
    }
  }
}

export {};
