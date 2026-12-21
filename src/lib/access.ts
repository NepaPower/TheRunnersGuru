import { supabase } from './supabaseClient';

/**
 * The 7-day preview. Fueling and editing your own Crew Plan are open for a
 * limited time after sign-up; the owner can extend anyone, and admins never
 * expire. The row lives in `access_grants` (supabase/access_preview.sql),
 * which users can read but not change, so nobody can extend themselves.
 *
 * The app FAILS OPEN: if the table is missing, the row is missing or the
 * lookup fails (offline, an old database), there is no limit. A missed
 * migration or a bad connection must never lock a runner out of their plan.
 */

export interface AccessInfo {
  isAdmin: boolean;
  /** ISO timestamp the preview ends, or null for no expiry. */
  accessUntil: string | null;
}

export type PreviewStatus =
  | { kind: 'unlimited' }
  | { kind: 'active'; endsAt: Date; daysLeft: number }
  | { kind: 'ended'; endsAt: Date };

const DAY_MS = 24 * 60 * 60 * 1000;

/** Pure: what the person's access looks like at `now`. */
export function previewStatus(info: AccessInfo | null, now: Date = new Date()): PreviewStatus {
  if (!info || info.isAdmin || !info.accessUntil) return { kind: 'unlimited' };
  const endsAt = new Date(info.accessUntil);
  if (Number.isNaN(endsAt.getTime())) return { kind: 'unlimited' };
  if (now.getTime() >= endsAt.getTime()) return { kind: 'ended', endsAt };
  return { kind: 'active', endsAt, daysLeft: Math.max(1, Math.ceil((endsAt.getTime() - now.getTime()) / DAY_MS)) };
}

/** "Mon, Dec 29" — the day the lock takes effect, in the viewer's own time zone. */
export function formatPreviewDate(d: Date): string {
  return d.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
}

export async function fetchAccess(userId: string): Promise<AccessInfo | null> {
  const { data, error } = await supabase
    .from('access_grants')
    .select('is_admin, access_until')
    .eq('user_id', userId)
    .maybeSingle();
  if (error) throw error;
  if (!data) return null;
  return { isAdmin: !!data.is_admin, accessUntil: data.access_until ?? null };
}

// ─── Request more time ───────────────────────────────────────────────────

export const ACCESS_REASONS = [
  'I am not done exploring',
  'My race is coming up',
  'I am crewing a race',
  'Something else',
] as const;
export type AccessReason = (typeof ACCESS_REASONS)[number];

export async function submitAccessRequest(
  userId: string,
  req: { reason: AccessReason; note: string; email: string | null; name: string | null },
): Promise<void> {
  const { error } = await supabase.from('access_requests').insert({
    user_id: userId,
    email: req.email,
    name: req.name,
    reason: req.reason,
    note: req.note || null,
  });
  if (error) throw error;
}

/** Whether this person already has a request waiting, so the button can say so. */
export async function hasPendingAccessRequest(userId: string): Promise<boolean> {
  const { count, error } = await supabase
    .from('access_requests')
    .select('id', { count: 'exact', head: true })
    .eq('user_id', userId)
    .eq('status', 'pending');
  if (error) throw error;
  return (count ?? 0) > 0;
}

// ─── Remembered copy (offline) ───────────────────────────────────────────
// So a runner who opens the app with no signal still sees the right state.
const CACHE_KEY = 'rg-access-v1';

export function readCachedAccess(userId: string): AccessInfo | null {
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    if (!raw) return null;
    const p = JSON.parse(raw);
    if (!p || p.userId !== userId || typeof p.isAdmin !== 'boolean') return null;
    return { isAdmin: p.isAdmin, accessUntil: typeof p.accessUntil === 'string' ? p.accessUntil : null };
  } catch {
    return null;
  }
}

export function writeCachedAccess(userId: string, info: AccessInfo | null): void {
  try {
    if (!info) localStorage.removeItem(CACHE_KEY);
    else localStorage.setItem(CACHE_KEY, JSON.stringify({ userId, ...info }));
  } catch {
    // storage blocked — the next online visit just fetches again
  }
}

export function clearCachedAccess(): void {
  try {
    localStorage.removeItem(CACHE_KEY);
  } catch {
    // nothing to clear
  }
}
