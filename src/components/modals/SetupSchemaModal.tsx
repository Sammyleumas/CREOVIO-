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
  templatesCount?: number;
  storageBucketReady?: boolean;
  storageBucketPrivate?: boolean;
  adminKeyConfigured?: boolean;
  error?: string;
}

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

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="setup-guide-title"
    >
      <div className="w-full max-w-2xl rounded-xl border border-[#DCDDDA] dark:border-white/10 bg-[#F7F7F4] dark:bg-[#1E211F] text-[#171918] dark:text-[#F7F7F4] shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between px-6 py-4 border-b border-[#DCDDDA] dark:border-white/10">
          <div className="flex items-center gap-3">
            <Database className="w-5 h-5 text-[#171918] dark:text-[#B7D96C]" />
            <h2 id="setup-guide-title" className="text-lg font-semibold font-display">
              Infrastructure &amp; Supabase Connection
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-lg hover:bg-black/5 dark:hover:bg-white/10 transition-colors"
            aria-label="Close setup guide"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 space-y-6 max-h-[75vh] overflow-y-auto text-sm">
          {/* Live Supabase Diagnostic Card */}
          <div className="rounded-xl border border-[#DCDDDA] dark:border-white/10 bg-white dark:bg-[#171918] p-4 space-y-3">
            <div className="flex items-center justify-between gap-3">
              <div className="text-xs font-semibold flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-[#567617] dark:text-[#B7D96C]" />
                <span>Live Supabase Project Verification</span>
              </div>
              <button
                type="button"
                onClick={runLiveVerification}
                disabled={verifying}
                className="inline-flex items-center gap-1.5 rounded-md border border-[#DCDDDA] dark:border-white/15 px-2.5 py-1 text-[11px] font-medium hover:bg-black/5 dark:hover:bg-white/10 disabled:opacity-50"
              >
                <RefreshCw className={`w-3 h-3 ${verifying ? 'animate-spin' : ''}`} />
                <span>{verifying ? 'Checking...' : 'Re-check'}</span>
              </button>
            </div>

            {verification?.supabaseUrl && (
              <div className="text-xs text-[#4F544F] dark:text-[#B8BCB8]">
                Project URL:{' '}
                <code className="font-mono text-[#171918] dark:text-[#B7D96C]">
                  {verification.supabaseUrl}
                </code>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
              <div className="rounded-lg border border-[#DCDDDA] dark:border-white/10 p-3">
                <div className="text-[#6C706C] dark:text-[#9CA19C]">Supabase Auth</div>
                <div className="mt-1 font-semibold flex items-center gap-1.5">
                  {verification?.authReachable ? (
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-[#B7D96C]" />
                  ) : (
                    <AlertCircle className="w-3.5 h-3.5 text-amber-500" />
                  )}
                  <span>{verification?.authReachable ? 'Connected' : 'Pending'}</span>
                </div>
              </div>

              <div className="rounded-lg border border-[#DCDDDA] dark:border-white/10 p-3">
                <div className="text-[#6C706C] dark:text-[#9CA19C]">PostgreSQL Schema</div>
                <div className="mt-1 font-semibold flex items-center gap-1.5">
                  {verification?.databaseSchemaReady ? (
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-[#B7D96C]" />
                  ) : (
                    <AlertCircle className="w-3.5 h-3.5 text-amber-500" />
                  )}
                  <span>
                    {verification?.databaseSchemaReady ? 'Ready' : 'Migrations Needed'}
                  </span>
                </div>
              </div>

              <div className="rounded-lg border border-[#DCDDDA] dark:border-white/10 p-3">
                <div className="text-[#6C706C] dark:text-[#9CA19C]">
                  Bucket <code className="font-mono">creovio-files</code>
                </div>
                <div className="mt-1 font-semibold flex items-center gap-1.5">
                  {verification?.storageBucketReady ? (
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-[#B7D96C]" />
                  ) : (
                    <AlertCircle className="w-3.5 h-3.5 text-amber-500" />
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
              <p className="text-[11px] text-amber-800 dark:text-amber-300 leading-relaxed">
                Missing tables on your Supabase database:{' '}
                <code className="font-mono">{verification.missingTables.join(', ')}</code>. Run the
                6 SQL migrations below in your Supabase SQL Editor without resetting existing data.
              </p>
            )}
          </div>

          <div className="space-y-2">
            <h3 className="font-semibold flex items-center gap-2">
              <KeyRound className="w-4 h-4" />
              <span>1. Configure Environment Secrets</span>
            </h3>
            <p className="text-[#4F544F] dark:text-[#B8BCB8] leading-relaxed">
              Your Project URL and Publishable Key are configured for browser &amp; RLS requests. Add{' '}
              <code className="font-mono text-xs">SUPABASE_SERVICE_ROLE_KEY</code> on the server when
              you want automated admin email invitations and server-side bucket provisioning.
            </p>
            <div className="relative rounded-lg bg-[#171918] text-[#F7F7F4] p-4 font-mono text-xs overflow-x-auto">
              <button
                type="button"
                onClick={handleCopyEnv}
                className="absolute top-3 right-3 inline-flex items-center gap-1.5 px-2.5 py-1 rounded bg-[#252925] hover:bg-[#323732] text-[#F7F7F4] text-xs transition-colors"
              >
                {copiedEnv ? <Check className="w-3.5 h-3.5 text-[#B7D96C]" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copiedEnv ? 'Copied' : 'Copy'}</span>
              </button>
              <pre className="leading-relaxed pr-16">{ENV_SNIPPET}</pre>
            </div>
          </div>

          <div className="space-y-2">
            <h3 className="font-semibold">2. Run PostgreSQL, Storage &amp; Collaboration Migrations</h3>
            <p className="text-[#4F544F] dark:text-[#B8BCB8] leading-relaxed">
              In your Supabase Dashboard SQL Editor, execute in order:{' '}
              <code className="font-mono text-xs px-1.5 py-0.5 rounded bg-black/5 dark:bg-white/10">
                0001_initial_schema.sql
              </code>
              ,{' '}
              <code className="font-mono text-xs px-1.5 py-0.5 rounded bg-black/5 dark:bg-white/10">
                0002_phase2_workspace_projects_clients.sql
              </code>
              ,{' '}
              <code className="font-mono text-xs px-1.5 py-0.5 rounded bg-black/5 dark:bg-white/10">
                0003_phase3_supabase_storage_and_files.sql
              </code>
              ,{' '}
              <code className="font-mono text-xs px-1.5 py-0.5 rounded bg-black/5 dark:bg-white/10">
                0004_phase4_project_website_builder.sql
              </code>
              ,{' '}
              <code className="font-mono text-xs px-1.5 py-0.5 rounded bg-black/5 dark:bg-white/10">
                0005_phase5_client_portal_and_access.sql
              </code>
              , and{' '}
              <code className="font-mono text-xs px-1.5 py-0.5 rounded bg-black/5 dark:bg-white/10">
                0006_phase6_collaboration_messaging_revisions_approvals.sql
              </code>
              . This creates all CREOVIO tables, the <strong>private</strong>{' '}
              <code className="font-mono text-xs">creovio-files</code> bucket, tenant-isolated
              RLS policies, and Phase 6 real-time collaboration &amp; approval tables with Supabase Realtime replication enabled.
            </p>
          </div>

          <div className="space-y-2">
            <h3 className="font-semibold">3. Deploy the Storage Edge Function</h3>
            <p className="text-[#4F544F] dark:text-[#B8BCB8] leading-relaxed">
              Deploy <code className="font-mono text-xs">supabase/functions/storage-gateway</code> for
              Edge upload initialization, SHA-256 verification, and short-lived signed download URLs:
            </p>
            <div className="relative rounded-lg bg-[#171918] text-[#F7F7F4] p-4 font-mono text-xs overflow-x-auto">
              <button
                type="button"
                onClick={handleCopyEdge}
                className="absolute top-3 right-3 inline-flex items-center gap-1.5 px-2.5 py-1 rounded bg-[#252925] hover:bg-[#323732] text-[#F7F7F4] text-xs transition-colors"
              >
                {copiedEdge ? <Check className="w-3.5 h-3.5 text-[#B7D96C]" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copiedEdge ? 'Copied' : 'Copy'}</span>
              </button>
              <pre className="leading-relaxed pr-16">{EDGE_DEPLOY_SNIPPET}</pre>
            </div>
          </div>

          <div className="space-y-2">
            <h3 className="font-semibold">4. Enable Supabase Auth Redirect URLs</h3>
            <p className="text-[#4F544F] dark:text-[#B8BCB8] leading-relaxed">
              Under Supabase Authentication &rarr; URL Configuration, add{' '}
              <code className="font-mono text-xs px-1.5 py-0.5 rounded bg-black/5 dark:bg-white/10">
                {configStatus.appUrl}/workspace
              </code>
              ,{' '}
              <code className="font-mono text-xs px-1.5 py-0.5 rounded bg-black/5 dark:bg-white/10">
                {configStatus.appUrl}/client
              </code>
              , and{' '}
              <code className="font-mono text-xs px-1.5 py-0.5 rounded bg-black/5 dark:bg-white/10">
                {configStatus.appUrl}/auth
              </code>{' '}
              to Redirect URLs.
            </p>
          </div>
        </div>

        <div className="flex justify-end px-6 py-4 border-t border-[#DCDDDA] dark:border-white/10 bg-white/60 dark:bg-[#171918]/60">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-lg bg-[#171918] dark:bg-[#B7D96C] text-[#F7F7F4] dark:text-[#171918] text-sm font-medium hover:opacity-90 transition-opacity"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
