export type SelectionShareSource = 'guest_token' | 'slug';

export type SelectionSessionStatus = 'in_progress' | 'submitted';

export interface ProjectSelectionSettings {
  projectId: string;
  selectionEnabled: boolean;
  maxSelects: number | null;
  allowNotes: boolean;
  updatedAt: string | null;
}

export interface ClientSelectionItem {
  fileId: string;
  note: string | null;
  selectedAt: string;
}

export interface ClientSelectionState {
  configured: boolean;
  migrationRequired?: boolean;
  selectionEnabled: boolean;
  maxSelects: number | null;
  allowNotes: boolean;
  status: SelectionSessionStatus;
  submittedAt: string | null;
  clientLabel: string | null;
  items: ClientSelectionItem[];
  selectedCount: number;
}

export interface CreatorSelectionSessionSummary {
  id: string;
  shareSource: SelectionShareSource;
  clientLabel: string | null;
  status: SelectionSessionStatus;
  submittedAt: string | null;
  updatedAt: string;
  selectedCount: number;
  selectedFileIds: string[];
  notesByFileId: Record<string, string>;
}

export interface CreatorProofingSelectedFile {
  fileId: string;
  filename: string;
  mimeType: string | null;
  sizeBytes: number | null;
  selectedCount: number;
  sessions: Array<{
    sessionId: string;
    clientLabel: string | null;
    shareSource: SelectionShareSource;
    status: SelectionSessionStatus;
    note: string | null;
    selectedAt: string;
  }>;
}

export interface CreatorProofingSummary {
  migrationRequired?: boolean;
  settings: ProjectSelectionSettings;
  sessions: CreatorSelectionSessionSummary[];
  selectedFileIds: string[];
  selectedFiles: CreatorProofingSelectedFile[];
  totalSelectedCount: number;
  submittedSessionCount: number;
}
