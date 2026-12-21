import { useEffect, useState } from 'react';

/**
 * True once `ready` has held for a moment. Screens show one card at a time: one that waits its
 * turn behind others opens on this, a breath after the last has gone.
 */
export function useSettled(ready: boolean, ms = 450): boolean {
  const [settled, setSettled] = useState(false);
  useEffect(() => {
    if (!ready) return;
    const t = setTimeout(() => setSettled(true), ms);
    return () => {
      clearTimeout(t);
      setSettled(false);
    };
  }, [ready, ms]);
  return ready && settled;
}
