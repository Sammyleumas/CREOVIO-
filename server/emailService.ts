import type { SupabaseClient } from '@supabase/supabase-js';

export type EmailTemplateKey =
  | 'team_invitation'
  | 'team_invitation_accepted'
  | 'project_assigned'
  | 'new_message'
  | 'revision_requested'
  | 'approval_requested'
  | 'approval_completed'
  | 'deadline_reminder'
  | 'new_deliverable';

export interface EmailSendResult {
  deliveryStatus: 'sent' | 'failed' | 'skipped_unconfigured' | 'skipped_preference';
  providerName: string;
  providerReference: string | null;
  errorMessage: string | null;
}

export function getEmailProviderStatus() {
  const providerPref = (process.env.EMAIL_PROVIDER || '').trim().toLowerCase();
  const resendKey = (process.env.RESEND_API_KEY || '').trim();
  const webhookUrl = (process.env.EMAIL_WEBHOOK_URL || '').trim();
  const fromEmail = (process.env.EMAIL_FROM || 'notifications@creovio.app').trim();
  const fromName = (process.env.EMAIL_FROM_NAME || 'CREOVIO').trim();

  if ((providerPref === 'resend' || !providerPref) && resendKey) {
    return {
      configured: true,
      provider: 'resend' as const,
      fromEmail,
      fromName,
    };
  }
  if ((providerPref === 'webhook' || !providerPref) && webhookUrl) {
    return {
      configured: true,
      provider: 'webhook' as const,
      fromEmail,
      fromName,
    };
  }

  return {
    configured: false,
    provider: 'none' as const,
    fromEmail,
    fromName,
  };
}

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function renderBrandedEmailLayout(params: {
  studioName: string;
  eyebrow: string;
  heading: string;
  bodyParagraphs: string[];
  ctaLabel?: string;
  ctaUrl?: string;
  footnote?: string;
}): { html: string; text: string } {
  const safeStudio = escapeHtml(params.studioName || 'CREOVIO Studio');
  const safeEyebrow = escapeHtml(params.eyebrow);
  const safeHeading = escapeHtml(params.heading);
  const safeParagraphsHtml = params.bodyParagraphs
    .map(
      (p) =>
        `<p style="margin:0 0 14px 0;font-size:15px;line-height:1.6;color:#24262B;">${escapeHtml(p)}</p>`
    )
    .join('');

  const ctaHtml =
    params.ctaLabel && params.ctaUrl
      ? `<div style="margin:24px 0 8px 0;">
           <a href="${escapeHtml(params.ctaUrl)}" style="display:inline-block;background:#315BDB;color:#FFFFFF;text-decoration:none;font-weight:600;font-size:14px;padding:12px 22px;border-radius:8px;">
             ${escapeHtml(params.ctaLabel)}
           </a>
         </div>`
      : '';

  const footnoteHtml = params.footnote
    ? `<p style="margin:18px 0 0 0;font-size:12px;line-height:1.5;color:#777A82;">${escapeHtml(params.footnote)}</p>`
    : '';

  const html = `<!doctype html>
<html>
  <body style="margin:0;padding:0;background:#F6F3ED;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="padding:32px 16px;background:#F6F3ED;">
      <tr>
        <td align="center">
          <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:560px;background:#FFFFFF;border:1px solid #E7E5DF;border-radius:14px;overflow:hidden;">
            <tr>
              <td style="background:#24262B;padding:18px 28px;color:#FFFFFF;">
                <div style="font-size:13px;font-weight:600;letter-spacing:0.06em;text-transform:uppercase;color:#DCE5F8;">CREOVIO</div>
                <div style="font-size:15px;font-weight:600;margin-top:2px;">${safeStudio}</div>
              </td>
            </tr>
            <tr>
              <td style="padding:28px;">
                <div style="font-size:12px;font-weight:600;text-transform:uppercase;letter-spacing:0.06em;color:#315BDB;margin-bottom:8px;">${safeEyebrow}</div>
                <h1 style="margin:0 0 16px 0;font-size:21px;line-height:1.3;font-weight:600;color:#24262B;">${safeHeading}</h1>
                ${safeParagraphsHtml}
                ${ctaHtml}
                ${footnoteHtml}
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>`;

  const textLines = [
    `${params.studioName || 'CREOVIO'} — ${params.eyebrow}`,
    '',
    params.heading,
    '',
    ...params.bodyParagraphs,
  ];
  if (params.ctaLabel && params.ctaUrl) {
    textLines.push('', `${params.ctaLabel}: ${params.ctaUrl}`);
  }
  if (params.footnote) {
    textLines.push('', params.footnote);
  }

  return { html, text: textLines.join('\n') };
}

export function buildEmailTemplate(
  template: EmailTemplateKey,
  data: {
    studioName: string;
    recipientName?: string;
    actorName?: string;
    projectTitle?: string;
    roleLabel?: string;
    messageSnippet?: string;
    deadlineDate?: string;
    actionUrl?: string;
    inviteUrl?: string;
  }
): { subject: string; html: string; text: string } {
  const studio = data.studioName || 'CREOVIO Studio';
  const greeting = data.recipientName ? `Hi ${data.recipientName},` : 'Hello,';

  switch (template) {
    case 'team_invitation':
      return {
        subject: `You're invited to join ${studio} on CREOVIO`,
        ...renderBrandedEmailLayout({
          studioName: studio,
          eyebrow: 'Team Invitation',
          heading: `Join ${studio} as ${data.roleLabel || 'Team Member'}`,
          bodyParagraphs: [
            greeting,
            `${data.actorName || 'A workspace administrator'} invited you to collaborate inside ${studio} with the role of ${data.roleLabel || 'team member'}.`,
            data.messageSnippet ? `Message: "${data.messageSnippet}"` : 'Accept this secure invitation within 7 days to access your assigned projects.',
          ],
          ctaLabel: 'Accept Team Invitation',
          ctaUrl: data.inviteUrl || data.actionUrl,
          footnote: 'If you were not expecting this invitation, you can safely ignore this message.',
        }),
      };

    case 'team_invitation_accepted':
      return {
        subject: `${data.actorName || 'A collaborator'} joined ${studio}`,
        ...renderBrandedEmailLayout({
          studioName: studio,
          eyebrow: 'Team Update',
          heading: `${data.actorName || 'Team member'} accepted your workspace invitation`,
          bodyParagraphs: [
            greeting,
            `${data.actorName || 'Your invited collaborator'} is now active in ${studio} as ${data.roleLabel || 'a member'}.`,
          ],
          ctaLabel: 'Manage Workspace Team',
          ctaUrl: data.actionUrl,
        }),
      };

    case 'project_assigned':
      return {
        subject: `Assigned to project: ${data.projectTitle || 'Creative Project'}`,
        ...renderBrandedEmailLayout({
          studioName: studio,
          eyebrow: 'Project Assignment',
          heading: `You were assigned to "${data.projectTitle || 'Project'}"`,
          bodyParagraphs: [
            greeting,
            `${data.actorName || 'A project manager'} assigned you to "${data.projectTitle || 'this project'}" with project role ${data.roleLabel || 'editor'}.`,
          ],
          ctaLabel: 'Open Project',
          ctaUrl: data.actionUrl,
        }),
      };

    case 'new_message':
      return {
        subject: `New message in ${data.projectTitle || studio}`,
        ...renderBrandedEmailLayout({
          studioName: studio,
          eyebrow: 'Project Conversation',
          heading: `New message from ${data.actorName || 'a collaborator'}`,
          bodyParagraphs: [
            greeting,
            `${data.actorName || 'A participant'} sent a message in "${data.projectTitle || 'Project'}":`,
            data.messageSnippet ? `"${data.messageSnippet}"` : 'Sign in to read and reply in real time.',
          ],
          ctaLabel: 'View Conversation',
          ctaUrl: data.actionUrl,
        }),
      };

    case 'revision_requested':
      return {
        subject: `Revision requested on ${data.projectTitle || 'Project'}`,
        ...renderBrandedEmailLayout({
          studioName: studio,
          eyebrow: 'Revision Workflow',
          heading: `New revision request for "${data.projectTitle || 'Project'}"`,
          bodyParagraphs: [
            greeting,
            `${data.actorName || 'Your client'} submitted a revision request on "${data.projectTitle || 'Project'}".`,
            data.messageSnippet ? `Notes: "${data.messageSnippet}"` : 'Open the Revisions panel to review details and update status.',
          ],
          ctaLabel: 'Review Revision Request',
          ctaUrl: data.actionUrl,
        }),
      };

    case 'approval_requested':
      return {
        subject: `Ready for your approval: ${data.projectTitle || 'Deliverable'}`,
        ...renderBrandedEmailLayout({
          studioName: studio,
          eyebrow: 'Approval Request',
          heading: `"${data.projectTitle || 'Project'}" is ready for sign-off`,
          bodyParagraphs: [
            greeting,
            `${data.actorName || studio} requested your formal approval for deliverables in "${data.projectTitle || 'Project'}".`,
            data.messageSnippet ? `Summary: "${data.messageSnippet}"` : 'Review the preview and record your approval or change feedback.',
          ],
          ctaLabel: 'Review & Approve',
          ctaUrl: data.actionUrl,
        }),
      };

    case 'approval_completed':
      return {
        subject: `Deliverable decision recorded for ${data.projectTitle || 'Project'}`,
        ...renderBrandedEmailLayout({
          studioName: studio,
          eyebrow: 'Approval Update',
          heading: `${data.actorName || 'Client'} updated approval for "${data.projectTitle || 'Project'}"`,
          bodyParagraphs: [
            greeting,
            data.messageSnippet || `An approval decision was recorded on "${data.projectTitle || 'Project'}".`,
          ],
          ctaLabel: 'View Approval Status',
          ctaUrl: data.actionUrl,
        }),
      };

    case 'deadline_reminder':
      return {
        subject: `Upcoming deadline: ${data.projectTitle || 'Project'}`,
        ...renderBrandedEmailLayout({
          studioName: studio,
          eyebrow: 'Deadline Reminder',
          heading: `"${data.projectTitle || 'Project'}" is due ${data.deadlineDate || 'soon'}`,
          bodyParagraphs: [
            greeting,
            `This is a reminder that "${data.projectTitle || 'Project'}" has an upcoming target deadline (${data.deadlineDate || 'within 48 hours'}).`,
          ],
          ctaLabel: 'Open Project',
          ctaUrl: data.actionUrl,
        }),
      };

    case 'new_deliverable':
      return {
        subject: `New deliverables shared in ${data.projectTitle || studio}`,
        ...renderBrandedEmailLayout({
          studioName: studio,
          eyebrow: 'Client Delivery',
          heading: `New deliverables available for "${data.projectTitle || 'Project'}"`,
          bodyParagraphs: [
            greeting,
            `${studio} shared updated deliverables in "${data.projectTitle || 'Project'}".`,
            data.messageSnippet || 'Open your client portal to preview files and check download availability.',
          ],
          ctaLabel: 'Open Client Portal',
          ctaUrl: data.actionUrl,
        }),
      };
  }
}

/**
 * Server-side provider-independent transactional email dispatcher.
 * Never fabricates delivery when credentials are absent; logs all attempts honestly.
 */
export async function sendTransactionalEmail(
  client: SupabaseClient | null,
  params: {
    workspaceId?: string | null;
    userId?: string | null;
    recipientEmail: string;
    template: EmailTemplateKey;
    templateData: Parameters<typeof buildEmailTemplate>[1];
    skipDueToPreference?: boolean;
  }
): Promise<EmailSendResult> {
  const { subject, html, text } = buildEmailTemplate(params.template, params.templateData);
  const status = getEmailProviderStatus();

  const recordLog = async (result: EmailSendResult) => {
    if (!client) return;
    try {
      await client.from('email_notification_logs').insert({
        workspace_id: params.workspaceId ?? null,
        user_id: params.userId ?? null,
        recipient_email: params.recipientEmail.toLowerCase(),
        notification_type: params.template,
        subject,
        delivery_status: result.deliveryStatus,
        provider_name: result.providerName,
        provider_reference: result.providerReference,
        error_message: result.errorMessage,
        metadata: {
          projectTitle: params.templateData.projectTitle ?? null,
        },
      });
    } catch {
      // Never throw on audit log write failure
    }
  };

  if (params.skipDueToPreference) {
    const res: EmailSendResult = {
      deliveryStatus: 'skipped_preference',
      providerName: status.provider,
      providerReference: null,
      errorMessage: null,
    };
    await recordLog(res);
    return res;
  }

  if (!status.configured) {
    const res: EmailSendResult = {
      deliveryStatus: 'skipped_unconfigured',
      providerName: 'none',
      providerReference: null,
      errorMessage: 'No transactional email provider credentials (RESEND_API_KEY or EMAIL_WEBHOOK_URL) are configured.',
    };
    await recordLog(res);
    return res;
  }

  try {
    if (status.provider === 'resend') {
      const apiKey = process.env.RESEND_API_KEY!.trim();
      const response = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from: `${status.fromName} <${status.fromEmail}>`,
          to: [params.recipientEmail],
          subject,
          html,
          text,
        }),
      });
      const json = (await response.json().catch(() => ({}))) as { id?: string; message?: string };
      if (!response.ok) {
        const failRes: EmailSendResult = {
          deliveryStatus: 'failed',
          providerName: 'resend',
          providerReference: null,
          errorMessage: json.message || `Resend returned HTTP ${response.status}`,
        };
        await recordLog(failRes);
        return failRes;
      }
      const okRes: EmailSendResult = {
        deliveryStatus: 'sent',
        providerName: 'resend',
        providerReference: json.id || null,
        errorMessage: null,
      };
      await recordLog(okRes);
      return okRes;
    }

    if (status.provider === 'webhook') {
      const webhookUrl = process.env.EMAIL_WEBHOOK_URL!.trim();
      const response = await fetch(webhookUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          from: { name: status.fromName, email: status.fromEmail },
          to: params.recipientEmail,
          subject,
          html,
          text,
          notificationType: params.template,
        }),
      });
      if (!response.ok) {
        const failRes: EmailSendResult = {
          deliveryStatus: 'failed',
          providerName: 'webhook',
          providerReference: null,
          errorMessage: `Email webhook returned HTTP ${response.status}`,
        };
        await recordLog(failRes);
        return failRes;
      }
      const okRes: EmailSendResult = {
        deliveryStatus: 'sent',
        providerName: 'webhook',
        providerReference: null,
        errorMessage: null,
      };
      await recordLog(okRes);
      return okRes;
    }
  } catch (err) {
    const failRes: EmailSendResult = {
      deliveryStatus: 'failed',
      providerName: status.provider,
      providerReference: null,
      errorMessage: err instanceof Error ? err.message : 'Email provider request failed.',
    };
    await recordLog(failRes);
    return failRes;
  }

  return {
    deliveryStatus: 'skipped_unconfigured',
    providerName: 'none',
    providerReference: null,
    errorMessage: null,
  };
}
