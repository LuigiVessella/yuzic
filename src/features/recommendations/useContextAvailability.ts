import { useSelector } from 'react-redux';
import { selectSourceUse } from '@/features/settings/sources/state';
import { selectCollaborativeUsername } from '@/providers/registry/collaborativeDiscovery';
import { CONTEXT_INDEX_USE, CONTEXT_TAG_USE, type DiscoveryContext } from '@/providers/registry/contextDiscovery';

/**
 * Whether an intent has anything the app can already ask for.
 *
 * Stated once because two places need it: the feed that answers an intent and
 * the row of chips that offers it. A chip drawn as if it had somewhere to go
 * and taken there to be told there was none is the 6 December complaint, and
 * the answer to it is one rule the two surfaces share rather than a guess
 * each of them makes.
 *
 * This is about *sources*, not about what they hold. An enabled tag source
 * with nothing tagged is available and answers empty, which the feed says.
 */
export function useContextAvailability() {
  const tags = useSelector(selectSourceUse(CONTEXT_TAG_USE));
  const index = useSelector(selectSourceUse(CONTEXT_INDEX_USE));
  const collaborator = Boolean(useSelector(selectCollaborativeUsername));
  const permission = tags || index;
  return {
    tags,
    index,
    permission,
    availableFor: (context: 'all' | DiscoveryContext) =>
      context === 'all' || permission || (context === 'discovery' && collaborator),
  };
}
