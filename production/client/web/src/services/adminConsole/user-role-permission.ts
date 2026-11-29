import { http } from "@/services/api/http";

const BASE = "/api/v1/access-control/org";

export type UserListPayload = {
  page?: number;
  limit?: number;
  name?: string;
  email?: string;
};

export const userService = {
  getAllUsers(payload: UserListPayload = {}) {
    return http.get<{
      success: boolean;
      data: Array<{
        uid: string;
        username: string;
        useremail: string;
        role_ids: string[];
        is_blocked: boolean;
        is_approved: boolean;
        avatar?: string;
      }>;
      pagination: {
        page: number;
        limit: number;
        total: number;
        totalPages: number;
        hasPrev: boolean;
        hasNext: boolean;
      };
      total?: number;
    }>(`${BASE}/users`, payload);
  },

  createUser(payload: {
    username: string;
    useremail: string;
    password?: string;
    role_ids?: string[];
  }) {
    return http.post<{ success: boolean; data: unknown }>(`${BASE}/users`, payload);
  },

  updateUser(
    userId: string,
    payload: {
      username?: string;
      useremail?: string;
      is_blocked?: boolean;
      is_approved?: boolean;
      role_ids?: string[];
      password?: string;
      currentPassword?: string;
    },
  ) {
    return http.put<{ success: boolean }>(`${BASE}/users/${userId}`, payload);
  },

  updateUserRoles(userId: string, roleIds: string[]) {
    return http.patch<{
      success: boolean;
      data: { role_ids: string[]; permissions: string[] };
    }>(`${BASE}/users/${userId}/roles`, { role_ids: roleIds });
  },

  deleteUser(userId: string) {
    return http.delete<{ success: boolean }>(`${BASE}/users/${userId}`);
  },

  createInvitation(payload: { email: string; role_ids?: string[]; expiresInDays?: number }) {
    return http.post<{ token: string; expiresAt: string }>(`${BASE}/invitations`, payload);
  },
};

export const roleService = {
  getAllRoles() {
    return http.get<{
      success: boolean;
      data: Array<{
        role_id: string;
        role_name: string;
        description?: string;
        is_system?: boolean;
        is_assignable?: boolean;
      }>;
      assignments: Record<
        string,
        {
          count: number;
          users: Array<{ id: string; name: string; email: string; disabled: boolean }>;
        }
      >;
    }>(`${BASE}/roles`);
  },

  createRole(payload: { roleName?: string; name?: string; description?: string }) {
    return http.post<{ success: boolean }>(`${BASE}/roles`, payload);
  },

  updateRole(roleId: string, payload: { role_name?: string; description?: string }) {
    return http.put<{ success: boolean }>(`${BASE}/roles/${roleId}`, {
      roleName: payload.role_name,
      description: payload.description,
    });
  },

  deleteRole(roleId: string) {
    return http.delete<{ success: boolean }>(`${BASE}/roles/${roleId}`);
  },
};

export const permissionService = {
  getMatrix() {
    return http.get<{
      roles: unknown[];
      permissions: Array<{
        key: string;
        page?: string;
        enabled?: boolean;
        allowed: Record<string, boolean>;
      }>;
    }>(`${BASE}/permissions/matrix`);
  },

  saveMatrix(
    changes: Array<{
      role_id?: string;
      permission_key?: string;
      allowed?: boolean;
      user_id?: string;
      added?: boolean;
    }>,
  ) {
    return http.post<{ success: boolean }>(`${BASE}/permissions/matrix`, {
      changes: changes.filter((change) => change.role_id && change.permission_key),
    });
  },
};
