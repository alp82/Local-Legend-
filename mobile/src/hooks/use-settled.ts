import { useEffect, useState } from 'react';

/**
 * True once `ready` has held for a moment. Screens show one modal at a time, and one can't open
 * while another is still fading away: a card that waits its turn behind others opens on this.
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
