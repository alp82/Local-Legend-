// An invite link (locallegend://friend/K7QM4XRP, which supabase/functions/friend sends phones to):
// the Friends screen with that invite's card open. Nobody becomes friends until they say so there.

import { Redirect, useLocalSearchParams } from 'expo-router';

export default function InviteLink() {
  const { code } = useLocalSearchParams<{ code: string }>();
  return <Redirect href={{ pathname: '/friends', params: { code } }} />;
}
