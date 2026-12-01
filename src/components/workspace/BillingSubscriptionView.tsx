import { useCallback, useEffect, useState } from 'react';
import {
  Check,
  CheckCircle2,
  CreditCard,
  ExternalLink,
  FolderKanban,
  HardDrive,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Users,
} from 'lucide-react';
import type {
  BillingInterval,
  BillingOverviewPayload,
  PlanDefinition,
} from '../../types/phase9_10';
import {
  cancelSubscription,
  fetchBillingOverview,
  initializeSubscriptionCheckout,
  verifySubscriptionCheckout,
} from '../../lib/phase9_10Api';
import { ConfirmDialog } from '../common/ConfirmDialog';
import { Button, Card, NotificationBanner, StatusIndicator } from '../ui';
import { formatBytes, formatDateShort, formatRelativeTime } from './helpers';

interface BillingSubscriptionViewProps {
  accessToken: string;
  onSubscriptionChanged: () => Promise<void>;
  onOpenSetupGuide?: () => void;
}

function formatNgnMinor(amountMinor: number, currency = 'NGN'): string {
  const major = (amountMinor || 0) / 100;
  try {
    return new Intl.NumberFormat('en-NG', {
      style: 'currency',
      currency,
      minimumFractionDigits: major % 1 === 0 ? 0 : 2,
      maximumFractionDigits: 2,
    }).format(major);
  } catch {
    return `${currency} ${major.toLocaleString('en-US')}`;
  }
}

function percentWidth(used: number, limit: number): number {
  if (!limit || limit <= 0) return 0;
  return Math.min(100, Math.round((used / limit) * 100));
}

export function BillingSubscriptionView({
  accessToken,
  onSubscriptionChanged,
  onOpenSetupGuide,
}: BillingSubscriptionViewProps) {
  const [overview, setOverview] = useState<BillingOverviewPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [busyPlan, setBusyPlan] = useState<string | null>(null);
  const [verifyingRef, setVerifyingRef] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [confirmCancelOpen, setConfirmCancelOpen] = useState(false);
  const [interval, setInterval] = useState<BillingInterval>('monthly');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);
  const [pendingCheckout, setPendingCheckout] = useState<{
    planName: string;
    reference: string;
    authorizationUrl: string;
    amountMinor: number;
    currency: string;
  } | null>(null);

  const loadBilling = useCallback(async () => {
    if (!accessToken) return;
    setLoading(true);
    const res = await fetchBillingOverview(accessToken);
    setLoading(false);
    if (res.error || !res.data) {
      setErrorMsg(res.error || 'Could not load workspace billing overview.');
      return;
    }
    setOverview(res.data);
    if (res.data.subscription?.billing_interval === 'annual') {
      setInterval('annual');
    }
  }, [accessToken]);

  useEffect(() => {
    void loadBilling();
  }, [loadBilling]);

  // Auto-verify ?billing_ref=... upon return from Paystack checkout
  useEffect(() => {
    if (!accessToken) return;
    const params = new URLSearchParams(window.location.search);
    const ref = params.get('billing_ref')?.trim();
    if (!ref) return;

    const cleanUrl = `${window.location.pathname}${window.location.hash || ''}`;
    window.history.replaceState({}, '', cleanUrl);

    setVerifyingRef(true);
    setErrorMsg(null);
    void (async () => {
      const res = await verifySubscriptionCheckout(accessToken, ref);
      setVerifyingRef(false);
      if (res.error || !res.data?.verified) {
        setErrorMsg(res.error || 'Could not verify Paystack subscription payment yet.');
      } else {
        setPendingCheckout(null);
        setInfoMsg(
          `Subscription verified and upgraded to ${res.data.subscription?.plan_name || 'your selected plan'}.`
        );
        await Promise.all([loadBilling(), onSubscriptionChanged()]);
      }
    })();
  }, [accessToken, loadBilling, onSubscriptionChanged]);

  const handleSelectPlan = async (plan: PlanDefinition) => {
    setErrorMsg(null);
    setInfoMsg(null);
    setBusyPlan(plan.code);
    try {
      const res = await initializeSubscriptionCheckout(accessToken, {
        planCode: plan.code,
        billingInterval: interval,
      });
      if (res.error || !res.data) {
        setErrorMsg(res.error || 'Could not initialize plan change.');
        return;
      }

      if (res.data.immediate) {
        setPendingCheckout(null);
        setInfoMsg(`Workspace switched to the ${plan.name} plan.`);
        await Promise.all([loadBilling(), onSubscriptionChanged()]);
        return;
      }

      if (res.data.authorizationUrl && res.data.reference) {
        setPendingCheckout({
          planName: plan.name,
          reference: res.data.reference,
          authorizationUrl: res.data.authorizationUrl,
          amountMinor: res.data.amountMinor ?? 0,
          currency: res.data.currency || 'NGN',
        });
        await loadBilling();
      }
    } finally {
      setBusyPlan(null);
    }
  };

  const handleVerifyPending = async (reference: string) => {
    setErrorMsg(null);
    setInfoMsg(null);
    setVerifyingRef(true);
    try {
      const res = await verifySubscriptionCheckout(accessToken, reference);
      if (res.error || !res.data?.verified) {
        setErrorMsg(
          res.error || 'Paystack payment has not cleared yet. Complete checkout first, then verify.'
        );
        return;
      }
      setPendingCheckout(null);
      setInfoMsg(
        `Payment confirmed. Workspace is now active on ${res.data.subscription?.plan_name || 'the upgraded'} plan.`
      );
      await Promise.all([loadBilling(), onSubscriptionChanged()]);
    } finally {
      setVerifyingRef(false);
    }
  };

  const handleConfirmCancel = async () => {
    setCancelling(true);
    setErrorMsg(null);
    setInfoMsg(null);
    try {
      const res = await cancelSubscription(accessToken);
      if (res.error) {
        setErrorMsg(res.error);
        return;
      }
      setConfirmCancelOpen(false);
      setInfoMsg('Subscription marked to cancel at the end of the current billing period.');
      await Promise.all([loadBilling(), onSubscriptionChanged()]);
    } finally {
      setCancelling(false);
    }
  };

  if (loading && !overview) {
    return (
      <Card padding="lg" tone="white" className="text-center text-[#5B5F68] dark:text-[#9397A1]">
        Loading subscription plans, Paystack ledger, and workspace quotas...
      </Card>
    );
  }

  const sub = overview?.subscription;
  const usage = overview?.usage;
  const plans = overview?.plans ?? [];
  const transactions = overview?.transactions ?? [];
  const canManage = overview?.canManageBilling ?? false;
  const isPaidPlan = Boolean(sub && sub.plan_code !== 'starter');

  return (
    <div className="space-y-8 max-w-6xl">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-[1.875rem] font-semibold leading-[1.2] tracking-[-0.01em] text-[#24262B] dark:text-[#F6F3ED]">
            Plan, Quotas &amp; Paystack Billing
          </h1>
          <p className="text-[0.9375rem] font-normal leading-[1.6] text-[#5B5F68] dark:text-[#C5C8CE] mt-1">
            Monitor live storage, active project capacity, team seats, and Paystack subscription invoices.
          </p>
        </div>

        <div className="flex items-center gap-2.5 self-start sm:self-auto">
          <StatusIndicator
            label={overview?.paystackConfigured ? 'Paystack Connected' : 'Paystack Key Missing'}
            tone={overview?.paystackConfigured ? 'sage' : 'clay'}
          />
          {onOpenSetupGuide && !overview?.paystackConfigured && (
            <Button variant="outline" size="sm" onClick={onOpenSetupGuide}>
              Configure Keys
            </Button>
          )}
        </div>
      </div>

      {errorMsg && (
        <NotificationBanner tone="error" message={errorMsg} onDismiss={() => setErrorMsg(null)} />
      )}
      {infoMsg && (
        <NotificationBanner tone="success" message={infoMsg} onDismiss={() => setInfoMsg(null)} />
      )}

      {/* Pending Paystack Checkout Banner */}
      {pendingCheckout && (
        <Card padding="lg" tone="white" className="border-[#315BDB] bg-[#DCE5F8]/25 dark:bg-[#315BDB]/10 space-y-4">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="text-[0.75rem] font-semibold uppercase tracking-[0.06em] text-[#315BDB] dark:text-[#7D9CF4]">
                Paystack Checkout Initialized
              </div>
              <h2 className="text-[1.125rem] font-semibold text-[#24262B] dark:text-[#F6F3ED] tabular-nums">
                {pendingCheckout.planName} Plan &middot;{' '}
                {formatNgnMinor(pendingCheckout.amountMinor, pendingCheckout.currency)}
              </h2>
              <p className="text-[0.8125rem] text-[#5B5F68] dark:text-[#C5C8CE] tabular-nums">
                Reference: <code className="font-mono">{pendingCheckout.reference}</code>. Complete checkout
                with Paystack, then click Verify Payment to activate your upgraded limits immediately.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2.5 shrink-0">
              <a
                href={pendingCheckout.authorizationUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 rounded-[10px] bg-[#315BDB] px-4 py-2 text-[0.875rem] font-semibold leading-[1.2] text-white hover:bg-[#274BB8] studio-transition"
              >
                <span>Open Paystack Checkout</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
              <Button
                variant="outline"
                loading={verifyingRef}
                onClick={() => void handleVerifyPending(pendingCheckout.reference)}
                icon={<RefreshCw className="w-3.5 h-3.5" />}
              >
                {verifyingRef ? 'Verifying...' : 'Verify Payment'}
              </Button>
            </div>
          </div>
        </Card>
      )}

      {/* Current Subscription & Quota Enforcement Summary */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <Card padding="lg" tone="white" className="lg:col-span-5 flex flex-col justify-between gap-5">
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[0.75rem] font-medium text-[#5B5F68] dark:text-[#9397A1]">
                Active Workspace Plan
              </span>
              <StatusIndicator
                label={sub?.cancel_at_period_end ? 'Cancels at Period End' : sub?.status || 'active'}
                tone={sub?.cancel_at_period_end ? 'clay' : 'sage'}
              />
            </div>

            <div>
              <h2 className="text-[1.5rem] font-semibold leading-[1.2] text-[#24262B] dark:text-[#F6F3ED]">
                {sub?.plan_name || 'Starter'}
              </h2>
              <p className="text-[0.875rem] text-[#5B5F68] dark:text-[#C5C8CE] mt-1 tabular-nums">
                {isPaidPlan
                  ? `${formatNgnMinor(sub?.amount_minor ?? 0)} / ${sub?.billing_interval === 'annual' ? 'year' : 'month'}`
                  : 'Free studio tier'}
              </p>
            </div>

            {sub?.current_period_end && isPaidPlan && (
              <div className="text-[0.8125rem] text-[#5B5F68] dark:text-[#9397A1] tabular-nums">
                {sub.cancel_at_period_end ? 'Access remains active until' : 'Current period ends'}{' '}
                <span className="font-semibold text-[#24262B] dark:text-[#F6F3ED]">
                  {formatDateShort(sub.current_period_end)}
                </span>
              </div>
            )}

            <div className="pt-2 border-t border-[#E7E5DF] dark:border-white/10 grid grid-cols-2 gap-3 text-[0.8125rem]">
              <div>
                <div className="text-[0.75rem] text-[#5B5F68] dark:text-[#9397A1]">Custom Branding</div>
                <div className="font-semibold mt-0.5">
                  {sub?.custom_branding_enabled ? 'Enabled' : 'Pro & Agency'}
                </div>
              </div>
              <div>
                <div className="text-[0.75rem] text-[#5B5F68] dark:text-[#9397A1]">Custom Domain</div>
                <div className="font-semibold mt-0.5">
                  {sub?.custom_domain_enabled ? 'Enabled' : 'Agency Plan'}
                </div>
              </div>
            </div>
          </div>

          {canManage && isPaidPlan && !sub?.cancel_at_period_end && (
            <div className="pt-2 border-t border-[#E7E5DF] dark:border-white/10">
              <Button
                variant="outline"
                size="sm"
                onClick={() => setConfirmCancelOpen(true)}
                icon={<ShieldAlert className="w-3.5 h-3.5" />}
              >
                Cancel Renewal at Period End
              </Button>
            </div>
          )}
        </Card>

        <Card padding="lg" tone="white" className="lg:col-span-7 space-y-5">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-[1.125rem] font-semibold text-[#24262B] dark:text-[#F6F3ED]">
              Live Plan Quotas
            </h2>
            <span className="text-[0.75rem] font-medium text-[#5B5F68] dark:text-[#9397A1]">
              Enforced automatically on uploads, projects &amp; invites
            </span>
          </div>

          {/* Storage Quota */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-[0.875rem] tabular-nums">
              <span className="inline-flex items-center gap-2 font-medium">
                <HardDrive className="w-4 h-4 text-[#315BDB] dark:text-[#7D9CF4]" />
                <span>Zero-Loss Vault Storage</span>
              </span>
              <span className="font-semibold">
                {formatBytes(usage?.storageUsedBytes ?? 0)} / {formatBytes(usage?.storageLimitBytes ?? 0)}
              </span>
            </div>
            <div className="h-2 rounded-full bg-[#E7E5DF] dark:bg-white/10 overflow-hidden">
              <div
                className="h-full rounded-full bg-[#315BDB]"
                style={{
                  width: `${percentWidth(usage?.storageUsedBytes ?? 0, usage?.storageLimitBytes ?? 1)}%`,
                }}
              />
            </div>
          </div>

          {/* Active Projects Quota */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-[0.875rem] tabular-nums">
              <span className="inline-flex items-center gap-2 font-medium">
                <FolderKanban className="w-4 h-4 text-[#315BDB] dark:text-[#7D9CF4]" />
                <span>Active Projects (Excludes Archived)</span>
              </span>
              <span className="font-semibold">
                {usage?.activeProjectsCount ?? 0} /{' '}
                {(usage?.activeProjectsLimit ?? 3) < 0 ? 'Unlimited' : usage?.activeProjectsLimit}
              </span>
            </div>
            <div className="h-2 rounded-full bg-[#E7E5DF] dark:bg-white/10 overflow-hidden">
              <div
                className="h-full rounded-full bg-[#657F70]"
                style={{
                  width:
                    (usage?.activeProjectsLimit ?? 3) < 0
                      ? '18%'
                      : `${percentWidth(usage?.activeProjectsCount ?? 0, usage?.activeProjectsLimit ?? 3)}%`,
                }}
              />
            </div>
          </div>

          {/* Team Seats Quota */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-[0.875rem] tabular-nums">
              <span className="inline-flex items-center gap-2 font-medium">
                <Users className="w-4 h-4 text-[#315BDB] dark:text-[#7D9CF4]" />
                <span>Workspace Team Seats</span>
              </span>
              <span className="font-semibold">
                {usage?.teamSeatsUsed ?? 1} / {usage?.teamMembersLimit ?? 1}
              </span>
            </div>
            <div className="h-2 rounded-full bg-[#E7E5DF] dark:bg-white/10 overflow-hidden">
              <div
                className="h-full rounded-full bg-[#24262B] dark:bg-[#B8CBFF]"
                style={{
                  width: `${percentWidth(usage?.teamSeatsUsed ?? 1, usage?.teamMembersLimit ?? 1)}%`,
                }}
              />
            </div>
          </div>
        </Card>
      </div>

      {/* Plan Selector */}
      <section className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-[1.3125rem] font-semibold leading-[1.3] text-[#24262B] dark:text-[#F6F3ED]">
              Choose Studio Plan
            </h2>
            <p className="text-[0.8125rem] text-[#5B5F68] dark:text-[#9397A1]">
              Upgrades activate immediately after Paystack transaction verification or webhook confirmation.
            </p>
          </div>

          <div className="inline-flex rounded-[10px] border border-[#E7E5DF] dark:border-white/15 bg-white dark:bg-[#1E2025] p-1 self-start">
            <button
              type="button"
              onClick={() => setInterval('monthly')}
              className={`px-3.5 py-1.5 rounded-[8px] text-[0.8125rem] font-semibold studio-transition ${
                interval === 'monthly'
                  ? 'bg-[#315BDB] text-white'
                  : 'text-[#5B5F68] dark:text-[#C5C8CE]'
              }`}
            >
              Monthly
            </button>
            <button
              type="button"
              onClick={() => setInterval('annual')}
              className={`px-3.5 py-1.5 rounded-[8px] text-[0.8125rem] font-semibold studio-transition ${
                interval === 'annual'
                  ? 'bg-[#315BDB] text-white'
                  : 'text-[#5B5F68] dark:text-[#C5C8CE]'
              }`}
            >
              Annual (Save 20%)
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          {plans.map((plan) => {
            const isCurrent =
              sub?.plan_code === plan.code &&
              (plan.monthly_amount_minor === 0 || sub?.billing_interval === interval);
            const displayMonthlyMinor =
              interval === 'annual' ? plan.annual_monthly_equivalent_minor : plan.monthly_amount_minor;
            const billedYearlyMinor = plan.annual_amount_minor;

            return (
              <Card
                key={plan.code}
                padding="lg"
                tone="white"
                className={`flex flex-col justify-between gap-5 ${
                  plan.code === 'pro' ? 'border-[#315BDB] ring-1 ring-[#315BDB]/20' : ''
                }`}
              >
                <div className="space-y-4">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h3 className="text-[1.125rem] font-semibold text-[#24262B] dark:text-[#F6F3ED]">
                        {plan.name}
                      </h3>
                      <p className="text-[0.8125rem] text-[#5B5F68] dark:text-[#9397A1] mt-0.5">
                        {plan.audience}
                      </p>
                    </div>
                    {isCurrent && <StatusIndicator label="Current" tone="cobalt" />}
                  </div>

                  <div>
                    <div className="text-[1.875rem] font-semibold leading-[1.1] tracking-[-0.02em] tabular-nums">
                      {formatNgnMinor(displayMonthlyMinor)}
                      <span className="text-[0.875rem] font-normal text-[#5B5F68] dark:text-[#9397A1]">
                        /mo
                      </span>
                    </div>
                    {interval === 'annual' && billedYearlyMinor > 0 && (
                      <div className="text-[0.75rem] text-[#5B5F68] dark:text-[#9397A1] mt-1 tabular-nums">
                        Billed {formatNgnMinor(billedYearlyMinor)} annually
                      </div>
                    )}
                  </div>

                  <ul className="space-y-2 border-t border-[#E7E5DF] dark:border-white/10 pt-4 text-[0.8125rem] text-[#24262B] dark:text-[#E7E5DF]">
                    {plan.features.map((feat) => (
                      <li key={feat} className="flex items-start gap-2">
                        <Check className="w-4 h-4 text-[#657F70] dark:text-[#CBE0D3] shrink-0 mt-0.5" />
                        <span>{feat}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                {canManage ? (
                  <Button
                    variant={isCurrent ? 'outline' : plan.code === 'pro' ? 'primary' : 'outline'}
                    disabled={isCurrent || busyPlan !== null}
                    loading={busyPlan === plan.code}
                    onClick={() => void handleSelectPlan(plan)}
                    icon={!isCurrent ? <CreditCard className="w-4 h-4" /> : undefined}
                    className="w-full"
                  >
                    {isCurrent
                      ? 'Current Active Plan'
                      : plan.monthly_amount_minor === 0
                        ? `Switch to ${plan.name}`
                        : `Upgrade to ${plan.name}`}
                  </Button>
                ) : (
                  <div className="text-[0.75rem] text-[#727680] dark:text-[#9397A1]">
                    Workspace owners or admins manage subscription plans.
                  </div>
                )}
              </Card>
            );
          })}
        </div>
      </section>

      {/* Payment Transactions Ledger */}
      <Card padding="lg" tone="white" className="space-y-4">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h2 className="text-[1.125rem] font-semibold text-[#24262B] dark:text-[#F6F3ED] flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-[#315BDB] dark:text-[#7D9CF4]" />
              <span>Workspace Payment Transactions</span>
            </h2>
            <p className="text-[0.8125rem] text-[#5B5F68] dark:text-[#9397A1]">
              Subscription upgrades and client deliverable checkout payments recorded via Paystack.
            </p>
          </div>
          <Button variant="outline" size="sm" onClick={() => void loadBilling()} icon={<RefreshCw className="w-3.5 h-3.5" />}>
            Refresh
          </Button>
        </div>

        {transactions.length === 0 ? (
          <div className="rounded-xl border border-[#E7E5DF] dark:border-white/10 bg-[#F6F3ED] dark:bg-[#16181C] p-6 text-center text-[0.875rem] text-[#5B5F68] dark:text-[#9397A1]">
            No Paystack transactions recorded for this workspace yet.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#E7E5DF] dark:border-white/10 text-[0.75rem] font-semibold text-[#5B5F68] dark:text-[#9397A1]">
                  <th className="py-2.5 pr-4">Date</th>
                  <th className="py-2.5 pr-4">Type</th>
                  <th className="py-2.5 pr-4">Payer</th>
                  <th className="py-2.5 pr-4">Reference</th>
                  <th className="py-2.5 pr-4">Amount</th>
                  <th className="py-2.5 pr-4">Status</th>
                  <th className="py-2.5">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E7E5DF]/70 dark:divide-white/5 text-[0.8125rem]">
                {transactions.map((tx) => (
                  <tr key={tx.id}>
                    <td className="py-3 pr-4 whitespace-nowrap text-[#5B5F68] dark:text-[#9397A1] tabular-nums">
                      {formatRelativeTime(tx.paid_at || tx.created_at)}
                    </td>
                    <td className="py-3 pr-4 font-medium">
                      {tx.transaction_kind === 'subscription' ? 'Subscription' : 'Project Deliverable'}
                    </td>
                    <td className="py-3 pr-4">{tx.payer_email}</td>
                    <td className="py-3 pr-4 font-mono text-[0.75rem] tabular-nums">
                      {tx.paystack_reference}
                    </td>
                    <td className="py-3 pr-4 font-semibold tabular-nums">
                      {formatNgnMinor(tx.amount_minor, tx.currency)}
                    </td>
                    <td className="py-3 pr-4">
                      <StatusIndicator
                        label={tx.status === 'verified' ? 'Verified' : tx.status}
                        tone={tx.status === 'verified' ? 'sage' : tx.status === 'failed' ? 'clay' : 'cobalt'}
                        icon={tx.status === 'verified' ? <CheckCircle2 className="w-3.5 h-3.5" /> : undefined}
                      />
                    </td>
                    <td className="py-3">
                      {tx.status === 'pending' && tx.transaction_kind === 'subscription' && canManage ? (
                        <button
                          type="button"
                          disabled={verifyingRef}
                          onClick={() => void handleVerifyPending(tx.paystack_reference)}
                          className="text-[0.8125rem] font-semibold text-[#315BDB] dark:text-[#7D9CF4] hover:underline"
                        >
                          Verify
                        </button>
                      ) : (
                        <span className="text-[#727680] dark:text-[#9397A1]">—</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <ConfirmDialog
        isOpen={confirmCancelOpen}
        title="Schedule Subscription Cancellation?"
        description="Your current paid storage, active project caps, and branding permissions will remain active until the end of your billing period, after which automatic renewal will stop."
        confirmLabel="Schedule Cancellation"
        destructive
        busy={cancelling}
        onConfirm={() => void handleConfirmCancel()}
        onCancel={() => setConfirmCancelOpen(false)}
      />
    </div>
  );
}
