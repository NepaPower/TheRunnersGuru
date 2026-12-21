import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Button } from './ui/Button';
import { Dialog } from './ui/Dialog';
import { Field, Select, TextArea } from './ui/Form';
import { useApp } from '../state/AppContext';
import {
  ACCESS_REASONS,
  formatPreviewDate,
  hasPendingAccessRequest,
  submitAccessRequest,
  type AccessReason,
  type PreviewStatus,
} from '../lib/access';
import './preview.css';

/** "Request more time": a reason and an optional note, saved for the owner to answer. */
function RequestMoreTimeDialog({ onClose, onSent }: { onClose: () => void; onSent: () => void }) {
  const { state } = useApp();
  const [reason, setReason] = useState<AccessReason>(ACCESS_REASONS[0]);
  const [note, setNote] = useState('');
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSend() {
    if (!state.userId) return;
    setError(null);
    setSending(true);
    try {
      await submitAccessRequest(state.userId, {
        reason,
        note: note.trim(),
        email: state.auth.email || null,
        name: state.auth.name || null,
      });
      setSent(true);
      onSent();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't send that. Check your connection and try again.");
    } finally {
      setSending(false);
    }
  }

  if (sent) {
    return (
      <Dialog
        title="Request sent"
        onDismiss={onClose}
        actions={
          <Button variant="primary" onClick={onClose}>
            Close
          </Button>
        }
      >
        <p>Thank you. Your request went straight to the team. When more time is added, it shows up here the next time you open the app.</p>
      </Dialog>
    );
  }

  return (
    <Dialog
      title="Request more time"
      onDismiss={() => !sending && onClose()}
      actions={
        <>
          <Button variant="secondary" disabled={sending} onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" disabled={sending} onClick={handleSend}>
            {sending ? 'Sending…' : 'Send request'}
          </Button>
        </>
      }
    >
      <Field label="Why do you need more time?" style={{ marginBottom: 'var(--space-3)' }}>
        <Select value={reason} onChange={(e) => setReason(e.target.value as AccessReason)}>
          {ACCESS_REASONS.map((r) => (
            <option key={r} value={r}>
              {r}
            </option>
          ))}
        </Select>
      </Field>
      <Field label="Anything we should know? (optional)" style={{ marginBottom: 'var(--space-3)' }}>
        <TextArea
          rows={4}
          maxLength={500}
          value={note}
          placeholder="For example, your race name and date."
          onChange={(e) => setNote(e.target.value)}
        />
      </Field>
      {error && <div className="rg-auth-error">{error}</div>}
    </Dialog>
  );
}

/** The request button, or "Request sent" once one is waiting. */
function RequestMoreTime() {
  const { state } = useApp();
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState(false);

  useEffect(() => {
    if (!state.userId) return;
    let cancelled = false;
    hasPendingAccessRequest(state.userId)
      .then((p) => !cancelled && setPending(p))
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [state.userId]);

  return (
    <>
      {pending ? (
        <span className="rg-pv-sent">Request sent. We'll review it.</span>
      ) : (
        <Button variant="primary" onClick={() => setOpen(true)}>
          Request more time
        </Button>
      )}
      {open && <RequestMoreTimeDialog onClose={() => setOpen(false)} onSent={() => setPending(true)} />}
    </>
  );
}

/** The strip on Home above Fuel and crew: days left, or the ended note. Nothing for admins. */
export function PreviewNotice({ status }: { status: PreviewStatus }) {
  if (status.kind === 'unlimited') return null;

  if (status.kind === 'active') {
    return (
      <div className="rg-pv-strip" role="status">
        <span className="rg-pv-dot" aria-hidden="true" />
        <span>
          <strong>Free preview: {status.daysLeft} day{status.daysLeft === 1 ? '' : 's'} left.</strong>{' '}
          Fueling and Crew Plan are open until {formatPreviewDate(status.endsAt)}.
        </span>
      </div>
    );
  }

  return (
    <div className="rg-pv-strip is-ended" role="status">
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <rect x="5" y="11" width="14" height="9" rx="2" />
        <path d="M8 11V8a4 4 0 0 1 8 0v3" />
      </svg>
      <span className="rg-pv-text">
        <strong>Your free preview has ended.</strong> Your plans are still here to read. Fueling is closed, and your Crew
        Plans are read-only.
      </span>
      <RequestMoreTime />
    </div>
  );
}

/** Shown in place of the Fueling tool once the preview has ended. */
export function PreviewEndedPanel({ what }: { what: string }) {
  return (
    <div className="rg-pv-panel">
      <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <rect x="5" y="11" width="14" height="9" rx="2" />
        <path d="M8 11V8a4 4 0 0 1 8 0v3" />
      </svg>
      <h2>Your free preview has ended</h2>
      <p>
        {what} was part of the 7-day preview. Anything you saved is kept, and it will be here when more time is added.
      </p>
      <div className="rg-pv-panel-actions">
        <RequestMoreTime />
        <Link to="/home" className="rg-pv-home">
          Back to Home
        </Link>
      </div>
    </div>
  );
}
