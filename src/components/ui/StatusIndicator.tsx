import type { ReactNode } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  FileEdit,
  Eye,
  Archive,
  Sparkles,
} from 'lucide-react';
import { STATUS_TONE_CLASSES, type SemanticTone } from '../../styles/tokens';

export interface StatusIndicatorProps {
  label: string;
  tone?: SemanticTone;
  icon?: ReactNode;
  className?: string;
}

export function StatusIndicator({
  label,
  tone = 'neutral',
  icon,
  className = '',
}: StatusIndicatorProps) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-0.5 text-[0.75rem] font-medium leading-[1.35] whitespace-nowrap ${STATUS_TONE_CLASSES[tone]} ${className}`}
    >
      {icon}
      <span>{label}</span>
    </span>
  );
}

export function getStatusIcon(status: string): ReactNode {
  switch (status) {
    case 'approved':
    case 'completed':
    case 'accepted':
    case 'verified':
    case 'ready':
      return <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />;
    case 'in_review':
    case 'ready_for_review':
      return <Eye className="w-3.5 h-3.5 shrink-0" />;
    case 'revision_requested':
    case 'pending':
    case 'requested':
      return <AlertCircle className="w-3.5 h-3.5 shrink-0" />;
    case 'in_progress':
    case 'revision_in_progress':
      return <Clock className="w-3.5 h-3.5 shrink-0" />;
    case 'draft':
      return <FileEdit className="w-3.5 h-3.5 shrink-0" />;
    case 'archived':
      return <Archive className="w-3.5 h-3.5 shrink-0" />;
    default:
      return <Sparkles className="w-3.5 h-3.5 shrink-0" />;
  }
}

export function getProjectStatusTone(status: string): SemanticTone {
  switch (status) {
    case 'approved':
    case 'completed':
    case 'accepted':
      return 'sage';
    case 'in_progress':
    case 'revision_in_progress':
    case 'in_review':
      return 'cobalt';
    case 'revision_requested':
    case 'pending':
      return 'clay';
    case 'failed':
    case 'declined':
    case 'revoked':
      return 'danger';
    default:
      return 'neutral';
  }
}
