import { Redirect, useFocusEffect } from 'expo-router';
import { useCallback, useEffect } from 'react';
import { Linking } from 'react-native';
import { useSelector } from 'react-redux';
import Search from "@/features/search/SearchScreen";
import { SearchProvider } from "@/features/search/SearchContext";
import { usePlayerExpansion } from '@/features/player/PlayerExpansion';
import { selectActiveServer } from '@/state/redux/selectors/serversSelectors';

export default function SearchScreen() {
  const activeServer = useSelector(selectActiveServer);
  const { collapse } = usePlayerExpansion();
  useFocusEffect(useCallback(() => { collapse(); }, [collapse]));
  useEffect(() => {
    // React Navigation keeps the existing leaf when the same link is opened.
    // In that case there is no focus event to close the player overlay.
    const subscription = Linking.addEventListener('url', ({ url }) => {
      if (/^yuzic(?:-test)?:\/\/\/search\/?(?:[?#]|$)/i.test(url)) collapse();
    });
    return () => subscription.remove();
  }, [collapse]);

  if (!activeServer?.isAuthenticated || !activeServer.serverUrl) return <Redirect href="/" />;

  return (
    <SearchProvider>
      <Search />
    </SearchProvider>
  );
}
