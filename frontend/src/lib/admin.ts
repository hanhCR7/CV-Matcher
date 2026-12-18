import { api } from "./api";
import type { AuditLog, CreateUserPayload, UpdateUserPayload, User } from "./types";

export const listUsers = () => api<User[]>("/users");

export const createUser = (payload: CreateUserPayload) =>
  api<User>("/users", { method: "POST", json: payload });

export const updateUser = (userId: string, payload: UpdateUserPayload) =>
  api<User>(`/users/${encodeURIComponent(userId)}`, { method: "PATCH", json: payload });

export function listAuditLogs(params: { limit?: number; action?: string } = {}) {
  const qs = new URLSearchParams();
  if (params.limit) qs.set("limit", String(params.limit));
  if (params.action) qs.set("action", params.action);
  const query = qs.toString();
  return api<AuditLog[]>(`/audit-logs${query ? `?${query}` : ""}`);
}
