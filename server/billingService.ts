import { createHmac, randomBytes, timingSafeEqual } from 'crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import { dispatchNotification } from './notificationService.ts';
import { logWorkspaceActivity } from './teamAuth.ts';

export type BillingInterval = 'monthly' | 'annual';

export interface PlanDefinition {
  code: 'starter' | 'pro' | 'agency';
  name: string;
  audience: string;
  monthly_amount_minor: number;
  annual_monthly_equivalent_minor: number;
  annual_amount_minor: number;
  storage_limit_bytes: number;
  active_projects_limit: number; // -1 = unlimited
  team_members_limit: number;
  custom_branding_enabled: boolean;
  custom_domain_enabled: boolean;
  features: string[];
}

export interface PlatformPolicySettings {
  allow_new_registrations: boolean;
  require_email_verification: boolean;
  maintenance_notice: string;
  max_upload_file_bytes: number;
  allow_custom_domains: boolean;
}

export const DEFAULT_PLAN_CATALOG: PlanDefinition[] = [
  {
    code: 'starter',
    name: 'Starter',
    audience: 'For solo creators evaluating workflows',
    monthly_amount_minor: 0,
    annual_monthly_equivalent_minor: 0,
    annual_amount_minor: 0,
    storage_limit_bytes: 5 * 1024 * 1024 * 1024, // 5 GB
    active_projects_limit: 5,
    team_members_limit: 1,
    custom_branding_enabled: false,
    custom_domain_enabled: false,
    features: [
      '5 GB zero-loss vault storage',
      'Up to 5 active projects',
      '1 workspace seat',
      'All 5 presentation templates',
      'Approval-locked downloads',
    ],
  },
  {
    code: 'pro',
    name: 'Pro',
    audience: 'For independent photographers, directors & designers',
    monthly_amount_minor: 99_900, // NGN 999.00
    annual_monthly_equivalent_minor: 79_900, // NGN 799.00 / mo
    annual_amount_minor: 958_800, // NGN 9,588.00 / yr
    storage_limit_bytes: 100 * 1024 * 1024 * 1024, // 100 GB
    active_projects_limit: 25,
    team_members_limit: 5,
    custom_branding_enabled: true,
    custom_domain_enabled: false,
    features: [
      '100 GB zero-loss vault storage',
      'Up to 25 active projects',
      '5 team collaborators',
      'Custom studio logo, palette & branding',
      'Paystack client payment locks & ZIP exports',
    ],
  },
  {
    code: 'agency',
    name: 'Agency',
    audience: 'For multi-disciplinary creative studios & teams',
    monthly_amount_minor: 499_900, // NGN 4,999.00
    annual_monthly_equivalent_minor: 399_900, // NGN 3,999.00 / mo
    annual_amount_minor: 4_798_800, // NGN 47,988.00 / yr
    storage_limit_bytes: 1024 * 1024 * 1024 * 1024, // 1 TB
    active_projects_limit: -1, // Unlimited
    team_members_limit: 25,
    custom_branding_enabled: true,
    custom_domain_enabled: true,
    features: [
      '1 TB zero-loss vault storage',
      'Unlimited active projects',
      '25 team seats with project-level permissions',
      'Custom presentation domains',
      'Full client portal & studio analytics',
    ],
  },
];

export const DEFAULT_PLATFORM_POLICIES: PlatformPolicySettings = {
  allow_new_registrations: true,
  require_email_verification: true,
  maintenance_notice: '',
  max_upload_file_bytes: 5 * 1024 * 1024 * 1024,
  allow_custom_domains: true,
};

export function getPaystackSecretKey(): string {
  return process.env.PAYSTACK_SECRET_KEY?.trim() || '';
}

export function getPaystackWebhookSecret(): string {
  return process.env.PAYSTACK_WEBHOOK_SECRET?.trim() || getPaystackSecretKey();
}

export function getPaystackPublicKey(): string {
  return process.env.VITE_PAYSTACK_PUBLIC_KEY?.trim() || '';
}

export function isPaystackServerConfigured(): boolean {
  return Boolean(getPaystackSecretKey());
}

export function generatePaystackReference(prefix: 'sub' | 'proj'): string {
  return `creovio_${prefix}_${Date.now()}_${randomBytes(6).toString('hex')}`;
}

export function verifyPaystackWebhookSignature(
  rawBody: Buffer | undefined,
  signatureHeader: string | undefined
): boolean {
  const secret = getPaystackWebhookSecret();
  if (!secret || !rawBody || !signatureHeader) return false;

  const expectedHex = createHmac('sha512', secret).update(rawBody).digest('hex');
  const provided = signatureHeader.trim().toLowerCase();
  const a = Buffer.from(expectedHex, 'utf8');
  const b = Buffer.from(provided, 'utf8');
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

export async function loadPlanCatalog(client: SupabaseClient): Promise<PlanDefinition[]> {
  try {
    const { data } = await client
      .from('platform_settings')
      .select('value')
      .eq('key', 'plan_catalog')
      .maybeSingle();

    const rawPlans = (data?.value as { plans?: unknown[] } | null)?.plans;
    if (!Array.isArray(rawPlans) || rawPlans.length === 0) {
      return DEFAULT_PLAN_CATALOG;
    }

    const byCode = new Map<string, PlanDefinition>();
    for (const def of DEFAULT_PLAN_CATALOG) {
      byCode.set(def.code, { ...def });
    }

    for (const item of rawPlans) {
      if (!item || typeof item !== 'object') continue;
      const obj = item as Record<string, unknown>;
      const code = String(obj.code || '').toLowerCase();
      if (code !== 'starter' && code !== 'pro' && code !== 'agency') continue;
      const fallback = byCode.get(code)!;
      byCode.set(code, {
        code,
        name: typeof obj.name === 'string' && obj.name.trim() ? obj.name.trim() : fallback.name,
        audience:
          typeof obj.audience === 'string' && obj.audience.trim()
            ? obj.audience.trim()
            : fallback.audience,
        monthly_amount_minor:
          typeof obj.monthly_amount_minor === 'number' && obj.monthly_amount_minor >= 0
            ? Math.round(obj.monthly_amount_minor)
            : fallback.monthly_amount_minor,
        annual_monthly_equivalent_minor:
          typeof obj.annual_monthly_equivalent_minor === 'number' &&
          obj.annual_monthly_equivalent_minor >= 0
            ? Math.round(obj.annual_monthly_equivalent_minor)
            : fallback.annual_monthly_equivalent_minor,
        annual_amount_minor:
          typeof obj.annual_amount_minor === 'number' && obj.annual_amount_minor >= 0
            ? Math.round(obj.annual_amount_minor)
            : fallback.annual_amount_minor,
        storage_limit_bytes:
          typeof obj.storage_limit_bytes === 'number' && obj.storage_limit_bytes > 0
            ? Math.round(obj.storage_limit_bytes)
            : fallback.storage_limit_bytes,
        active_projects_limit:
          typeof obj.active_projects_limit === 'number'
            ? code === 'starter' && Math.round(obj.active_projects_limit) === 3
              ? fallback.active_projects_limit
              : Math.round(obj.active_projects_limit)
            : fallback.active_projects_limit,
        team_members_limit:
          typeof obj.team_members_limit === 'number' && obj.team_members_limit >= 1
            ? Math.round(obj.team_members_limit)
            : fallback.team_members_limit,
        custom_branding_enabled:
          typeof obj.custom_branding_enabled === 'boolean'
            ? obj.custom_branding_enabled
            : fallback.custom_branding_enabled,
        custom_domain_enabled:
          typeof obj.custom_domain_enabled === 'boolean'
            ? obj.custom_domain_enabled
            : fallback.custom_domain_enabled,
        features: Array.isArray(obj.features)
          ? obj.features
              .filter((f): f is string => typeof f === 'string' && f.trim().length > 0)
              .map((f) =>
                code === 'starter' && f.trim() === 'Up to 3 active projects'
                  ? 'Up to 5 active projects'
                  : f
              )
          : fallback.features,
      });
    }

    return ['starter', 'pro', 'agency'].map((c) => byCode.get(c)!);
  } catch {
    return DEFAULT_PLAN_CATALOG;
  }
}

export async function loadPlatformPolicies(client: SupabaseClient): Promise<PlatformPolicySettings> {
  try {
    const { data } = await client
      .from('platform_settings')
      .select('value')
      .eq('key', 'platform_policies')
      .maybeSingle();

    const obj = (data?.value ?? {}) as Record<string, unknown>;
    return {
      allow_new_registrations:
        typeof obj.allow_new_registrations === 'boolean'
          ? obj.allow_new_registrations
          : DEFAULT_PLATFORM_POLICIES.allow_new_registrations,
      require_email_verification:
        typeof obj.require_email_verification === 'boolean'
          ? obj.require_email_verification
          : DEFAULT_PLATFORM_POLICIES.require_email_verification,
      maintenance_notice:
        typeof obj.maintenance_notice === 'string'
          ? obj.maintenance_notice.slice(0, 400)
          : DEFAULT_PLATFORM_POLICIES.maintenance_notice,
      max_upload_file_bytes:
        typeof obj.max_upload_file_bytes === 'number' && obj.max_upload_file_bytes >= 1024 * 1024
          ? Math.round(obj.max_upload_file_bytes)
          : DEFAULT_PLATFORM_POLICIES.max_upload_file_bytes,
      allow_custom_domains:
        typeof obj.allow_custom_domains === 'boolean'
          ? obj.allow_custom_domains
          : DEFAULT_PLATFORM_POLICIES.allow_custom_domains,
    };
  } catch {
    return DEFAULT_PLATFORM_POLICIES;
  }
}

export interface PaystackInitializeResult {
  ok: boolean;
  statusCode: number;
  authorizationUrl?: string;
  accessCode?: string;
  reference?: string;
  error?: string;
}

export async function initializePaystackTransaction(params: {
  email: string;
  amountMinor: number;
  currency?: string;
  reference: string;
  callbackUrl: string;
  metadata: Record<string, unknown>;
}): Promise<PaystackInitializeResult> {
  const secretKey = getPaystackSecretKey();
  if (!secretKey) {
    return {
      ok: false,
      statusCode: 503,
      error:
        'Paystack secret key (PAYSTACK_SECRET_KEY) is not configured on the server. Add your Paystack API credentials in Environment Secrets to accept payments.',
    };
  }

  try {
    const res = await fetch('https://api.paystack.co/transaction/initialize', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${secretKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        email: params.email,
        amount: Math.round(params.amountMinor),
        currency: (params.currency || 'NGN').toUpperCase(),
        reference: params.reference,
        callback_url: params.callbackUrl,
        metadata: params.metadata,
      }),
    });

    const json = (await res.json().catch(() => ({}))) as {
      status?: boolean;
      message?: string;
      data?: {
        authorization_url?: string;
        access_code?: string;
        reference?: string;
      };
    };

    if (!res.ok || !json.status || !json.data?.authorization_url) {
      return {
        ok: false,
        statusCode: res.status >= 400 ? res.status : 502,
        error: json.message || 'Paystack rejected the transaction initialization request.',
      };
    }

    return {
      ok: true,
      statusCode: 200,
      authorizationUrl: json.data.authorization_url,
      accessCode: json.data.access_code,
      reference: json.data.reference || params.reference,
    };
  } catch (err) {
    return {
      ok: false,
      statusCode: 502,
      error: err instanceof Error ? err.message : 'Unable to reach Paystack API.',
    };
  }
}

export interface PaystackVerifiedCharge {
  ok: boolean;
  statusCode: number;
  reference: string;
  status?: string;
  amountMinor?: number;
  currency?: string;
  paidAt?: string | null;
  customerEmail?: string | null;
  customerCode?: string | null;
  metadata?: Record<string, unknown>;
  rawPayload?: Record<string, unknown>;
  error?: string;
}

export async function verifyPaystackTransaction(
  reference: string
): Promise<PaystackVerifiedCharge> {
  const secretKey = getPaystackSecretKey();
  if (!secretKey) {
    return {
      ok: false,
      statusCode: 503,
      reference,
      error:
        'Paystack secret key (PAYSTACK_SECRET_KEY) is not configured on the server.',
    };
  }

  try {
    const res = await fetch(
      `https://api.paystack.co/transaction/verify/${encodeURIComponent(reference)}`,
      {
        headers: {
          Authorization: `Bearer ${secretKey}`,
        },
      }
    );

    const json = (await res.json().catch(() => ({}))) as {
      status?: boolean;
      message?: string;
      data?: Record<string, unknown>;
    };

    if (!res.ok || !json.status || !json.data) {
      return {
        ok: false,
        statusCode: res.status >= 400 ? res.status : 502,
        reference,
        error: json.message || 'Paystack verification failed.',
      };
    }

    const data = json.data;
    const customer = (data.customer ?? {}) as Record<string, unknown>;
    const chargeStatus = String(data.status || '').toLowerCase();

    return {
      ok: chargeStatus === 'success',
      statusCode: 200,
      reference: String(data.reference || reference),
      status: chargeStatus,
      amountMinor: Number(data.amount ?? 0),
      currency: String(data.currency || 'NGN').toUpperCase(),
      paidAt: typeof data.paid_at === 'string' ? data.paid_at : null,
      customerEmail: typeof customer.email === 'string' ? customer.email : null,
      customerCode: typeof customer.customer_code === 'string' ? customer.customer_code : null,
      metadata:
        data.metadata && typeof data.metadata === 'object'
          ? (data.metadata as Record<string, unknown>)
          : {},
      rawPayload: data,
      error:
        chargeStatus === 'success'
          ? undefined
          : `Payment status is "${chargeStatus || 'pending'}", not yet paid.`,
    };
  } catch (err) {
    return {
      ok: false,
      statusCode: 502,
      reference,
      error: err instanceof Error ? err.message : 'Unable to verify Paystack transaction.',
    };
  }
}

export async function applyVerifiedPaystackPayment(
  admin: SupabaseClient,
  charge: PaystackVerifiedCharge
): Promise<{
  settled: boolean;
  kind?: 'subscription' | 'project_payment';
  workspaceId?: string;
  projectId?: string | null;
  error?: string;
}> {
  if (!charge.ok) {
    return { settled: false, error: charge.error || 'Charge is not verified.' };
  }

  const { data: txRow } = await admin
    .from('payment_transactions')
    .select('*')
    .eq('paystack_reference', charge.reference)
    .maybeSingle();

  const meta = charge.metadata ?? {};
  const kind = (txRow?.transaction_kind || meta.transaction_kind || meta.kind) as
    | 'subscription'
    | 'project_payment'
    | undefined;
  const workspaceId = String(txRow?.workspace_id || meta.workspace_id || '');
  const projectId = (txRow?.project_id || meta.project_id || null) as string | null;

  if (!workspaceId || (kind !== 'subscription' && kind !== 'project_payment')) {
    return {
      settled: false,
      error: 'Payment reference does not map to a CREOVIO subscription or project transaction.',
    };
  }

  const expectedMinor = Number(txRow?.amount_minor ?? meta.expected_amount_minor ?? 0);
  const actualMinor = Number(charge.amountMinor ?? 0);
  if (expectedMinor > 0 && actualMinor < expectedMinor) {
    await admin
      .from('payment_transactions')
      .update({
        status: 'failed',
        gateway_payload: {
          ...(charge.rawPayload ?? {}),
          creovio_mismatch: `Expected >= ${expectedMinor} minor units, received ${actualMinor}`,
        },
      })
      .eq('paystack_reference', charge.reference);
    return {
      settled: false,
      error: 'Paid amount is less than the required checkout amount.',
    };
  }

  const verifiedAt = charge.paidAt || new Date().toISOString();
  const currency = String(charge.currency || txRow?.currency || 'NGN').toUpperCase();

  await admin.from('payment_transactions').upsert(
    {
      workspace_id: workspaceId,
      project_id: projectId,
      payer_email: String(txRow?.payer_email || charge.customerEmail || 'payer@creovio.app'),
      transaction_kind: kind,
      paystack_reference: charge.reference,
      amount_minor: actualMinor || expectedMinor,
      currency,
      status: 'verified',
      verified_at: verifiedAt,
      gateway_payload: charge.rawPayload ?? {},
    },
    { onConflict: 'paystack_reference' }
  );

  if (kind === 'subscription') {
    const planCodeRaw = String(meta.plan_code || 'pro').toLowerCase();
    const interval: BillingInterval = meta.billing_interval === 'annual' ? 'annual' : 'monthly';
    const catalog = await loadPlanCatalog(admin);
    const plan = catalog.find((p) => p.code === planCodeRaw) ?? catalog[1];

    const periodStart = new Date();
    const periodEnd = new Date(
      periodStart.getTime() + (interval === 'annual' ? 365 : 30) * 86_400_000
    );

    await Promise.all([
      admin.from('subscriptions').upsert(
        {
          workspace_id: workspaceId,
          plan_code: plan.code,
          plan_name: plan.name,
          status: 'active',
          billing_interval: interval,
          amount_minor: actualMinor || expectedMinor,
          paystack_customer_code: charge.customerCode ?? null,
          storage_limit_bytes: plan.storage_limit_bytes,
          active_projects_limit: plan.active_projects_limit,
          team_members_limit: plan.team_members_limit,
          custom_branding_enabled: plan.custom_branding_enabled,
          custom_domain_enabled: plan.custom_domain_enabled,
          current_period_start: periodStart.toISOString(),
          current_period_end: periodEnd.toISOString(),
          cancel_at_period_end: false,
          cancelled_at: null,
        },
        { onConflict: 'workspace_id' }
      ),
      admin
        .from('workspaces')
        .update({ storage_quota_bytes: plan.storage_limit_bytes })
        .eq('id', workspaceId),
    ]);

    const { data: ws } = await admin
      .from('workspaces')
      .select('owner_id, studio_name')
      .eq('id', workspaceId)
      .maybeSingle();

    if (ws?.owner_id) {
      await Promise.allSettled([
        logWorkspaceActivity(admin, {
          workspaceId,
          actorUserId: String(ws.owner_id),
          actorName: String(ws.studio_name || 'Workspace Owner'),
          actionType: 'subscription_upgraded',
          eventCategory: 'settings',
          resourceType: 'subscription',
          resourceId: workspaceId,
          summary: `Upgraded workspace plan to ${plan.name} (${interval}) via Paystack`,
        }),
        dispatchNotification(admin, {
          target: 'creator',
          userId: String(ws.owner_id),
          workspaceId,
          type: 'subscription_upgraded',
          category: 'security',
          title: `${plan.name} plan activated`,
          body: `Your CREOVIO workspace is now active on the ${plan.name} (${interval}) plan.`,
          dedupeKey: `sub_verified:${charge.reference}`,
        }),
      ]);
    }

    return { settled: true, kind: 'subscription', workspaceId };
  }

  // kind === 'project_payment'
  if (!projectId) {
    return { settled: false, error: 'Project ID missing on project payment transaction.' };
  }

  const clientUserId =
    typeof meta.client_user_id === 'string' && meta.client_user_id ? meta.client_user_id : null;
  const guestAccessId =
    typeof meta.guest_access_id === 'string' && meta.guest_access_id ? meta.guest_access_id : null;
  const fileId = typeof meta.file_id === 'string' && meta.file_id ? meta.file_id : null;
  const payerEmail = String(txRow?.payer_email || charge.customerEmail || '');

  const { data: existingEnt } = await admin
    .from('payment_entitlements')
    .select('id')
    .eq('provider_reference', charge.reference)
    .maybeSingle();

  if (existingEnt?.id) {
    await admin
      .from('payment_entitlements')
      .update({
        entitlement_status: 'verified',
        provider: 'paystack',
        amount_kobo: actualMinor || expectedMinor,
        currency,
        verified_at: verifiedAt,
        revoked_at: null,
        payer_email: payerEmail || null,
      })
      .eq('id', existingEnt.id);
  } else {
    await admin.from('payment_entitlements').insert({
      project_id: projectId,
      workspace_id: workspaceId,
      file_id: fileId,
      client_user_id: clientUserId,
      guest_access_id: guestAccessId,
      payer_email: payerEmail || null,
      entitlement_status: 'verified',
      provider: 'paystack',
      provider_reference: charge.reference,
      amount_kobo: actualMinor || expectedMinor,
      currency,
      verified_at: verifiedAt,
      metadata_json: meta,
    });
  }

  const [{ data: proj }, { data: ws }] = await Promise.all([
    admin.from('projects').select('title').eq('id', projectId).maybeSingle(),
    admin.from('workspaces').select('owner_id, studio_name').eq('id', workspaceId).maybeSingle(),
  ]);

  if (ws?.owner_id) {
    await Promise.allSettled([
      logWorkspaceActivity(admin, {
        workspaceId,
        projectId,
        actorUserId: clientUserId ?? String(ws.owner_id),
        actorName: payerEmail || 'Client Payer',
        actionType: 'project_payment_verified',
        eventCategory: 'security',
        resourceType: 'payment_entitlement',
        resourceId: projectId,
        isClientVisible: true,
        summary: `Verified Paystack payment (${currency} ${(actualMinor / 100).toLocaleString('en-NG')}) for "${proj?.title || 'Project'}"`,
      }),
      dispatchNotification(admin, {
        target: 'creator',
        userId: String(ws.owner_id),
        workspaceId,
        projectId,
        type: 'project_payment_verified',
        category: 'security',
        title: `Client payment verified for ${proj?.title || 'Project'}`,
        body: `${payerEmail || 'Client'} completed payment (${currency} ${(actualMinor / 100).toLocaleString('en-NG')}). Original downloads unlocked.`,
        dedupeKey: `proj_pay_creator:${charge.reference}`,
      }),
    ]);
  }

  return { settled: true, kind: 'project_payment', workspaceId, projectId };
}

export async function checkWorkspaceProjectQuota(
  client: SupabaseClient,
  workspaceId: string
): Promise<{
  allowed: boolean;
  activeCount: number;
  limit: number;
  planName: string;
}> {
  const [{ data: sub }, { count }] = await Promise.all([
    client
      .from('subscriptions')
      .select('plan_code, plan_name, active_projects_limit')
      .eq('workspace_id', workspaceId)
      .maybeSingle(),
    client
      .from('projects')
      .select('id', { count: 'exact', head: true })
      .eq('workspace_id', workspaceId)
      .neq('status', 'archived'),
  ]);

  const rawLimit =
    typeof sub?.active_projects_limit === 'number' ? sub.active_projects_limit : 5;
  const planCode = String(sub?.plan_code || 'starter').toLowerCase();
  const limit = planCode === 'starter' && rawLimit === 3 ? 5 : rawLimit;
  const activeCount = count ?? 0;
  const planName = String(sub?.plan_name || 'Starter');

  return {
    allowed: limit < 0 || activeCount < limit,
    activeCount,
    limit,
    planName,
  };
}

export async function checkWorkspaceTeamQuota(
  client: SupabaseClient,
  workspaceId: string
): Promise<{
  allowed: boolean;
  usedSeats: number;
  limit: number;
  planName: string;
}> {
  const [{ data: sub }, { data: members }] = await Promise.all([
    client
      .from('subscriptions')
      .select('plan_name, team_members_limit')
      .eq('workspace_id', workspaceId)
      .maybeSingle(),
    client
      .from('workspace_members')
      .select('id, status')
      .eq('workspace_id', workspaceId)
      .in('status', ['active', 'pending']),
  ]);

  const limit =
    typeof sub?.team_members_limit === 'number' && sub.team_members_limit >= 1
      ? sub.team_members_limit
      : 1;
  // Ensure owner counts as at least 1 seat even if not duplicated in workspace_members
  const usedSeats = Math.max(1, (members ?? []).length);
  const planName = String(sub?.plan_name || 'Starter');

  return {
    allowed: usedSeats < limit,
    usedSeats,
    limit,
    planName,
  };
}
