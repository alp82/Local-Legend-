// The game's music, quietly, while this screen is in front (docs/sound.md): the Kingdom, Army,
// Ruler and Deeds screens use it, and the map never does (players walk with their own audio).
import { useIsFocused } from 'expo-router';
import { useEffect } from 'react';

import { wantMusic } from '@/lib/feedback';

export function useMusic() {
  const focused = useIsFocused();
  useEffect(() => (focused ? wantMusic() : undefined), [focused]);
}
