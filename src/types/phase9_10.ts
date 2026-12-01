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

export interface SubscriptionDetail {
  id?: string;
  workspace_id: string;
  plan_code: string;
  plan_name: string;
  status: string;
  billing_interval: BillingInterval;
  amount_minor: number;
  storage_limit_bytes: number;
  active_projects_limit: number;
  team_members_limit: number;
  custom_branding_enabled: boolean;
  custom_domain_enabled: boolean;
  paystack_customer_code?: string | null;
  paystack_subscription_code?: string | null;
  current_period_start?: string | null;
  current_period_end?: string | null;
  cancel_at_period_end: boolean;
  cancelled_at?: string | null;
}

export interface PaymentTransactionRecord {
  id: string;
  workspace_id: string | null;
  project_id: string | null;
  payer_email: string;
  transaction_kind: 'subscription' | 'project_payment';
  paystack_reference: string;
  amount_minor: number;
  currency: string;
  status: 'pending' | 'verified' | 'failed' | 'refunded';
  paid_at: string | null;
  created_at: string;
  gateway_payload?: Record<string, unknown>;
}

export interface BillingOverviewPayload {
  paystackConfigured: boolean;
  paystackPublicKey: string | null;
  canManageBilling: boolean;
  subscription: SubscriptionDetail;
  plans: PlanDefinition[];
  usage: {
    activeProjectsCount: number;
    activeProjectsLimit: number;
    teamSeatsUsed: number;
    teamMembersLimit: number;
    storageUsedBytes: number;
    storageLimitBytes: number;
  };
  transactions: PaymentTransactionRecord[];
}

export interface PlatformPolicySettings {
  allow_new_registrations: boolean;
  require_email_verification: boolean;
  maintenance_notice: string;
  max_upload_file_bytes: number;
  allow_custom_domains: boolean;
}

export interface AdminWorkspaceRow {
  id: string;
  studio_name: string;
  slug: string;
  profession: string;
  owner_id: string;
  owner_name: string;
  owner_email: string;
  plan_code: string;
  plan_name: string;
  subscription_status: string;
  storage_used_bytes: number;
  storage_limit_bytes: number;
  active_projects_limit: number;
  team_members_limit: number;
  projects_count: number;
  active_projects_count: number;
  custom_domain: string | null;
  custom_domain_status: string;
  is_suspended: boolean;
  suspended_reason: string | null;
  created_at: string;
}

export interface PlatformAuditLogItem {
  id: string;
  actor_user_id: string | null;
  actor_email: string;
  action_type: string;
  target_workspace_id: string | null;
  summary: string;
  metadata: Record<string, unknown>;
  created_at: string;
}

export interface AdminOverviewPayload {
  metrics: {
    totalWorkspaces: number;
    totalUsers: number;
    totalProjects: number;
    totalStorageBytes: number;
    verifiedRevenueMinor: number;
    paidSubscriptionsCount: number;
  };
  serviceHealth: {
    supabaseAdminConfigured: boolean;
    storageConfigured: boolean;
    paystackConfigured: boolean;
  };
  workspaces: AdminWorkspaceRow[];
  transactions: PaymentTransactionRecord[];
  planCatalog: PlanDefinition[];
  platformPolicies: PlatformPolicySettings;
  auditLogs: PlatformAuditLogItem[];
}

export interface CustomDomainVerifyResult {
  verified: boolean;
  status: 'none' | 'pending' | 'verified' | 'failed';
  domain: string;
  expectedTxtRecord: string;
  observedTxtRecords: string[];
  observedCnameRecords: string[];
  message: string;
  workspace: Record<string, unknown>;
}
