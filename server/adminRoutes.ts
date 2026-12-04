import { randomBytes } from 'crypto';
import dns from 'dns/promises';
import { Router, type NextFunction, type Request, type Response } from 'express';
import type { SupabaseClient } from '@supabase/supabase-js';
import {
  DEFAULT_PLAN_CATALOG,
  isPaystackServerConfigured,
  loadPlanCatalog,
  loadPlatformPolicies,
  type PlanDefinition,
} from './billingService.ts';
import { isSupabaseAdminConfigured, isSupabaseStorageConfigured } from './supabaseStorage.ts';
import { logWorkspaceActivity, resolveActorDisplayName, resolveWorkspaceMemberContext } from './teamAuth.ts';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const HOSTNAME_RE =
  /^(?=.{4,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/i;

export interface AdminAuthRequest extends Request {
  authToken?: string;
  authUser?: {
    id: string;
    email: string;
  };
}

interface AdminRouterDeps {
  getSupabaseForRequest: (req: AdminAuthRequest) => SupabaseClient | null;
  getSupabaseAdmin: () => SupabaseClient | null;
  requireSupabaseUser: (
    req: AdminAuthRequest,
    res: Response,
    next: NextFunction
  ) => Promise<void>;
}

function normalizeHostname(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const cleaned = raw
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, '')
    .replace(/\/.*$/, '')
    .replace(/:\d+$/, '');
  if (!cleaned || cleaned === 'localhost' || /^\d+\.\d+\.\d+\.\d+$/.test(cleaned)) {
    return null;
  }
  return HOSTNAME_RE.test(cleaned) ? cleaned : null;
}

export function createAdminRouter({
  getSupabaseForRequest,
  getSupabaseAdmin,
  requireSupabaseUser,
}: AdminRouterDeps) {
  const router = Router();

  async function requireSuperAdminContext(
    req: AdminAuthRequest,
    res: Response
  ): Promise<{ admin: SupabaseClient; actorId: string; actorEmail: string } | null> {
    if (!req.authUser) {
      res.status(401).json({ error: 'Authentication required.' });
      return null;
    }

    const admin = getSupabaseAdmin() ?? getSupabaseForRequest(req);
    if (!admin) {
      res.status(503).json({ error: 'Supabase service client unavailable.' });
      return null;
    }

    const { data: profile } = await admin
      .from('profiles')
      .select('id, email, role')
      .eq('id', req.authUser.id)
      .maybeSingle();

    if (!profile || profile.role !== 'super_admin') {
      res.status(403).json({ error: 'Super Admin privileges are required for this endpoint.' });
      return null;
    }

    return {
      admin,
      actorId: String(profile.id),
      actorEmail: String(profile.email || req.authUser.email),
    };
  }

  async function writePlatformAuditLog(
    admin: SupabaseClient,
    params: {
      actorUserId: string;
      actorEmail: string;
      actionType: string;
      targetWorkspaceId?: string | null;
      summary: string;
      metadata?: Record<string, unknown>;
    }
  ) {
    try {
      await admin.from('platform_audit_logs').insert({
        actor_user_id: params.actorUserId,
        actor_email: params.actorEmail,
        action_type: params.actionType,
        target_workspace_id: params.targetWorkspaceId ?? null,
        summary: params.summary.slice(0, 400),
        metadata: params.metadata ?? {},
      });
    } catch {
      // Non-fatal if migration 0010 has not been applied yet
    }
  }

  // ===========================================================================
  // A. WORKSPACE CUSTOM DOMAIN DNS CONFIGURATION & REAL DNS VERIFICATION
  // ===========================================================================
  router.patch(
    '/workspace/custom-domain',
    requireSupabaseUser,
    async (req: AdminAuthRequest, res: Response) => {
      const client = getSupabaseAdmin() ?? getSupabaseForRequest(req);
      if (!client || !req.authUser) {
        res.status(503).json({ error: 'Supabase client unavailable.' });
        return;
      }

      const memberCtx = await resolveWorkspaceMemberContext(client, req.authUser.id);
      if (!memberCtx || !memberCtx.canManageWorkspaceSettings) {
        res.status(403).json({ error: 'Only workspace owners and admins can configure custom domains.' });
        return;
      }

      const policies = await loadPlatformPolicies(client);
      if (!policies.allow_custom_domains) {
        res.status(403).json({ error: 'Custom domains are currently disabled by platform policy.' });
        return;
      }

      const { data: sub } = await client
        .from('subscriptions')
        .select('custom_domain_enabled, plan_name')
        .eq('workspace_id', memberCtx.workspaceId)
        .maybeSingle();

      if (!sub?.custom_domain_enabled) {
        res.status(403).json({
          error: 'Custom presentation domains require the Agency plan. Upgrade in Plan & Billing to connect your domain.',
        });
        return;
      }

      const rawDomain = req.body?.customDomain;
      if (rawDomain === null || rawDomain === '') {
        const { data: cleared, error } = await client
          .from('workspaces')
          .update({
            custom_domain: null,
            custom_domain_status: 'none',
            custom_domain_verification_token: null,
            custom_domain_verified_at: null,
          })
          .eq('id', memberCtx.workspaceId)
          .select('*')
          .single();

        if (error) {
          res.status(500).json({ error: error.message });
          return;
        }
        res.json({ workspace: cleared });
        return;
      }

      const domain = normalizeHostname(rawDomain);
      if (!domain) {
        res.status(400).json({
          error: 'Enter a valid domain or subdomain (for example: showcase.yourstudio.com) without https:// or paths.',
        });
        return;
      }

      const verificationToken = `creovio-verify=${randomBytes(12).toString('hex')}`;
      const { data: updated, error } = await client
        .from('workspaces')
        .update({
          custom_domain: domain,
          custom_domain_status: 'pending',
          custom_domain_verification_token: verificationToken,
          custom_domain_verified_at: null,
        })
        .eq('id', memberCtx.workspaceId)
        .select('*')
        .single();

      if (error) {
        if (error.code === '23505') {
          res.status(409).json({ error: 'That custom domain is already claimed by another workspace.' });
          return;
        }
        res.status(500).json({ error: error.message });
        return;
      }

      const actorName = await resolveActorDisplayName(client, req.authUser.id, req.authUser.email);
      await logWorkspaceActivity(client, {
        workspaceId: memberCtx.workspaceId,
        actorUserId: req.authUser.id,
        actorName,
        actionType: 'custom_domain_configured',
        eventCategory: 'settings',
        resourceType: 'workspace',
        resourceId: memberCtx.workspaceId,
        summary: `Configured custom presentation domain "${domain}" (awaiting DNS verification)`,
      });

      res.json({ workspace: updated });
    }
  );

  router.post(
    '/workspace/custom-domain/verify',
    requireSupabaseUser,
    async (req: AdminAuthRequest, res: Response) => {
      const client = getSupabaseAdmin() ?? getSupabaseForRequest(req);
      if (!client || !req.authUser) {
        res.status(503).json({ error: 'Supabase client unavailable.' });
        return;
      }

      const memberCtx = await resolveWorkspaceMemberContext(client, req.authUser.id);
      if (!memberCtx || !memberCtx.canManageWorkspaceSettings) {
        res.status(403).json({ error: 'Only workspace owners and admins can verify custom domains.' });
        return;
      }

      const domain = String(memberCtx.workspace.custom_domain || '').trim();
      const expectedToken = String(memberCtx.workspace.custom_domain_verification_token || '').trim();

      if (!domain || !expectedToken) {
        res.status(400).json({ error: 'Save a custom domain hostname before running DNS verification.' });
        return;
      }

      let txtRecords: string[] = [];
      let cnameRecords: string[] = [];
      let dnsError: string | null = null;

      try {
        const rawTxt = await dns.resolveTxt(domain);
        txtRecords = rawTxt.map((chunks) => chunks.join('')).slice(0, 10);
      } catch (err) {
        dnsError = err instanceof Error ? err.message : 'TXT lookup returned no records.';
      }

      try {
        cnameRecords = (await dns.resolveCname(domain)).slice(0, 5);
      } catch {
        // Root domains or pending propagation often lack CNAME
      }

      const verified = txtRecords.some((val) => val.trim() === expectedToken);
      const nextStatus = verified ? 'verified' : 'failed';
      const verifiedAt = verified ? new Date().toISOString() : null;

      const { data: updatedWs } = await client
        .from('workspaces')
        .update({
          custom_domain_status: nextStatus,
          custom_domain_verified_at: verifiedAt,
        })
        .eq('id', memberCtx.workspaceId)
        .select('*')
        .single();

      res.json({
        verified,
        status: nextStatus,
        domain,
        expectedTxtRecord: expectedToken,
        observedTxtRecords: txtRecords,
        observedCnameRecords: cnameRecords,
        message: verified
          ? `DNS ownership verified for ${domain}.`
          : `Verification TXT record "${expectedToken}" not detected on ${domain} yet.${dnsError ? ` (${dnsError})` : ''}`,
        workspace: updatedWs ?? memberCtx.workspace,
      });
    }
  );

  // ===========================================================================
  // B. SUPER ADMIN PLATFORM CONSOLE (STRICT profile.role === 'super_admin')
  // ===========================================================================
  router.get(
    '/admin/overview',
    requireSupabaseUser,
    async (req: AdminAuthRequest, res: Response) => {
      const ctx = await requireSuperAdminContext(req, res);
      if (!ctx) return;

      const { admin } = ctx;
      const [
        { data: workspaces, error: wsErr },
        { data: profiles },
        { data: subscriptions },
        { data: projects },
        { data: storageRows },
        { data: transactions },
        { data: auditLogs },
        planCatalog,
        platformPolicies,
      ] = await Promise.all([
        admin.from('workspaces').select('*').order('created_at', { ascending: false }).limit(200),
        admin.from('profiles').select('id, email, full_name, role').limit(500),
        admin.from('subscriptions').select('*').limit(500),
        admin.from('projects').select('id, workspace_id, status').limit(2000),
        admin.from('storage_usage').select('workspace_id, total_bytes, file_count').limit(500),
        admin
          .from('payment_transactions')
          .select('*')
          .order('created_at', { ascending: false })
          .limit(50),
        admin
          .from('platform_audit_logs')
          .select('*')
          .order('created_at', { ascending: false })
          .limit(50),
        loadPlanCatalog(admin),
        loadPlatformPolicies(admin),
      ]);

      if (wsErr) {
        res.status(500).json({ error: wsErr.message });
        return;
      }

      const profileMap = new Map<string, Record<string, unknown>>();
      for (const p of profiles ?? []) {
        profileMap.set(String(p.id), p as Record<string, unknown>);
      }

      const subMap = new Map<string, Record<string, unknown>>();
      for (const s of subscriptions ?? []) {
        subMap.set(String(s.workspace_id), s as Record<string, unknown>);
      }

      const storageMap = new Map<string, { totalBytes: number; fileCount: number }>();
      let totalStorageBytes = 0;
      for (const row of storageRows ?? []) {
        const bytes = Number(row.total_bytes ?? 0);
        totalStorageBytes += bytes;
        storageMap.set(String(row.workspace_id), {
          totalBytes: bytes,
          fileCount: Number(row.file_count ?? 0),
        });
      }

      const projCountMap = new Map<string, { total: number; active: number }>();
      for (const p of projects ?? []) {
        const wid = String(p.workspace_id);
        const cur = projCountMap.get(wid) ?? { total: 0, active: 0 };
        cur.total += 1;
        if (p.status !== 'archived') cur.active += 1;
        projCountMap.set(wid, cur);
      }

      const wsRows = (workspaces ?? []).map((w) => {
        const owner = profileMap.get(String(w.owner_id));
        const sub = subMap.get(String(w.id));
        const st = storageMap.get(String(w.id)) ?? { totalBytes: 0, fileCount: 0 };
        const pc = projCountMap.get(String(w.id)) ?? { total: 0, active: 0 };
        return {
          id: String(w.id),
          studio_name: String(w.studio_name || 'Workspace'),
          slug: String(w.slug || ''),
          profession: String(w.profession || 'photographer'),
          owner_id: String(w.owner_id),
          owner_name: String(owner?.full_name || 'Creator'),
          owner_email: String(owner?.email || ''),
          plan_code: String(sub?.plan_code || 'starter'),
          plan_name: String(sub?.plan_name || 'Starter'),
          subscription_status: String(sub?.status || 'active'),
          storage_used_bytes: st.totalBytes,
          storage_limit_bytes: Number(sub?.storage_limit_bytes ?? w.storage_quota_bytes ?? 5368709120),
          active_projects_limit:
            String(sub?.plan_code || 'starter') === 'starter' &&
            Number(sub?.active_projects_limit ?? 5) === 3
              ? 5
              : Number(sub?.active_projects_limit ?? 5),
          team_members_limit: Number(sub?.team_members_limit ?? 1),
          projects_count: pc.total,
          active_projects_count: pc.active,
          custom_domain: (w.custom_domain as string | null) ?? null,
          custom_domain_status: String(w.custom_domain_status || 'none'),
          is_suspended: Boolean(w.is_suspended),
          suspended_reason: (w.suspended_reason as string | null) ?? null,
          created_at: String(w.created_at),
        };
      });

      const verifiedRevenueMinor = (transactions ?? [])
        .filter((tx) => tx.status === 'verified')
        .reduce((sum, tx) => sum + Number(tx.amount_minor ?? 0), 0);

      const paidSubscriptionsCount = (subscriptions ?? []).filter(
        (s) => s.plan_code !== 'starter' && s.status === 'active'
      ).length;

      res.json({
        metrics: {
          totalWorkspaces: wsRows.length,
          totalUsers: (profiles ?? []).length,
          totalProjects: (projects ?? []).length,
          totalStorageBytes,
          verifiedRevenueMinor,
          paidSubscriptionsCount,
        },
        serviceHealth: {
          supabaseAdminConfigured: isSupabaseAdminConfigured(),
          storageConfigured: isSupabaseStorageConfigured(),
          paystackConfigured: isPaystackServerConfigured(),
        },
        workspaces: wsRows,
        transactions: transactions ?? [],
        planCatalog,
        platformPolicies,
        auditLogs: auditLogs ?? [],
      });
    }
  );

  // ---------------------------------------------------------------------------
  // PATCH /api/admin/workspaces/:workspaceId — Quota, Plan, Suspension Overrides
  // ---------------------------------------------------------------------------
  router.patch(
    '/admin/workspaces/:workspaceId',
    requireSupabaseUser,
    async (req: AdminAuthRequest, res: Response) => {
      const ctx = await requireSuperAdminContext(req, res);
      if (!ctx) return;

      const workspaceId = String(req.params.workspaceId || '').trim();
      if (!UUID_RE.test(workspaceId)) {
        res.status(400).json({ error: 'Invalid workspace ID.' });
        return;
      }

      const { admin, actorId, actorEmail } = ctx;
      const { data: ws } = await admin
        .from('workspaces')
        .select('*')
        .eq('id', workspaceId)
        .maybeSingle();

      if (!ws) {
        res.status(404).json({ error: 'Workspace not found.' });
        return;
      }

      const body = req.body ?? {};
      const wsUpdates: Record<string, unknown> = {};
      const subUpdates: Record<string, unknown> = {};
      const changeSummary: string[] = [];

      if (typeof body.isSuspended === 'boolean') {
        wsUpdates.is_suspended = body.isSuspended;
        wsUpdates.suspended_reason =
          body.isSuspended && typeof body.suspendedReason === 'string'
            ? body.suspendedReason.trim().slice(0, 300) || 'Suspended by platform admin'
            : null;
        changeSummary.push(body.isSuspended ? 'suspended workspace' : 'reinstated workspace');
      }

      if (typeof body.planCode === 'string') {
        const catalog = await loadPlanCatalog(admin);
        const match = catalog.find((p) => p.code === body.planCode.toLowerCase());
        if (!match) {
          res.status(400).json({ error: 'Invalid plan code.' });
          return;
        }
        subUpdates.plan_code = match.code;
        subUpdates.plan_name = match.name;
        subUpdates.storage_limit_bytes = match.storage_limit_bytes;
        subUpdates.active_projects_limit = match.active_projects_limit;
        subUpdates.team_members_limit = match.team_members_limit;
        subUpdates.custom_branding_enabled = match.custom_branding_enabled;
        subUpdates.custom_domain_enabled = match.custom_domain_enabled;
        subUpdates.status = 'active';
        wsUpdates.storage_quota_bytes = match.storage_limit_bytes;
        changeSummary.push(`assigned ${match.name} plan`);
      }

      if (typeof body.storageLimitBytes === 'number' && body.storageLimitBytes >= 1024 * 1024) {
        const safeBytes = Math.round(body.storageLimitBytes);
        subUpdates.storage_limit_bytes = safeBytes;
        wsUpdates.storage_quota_bytes = safeBytes;
        changeSummary.push(`set storage limit to ${Math.round(safeBytes / (1024 ** 3))} GB`);
      }

      if (typeof body.activeProjectsLimit === 'number') {
        subUpdates.active_projects_limit = Math.round(body.activeProjectsLimit);
        changeSummary.push(`set active project cap to ${subUpdates.active_projects_limit}`);
      }

      if (typeof body.teamMembersLimit === 'number' && body.teamMembersLimit >= 1) {
        subUpdates.team_members_limit = Math.round(body.teamMembersLimit);
        changeSummary.push(`set team seats to ${subUpdates.team_members_limit}`);
      }

      if (Object.keys(wsUpdates).length > 0) {
        const { error: wsUpdateErr } = await admin
          .from('workspaces')
          .update(wsUpdates)
          .eq('id', workspaceId);
        if (wsUpdateErr) {
          res.status(500).json({ error: wsUpdateErr.message });
          return;
        }
      }

      if (Object.keys(subUpdates).length > 0) {
        const { error: subUpdateErr } = await admin
          .from('subscriptions')
          .upsert({ workspace_id: workspaceId, ...subUpdates }, { onConflict: 'workspace_id' });
        if (subUpdateErr) {
          res.status(500).json({ error: subUpdateErr.message });
          return;
        }
      }

      await writePlatformAuditLog(admin, {
        actorUserId: actorId,
        actorEmail,
        actionType: 'workspace_admin_updated',
        targetWorkspaceId: workspaceId,
        summary: `Updated "${ws.studio_name}": ${changeSummary.join(', ') || 'metadata refresh'}`,
        metadata: { wsUpdates, subUpdates },
      });

      res.json({ updated: true });
    }
  );

  // ---------------------------------------------------------------------------
  // PUT /api/admin/settings — Update Global Plan Catalog or Platform Policies
  // ---------------------------------------------------------------------------
  router.put(
    '/admin/settings',
    requireSupabaseUser,
    async (req: AdminAuthRequest, res: Response) => {
      const ctx = await requireSuperAdminContext(req, res);
      if (!ctx) return;

      const { admin, actorId, actorEmail } = ctx;
      const { key, value } = req.body ?? {};

      if (key !== 'plan_catalog' && key !== 'platform_policies') {
        res.status(400).json({ error: 'Unsupported platform setting key.' });
        return;
      }

      if (!value || typeof value !== 'object') {
        res.status(400).json({ error: 'Setting value payload is required.' });
        return;
      }

      let normalizedValue: Record<string, unknown>;
      if (key === 'plan_catalog') {
        const rawPlans = Array.isArray((value as { plans?: unknown[] }).plans)
          ? ((value as { plans: unknown[] }).plans)
          : DEFAULT_PLAN_CATALOG;
        const cleanPlans: PlanDefinition[] = rawPlans
          .filter((p): p is Record<string, unknown> => Boolean(p && typeof p === 'object'))
          .map((p, idx) => {
            const fallback = DEFAULT_PLAN_CATALOG[idx] ?? DEFAULT_PLAN_CATALOG[0];
            return {
              code: (['starter', 'pro', 'agency'].includes(String(p.code))
                ? String(p.code)
                : fallback.code) as PlanDefinition['code'],
              name: typeof p.name === 'string' && p.name.trim() ? p.name.trim().slice(0, 40) : fallback.name,
              audience:
                typeof p.audience === 'string' && p.audience.trim()
                  ? p.audience.trim().slice(0, 140)
                  : fallback.audience,
              monthly_amount_minor:
                typeof p.monthly_amount_minor === 'number' && p.monthly_amount_minor >= 0
                  ? Math.round(p.monthly_amount_minor)
                  : fallback.monthly_amount_minor,
              annual_monthly_equivalent_minor:
                typeof p.annual_monthly_equivalent_minor === 'number' &&
                p.annual_monthly_equivalent_minor >= 0
                  ? Math.round(p.annual_monthly_equivalent_minor)
                  : fallback.annual_monthly_equivalent_minor,
              annual_amount_minor:
                typeof p.annual_amount_minor === 'number' && p.annual_amount_minor >= 0
                  ? Math.round(p.annual_amount_minor)
                  : fallback.annual_amount_minor,
              storage_limit_bytes:
                typeof p.storage_limit_bytes === 'number' && p.storage_limit_bytes > 0
                  ? Math.round(p.storage_limit_bytes)
                  : fallback.storage_limit_bytes,
              active_projects_limit:
                typeof p.active_projects_limit === 'number'
                  ? Math.round(p.active_projects_limit)
                  : fallback.active_projects_limit,
              team_members_limit:
                typeof p.team_members_limit === 'number' && p.team_members_limit >= 1
                  ? Math.round(p.team_members_limit)
                  : fallback.team_members_limit,
              custom_branding_enabled: Boolean(p.custom_branding_enabled),
              custom_domain_enabled: Boolean(p.custom_domain_enabled),
              features: Array.isArray(p.features)
                ? p.features.filter((f): f is string => typeof f === 'string').slice(0, 10)
                : fallback.features,
            };
          });
        normalizedValue = { currency: 'NGN', plans: cleanPlans };
      } else {
        const obj = value as Record<string, unknown>;
        normalizedValue = {
          allow_new_registrations: obj.allow_new_registrations !== false,
          require_email_verification: obj.require_email_verification !== false,
          maintenance_notice:
            typeof obj.maintenance_notice === 'string'
              ? obj.maintenance_notice.trim().slice(0, 400)
              : '',
          max_upload_file_bytes:
            typeof obj.max_upload_file_bytes === 'number' && obj.max_upload_file_bytes >= 10485760
              ? Math.round(obj.max_upload_file_bytes)
              : 5 * 1024 * 1024 * 1024,
          allow_custom_domains: obj.allow_custom_domains !== false,
        };
      }

      const { error } = await admin.from('platform_settings').upsert(
        {
          key,
          value: normalizedValue,
          updated_by: actorId,
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'key' }
      );

      if (error) {
        res.status(500).json({ error: error.message });
        return;
      }

      await writePlatformAuditLog(admin, {
        actorUserId: actorId,
        actorEmail,
        actionType: 'platform_settings_updated',
        summary: `Updated global platform setting "${key}"`,
        metadata: { key },
      });

      res.json({ key, value: normalizedValue });
    }
  );

  return router;
}
