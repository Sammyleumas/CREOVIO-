import type { PaymentEntitlementRecord } from '../types/delivery';
import type { Workspace } from '../types/database';
import type {
  AdminOverviewPayload,
  BillingInterval,
  BillingOverviewPayload,
  CustomDomainVerifyResult,
  PlanDefinition,
  PlatformPolicySettings,
  SubscriptionDetail,
} from '../types/phase9_10';

async function apiJson<T>(
  url: string,
  accessToken: string | null,
  options?: RequestInit
): Promise<{ data?: T; error?: string; status: number }> {
  try {
    const headers: Record<string, string> = {
      ...(options?.body ? { 'Content-Type': 'application/json' } : {}),
      ...(options?.headers as Record<string, string> | undefined),
    };
    if (accessToken) {
      headers.Authorization = `Bearer ${accessToken}`;
    }

    const res = await fetch(url, { ...options, headers });
    const text = await res.text();
    const parsed = (text ? JSON.parse(text) : {}) as T & { error?: string };
    if (!res.ok) {
      return {
        status: res.status,
        data: parsed,
        error: parsed.error || `Request failed (${res.status})`,
      };
    }
    return { status: res.status, data: parsed };
  } catch (err) {
    return {
      status: 0,
      error: err instanceof Error ? err.message : 'Network request failed.',
    };
  }
}

export async function fetchBillingOverview(accessToken: string) {
  return apiJson<BillingOverviewPayload>('/api/billing/overview', accessToken);
}

export async function initializeSubscriptionCheckout(
  accessToken: string,
  payload: { planCode: string; billingInterval: BillingInterval }
) {
  return apiJson<{
    immediate: boolean;
    planCode?: string;
    authorizationUrl?: string;
    accessCode?: string | null;
    reference?: string;
    amountMinor?: number;
    currency?: string;
  }>('/api/billing/subscription/initialize', accessToken, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function verifySubscriptionCheckout(accessToken: string, reference: string) {
  return apiJson<{ verified: boolean; subscription: SubscriptionDetail }>(
    '/api/billing/subscription/verify',
    accessToken,
    {
      method: 'POST',
      body: JSON.stringify({ reference }),
    }
  );
}

export async function cancelSubscription(accessToken: string) {
  return apiJson<{ subscription: SubscriptionDetail }>(
    '/api/billing/subscription/cancel',
    accessToken,
    { method: 'POST' }
  );
}

export async function initializeProjectCheckout(
  projectId: string,
  options: {
    accessToken?: string | null;
    guestToken?: string | null;
    email?: string;
  }
) {
  const headers: Record<string, string> = {};
  if (options.guestToken) {
    headers['x-guest-token'] = options.guestToken;
  }
  return apiJson<{
    authorizationUrl: string;
    accessCode: string | null;
    reference: string;
    amountKobo: number;
    currency: string;
  }>(`/api/billing/projects/${encodeURIComponent(projectId)}/checkout/initialize`, options.accessToken ?? null, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      email: options.email,
      guestToken: options.guestToken ?? undefined,
    }),
  });
}

export async function verifyProjectCheckout(
  projectId: string,
  reference: string,
  options: {
    accessToken?: string | null;
    guestToken?: string | null;
  }
) {
  const headers: Record<string, string> = {};
  if (options.guestToken) {
    headers['x-guest-token'] = options.guestToken;
  }
  return apiJson<{
    verified: boolean;
    entitlementStatus: string;
    reference: string;
  }>(`/api/billing/projects/${encodeURIComponent(projectId)}/checkout/verify`, options.accessToken ?? null, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      reference,
      guestToken: options.guestToken ?? undefined,
    }),
  });
}

export async function manageProjectEntitlement(
  accessToken: string,
  projectId: string,
  payload:
    | { action: 'waive'; clientUserId?: string | null; note?: string }
    | { action: 'revoke'; entitlementId: string }
) {
  return apiJson<{ entitlement: PaymentEntitlementRecord }>(
    `/api/billing/projects/${encodeURIComponent(projectId)}/entitlements`,
    accessToken,
    {
      method: 'POST',
      body: JSON.stringify(payload),
    }
  );
}

export async function saveCustomDomain(accessToken: string, customDomain: string | null) {
  return apiJson<{ workspace: Workspace }>('/api/workspace/custom-domain', accessToken, {
    method: 'PATCH',
    body: JSON.stringify({ customDomain }),
  });
}

export async function verifyCustomDomain(accessToken: string) {
  return apiJson<CustomDomainVerifyResult>('/api/workspace/custom-domain/verify', accessToken, {
    method: 'POST',
  });
}

export async function fetchAdminOverview(accessToken: string) {
  return apiJson<AdminOverviewPayload>('/api/admin/overview', accessToken);
}

export async function adminUpdateWorkspace(
  accessToken: string,
  workspaceId: string,
  payload: {
    isSuspended?: boolean;
    suspendedReason?: string;
    planCode?: string;
    storageLimitBytes?: number;
    activeProjectsLimit?: number;
    teamMembersLimit?: number;
  }
) {
  return apiJson<{ updated: boolean }>(
    `/api/admin/workspaces/${encodeURIComponent(workspaceId)}`,
    accessToken,
    {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }
  );
}

export async function adminSavePlatformSetting(
  accessToken: string,
  payload:
    | { key: 'plan_catalog'; value: { currency: 'NGN'; plans: PlanDefinition[] } }
    | { key: 'platform_policies'; value: PlatformPolicySettings }
) {
  return apiJson<{ key: string; value: Record<string, unknown> }>('/api/admin/settings', accessToken, {
    method: 'PUT',
    body: JSON.stringify(payload),
  });
}
