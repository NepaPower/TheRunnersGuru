import { useCallback, useEffect, useState } from 'react';
import { useApp } from './AppContext';
import {
  fetchAccess,
  previewStatus,
  readCachedAccess,
  writeCachedAccess,
  type AccessInfo,
  type PreviewStatus,
} from '../lib/access';

/** How long a page that locks something waits for the answer before opening anyway. */
const WAIT_MS = 2500;

/**
 * The signed-in person's 7-day preview state (see lib/access.ts).
 *
 * `loading` is true only until the first answer, and only when nothing is
 * remembered on this device: pages that LOCK something should wait for it so
 * they don't flash the tool before closing it. Everything that merely shows
 * a banner can ignore it. A failed lookup keeps the remembered copy, or
 * falls back to "no limit" — it never locks anyone out.
 */
export function useAccess(): { loading: boolean; status: PreviewStatus; refresh: () => void } {
  const { state } = useApp();
  const userId = state.userId;
  const [info, setInfo] = useState<AccessInfo | null>(() => (userId ? readCachedAccess(userId) : null));
  const [loading, setLoading] = useState<boolean>(() => !!userId && !readCachedAccess(userId));
  const [tick, setTick] = useState(0);

  useEffect(() => {
    if (!userId) {
      setInfo(null);
      setLoading(false);
      return;
    }
    let cancelled = false;
    const remembered = readCachedAccess(userId);
    setInfo(remembered);
    setLoading(!remembered);
    // A slow or hung connection must not leave a page blank: after a few seconds open it (no limit),
    // and the real answer still replaces that the moment it arrives.
    const giveUp = window.setTimeout(() => {
      if (!cancelled) setLoading(false);
    }, WAIT_MS);
    fetchAccess(userId)
      .then((fresh) => {
        if (cancelled) return;
        setInfo(fresh);
        writeCachedAccess(userId, fresh);
      })
      .catch(() => {
        // offline, no table yet, blocked: keep whatever we remembered (or no limit)
      })
      .finally(() => {
        window.clearTimeout(giveUp);
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
      window.clearTimeout(giveUp);
    };
  }, [userId, tick]);

  const refresh = useCallback(() => setTick((t) => t + 1), []);
  return { loading, status: previewStatus(info), refresh };
}
