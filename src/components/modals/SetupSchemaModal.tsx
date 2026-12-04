import { useEffect, useState } from 'react';
import { AlertCircle, Check, CheckCircle2, Copy, Database, KeyRound, RefreshCw, ShieldCheck, X } from 'lucide-react';
import type { ServiceConfigStatus } from '../../types/database';

interface SetupSchemaModalProps {
  isOpen: boolean;
  onClose: () => void;
  configStatus: ServiceConfigStatus;
}

interface SupabaseLiveVerification {
  connected: boolean;
  supabaseUrl: string | null;
  authReachable?: boolean;
  authProviders?: string[];
  databaseSchemaReady?: boolean;
  missingTables?: string[];
  missingColumns?: string[];
  templatesCount?: number;
  storageBucketReady?: boolean;
  storageBucketPrivate?: boolean;
  adminKeyConfigured?: boolean;
  error?: string;
}

const SCHEMA_REPAIR_SQL = `alter table public.notifications
  add column if not exists category text not null default 'project',
  add column if not exists dismissed_at timestamptz,
  add column if not exists metadata jsonb not null default '{}'::jsonb,
  add column if not exists dedupe_key text;

alter table public.client_notifications
  add column if not exists dismissed_at timestamptz;

alter table public.project_download_settings
  add column if not exists payment_amount_kobo bigint not null default 0,
  add column if not exists payment_currency text not null default 'NGN',
  add column if not exists payment_description text;

notify pgrst, 'reload schema';`;

const ENV_SNIPPET = `VITE_SUPABASE_URL="https://YOUR_PROJECT.supabase.co"
VITE_SUPABASE_ANON_KEY="YOUR_SUPABASE_PUBLISHABLE_OR_ANON_KEY"
SUPABASE_SERVICE_ROLE_KEY="YOUR_SUPABASE_SERVICE_ROLE_KEY"

# Phase 3: Supabase Private Storage Bucket
SUPABASE_STORAGE_BUCKET="creovio-files"

# Phase 8: Paystack
VITE_PAYSTACK_PUBLIC_KEY=""
PAYSTACK_SECRET_KEY=""
PAYSTACK_WEBHOOK_SECRET=""`;

const EDGE_DEPLOY_SNIPPET = `supabase functions deploy storage-gateway --no-verify-jwt`;

export function SetupSchemaModal({ isOpen, onClose, configStatus }: SetupSchemaModalProps) {
  const [copiedEnv, setCopiedEnv] = useState(false);
  const [copiedEdge, setCopiedEdge] = useState(false);
  const [copiedRepair, setCopiedRepair] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [verification, setVerification] = useState<SupabaseLiveVerification | null>(null);

  const runLiveVerification = async () => {
    setVerifying(true);
    try {
      const res = await fetch('/api/config/verify-supabase');
      const data = (await res.json()) as SupabaseLiveVerification;
      setVerification(data);
    } catch {
      setVerification({ connected: false, supabaseUrl: configStatus.supabaseUrl ?? null, error: 'Failed to reach server verification endpoint.' });
    } finally {
      setVerifying(false);
    }
  };

  useEffect(() => {
    if (isOpen) {
      void runLiveVerification();
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const handleCopyEnv = async () => {
    try {
      await navigator.clipboard.writeText(ENV_SNIPPET);
      setCopiedEnv(true);
      setTimeout(() => setCopiedEnv(false), 2000);
    } catch {
      // Clipboard blocked
    }
  };

  const handleCopyEdge = async () => {
    try {
      await navigator.clipboard.writeText(EDGE_DEPLOY_SNIPPET);
      setCopiedEdge(true);
      setTimeout(() => setCopiedEdge(false), 2000);
    } catch {
      // Clipboard blocked
    }
  };

  const handleCopyRepair = async () => {
    try {
      await navigator.clipboard.writeText(SCHEMA_REPAIR_SQL);
      setCopiedRepair(true);
      setTimeout(() => setCopiedRepair(false), 2000);
    } catch {
      // Clipboard blocked
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#24262B]/65 backdrop-blur-[2px] p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="setup-guide-title"
    >
      <div className="w-full max-w-2xl rounded-2xl border border-[#E7E5DF] dark:border-white/10 bg-white dark:bg-[#1E2025] text-[#24262B] dark:text-[#F6F3ED] shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between px-6 py-4 border-b border-[#E7E5DF] dark:border-white/10">
          <div className="flex items-center gap-3">
            <Database className="w-5 h-5 text-[#315BDB] dark:text-[#B8CBFF]" />
            <h2 id="setup-guide-title" className="text-[1.3125rem] font-semibold leading-[1.3]">
              Infrastructure &amp; Supabase Connection
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-lg hover:bg-[#F6F3ED] dark:hover:bg-white/10 studio-transition"
            aria-label="Close setup guide"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 space-y-6 max-h-[75vh] overflow-y-auto text-[0.9375rem] leading-[1.6]">
          {/* Live Supabase Diagnostic Card */}
          <div className="rounded-xl border border-[#E7E5DF] dark:border-white/10 bg-[#F6F3ED] dark:bg-[#16181C] p-4 space-y-3">
            <div className="flex items-center justify-between gap-3">
              <div className="text-[1rem] font-semibold leading-[1.35] flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-[#657F70] dark:text-[#CBE0D3]" />
                <span>Live Supabase Project Verification</span>
              </div>
              <button
                type="button"
                onClick={runLiveVerification}
                disabled={verifying}
                className="inline-flex items-center gap-1.5 rounded-[8px] border border-[#E7E5DF] dark:border-white/15 bg-white dark:bg-[#1E2025] px-3 py-1.5 text-[0.875rem] font-semibold leading-[1.2] hover:bg-[#F6F3ED] dark:hover:bg-white/10 disabled:opacity-50"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${verifying ? 'animate-spin' : ''}`} />
                <span>{verifying ? 'Checking...' : 'Re-check'}</span>
              </button>
            </div>

            {verification?.supabaseUrl && (
              <div className="text-[0.8125rem] text-[#5B5F68] dark:text-[#C5C8CE]">
                Project URL:{' '}
                <code className="font-mono text-[#315BDB] dark:text-[#B8CBFF]">
                  {verification.supabaseUrl}
                </code>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-[0.8125rem]">
              <div className="rounded-lg border border-[#E7E5DF] dark:border-white/10 bg-white dark:bg-[#1E2025] p-3">
                <div className="text-[0.75rem] font-medium text-[#727680] dark:text-[#9397A1]">Supabase Auth</div>
                <div className="mt-1 font-semibold flex items-center gap-1.5">
                  {verification?.authReachable ? (
                    <CheckCircle2 className="w-3.5 h-3.5 text-[#657F70] dark:text-[#CBE0D3]" />
                  ) : (
                    <AlertCircle className="w-3.5 h-3.5 text-[#D77B60]" />
                  )}
                  <span>{verification?.authReachable ? 'Connected' : 'Pending'}</span>
                </div>
              </div>

              <div className="rounded-lg border border-[#E7E5DF] dark:border-white/10 bg-white dark:bg-[#1E2025] p-3">
                <div className="text-[0.75rem] font-medium text-[#727680] dark:text-[#9397A1]">PostgreSQL Schema</div>
                <div className="mt-1 font-semibold flex items-center gap-1.5">
                  {verification?.databaseSchemaReady ? (
                    <CheckCircle2 className="w-3.5 h-3.5 text-[#657F70] dark:text-[#CBE0D3]" />
                  ) : (
                    <AlertCircle className="w-3.5 h-3.5 text-[#D77B60]" />
                  )}
                  <span>
                    {verification?.databaseSchemaReady ? 'Ready' : 'Migrations Needed'}
                  </span>
                </div>
              </div>

              <div className="rounded-lg border border-[#E7E5DF] dark:border-white/10 bg-white dark:bg-[#1E2025] p-3">
                <div className="text-[0.75rem] font-medium text-[#727680] dark:text-[#9397A1]">
                  Bucket <code className="font-mono">creovio-files</code>
                </div>
                <div className="mt-1 font-semibold flex items-center gap-1.5">
                  {verification?.storageBucketReady ? (
                    <CheckCircle2 className="w-3.5 h-3.5 text-[#657F70] dark:text-[#CBE0D3]" />
                  ) : (
                    <AlertCircle className="w-3.5 h-3.5 text-[#D77B60]" />
                  )}
                  <span>
                    {verification?.storageBucketReady
                      ? verification.storageBucketPrivate
                        ? 'Private & Ready'
                        : 'Public (Set Private)'
                      : 'Pending Setup'}
                  </span>
                </div>
              </div>
            </div>

            {verification && verification.missingTables && verification.missingTables.length > 0 && (
              <p className="text-[0.8125rem] text-[#9A4229] dark:text-[#F5B5A2] leading-[1.5]">
                Missing tables on your Supabase database:{' '}
                <code className="font-mono">{verification.missingTables.join(', ')}</code>. Run the
                SQL migrations below in your Supabase SQL Editor without resetting existing data.
              </p>
            )}

            {verification && verification.missingColumns && verification.missingColumns.length > 0 && (
              <div className="space-y-2 pt-1">
                <p className="text-[0.8125rem] text-[#9A4229] dark:text-[#F5B5A2] leading-[1.5]">
                  Missing columns in your live Supabase schema:{' '}
                  <code className="font-mono">{verification.missingColumns.join(', ')}</code>. Paste and
                  run this patch in Supabase Dashboard &rarr; SQL Editor:
                </p>
                <div className="relative rounded-xl bg-[#24262B] text-[#F6F3ED] p-3.5 font-mono text-[0.72rem] overflow-x-auto">
                  <button
                    type="button"
                    onClick={handleCopyRepair}
                    className="font-sans absolute top-2.5 right-2.5 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-white/10 hover:bg-white/20 text-[#F6F3ED] text-[0.8125rem] font-semibold leading-[1.2] studio-transition"
                  >
                    {copiedRepair ? <Check className="w-3.5 h-3.5 text-[#DCE5F8]" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>{copiedRepair ? 'Copied' : 'Copy SQL Patch'}</span>
                  </button>
                  <pre className="leading-relaxed pr-28">{SCHEMA_REPAIR_SQL}</pre>
                </div>
              </div>
            )}
          </div>

          <div className="space-y-2">
            <h3 className="text-[1rem] font-semibold leading-[1.35] flex items-center gap-2">
              <KeyRound className="w-4 h-4 text-[#315BDB]" />
              <span>1. Configure Environment Secrets</span>
            </h3>
            <p className="text-[0.8125rem] font-normal leading-[1.5] text-[#5B5F68] dark:text-[#C5C8CE]">
              Your Project URL and Publishable Key are configured for browser &amp; RLS requests. Add{' '}
              <code className="font-mono text-[0.75rem]">SUPABASE_SERVICE_ROLE_KEY</code> on the server when
              you want automated admin email invitations and server-side bucket provisioning.
            </p>
            <div className="relative rounded-xl bg-[#24262B] text-[#F6F3ED] p-4 font-mono text-[0.75rem] overflow-x-auto">
              <button
                type="button"
                onClick={handleCopyEnv}
                className="font-sans absolute top-3 right-3 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-white/10 hover:bg-white/20 text-[#F6F3ED] text-[0.875rem] font-semibold leading-[1.2] studio-transition"
              >
                {copiedEnv ? <Check className="w-3.5 h-3.5 text-[#DCE5F8]" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copiedEnv ? 'Copied' : 'Copy'}</span>
              </button>
              <pre className="leading-relaxed pr-20">{ENV_SNIPPET}</pre>
            </div>
          </div>

          <div className="space-y-2">
            <h3 className="text-[1rem] font-semibold leading-[1.35]">2. Run PostgreSQL, Storage &amp; Delivery Migrations</h3>
            <p className="text-[0.8125rem] font-normal leading-[1.5] text-[#5B5F68] dark:text-[#C5C8CE]">
              In your Supabase Dashboard SQL Editor, execute in order:{' '}
              <code className="font-mono text-[0.75rem] px-1.5 py-0.5 rounded bg-[#F6F3ED] dark:bg-white/10">
                0001_initial_schema.sql
              </code>
              ,{' '}
              <code className="font-mono text-[0.75rem] px-1.5 py-0.5 rounded bg-[#F6F3ED] dark:bg-white/10">
                0002_phase2_workspace_projects_clients.sql
              </code>
              ,{' '}
              <code className="font-mono text-[0.75rem] px-1.5 py-0.5 rounded bg-[#F6F3ED] dark:bg-white/10">
                0003_phase3_supabase_storage_and_files.sql
              </code>
              ,{' '}
              <code className="font-mono text-[0.75rem] px-1.5 py-0.5 rounded bg-[#F6F3ED] dark:bg-white/10">
                0004_phase4_project_website_builder.sql
              </code>
              ,{' '}
              <code className="font-mono text-[0.75rem] px-1.5 py-0.5 rounded bg-[#F6F3ED] dark:bg-white/10">
                0005_phase5_client_portal_and_access.sql
              </code>
              ,{' '}
              <code className="font-mono text-[0.75rem] px-1.5 py-0.5 rounded bg-[#F6F3ED] dark:bg-white/10">
                0006_phase6_collaboration_messaging_revisions_approvals.sql
              </code>
              ,{' '}
              <code className="font-mono text-[0.75rem] px-1.5 py-0.5 rounded bg-[#F6F3ED] dark:bg-white/10">
                0007_phase7_secure_delivery_and_permissions.sql
              </code>
              , and{' '}
              <code className="font-mono text-[0.75rem] px-1.5 py-0.5 rounded bg-[#F6F3ED] dark:bg-white/10">
                0008_phase8_analytics_team_notifications.sql
              </code>
              ,{' '}
              <code className="font-mono text-[0.75rem] px-1.5 py-0.5 rounded bg-[#F6F3ED] dark:bg-white/10">
                0009_phase9_paystack_billing_and_entitlements.sql
              </code>
              ,{' '}
              <code className="font-mono text-[0.75rem] px-1.5 py-0.5 rounded bg-[#F6F3ED] dark:bg-white/10">
                0010_phase10_super_admin_and_platform.sql
              </code>
              ,{' '}
              <code className="font-mono text-[0.75rem] px-1.5 py-0.5 rounded bg-[#F6F3ED] dark:bg-white/10">
                0011_starter_plan_5_projects.sql
              </code>
              , and{' '}
              <code className="font-mono text-[0.75rem] px-1.5 py-0.5 rounded bg-[#F6F3ED] dark:bg-white/10">
                0012_schema_repair_notifications_and_delivery.sql
              </code>
              . This creates all CREOVIO tables, columns, the <span className="font-semibold">private</span>{' '}
              <code className="font-mono text-[0.75rem]">creovio-files</code> bucket, tenant-isolated
              RLS policies, and Phase 7–12 delivery, billing, team RBAC, and notification schemas.
            </p>
          </div>

          <div className="space-y-2">
            <h3 className="text-[1rem] font-semibold leading-[1.35]">3. Deploy the Storage Edge Function</h3>
            <p className="text-[0.8125rem] font-normal leading-[1.5] text-[#5B5F68] dark:text-[#C5C8CE]">
              Deploy <code className="font-mono text-[0.75rem]">supabase/functions/storage-gateway</code> for
              Edge upload initialization, SHA-256 verification, and short-lived signed download URLs:
            </p>
            <div className="relative rounded-xl bg-[#24262B] text-[#F6F3ED] p-4 font-mono text-[0.75rem] overflow-x-auto">
              <button
                type="button"
                onClick={handleCopyEdge}
                className="font-sans absolute top-3 right-3 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-white/10 hover:bg-white/20 text-[#F6F3ED] text-[0.875rem] font-semibold leading-[1.2] studio-transition"
              >
                {copiedEdge ? <Check className="w-3.5 h-3.5 text-[#DCE5F8]" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copiedEdge ? 'Copied' : 'Copy'}</span>
              </button>
              <pre className="leading-relaxed pr-20">{EDGE_DEPLOY_SNIPPET}</pre>
            </div>
          </div>

          <div className="space-y-2">
            <h3 className="text-[1rem] font-semibold leading-[1.35]">4. Enable Supabase Auth Redirect URLs</h3>
            <p className="text-[0.8125rem] font-normal leading-[1.5] text-[#5B5F68] dark:text-[#C5C8CE]">
              Under Supabase Authentication &rarr; URL Configuration, add{' '}
              <code className="font-mono text-[0.75rem] px-1.5 py-0.5 rounded bg-[#F6F3ED] dark:bg-white/10">
                {configStatus.appUrl}/workspace
              </code>
              ,{' '}
              <code className="font-mono text-[0.75rem] px-1.5 py-0.5 rounded bg-[#F6F3ED] dark:bg-white/10">
                {configStatus.appUrl}/client
              </code>
              , and{' '}
              <code className="font-mono text-[0.75rem] px-1.5 py-0.5 rounded bg-[#F6F3ED] dark:bg-white/10">
                {configStatus.appUrl}/auth
              </code>{' '}
              to Redirect URLs.
            </p>
          </div>
        </div>

        <div className="flex justify-end px-6 py-4 border-t border-[#E7E5DF] dark:border-white/10 bg-[#F6F3ED]/65 dark:bg-[#16181C]/60">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-[10px] bg-[#315BDB] text-white text-[0.875rem] font-semibold leading-[1.2] hover:bg-[#274BB8] studio-transition"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
