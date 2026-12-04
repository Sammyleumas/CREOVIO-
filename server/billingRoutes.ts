import { createHash } from 'crypto';
import { Router, type NextFunction, type Request, type Response } from 'express';
import type { SupabaseClient } from '@supabase/supabase-js';
import {
  applyVerifiedPaystackPayment,
  generatePaystackReference,
  getPaystackPublicKey,
  initializePaystackTransaction,
  isPaystackServerConfigured,
  loadPlanCatalog,
  verifyPaystackTransaction,
  verifyPaystackWebhookSignature,
  type BillingInterval,
} from './billingService.ts';
import { loadOrInitializeProjectDownloadSettings } from './deliveryService.ts';
import { reconcileWorkspaceStorageUsage } from './storageRoutes.ts';
import {
  logWorkspaceActivity,
  normalizeAppOrigin,
  resolveActorDisplayName,
  resolveProjectTeamAccess,
  resolveWorkspaceMemberContext,
} from './teamAuth.ts';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const TOKEN_HEX_RE = /^[0-9a-f]{32,128}$/i;
const PAYSTACK_REF_RE = /^[a-zA-Z0-9._-]{6,120}$/;

export interface BillingAuthRequest extends Request {
  rawBody?: Buffer;
  authToken?: string;
  authUser?: {
    id: string;
    email: string;
  };
}

interface BillingRouterDeps {
  getSupabaseForRequest: (req: BillingAuthRequest) => SupabaseClient | null;
  getSupabaseAdmin: () => SupabaseClient | null;
  requireSupabaseUser: (
    req: BillingAuthRequest,
    res: Response,
    next: NextFunction
  ) => Promise<void>;
}

function hashTokenSha256(rawToken: string): string {
  return createHash('sha256').update(rawToken.trim()).digest('hex');
}

export function createBillingRouter({
  getSupabaseForRequest,
  getSupabaseAdmin,
  requireSupabaseUser,
}: BillingRouterDeps) {
  const router = Router();

  function privilegedOrUser(req: BillingAuthRequest): SupabaseClient | null {
    return getSupabaseAdmin() ?? getSupabaseForRequest(req);
  }

  // ---------------------------------------------------------------------------
  // GET /api/billing/overview — Workspace subscription, plans, live quotas & tx
  // ---------------------------------------------------------------------------
  router.get(
    '/billing/overview',
    requireSupabaseUser,
    async (req: BillingAuthRequest, res: Response) => {
      const client = getSupabaseForRequest(req);
      if (!client || !req.authUser) {
        res.status(503).json({ error: 'Supabase client unavailable.' });
        return;
      }

      const memberCtx = await resolveWorkspaceMemberContext(client, req.authUser.id);
      if (!memberCtx) {
        res.status(404).json({ error: 'Workspace not found.' });
        return;
      }

      const workspaceId = memberCtx.workspaceId;
      const [plans, { data: sub }, { count: activeProjectsCount }, { data: members }, storageUsage, { data: transactions }] =
        await Promise.all([
          loadPlanCatalog(client),
          client.from('subscriptions').select('*').eq('workspace_id', workspaceId).maybeSingle(),
          client
            .from('projects')
            .select('id', { count: 'exact', head: true })
            .eq('workspace_id', workspaceId)
            .neq('status', 'archived'),
          client
            .from('workspace_members')
            .select('id, status')
            .eq('workspace_id', workspaceId)
            .in('status', ['active', 'pending']),
          reconcileWorkspaceStorageUsage(client, workspaceId),
          client
            .from('payment_transactions')
            .select('*')
            .eq('workspace_id', workspaceId)
            .order('created_at', { ascending: false })
            .limit(30),
        ]);

      const starter = plans[0];
      const baseSubscription = sub ?? {
        workspace_id: workspaceId,
        plan_code: starter.code,
        plan_name: starter.name,
        status: 'active',
        billing_interval: 'monthly',
        amount_minor: 0,
        storage_limit_bytes: starter.storage_limit_bytes,
        active_projects_limit: starter.active_projects_limit,
        team_members_limit: starter.team_members_limit,
        custom_branding_enabled: starter.custom_branding_enabled,
        custom_domain_enabled: starter.custom_domain_enabled,
        cancel_at_period_end: false,
      };
      const normalizedSubscription =
        baseSubscription.plan_code === 'starter' &&
        Number(baseSubscription.active_projects_limit) === 3
          ? { ...baseSubscription, active_projects_limit: starter.active_projects_limit }
          : baseSubscription;

      res.json({
        paystackConfigured: isPaystackServerConfigured(),
        paystackPublicKey: getPaystackPublicKey() || null,
        canManageBilling: memberCtx.canManageWorkspaceSettings,
        subscription: normalizedSubscription,
        plans,
        usage: {
          activeProjectsCount: activeProjectsCount ?? 0,
          activeProjectsLimit: Number(normalizedSubscription.active_projects_limit ?? starter.active_projects_limit),
          teamSeatsUsed: Math.max(1, (members ?? []).length),
          teamMembersLimit: Number(normalizedSubscription.team_members_limit ?? starter.team_members_limit),
          storageUsedBytes: storageUsage.total_bytes,
          storageLimitBytes: Number(
            normalizedSubscription.storage_limit_bytes ??
              memberCtx.workspace.storage_quota_bytes ??
              starter.storage_limit_bytes
          ),
        },
        transactions: transactions ?? [],
      });
    }
  );

  // ---------------------------------------------------------------------------
  // POST /api/billing/subscription/initialize — Upgrade / Switch Plan
  // ---------------------------------------------------------------------------
  router.post(
    '/billing/subscription/initialize',
    requireSupabaseUser,
    async (req: BillingAuthRequest, res: Response) => {
      const client = privilegedOrUser(req);
      if (!client || !req.authUser) {
        res.status(503).json({ error: 'Supabase client unavailable.' });
        return;
      }

      const memberCtx = await resolveWorkspaceMemberContext(client, req.authUser.id);
      if (!memberCtx || !memberCtx.canManageWorkspaceSettings) {
        res.status(403).json({ error: 'Only workspace owners and admins can manage billing plans.' });
        return;
      }

      const { planCode, billingInterval } = req.body ?? {};
      const cleanCode = String(planCode || '').toLowerCase();
      const interval: BillingInterval = billingInterval === 'annual' ? 'annual' : 'monthly';
      const plans = await loadPlanCatalog(client);
      const selectedPlan = plans.find((p) => p.code === cleanCode);

      if (!selectedPlan) {
        res.status(400).json({ error: 'Please select a valid subscription plan.' });
        return;
      }

      const amountMinor =
        interval === 'annual'
          ? selectedPlan.annual_amount_minor
          : selectedPlan.monthly_amount_minor;

      // Downgrade to free Starter plan cleanly
      if (amountMinor === 0) {
        const [{ count: activeProjects }, { data: members }, usage] = await Promise.all([
          client
            .from('projects')
            .select('id', { count: 'exact', head: true })
            .eq('workspace_id', memberCtx.workspaceId)
            .neq('status', 'archived'),
          client
            .from('workspace_members')
            .select('id')
            .eq('workspace_id', memberCtx.workspaceId)
            .in('status', ['active', 'pending']),
          reconcileWorkspaceStorageUsage(client, memberCtx.workspaceId),
        ]);

        if (
          selectedPlan.active_projects_limit > 0 &&
          (activeProjects ?? 0) > selectedPlan.active_projects_limit
        ) {
          res.status(409).json({
            error: `Archive projects first: Starter supports up to ${selectedPlan.active_projects_limit} active projects (you have ${activeProjects}).`,
          });
          return;
        }
        if (Math.max(1, (members ?? []).length) > selectedPlan.team_members_limit) {
          res.status(409).json({
            error: `Starter allows ${selectedPlan.team_members_limit} workspace seat. Remove extra members before downgrading.`,
          });
          return;
        }
        if (usage.total_bytes > selectedPlan.storage_limit_bytes) {
          res.status(409).json({
            error: 'Current vault storage exceeds Starter 5 GB allowance. Free up space before downgrading.',
          });
          return;
        }

        await Promise.all([
          client.from('subscriptions').upsert(
            {
              workspace_id: memberCtx.workspaceId,
              plan_code: selectedPlan.code,
              plan_name: selectedPlan.name,
              status: 'active',
              billing_interval: interval,
              amount_minor: 0,
              storage_limit_bytes: selectedPlan.storage_limit_bytes,
              active_projects_limit: selectedPlan.active_projects_limit,
              team_members_limit: selectedPlan.team_members_limit,
              custom_branding_enabled: selectedPlan.custom_branding_enabled,
              custom_domain_enabled: selectedPlan.custom_domain_enabled,
              cancel_at_period_end: false,
              cancelled_at: null,
            },
            { onConflict: 'workspace_id' }
          ),
          client
            .from('workspaces')
            .update({ storage_quota_bytes: selectedPlan.storage_limit_bytes })
            .eq('id', memberCtx.workspaceId),
        ]);

        res.json({ immediate: true, planCode: selectedPlan.code });
        return;
      }

      const payerEmail = req.authUser.email;
      if (!EMAIL_RE.test(payerEmail)) {
        res.status(400).json({ error: 'Valid account email is required for Paystack checkout.' });
        return;
      }

      const reference = generatePaystackReference('sub');
      const origin = normalizeAppOrigin(req.headers.origin);
      const callbackUrl = `${origin}/workspace?billing_ref=${encodeURIComponent(reference)}`;

      const init = await initializePaystackTransaction({
        email: payerEmail,
        amountMinor,
        currency: 'NGN',
        reference,
        callbackUrl,
        metadata: {
          transaction_kind: 'subscription',
          workspace_id: memberCtx.workspaceId,
          plan_code: selectedPlan.code,
          billing_interval: interval,
          expected_amount_minor: amountMinor,
          initiated_by_user_id: req.authUser.id,
        },
      });

      if (!init.ok || !init.authorizationUrl) {
        res.status(init.statusCode).json({ error: init.error });
        return;
      }

      await client.from('payment_transactions').insert({
        workspace_id: memberCtx.workspaceId,
        project_id: null,
        payer_email: payerEmail,
        transaction_kind: 'subscription',
        paystack_reference: reference,
        amount_minor: amountMinor,
        currency: 'NGN',
        status: 'pending',
        gateway_payload: {
          plan_code: selectedPlan.code,
          billing_interval: interval,
        },
      });

      res.json({
        immediate: false,
        authorizationUrl: init.authorizationUrl,
        accessCode: init.accessCode,
        reference,
        amountMinor,
        currency: 'NGN',
      });
    }
  );

  // ---------------------------------------------------------------------------
  // POST /api/billing/subscription/verify — Verify Paystack Reference Server-Side
  // ---------------------------------------------------------------------------
  router.post(
    '/billing/subscription/verify',
    requireSupabaseUser,
    async (req: BillingAuthRequest, res: Response) => {
      const client = privilegedOrUser(req);
      if (!client || !req.authUser) {
        res.status(503).json({ error: 'Supabase client unavailable.' });
        return;
      }

      const memberCtx = await resolveWorkspaceMemberContext(client, req.authUser.id);
      if (!memberCtx || !memberCtx.canManageWorkspaceSettings) {
        res.status(403).json({ error: 'Permission denied.' });
        return;
      }

      const reference = String(req.body?.reference || '').trim();
      if (!PAYSTACK_REF_RE.test(reference)) {
        res.status(400).json({ error: 'Invalid Paystack transaction reference.' });
        return;
      }

      const { data: tx } = await client
        .from('payment_transactions')
        .select('workspace_id, transaction_kind')
        .eq('paystack_reference', reference)
        .maybeSingle();

      if (!tx || String(tx.workspace_id) !== memberCtx.workspaceId || tx.transaction_kind !== 'subscription') {
        res.status(404).json({ error: 'Subscription transaction not found for this workspace.' });
        return;
      }

      const verification = await verifyPaystackTransaction(reference);
      if (!verification.ok) {
        res.status(verification.statusCode === 200 ? 402 : verification.statusCode).json({
          error: verification.error || 'Subscription payment has not cleared yet.',
        });
        return;
      }

      const settled = await applyVerifiedPaystackPayment(client, verification);
      if (!settled.settled) {
        res.status(400).json({ error: settled.error || 'Could not settle subscription payment.' });
        return;
      }

      const { data: updatedSub } = await client
        .from('subscriptions')
        .select('*')
        .eq('workspace_id', memberCtx.workspaceId)
        .maybeSingle();

      res.json({ verified: true, subscription: updatedSub });
    }
  );

  // ---------------------------------------------------------------------------
  // POST /api/billing/subscription/cancel — Mark Subscription Cancel at Period End
  // ---------------------------------------------------------------------------
  router.post(
    '/billing/subscription/cancel',
    requireSupabaseUser,
    async (req: BillingAuthRequest, res: Response) => {
      const client = privilegedOrUser(req);
      if (!client || !req.authUser) {
        res.status(503).json({ error: 'Supabase client unavailable.' });
        return;
      }

      const memberCtx = await resolveWorkspaceMemberContext(client, req.authUser.id);
      if (!memberCtx || !memberCtx.canManageWorkspaceSettings) {
        res.status(403).json({ error: 'Only workspace owners and admins can manage subscriptions.' });
        return;
      }

      const { data: updated, error } = await client
        .from('subscriptions')
        .update({
          cancel_at_period_end: true,
          cancelled_at: new Date().toISOString(),
        })
        .eq('workspace_id', memberCtx.workspaceId)
        .select('*')
        .maybeSingle();

      if (error) {
        res.status(500).json({ error: error.message });
        return;
      }

      const actorName = await resolveActorDisplayName(client, req.authUser.id, req.authUser.email);
      await logWorkspaceActivity(client, {
        workspaceId: memberCtx.workspaceId,
        actorUserId: req.authUser.id,
        actorName,
        actionType: 'subscription_cancellation_scheduled',
        eventCategory: 'settings',
        resourceType: 'subscription',
        resourceId: memberCtx.workspaceId,
        summary: 'Scheduled subscription cancellation at the end of the current billing period',
      });

      res.json({ subscription: updated });
    }
  );

  // ---------------------------------------------------------------------------
  // Helper: Resolve client OR guest context for project checkout
  // ---------------------------------------------------------------------------
  async function resolvePayerContext(req: BillingAuthRequest, projectId: string): Promise<{
    admin: SupabaseClient;
    workspaceId: string;
    payerEmail: string;
    clientUserId: string | null;
    guestAccessId: string | null;
    guestToken: string | null;
  } | null> {
    const admin = getSupabaseAdmin();
    if (!admin) return null;

    // 1. Authenticated client via Bearer token
    const authHeader = req.headers.authorization;
    if (authHeader && authHeader.startsWith('Bearer ')) {
      const token = authHeader.slice('Bearer '.length).trim();
      const { data } = await admin.auth.getUser(token);
      if (data.user) {
        const { data: grant } = await admin
          .from('project_client_access')
          .select('workspace_id')
          .eq('project_id', projectId)
          .eq('client_user_id', data.user.id)
          .eq('access_status', 'active')
          .maybeSingle();
        if (grant) {
          return {
            admin,
            workspaceId: String(grant.workspace_id),
            payerEmail: String(req.body?.email || data.user.email || '').trim().toLowerCase(),
            clientUserId: data.user.id,
            guestAccessId: null,
            guestToken: null,
          };
        }
      }
    }

    // 2. Tokenized guest access link
    const rawGuestToken = String(req.headers['x-guest-token'] || req.body?.guestToken || '').trim();
    if (TOKEN_HEX_RE.test(rawGuestToken)) {
      const tokenHash = hashTokenSha256(rawGuestToken);
      const { data: guest } = await admin
        .from('project_guest_access')
        .select('id, project_id, workspace_id, guest_email, revoked_at, expires_at')
        .eq('token_hash', tokenHash)
        .eq('project_id', projectId)
        .maybeSingle();

      if (
        guest &&
        !guest.revoked_at &&
        (!guest.expires_at || new Date(guest.expires_at).getTime() > Date.now())
      ) {
        const providedEmail = String(req.body?.email || guest.guest_email || '').trim().toLowerCase();
        return {
          admin,
          workspaceId: String(guest.workspace_id),
          payerEmail: providedEmail,
          clientUserId: null,
          guestAccessId: String(guest.id),
          guestToken: rawGuestToken,
        };
      }
    }

    return null;
  }

  // ---------------------------------------------------------------------------
  // POST /api/billing/projects/:projectId/checkout/initialize
  // ---------------------------------------------------------------------------
  router.post(
    '/billing/projects/:projectId/checkout/initialize',
    async (req: BillingAuthRequest, res: Response) => {
      const projectId = String(req.params.projectId || '').trim();
      if (!UUID_RE.test(projectId)) {
        res.status(400).json({ error: 'Invalid project ID.' });
        return;
      }

      const payer = await resolvePayerContext(req, projectId);
      if (!payer) {
        res.status(403).json({ error: 'Unauthorized or expired client/guest session.' });
        return;
      }

      if (!EMAIL_RE.test(payer.payerEmail)) {
        res.status(400).json({ error: 'Please enter a valid email address for your payment receipt.' });
        return;
      }

      const settings = await loadOrInitializeProjectDownloadSettings(
        payer.admin,
        projectId,
        payer.workspaceId
      );

      if (!settings.payment_required) {
        res.status(400).json({ error: 'This project does not require a payment gate.' });
        return;
      }

      const amountKobo = Number(settings.payment_amount_kobo ?? 0);
      if (amountKobo < 100) {
        res.status(400).json({
          error:
            'The studio has not configured a payable price on this project yet. Contact the creator.',
        });
        return;
      }

      const currency = (settings.payment_currency || 'NGN').toUpperCase();
      const reference = generatePaystackReference('proj');
      const origin = normalizeAppOrigin(req.headers.origin);
      const callbackUrl = payer.guestToken
        ? `${origin}/guest/${encodeURIComponent(payer.guestToken)}?payment_ref=${encodeURIComponent(reference)}`
        : `${origin}/client/projects/${encodeURIComponent(projectId)}?payment_ref=${encodeURIComponent(reference)}`;

      const init = await initializePaystackTransaction({
        email: payer.payerEmail,
        amountMinor: amountKobo,
        currency,
        reference,
        callbackUrl,
        metadata: {
          transaction_kind: 'project_payment',
          workspace_id: payer.workspaceId,
          project_id: projectId,
          client_user_id: payer.clientUserId,
          guest_access_id: payer.guestAccessId,
          expected_amount_minor: amountKobo,
          payer_email: payer.payerEmail,
        },
      });

      if (!init.ok || !init.authorizationUrl) {
        res.status(init.statusCode).json({ error: init.error });
        return;
      }

      await Promise.all([
        payer.admin.from('payment_transactions').insert({
          workspace_id: payer.workspaceId,
          project_id: projectId,
          payer_email: payer.payerEmail,
          transaction_kind: 'project_payment',
          paystack_reference: reference,
          amount_minor: amountKobo,
          currency,
          status: 'pending',
          gateway_payload: {
            client_user_id: payer.clientUserId,
            guest_access_id: payer.guestAccessId,
          },
        }),
        payer.admin.from('payment_entitlements').insert({
          project_id: projectId,
          workspace_id: payer.workspaceId,
          file_id: null,
          client_user_id: payer.clientUserId,
          guest_access_id: payer.guestAccessId,
          payer_email: payer.payerEmail,
          entitlement_status: 'pending',
          provider: 'paystack',
          provider_reference: reference,
          amount_kobo: amountKobo,
          currency,
        }),
      ]);

      res.json({
        authorizationUrl: init.authorizationUrl,
        accessCode: init.accessCode,
        reference,
        amountKobo,
        currency,
      });
    }
  );

  // ---------------------------------------------------------------------------
  // POST /api/billing/projects/:projectId/checkout/verify
  // ---------------------------------------------------------------------------
  router.post(
    '/billing/projects/:projectId/checkout/verify',
    async (req: BillingAuthRequest, res: Response) => {
      const projectId = String(req.params.projectId || '').trim();
      const reference = String(req.body?.reference || '').trim();
      if (!UUID_RE.test(projectId) || !PAYSTACK_REF_RE.test(reference)) {
        res.status(400).json({ error: 'Invalid project ID or payment reference.' });
        return;
      }

      const payer = await resolvePayerContext(req, projectId);
      if (!payer) {
        res.status(403).json({ error: 'Unauthorized client or guest session.' });
        return;
      }

      const { data: tx } = await payer.admin
        .from('payment_transactions')
        .select('project_id, transaction_kind')
        .eq('paystack_reference', reference)
        .maybeSingle();

      if (!tx || String(tx.project_id) !== projectId || tx.transaction_kind !== 'project_payment') {
        res.status(404).json({ error: 'Payment transaction not found for this project.' });
        return;
      }

      const verification = await verifyPaystackTransaction(reference);
      if (!verification.ok) {
        res.status(verification.statusCode === 200 ? 402 : verification.statusCode).json({
          error: verification.error || 'Payment has not completed yet.',
        });
        return;
      }

      const settled = await applyVerifiedPaystackPayment(payer.admin, verification);
      if (!settled.settled) {
        res.status(400).json({ error: settled.error || 'Failed to settle project payment.' });
        return;
      }

      res.json({
        verified: true,
        entitlementStatus: 'verified',
        reference,
      });
    }
  );

  // ---------------------------------------------------------------------------
  // POST /api/billing/projects/:projectId/entitlements — Creator Waive / Revoke
  // ---------------------------------------------------------------------------
  router.post(
    '/billing/projects/:projectId/entitlements',
    requireSupabaseUser,
    async (req: BillingAuthRequest, res: Response) => {
      const client = getSupabaseForRequest(req);
      if (!client || !req.authUser) {
        res.status(503).json({ error: 'Supabase client unavailable.' });
        return;
      }

      const projectId = String(req.params.projectId || '').trim();
      if (!UUID_RE.test(projectId)) {
        res.status(400).json({ error: 'Invalid project ID.' });
        return;
      }

      const access = await resolveProjectTeamAccess(client, projectId, req.authUser.id);
      if (!access || !access.canManageDelivery) {
        res.status(403).json({ error: 'Insufficient permissions to manage payment entitlements.' });
        return;
      }

      const { action, entitlementId, clientUserId, note } = req.body ?? {};
      const actorName = await resolveActorDisplayName(client, req.authUser.id, req.authUser.email);

      if (action === 'revoke') {
        if (typeof entitlementId !== 'string' || !UUID_RE.test(entitlementId)) {
          res.status(400).json({ error: 'Valid entitlement ID is required.' });
          return;
        }
        const { data: revoked, error } = await client
          .from('payment_entitlements')
          .update({
            entitlement_status: 'revoked',
            revoked_at: new Date().toISOString(),
          })
          .eq('id', entitlementId)
          .eq('project_id', projectId)
          .select('*')
          .maybeSingle();

        if (error || !revoked) {
          res.status(404).json({ error: error?.message || 'Entitlement record not found.' });
          return;
        }

        await logWorkspaceActivity(client, {
          workspaceId: access.workspaceId,
          projectId,
          actorUserId: req.authUser.id,
          actorName,
          actionType: 'payment_entitlement_revoked',
          eventCategory: 'security',
          resourceType: 'payment_entitlement',
          resourceId: entitlementId,
          summary: 'Revoked payment download entitlement on project deliverables',
        });

        res.json({ entitlement: revoked });
        return;
      }

      if (action === 'waive') {
        const cleanClientId =
          typeof clientUserId === 'string' && UUID_RE.test(clientUserId) ? clientUserId : null;

        const { data: created, error } = await client
          .from('payment_entitlements')
          .insert({
            project_id: projectId,
            workspace_id: access.workspaceId,
            file_id: null,
            client_user_id: cleanClientId,
            entitlement_status: 'verified',
            provider: 'manual_waiver',
            provider_reference: `waiver_${Date.now()}`,
            verified_at: new Date().toISOString(),
            metadata_json: {
              waived_by_user_id: req.authUser.id,
              note: typeof note === 'string' ? note.trim().slice(0, 300) : 'Manual creator waiver',
            },
          })
          .select('*')
          .single();

        if (error || !created) {
          res.status(500).json({ error: error?.message || 'Could not grant manual waiver.' });
          return;
        }

        await logWorkspaceActivity(client, {
          workspaceId: access.workspaceId,
          projectId,
          actorUserId: req.authUser.id,
          actorName,
          actionType: 'payment_entitlement_waived',
          eventCategory: 'security',
          resourceType: 'payment_entitlement',
          resourceId: created.id,
          isClientVisible: true,
          summary: cleanClientId
            ? 'Granted manual payment waiver for client deliverable downloads'
            : 'Granted project-wide manual payment waiver for deliverable downloads',
        });

        res.status(201).json({ entitlement: created });
        return;
      }

      res.status(400).json({ error: 'Action must be "waive" or "revoke".' });
    }
  );

  // ---------------------------------------------------------------------------
  // POST /api/webhooks/paystack — HMAC-SHA512 Verified Paystack Webhook Handler
  // ---------------------------------------------------------------------------
  router.post('/webhooks/paystack', async (req: BillingAuthRequest, res: Response) => {
    const admin = getSupabaseAdmin();
    if (!admin) {
      res.status(503).json({ error: 'Server service role unavailable.' });
      return;
    }

    const signatureHeader = String(req.headers['x-paystack-signature'] || '');
    const rawBody =
      req.rawBody ??
      Buffer.from(typeof req.body === 'string' ? req.body : JSON.stringify(req.body ?? {}), 'utf8');

    const signatureValid = verifyPaystackWebhookSignature(rawBody, signatureHeader);
    if (!signatureValid) {
      res.status(401).json({ error: 'Invalid Paystack webhook signature.' });
      return;
    }

    const payload = (req.body ?? {}) as {
      event?: string;
      data?: Record<string, unknown>;
    };
    const eventType = String(payload.event || 'unknown');
    const data = payload.data ?? {};
    const reference = typeof data.reference === 'string' ? data.reference : null;
    const eventKey = `${eventType}:${reference || createHash('sha256').update(rawBody).digest('hex').slice(0, 24)}`;

    // Idempotent webhook log check
    const { data: existingEvent } = await admin
      .from('payment_webhook_events')
      .select('id, processed_at')
      .eq('event_key', eventKey)
      .maybeSingle();

    if (existingEvent?.processed_at) {
      res.status(200).json({ received: true, duplicate: true });
      return;
    }

    await admin.from('payment_webhook_events').upsert(
      {
        event_key: eventKey,
        event_type: eventType,
        paystack_reference: reference,
        signature_valid: true,
        payload: payload as Record<string, unknown>,
      },
      { onConflict: 'event_key' }
    );

    if (eventType === 'charge.success' && reference) {
      const verification = await verifyPaystackTransaction(reference);
      if (verification.ok) {
        await applyVerifiedPaystackPayment(admin, verification);
      }
    }

    await admin
      .from('payment_webhook_events')
      .update({ processed_at: new Date().toISOString() })
      .eq('event_key', eventKey);

    res.status(200).json({ received: true });
  });

  return router;
}
