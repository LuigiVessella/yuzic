import { Stack } from 'expo-router';

export { default as ErrorBoundary } from '@/components/RouteErrorBoundary';

// Declares this stack's root rather than letting expo-router infer one from
// the group name. The same leaf is the tab root and the public /search route.
export const unstable_settings = { anchor: 'search' };

/** Search-tab stack. See (home)/_layout.tsx for the reasoning. */
export default function SearchStackLayout() {
  return <Stack screenOptions={{ headerShown: false }} />;
}
