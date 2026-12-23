import { useCallback, useEffect, useMemo, useState } from 'react';
import type { ClientSelectionState } from '../types/proofing';
import {
  fetchGuestProofingState,
  fetchPublicSlugProofingState,
  submitGuestProofingSelection,
  submitPublicSlugProofingSelection,
  updateGuestProofingItem,
  updatePublicSlugProofingItem,
} from '../lib/proofingApi';

export interface ClientProofingController {
  enabled: boolean;
  maxSelects: number | null;
  allowNotes: boolean;
  status: 'in_progress' | 'submitted';
  submittedAt: string | null;
  clientLabel: string | null;
  selectedMap: Record<string, { note: string | null; selectedAt: string }>;
  selectedCount: number;
  busyFileId: string | null;
  submitting: boolean;
  error: string | null;
  onDismissError: () => void;
  onToggleFavorite: (fileId: string) => Promise<void>;
  onSaveNote: (fileId: string, note: string) => Promise<{ ok: boolean; error?: string }>;
  onSubmitSelection: (clientLabel: string) => Promise<{ ok: boolean; error?: string }>;
}

interface UseClientProofingParams {
  mode: 'guest_token' | 'slug';
  identifier: string | null | undefined;
  secret?: string | null;
  active: boolean;
}

export function useClientProofing({
  mode,
  identifier,
  secret,
  active,
}: UseClientProofingParams): ClientProofingController | undefined {
  const [state, setState] = useState<ClientSelectionState | null>(null);
  const [busyFileId, setBusyFileId] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!active || !identifier) {
      setState(null);
      return;
    }
    let mounted = true;
    const load = async () => {
      const res =
        mode === 'guest_token'
          ? await fetchGuestProofingState(identifier, secret)
          : await fetchPublicSlugProofingState(identifier, secret);
      if (!mounted) return;
      if (res.ok && res.data && res.data.configured) {
        setState(res.data);
      } else {
        setState(null);
      }
    };
    void load();
    return () => {
      mounted = false;
    };
  }, [active, identifier, mode, secret]);

  const selectedMap = useMemo(() => {
    const map: Record<string, { note: string | null; selectedAt: string }> = {};
    for (const item of state?.items ?? []) {
      map[item.fileId] = { note: item.note, selectedAt: item.selectedAt };
    }
    return map;
  }, [state?.items]);

  const onToggleFavorite = useCallback(
    async (fileId: string) => {
      if (!identifier || !state || !state.selectionEnabled) return;
      if (state.status === 'submitted') {
        setError('Your selection is already submitted. Ask the studio to reopen it to make changes.');
        return;
      }

      const currentlySelected = Boolean(selectedMap[fileId]);
      if (!currentlySelected && state.maxSelects !== null && state.selectedCount >= state.maxSelects) {
        setError(`Selection limit reached (${state.maxSelects} max). Deselect an item first.`);
        return;
      }

      setError(null);
      setBusyFileId(fileId);
      const prevState = state;

      // Optimistic update
      const nextItems = currentlySelected
        ? state.items.filter((i) => i.fileId !== fileId)
        : [...state.items, { fileId, note: null, selectedAt: new Date().toISOString() }];
      setState({
        ...state,
        items: nextItems,
        selectedCount: nextItems.length,
      });

      const res =
        mode === 'guest_token'
          ? await updateGuestProofingItem(identifier, fileId, { selected: !currentlySelected }, secret)
          : await updatePublicSlugProofingItem(identifier, fileId, { selected: !currentlySelected }, secret);

      setBusyFileId(null);
      if (!res.ok || !res.data) {
        setState(prevState);
        setError(res.error || 'Could not update your favorite selection.');
        return;
      }
      setState(res.data);
    },
    [identifier, mode, secret, selectedMap, state]
  );

  const onSaveNote = useCallback(
    async (fileId: string, note: string): Promise<{ ok: boolean; error?: string }> => {
      if (!identifier || !state || !state.selectionEnabled) {
        return { ok: false, error: 'Selections are currently unavailable.' };
      }
      if (state.status === 'submitted') {
        return { ok: false, error: 'Selection has already been submitted.' };
      }

      setError(null);
      setBusyFileId(fileId);
      const res =
        mode === 'guest_token'
          ? await updateGuestProofingItem(identifier, fileId, { selected: true, note }, secret)
          : await updatePublicSlugProofingItem(identifier, fileId, { selected: true, note }, secret);
      setBusyFileId(null);

      if (!res.ok || !res.data) {
        const msg = res.error || 'Could not save selection note.';
        setError(msg);
        return { ok: false, error: msg };
      }
      setState(res.data);
      return { ok: true };
    },
    [identifier, mode, secret, state]
  );

  const onSubmitSelection = useCallback(
    async (clientLabel: string): Promise<{ ok: boolean; error?: string }> => {
      if (!identifier || !state || !state.selectionEnabled) {
        return { ok: false, error: 'Selections are currently unavailable.' };
      }
      setError(null);
      setSubmitting(true);
      const res =
        mode === 'guest_token'
          ? await submitGuestProofingSelection(identifier, clientLabel, secret)
          : await submitPublicSlugProofingSelection(identifier, clientLabel, secret);
      setSubmitting(false);

      if (!res.ok || !res.data) {
        const msg = res.error || 'Could not submit your selection.';
        setError(msg);
        return { ok: false, error: msg };
      }
      setState(res.data);
      return { ok: true };
    },
    [identifier, mode, secret, state]
  );

  if (!state || !state.configured || !state.selectionEnabled) {
    return undefined;
  }

  return {
    enabled: state.selectionEnabled,
    maxSelects: state.maxSelects,
    allowNotes: state.allowNotes,
    status: state.status,
    submittedAt: state.submittedAt,
    clientLabel: state.clientLabel,
    selectedMap,
    selectedCount: state.selectedCount,
    busyFileId,
    submitting,
    error,
    onDismissError: () => setError(null),
    onToggleFavorite,
    onSaveNote,
    onSubmitSelection,
  };
}
