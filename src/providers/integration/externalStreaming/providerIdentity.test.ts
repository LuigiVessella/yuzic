import { providerIdentityOf } from './providerIdentity';

describe('providerIdentityOf', () => {
  it('addresses a track by its streaming id when it has one', () => {
    expect(providerIdentityOf({ deezerId: '12345', isrc: 'USUM7100001' })).toEqual({
      provider: 'deezer',
      trackId: '12345',
      isrc: 'USUM7100001',
    });
  });

  it('falls back to a recording mbid, never to a release one', () => {
    // The hub acquires a track. A release or release-group mbid names a
    // container, so offering it as a track id would be a Get for the wrong thing.
    expect(providerIdentityOf({ mbid: 'rec-1' })).toEqual({
      provider: 'musicbrainz',
      trackId: 'rec-1',
      musicBrainzRecordingId: 'rec-1',
    });
    expect(providerIdentityOf({ mbid: 'mbid-1', mbidType: 'release' })).toBeNull();
    expect(providerIdentityOf({ mbid: 'mbid-1', mbidType: 'release-group' })).toBeNull();
  });

  it('refuses to build a Get from an ISRC alone', () => {
    // §3: no usable provider identity, so the Want stays a Want and no request is
    // made. An ISRC identifies a recording but is not an id this hub takes as one.
    expect(providerIdentityOf({ isrc: 'USUM7100001' })).toBeNull();
  });

  it('takes the streaming id over a recording mbid when both are present', () => {
    expect(providerIdentityOf({ deezerId: '9', mbid: 'rec-1' })?.provider).toBe('deezer');
  });

  it('names nothing about an entity that carries no ids at all', () => {
    expect(providerIdentityOf(undefined)).toBeNull();
    expect(providerIdentityOf({})).toBeNull();
    expect(providerIdentityOf({ deezerId: '' })).toBeNull();
  });
});
