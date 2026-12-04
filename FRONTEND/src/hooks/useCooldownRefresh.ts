import { useCallback, useEffect, useState } from 'react';

/** Whole seconds left until `until`, never negative. */
export const cooldownSecondsLeft = (until: number, now: number) => Math.max(0, Math.ceil((until - now) / 1000));

/**
 * A manual refresh that can be pressed at most once per `cooldownMs`. Replaces polling: every refresh reads the
 * server, so the user decides when, and the cooldown keeps repeated clicks from hammering it.
 */
export function useCooldownRefresh(cooldownMs = 10_000) {
  const [until, setUntil] = useState(0);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    if (until <= Date.now()) return;
    const t = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(t);
  }, [until]);

  const arm = useCallback(() => {
    const at = Date.now();
    setNow(at);
    setUntil(at + cooldownMs);
  }, [cooldownMs]);

  return { secondsLeft: cooldownSecondsLeft(until, now), arm };
}
