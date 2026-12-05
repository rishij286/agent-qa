import type { Request, Response, NextFunction } from "express";
import { store } from "../store.js";
import type { Role, User } from "../types.js";

export interface AuthedRequest extends Request {
  user?: User;
}

export function requireAuth(
  req: AuthedRequest,
  res: Response,
  next: NextFunction,
): void {
  const userId = req.header("x-user-id");
  if (!userId) {
    res.status(401).json({ error: "missing x-user-id" });
    return;
  }
  const user = store.users.find((u) => u.id === userId);
  if (!user) {
    res.status(401).json({ error: "unknown user" });
    return;
  }
  req.user = user;
  next();
}

export function requireRole(...roles: Role[]) {
  return (req: AuthedRequest, res: Response, next: NextFunction): void => {
    if (!req.user) {
      res.status(401).json({ error: "unauthorized" });
      return;
    }
    if (!roles.includes(req.user.role)) {
      res.status(403).json({ error: "forbidden" });
      return;
    }
    next();
  };
}
