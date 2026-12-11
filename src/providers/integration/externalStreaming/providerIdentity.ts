/**
 * Whether this track can be asked for by name, and by which name.
 *
 * The Hub addresses an acquisition by a provider and that provider's id —
 * `deezer`/12345, not "the song that sounded like this". A want stores
 * `ExternalIds`, and those are supplied by whichever provider the record was
 * browsed from, so many a listener has are an ISRC, an MBID, or nothing at all.
 * This decides, once, what counts as addressable.
 *
 * Deezer first: its numeric id is what SoulSync searches on, so it is the one
 * identity the Hub's pipeline turns around fastest. A MusicBrainz *recording*
 * id comes next, and only a recording — `mbidType` says which of the three an
 * mbid is, and handing the Hub a release id as a track id would acquire the
 * wrong thing confidently.
 *
 * An ISRC is not an address. It is carried in the payload as corroboration for
 * a request built on one of the two ids above, and on its own it yields null:
 * a Get built on a bare ISRC would be the Hub guessing at a track the same way
 * a title-only search does, which is the thing this contract exists to avoid.
 * So a want with only an ISRC stays a want, which is the honest outcome and the
 * one §3 of the Wishlist brief asks for.
 */
import type { ExternalIds } from '@/domain/identity/ExternalIds';

/** The identity half of an acquisition payload. */
interface ProviderIdentity {
  provider: 'deezer' | 'musicbrainz';
  trackId: string;
  musicBrainzRecordingId?: string;
  isrc?: string;
}

/**
 * The addressable identity for a track, or null when there is none.
 *
 * Pure and total: nothing here throws, because "no identity" is an ordinary
 * state of a browsed record and every caller has to handle it anyway — the Get
 * affordance is absent, the Want is not.
 */
export function providerIdentityOf(externalIds: ExternalIds | undefined): ProviderIdentity | null {
  if (!externalIds) return null;
  const { deezerId, mbid, mbidType, isrc } = externalIds;
  const support = {
    ...(isrc ? { isrc } : {}),
    ...(mbid && mbidType !== 'release' && mbidType !== 'release-group' ? { musicBrainzRecordingId: mbid } : {}),
  };
  if (deezerId) return { provider: 'deezer', trackId: deezerId, ...support };
  if (mbid && mbidType !== 'release' && mbidType !== 'release-group') {
    return { provider: 'musicbrainz', trackId: mbid, ...support };
  }
  return null;
}
