import { http } from "./http";
import type { AuthMeResponse, AuthOrganization } from "@/lib/types";

const BASE = "/api/v1/auth";

export const authApi = {
  me: () => http.get<AuthMeResponse>(`${BASE}/me`),
  login: (body: { email: string; password: string; acceptTerms: true; acceptPrivacy: true }) =>
    http.post<AuthMeResponse>(
      `${BASE}/login`,
      body,
    ),
  register: (body: {
    email: string;
    password: string;
    name: string;
    username: string;
    organizationName: string;
    companyDomain: string;
    website?: string;
    invitationToken?: string;
    acceptTerms: true;
    acceptPrivacy: true;
  }) =>
    http.post<{ user: AuthMeResponse["user"]; organization: AuthOrganization; verificationRequired?: boolean; pendingApproval?: boolean }>(
      `${BASE}/register`,
      body,
    ),
  verifyEmail: (token: string) => http.get<{ ok: boolean; email: string }>(`${BASE}/verify-email?token=${encodeURIComponent(token)}`),
  verifyEmailOtp: (email: string, otp: string) => http.post<{ ok: boolean; email: string }>(`${BASE}/verify-email-otp`, { email, otp }),
  forgotPassword: (email: string) => http.post<{ ok: boolean }>(`${BASE}/forgot-password`, { email }),
  resetPassword: (token: string, password: string) => http.post<{ ok: boolean }>(`${BASE}/reset-password`, { token, password }),
  resetPasswordOtp: (email: string, otp: string, password: string) => http.post<{ ok: boolean }>(`${BASE}/reset-password-otp`, { email, otp, password }),
  changePassword: (currentPassword: string, newPassword: string) => http.post<{ ok: boolean }>(`${BASE}/change-password`, { currentPassword, newPassword }),
  logout: () => http.post<void>(`${BASE}/logout`),
  switchOrganization: (organizationId: string) =>
    http.post<{ organization: AuthOrganization }>(`${BASE}/switch-org`, {
      organizationId,
    }),
};
