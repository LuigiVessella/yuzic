import { fetchWithTimeout } from '@/providers/http/fetchWithTimeout';
import type { ListenBrainzConfig } from './config';

type ListenBrainzMetadataLookup = {
  recordingMbid?: string;
  artistMbids: string[];
  artistCreditName?: string;
  recordingName?: string;
  releaseMbid?: string;
  releaseName?: string;
};

type LookupBody = {
  recording_mbid?: unknown;
  artist_mbids?: unknown;
  artist_credit_name?: unknown;
  recording_name?: unknown;
  release_mbid?: unknown;
  release_name?: unknown;
};

const MBID = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;

export async function lookupListenBrainzMetadata(
  config: ListenBrainzConfig,
  identity: { title: string; artist: string; album?: string },
  signal?: AbortSignal,
): Promise<ListenBrainzMetadataLookup | null> {
  const params = new URLSearchParams({
    recording_name: identity.title,
    artist_name: identity.artist,
  });
  if (identity.album) params.set('release_name', identity.album);
  params.set('metadata', 'true');
  const response = await fetchWithTimeout(`https://api.listenbrainz.org/1/metadata/lookup/?${params}`, {
    signal,
    headers: {
      Accept: 'application/json',
      Authorization: `Token ${config.token}`,
    },
  });
  if (!response.ok) throw new Error(`ListenBrainz HTTP ${response.status}`);
  const body = await response.json() as LookupBody | null;
  if (!body || typeof body !== 'object') return null;
  const artistMbids = Array.isArray(body.artist_mbids)
    ? body.artist_mbids.filter((id): id is string => typeof id === 'string' && MBID.test(id))
    : [];
  const recordingMbid = typeof body.recording_mbid === 'string' && MBID.test(body.recording_mbid)
    ? body.recording_mbid : undefined;
  return {
    recordingMbid,
    artistMbids,
    artistCreditName: typeof body.artist_credit_name === 'string' ? body.artist_credit_name : undefined,
    recordingName: typeof body.recording_name === 'string' ? body.recording_name : undefined,
    releaseMbid: typeof body.release_mbid === 'string' && MBID.test(body.release_mbid) ? body.release_mbid : undefined,
    releaseName: typeof body.release_name === 'string' ? body.release_name : undefined,
  };
}
