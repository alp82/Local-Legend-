// The panel for a friend's castle tapped on the map: whose it is, how far they've come, and how
// fresh the picture is (friends' kingdoms are drawn once a day, docs/friends.md).

import { useLandUnit } from '@/hooks/use-land-unit';
import { friendName, kingdomLine } from '@/lib/friends';
import type { Friend } from '@/lib/friendsApi';

import { MapPanel } from './map-panel';

export function FriendCard({ friend, onClose }: { friend: Friend; onClose: () => void }) {
  const unit = useLandUnit();
  const day = friend.kingdom && new Date(`${friend.kingdom.day}T12:00:00Z`).toLocaleDateString('en-US', { month: 'long', day: 'numeric' });
  return (
    <MapPanel
      title={`${friendName(friend)}’s kingdom`}
      line={kingdomLine(friend, unit)}
      text={day ? `As it stood on ${day}. What they’ve walked since shows tomorrow.` : undefined}
      onClose={onClose}
    />
  );
}
