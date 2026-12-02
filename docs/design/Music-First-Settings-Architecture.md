# Music First — Settings Architecture

> Stato documentale: studio o snapshot storico; pianificazione e stato di allora superati. Per lo stato corrente: [indice](../README.md) e [roadmap](../roadmap/current.md).

Status: implementation specification; no application code or preference data
was changed to produce it. The owner has suspended 6A.7 and kept 6A.6.1
Artwork Reliability as the current implementation priority.

Companion documents:
[`Music-First-UX-Priority-Matrix.md`](Music-First-UX-Priority-Matrix.md)
prioritizes the product findings, and
[`Music-First-Implementation-Sequence.md`](../archive/2026-12-02/Music-First-Implementation-Sequence.md)
orders the proposed work and its acceptance gates.

## 1. Governing decisions

1. **Visibility is not configuration.** Normal, Advanced, Labs and Developer
   Diagnostics are presentation levels only. Do not add a persisted
   `settingsVisibility`, profile of enabled settings, replacement consent
   record, or parallel preference store.
2. **Moving a control must not change its value.** Keep the existing Redux
   slice, MMKV key, selector default, active-server scope, consent boundary and
   disconnect semantics. A hidden control is not equivalent to `false`.
3. **Privacy and safety controls remain discoverable.** An enabled external
   data use, ListenBrainz Identity Lookup, scrobble route, shared-server queue
   sync, shared now-playing use, credential, certificate, history deletion,
   diagnostic export and privacy/terms link must not disappear behind Labs or
   become unreachable when its parent is collapsed. Advanced placement is
   acceptable only with a visible status/entry point and a direct way to
   inspect or revoke it.
4. **No default changes or silent activation.** In particular, connecting an
   account is not consent to every use of that account; enabling Autoplay is
   not consent to external Autoplay; hiding a source is not revoking its use.
5. **Keep the existing source of truth.** Server configuration remains
   server-scoped, appearance remains in `settingsAppearance`, purpose
   consents remain in `settingsSources`, scrobble routing remains
   `settingsScrobbling`, and credentials remain in their current credential
   stores. This is a UI consolidation, not a persistence redesign.

### Visibility levels

| Level | Meaning |
|---|---|
| **Normal** | Everyday listening and collection tasks, plus privacy choices needed to understand or undo an active action. Reachable without knowing provider or protocol names. |
| **Advanced** | Detailed audio, appearance, server, integration and download preferences. Foldable within Settings, but every active value remains visible in a summary and has a direct route to its control. |
| **Labs** | Explicitly experimental behavior that may be incomplete or change. No Labs master preference is proposed; existing feature-specific switches remain their source of truth. |
| **Developer Diagnostics** | Event logs, request outcomes, IDs and export/clear actions. Outside the everyday listening path, but explicitly reachable and clearable. Sharing remains a separate user action. |

### Persistence/test shorthand

The keys in the tables are the existing `redux-persist` keys and fields in the
MMKV-backed store. `CredentialCache` refers to the current keystore-backed
credential store; it is not a new configuration layer.

| Test ID | Required regression coverage |
|---|---|
| **P1** | Move/collapse/reopen the control and prove the same existing selector value and stored key are used; render must not dispatch a new default. |
| **P2** | Rehydrate an existing value and an absent/legacy value; existing migrations and selector fallbacks keep the same behavior. |
| **PR** | Allow/deny/revoke the specific use; no provider request occurs without its existing consent and no unrelated consent or scrobble route changes. |
| **PB** | Keep playback intent, queue, Next, prefetch, continuation and reporting behavior unchanged when the control is hidden or moved. |
| **UX** | Verify empty, loading, offline, unreachable and error states independently; verify accessibility names and all five locales. |
| **SEC** | Confirm credentials/certificates stay in their current secure store, redaction still holds, and no secret enters logs or exported diagnostics. |
| **RT** | `settingsRoutes.test.ts` continues to find each route, its own header and a real navigation entry. |

## 2. Complete control inventory

The inventory covers persisted user settings, privacy/consent controls,
configuration forms and user-facing actions housed in Settings or directly
related Search/Queue surfaces. Ordinary entity actions (favourite, play,
download one item, queue reorder) are not preferences and are not moved by
this architecture.

### 2.1 Account, server and service connections

| Control / persisted value | Source and current surface | Default / dependency / privacy | Proposed level and consequence if hidden | Compatibility and regression |
|---|---|---|---|---|
| Add, select, remove server; active server | `servers` → account sheet and Settings profile card; `src/state/redux/slices/serversSlice.ts` | No server by default; `activeServerId` selects the scope for many settings. Removing a server also removes server-scoped state. | **Normal.** Never hide account switching or removal. Without it, users can be locked to the wrong server or unable to reach server-scoped controls. | Preserve server IDs and removal cleanup; P1, RT, SEC. |
| Server URL, username, server type and authentication | `servers.servers[]`; Settings → Server and the existing server-setup flow; `src/features/settings/server/index.tsx` | Per server. No active server means the Settings root currently returns no screen. Credentials must remain in their current storage path. | **Advanced**, with connection status visible in Normal. Hiding setup/removal prevents repairing a connection; do not hide the security state. | Preserve the server object and current auth lifecycle; P1, P2, SEC, RT. |
| Connectivity check | Transient UI state in Server, ListenBrainz, AudioMuse and downloader screens | Manual ping plus screen-entry checks; no persisted preference. | **Advanced** on service pages; a failed connection must remain visible where the user needs it. | No key migration; verify failure is not displayed as connected; UX, SEC. |
| Fallback server URLs | `servers.servers[].fallbackUrls`; Server → fallback URLs; `FallbackUrlsCard.tsx` | Empty/undefined means no fallback. Each URL is validated and unique. | **Advanced.** Hiding prevents users with failover setups from maintaining them. | Preserve existing URL list; P1, SEC. |
| Client certificate import, password-at-import, remove | Per-server client certificate store; Server, iOS only; `ClientCertificateCard.tsx` | Optional. The file and password are stored together through the current secure certificate store. The control is absent on Android because the engine implementation is absent there. | **Advanced**, never show a nonfunctional control or move the password into Redux. Hiding it breaks access to servers requiring mTLS. | Preserve existing certificate and platform gate; SEC, UX. |
| Queue sync with server | `settingsPlayback.queueSyncEnabled`; Server privacy section only when `api.queue` exists | Default `true`; communicates queue state to the server. | **Advanced, privacy-critical.** Do not hide while enabled; loss of control removes the user's way to stop sharing queue state. | Existing key/default; P1, PR, PB. |
| Server “Now Playing” shelf | `settingsHome.serverNowPlayingShelfEnabled`; Server privacy section only when `api.discovery` exists | Default `true`; gates the server-provided Home activity shelf. | **Advanced, privacy-critical.** Keep its active state and disable action discoverable. | Existing key/default and capability gate; P1, PR, UX. |
| ListenBrainz username and token | `listenbrainz.byServer[serverId].username`; token in `CredentialCache` scope `listenbrainz:<serverId>`; Connections → ListenBrainz | No account by default. Authentication is verified against the service. | **Advanced, never hide account identity, token replacement, connection state or disconnect.** Hiding blocks credential rotation and access to account-use consents. | Preserve server scoping and secure token storage; SEC, P1. |
| ListenBrainz Identity Lookup consent | `listenbrainz.byServer[serverId].metadataLookupEnabled`; ListenBrainz | Default `false`; requires authenticated account; independent of scrobbling. `metadataLookupDescription` exists in English but is not rendered by the current row. `disconnect` clears username/authentication and token but leaves this consent value persisted. | **Advanced with a visible active-consent summary; never Labs-only or hidden while enabled.** Hiding removes a privacy control. | Old records missing the field migrate/default to `false`; preserve the current disconnect behavior until owner decision. P1, P2, PR, SEC, UX. |
| ListenBrainz scrobble route | `settingsScrobbling.scrobbleRoutes[serverId].listenbrainz`; Scrobbling | Per server: `disabled`, `through-server`, `direct`. Direct requires authenticated credentials. Missing route derives from the old scrobble booleans. | **Advanced, privacy-critical.** Must remain directly inspectable; hiding risks unintended or duplicate listens. | Preserve route precedence and legacy derived behavior; P1, P2, PR, SEC. |
| ListenBrainz authentication status and legacy scrobble flag | `listenbrainz.byServer[serverId].isAuthenticated`, `.scrobbleEnabled`; Connections/Scrobbling | Authentication false; legacy `scrobbleEnabled` false. The route selector still reads the legacy flag when a server has no explicit route. | No separate UI for the legacy flag; **do not remove or reinterpret it**. Hiding the status is fine only if account readiness remains visible. | Metadata migration v2 initializes missing metadata consent false and retains route derivation; P2, PR, SEC. |
| AudioMuse URL and API token | `audiomuse.byServer[serverId].serverUrl`; token in `CredentialCache`; Connections → AudioMuse | Blank/off/unauthenticated. Successful connection sets `isEnabled=true`; there is no separate per-purpose consent switch. | **Advanced.** Do not hide that a configured service is used for similarity or its disconnect action. | Disconnect clears URL/enabled/auth and token; preserve current behavior. SEC, PR, UX. |
| Bridge URL and token | Existing Bridge connection owner in `features/external-streaming/useBridgeConnection.ts`; Connections → External Streaming | Unconfigured by default; token is secret. Used for external full-track playback, not for recommendations alone. | **Advanced** setup; the experimental playback option remains in Labs. Keep connection status, token replacement and disconnect discoverable. | Reuse current store and credential handling; no additional credentials or persisted switch. SEC, PB. |
| Downloader URL and API key | `downloaders.byServer[serverId][provider].serverUrl`; API keys in `CredentialCache`; Connections → Lidarr, slskd, SoulSync | Blank/unconnected by default; all three require URL + API key. | **Advanced.** Hiding setup prevents Get/acquisition and credential rotation. | Preserve per-server scope and the existing key store; SEC, P1. |
| Downtify URL | `downloaders.byServer[serverId].downtify.serverUrl`; Connections → Downtify | Blank/unconnected; no API credential exists. “Authenticated” means the endpoint answered, not that a key was accepted. | **Advanced.** Do not invent a key field or imply authentication. | Preserve keyless model; SEC, UX. |
| slskd format, minimum bitrate and free-slot preference | `downloaders.byServer[serverId].slskd.preferences.{preferredFormat,minBitrateKbps,preferFreeSlot}`; slskd settings | `auto`, `0` (any bitrate), `true`; shown only after connection. | **Advanced.** Hiding makes acquisition behavior harder to control, but must not reset preferences on disconnect. | Missing preference keys fall back to `DEFAULT_SLSKD_PREFERENCES`; P1, P2. |
| Lidarr default quality profile | `downloaders.defaultsByServer[serverId].lidarrDefaultQualityProfileId`; Lidarr settings and Get review | Undefined means Lidarr's own default (profile ID 1); only offered when connected and profiles are available. | **Advanced.** Hiding falls back to Lidarr default, not to an app-selected profile. | Keep per-server value and undefined semantics; P1, P2. |
| Default album/track acquisition provider | `downloaders.defaultsByServer[serverId].defaultAlbumProvider`, `.defaultTrackProvider`; Get review sheet | Undefined means ask each time; written only when the user explicitly selects “save as default”. | **Advanced.** Hiding returns to ask-each-time; it must not silently choose a downloader. | Preserve undefined and per-server scope; P1, P2, SEC. |

### 2.2 External-source uses, Search and Home

Every `settingsSources.uses[<source>.<purpose>]` value is **false when absent**.
The address `settingsSources.serverUrls.musicbrainz` is separate from consent:
an address alone sends no request. The public MusicBrainz endpoint is the
default when no address is set. The current Settings UI lists only sources
available in the build. Last.fm uses a build-time API key; its control must not
be shown if that build has no key.

| Control / key | Current surface and purpose | Dependency / data disclosure | Proposed level and consequence if hidden | Compatibility and regression |
|---|---|---|---|---|
| `lastfm.artistInfo` | Settings → Metadata; Last.fm artist info | Sends artist names; no account. Requires the build's Last.fm key. | **Advanced; keep active consent discoverable.** Hiding prevents revocation. | Missing means off; legacy Last.fm switch import may preserve opt-in. PR, SEC. |
| `coverartarchive.artwork` | Settings → Metadata; release artwork | Sends album/artist names to find covers; no account. | **Advanced; keep consent discoverable.** Hiding can make users think artwork is local-only. | Missing means off; legacy mapping preserves enabled CAA. PR, UX. |
| `deezer.artwork` | Settings → Metadata; artwork fallback | Sends album/artist names to find covers. | **Advanced; keep consent discoverable.** | Missing means off; legacy mapping preserves enabled Deezer artwork. PR, UX. |
| `radiobrowser.artwork` | Settings → Metadata; radio logos | Sends station name and stream URL. | **Advanced; keep consent discoverable.** The stream URL can identify a user-configured station. | Missing means off; no broad discovery switch should enable it. PR, SEC. |
| `lrclib.lyrics` | Settings → Metadata; lyrics | Sends song title and artist name; no account. | **Advanced; keep consent discoverable.** | Missing means off; old lyrics-source import preserves an existing opt-in. PR, SEC. |
| `listenbrainz.similarArtists` | Settings → Pages and Home tier | Sends artist names to MusicBrainz for IDs, then IDs to ListenBrainz; connected username may be sent. | **Advanced; keep consent discoverable.** | Missing means off; legacy discovery import preserves this use. PR, SEC, UX. |
| `listenbrainz.songRadio` | Settings → Pages; Similar Recordings for Song Radio | Sends a recording ID to ListenBrainz Labs; it is distinct from the Similar Artists and Home uses. | **Labs plus an always-visible consent state.** Hiding the feature is acceptable only if the existing opt-in can still be reviewed/revoked. | Missing means off; never infer opt-in from account or scrobbling. PR, SEC, PB. |
| `lastfm.similarArtists` | Settings → Pages; similar artists | Sends artist names; no account. | **Advanced; keep consent discoverable.** | Missing means off; legacy Last.fm opt-in can carry this use forward. PR, SEC. |
| `deezer.similarArtists` | Settings → Pages; similar artists | Sends artist names. Recommendations may depend on similar artists being enabled. | **Advanced; keep consent discoverable.** | Missing means off; legacy Deezer discovery import preserves old intent. PR, SEC, UX. |
| `deezer.popularTracks` | Settings → Pages; popular tracks | Sends artist names; provider returns catalogue results. | **Advanced; keep consent discoverable.** | Missing means off; legacy discovery import preserves old intent. PR, SEC. |
| `deezer.previews` | Settings → Pages; previews | Sends track/artist identity to request a preview. | **Advanced; keep consent discoverable.** | Missing means off; no autoplay or account setting implies this consent. PR, SEC, PB. |
| `deezer.recommendations` | Settings → Pages; catalogue recommendations | Can depend on `similarArtists` for seed-based results; dependency is advisory because album recommendations can work without a similar-artist step. | **Advanced; keep consent discoverable.** | Missing means off; preserve separate consent and advisory dependency. PR, SEC, UX. |
| `listenbrainz.homeShelves` | Settings → Home and source details; ListenBrainz Home content | Requires account for made-for-you mixes; similar-artist shelf has its own source use. Username/data disclosures are in the source detail sheet. | **Advanced; show account-missing and consent states beside the tier.** | Missing means off; old discovery permission is imported without changing the user’s choice. PR, SEC, UX. |
| `deezer.homeShelves` | Settings → Home and source details; Deezer Home content | Keyless catalogue requests; separate from Deezer Search and Pages uses. | **Advanced; keep consent discoverable.** | Missing means off; old discovery permission can preserve the previous broad choice. PR, SEC. |
| `deezer.search` | Settings → Search, Search filter prompt | Sends the query to Deezer. Enabling from Search uses the existing purpose-specific consent prompt. | **Normal contextual prompt plus Advanced settings. Never hide/reuse another Deezer consent.** | Missing means off; `sourceIds: null` means all currently enabled sources, not permission to enable one. PR, SEC, UX. |
| `musicbrainz.search` | Settings → Search, Search filter prompt | Sends query text and artist names for ID lookup. Custom server URL is not consent. | **Normal contextual prompt plus Advanced settings; always revocable.** | Missing means off; MusicBrainz 503 must not be interpreted as no match. PR, SEC, UX. |
| Provider disclosure / stop using provider | Shared source details sheet from Metadata, Pages, Home and Search; `SOURCES.*.sendsKey`, `stopUsingSource` | Shows provider-level data disclosure and every purpose switch; “Stop using” removes all uses for that provider, but not its server URL. | **Advanced with in-context Normal access at the point of enabling. Never hide provider attribution/disclosure when relevant.** | Keep each purpose independent; verify the source-specific request fields against the disclosure strings in all five locales. PR, SEC, UX. |
| Custom MusicBrainz server URL | `settingsSources.serverUrls.musicbrainz`; source details → server address | Optional; checked before saving. Saving the address alone sends nothing. | **Advanced.** Hiding the URL while a user relies on it breaks their intended source without making the consent state clear. | Empty restores public server; preserve address independently of use consent. P1, PR, SEC. |
| Search scope | `settingsSearch.searchScope`; Search settings | Default `server`; `client` searches the on-device index. | **Normal.** Hiding changes search behavior only if the control is removed; do not reset. | Existing key/default; P1, P2, UX. |
| Search result scope | `settingsSearch.resultScope`; Search filter sheet | Default `all`; choices `all`, `library`, `other`. | **Normal.** Hiding prevents the user choosing a library-only search. | Preserve v2 migration default `all`; P1, P2, UX. |
| Search source selection | `settingsSearch.sourceIds`; Search filter sheet | Default `null` = whichever sources are enabled. Selecting a source does not enable its consent; enabling prompts for its Search use. | **Normal.** Hiding can silently change which enabled sources are queried. | Preserve `null` semantics, including later-enabled sources; PR, P1, UX. |
| Search entity types | `settingsSearch.entityTypes`; Search filter sheet | Default `song, album, artist`; playlist is currently library-only and not a `SearchEntityType` for external sources. | **Normal.** Hiding removes result-type control; do not silently add remote playlist support in a UI-only change. | Search v2 migration preserves prior choices and adds song. Playlist scope requires owner decision and Studio UI 2.0 implementation; P1, P2, UX. |
| Home shelf length | `settingsHome.homeShelfLength`; Home settings | Default `standard` (10); `compact` 6, `generous` 14. | **Advanced.** Hiding restores no value; preserve selected layout. | Missing/unknown resolves to standard; P1, P2, UX. |
| Home shelf visibility and order | `settingsHome.homeShelfVisibility[id]`, `.homeShelfOrder[tier]`; Home settings | Visibility absent = visible; order absent = product default. Current local tiers: Quick Picks, Continue Playing, Recently Played, Recently Added, Most Played, Server Random, Server Now Playing, Local Mix. ListenBrainz: Similar Artists for You and three Created For mixes; Deezer: Top Artists and Charts. Source gates remain independent. | **Advanced.** Hiding makes intentional exclusions/order inaccessible; it must not toggle the source consent. | Additive selectors retain unknown/absent keys; P1, P2, UX, PR. |
| Server Home-section master | `settingsHome.homeServerSectionsEnabled`; read by `Explore` through `selectHomeServerSectionsEnabled`; Home settings currently has no master control | Default `true`; gates the whole server tier. Reducer setter exists but is not exported. A persisted `false` can suppress server Home sections even when their individual switches are on. | **Advanced, currently hidden.** Either expose the existing setting or formally retire it only after confirming legacy values; do not invent a second server-shelf switch. | Preserve any stored false until owner decides; test true/false rehydration and independent shelf switches. P1, P2, UX. |
| Unified recommendations visibility | Read as `homeShelfVisibility.unifiedRecommendations` by `Explore`; no standalone state field, no current settings row or writer | Default visible unless that generic map contains `false`. `TIERS` does not list this shelf. | **Advanced, currently not configurable.** Owner must decide whether it is intentionally mandatory or should reuse `setHomeShelfVisibility`; do not add a new boolean. | Preserve an existing map value either way; test absent/true/false and no default dispatch. P1, P2, UX. |
| Server sync status and manual sync | `settingsSync.lastSyncedAtByServer`; Library settings | Timestamp absent means never synced; refresh action is transient. | **Normal.** Hiding the action impairs recovery when the collection is stale. | Per-server timestamp; no new preference. UX, RT. |
| Sync on app start | `settingsSync.syncOnAppStart`; Library settings | Default `true`. | **Advanced.** Hiding retains the value but prevents user control over network/background work. | Preserve key/default and sync behavior; P1, P2, PR. |

#### Search/playlists decision

The local index currently returns playlists independently of the external
entity-type filter. `SearchEntityType` is intentionally `song | album |
artist`; remote playlist search is not supported. The persisted Search history
can remember a playlist that the user opened, which is not the same as
searching remote playlists. Studio UI 2.0 lists Playlists as a unified Search
type. Do not add a playlist checkbox alone until product decides whether it
filters local results, remote results, or both.

### 2.3 Playback, download and personal listening controls

| Control / persisted value | Source and current surface | Default / dependency / privacy | Proposed level and consequence if hidden | Compatibility and regression |
|---|---|---|---|---|
| Wi-Fi stream quality | `settingsPlayback.wifiStreamQuality`; Player → Streaming Quality | `original`; shown when the adapter supports transcodes. | **Advanced.** Hiding retains current quality but removes bandwidth/quality control. | Existing `AudioQuality` enum; P1, P2, PB. |
| Cellular stream quality | `settingsPlayback.cellularStreamQuality`; Player → Streaming Quality | `high`; same transcode capability gate. | **Advanced.** Hiding may leave unexpectedly high mobile data use. | Preserve default/value; P1, P2, PB. |
| Preferred codec | `settingsPlayback.preferredCodec`; Player | `mp3`; Opus choice appears only when both server and device support it. | **Advanced.** Hiding is safe only while keeping effective codec behavior unchanged. | Preserve codec selector and platform capability check; P1, P2, PB. |
| Download quality | `settingsPlayback.downloadQuality`; Library | `high`; options low/medium/high/original. | **Advanced.** Hiding can affect storage and bandwidth expectations. | Preserve existing value/default; P1, P2, PB. |
| General Autoplay | `settingsPlayback.autoplayEnabled`; Player and Queue | Default `true`; recommendation behavior depends on available similarity service/source and current playback context. Queue switch is a view of the same setting, not another key. | **Normal.** Never hide the effective state from both Player and Queue. | Same key at both surfaces; test toggling either immediately updates the other and does not alter external consent; PB, UX. |
| External Autoplay | `settingsPlayback.externalAutoplayEnabled`; Player, labeled experimental | Default `false`; additionally depends on general Autoplay, configured Bridge, an eligible seed, source permissions, service availability and playback state. | **Labs**, with effective state/status visible when relevant. Do not create a Labs master toggle; do not imply that general Autoplay enables it. | Selector defaults missing values to false; preserve independent key/default and queue; PB, PR, P2, UX. |
| Resume long tracks | `settingsPlayback.resumeLongTracksEnabled`; Player | Default `true`; applies to long tracks (currently songs at least 20 minutes); podcasts have their own bookmark behavior. | **Advanced.** Hiding changes whether long listening resumes at its position. | Preserve key/default; PB, P2. |
| Show queue controls: speed, jump, volume, rating | `settingsPlayback.showPlaybackSpeed`, `showJumpButtons`, `showVolumeSlider`, `showRating`; Appearance → Player | Defaults respectively `false`, `false`, `false`, `true`. Rating is shown only when the adapter exposes ratings. | **Advanced** visual preferences; do not remove a stored preference when the server temporarily lacks ratings. | `showRating` absent defaults true; preserve capability gating; P1, P2, PB, UX. |
| Remembered playback speed | `settingsPlayback.playbackSpeeds[profile]`; player speed control | No stored override means profile's normal default (1×). Each listening profile is clamped by `clampSpeed`; not a separate Settings toggle. | **Advanced** through the player control. Hiding speed UI must not erase saved profile rates. | Preserve per-profile values; PB, P1, P2. |
| Crossfade duration and segues | `settingsPlayback.crossfadeSeconds`, `.crossfadeAlways`; Player → Audio | `0` seconds and `false`; duration 0 means off. | **Advanced.** Hiding must not enable a crossfade or reset the user's value. | Existing engine/player behavior and ephemeral-resource protections; PB, P1. |
| Equalizer enabled, gains and custom curve | `settingsPlayback.equalizerEnabled`, `.equalizerGains`, `.equalizerCustomGains`; Player → Equalizer | Enabled `true`, ten flat zero bands, no custom curve yet. Disabling sends flat audio but retains the saved curve. | **Advanced.** Hiding must retain both enable state and custom curve. | Missing enabled key defaults true; selector reconstructs old custom curve from non-preset gains. P1, P2, PB. |
| Loudness normalization and preamp | `settingsPlayback.loudnessNormalization`, `.loudnessPreampDb`; Player → Audio | `false`, `0 dB`; shown only when server advertises loudness data. Preamp clamps to −15…+15 dB. | **Advanced.** Hiding while the capability is absent must not change the stored value. | Preserve server capability gate and selector values; P1, P2, PB. |
| Clear player stream cache | No preference key; Player action through `PlayerBackend.clearCache()` | Confirmation required; cache is separate from offline downloads. | **Advanced / Storage.** Hiding makes device-space recovery harder; do not label it as deleting downloads or history. | Test it clears the active backend's cache only; PB, UX. |
| Auto-download new songs | `settingsDownloads.autoDownloadNewSongs`; Library → Downloads | Default `false`; initiated after sync. | **Advanced, cost-sensitive.** Hiding removes control over automatic network/storage use. | Preserve false default; PR, P1, P2. |
| Wi-Fi-only downloads | `settingsDownloads.downloadOnWifiOnly`; Library → Downloads | Default `true`; protects mobile data, especially with auto-download. | **Advanced, safety-sensitive.** Keep a summary if hidden; hiding must not turn it off. | Preserve true default; test manual and automatic download paths; PR, P1, P2. |
| Library scope selection | Active server's existing library-scope fields in `servers[].auth`; Library settings | Empty selected IDs means all libraries. Multi-select; change triggers a sync. | **Advanced.** Hiding can make the visible library appear incomplete without explanation. | Preserve server auth shape and all-libraries sentinel; P1, P2, UX. |
| Pending offline mutations: retry/discard | `offlineMutations` persisted operational queue; Library settings, only while pending | No preference/default. Retry applies queued mutations; discard is destructive and confirmed. | **Normal when pending.** Hiding blocks recovery and may conceal changes not yet sent. | Preserve queue and per-server scope; test retry/discard and no accidental delete; UX, SEC. |
| Import local files | No preference key; Library settings, only for local server | User-selected files copied into private app library; requires explicit file-picker action. | **Normal in the local Library empty state**, even though current entry is in Advanced Settings. Hiding blocks adding music after onboarding. | Keep scoped file-picker permissions and no broad device scan; UX, SEC, RT. |
| Local listening history and its deletion | `listening` events/rollups; Listening screen in Settings | Empty by default. All-time/recent figures and the listener model are local; “Delete listening history” clears events and rollups, not server-owned statistics that may return on sync. | **Normal privacy control; never hide deletion or its scope.** Hiding it prevents erasure of local profile data. | Clear all local rollups; ensure legacy stats do not re-seed after deletion; P1, PR, UX. |
| Search history and deletion | `searchHistory.byServer[serverId]`; Search recent queries/entities | Empty by default; bounded to 10 queries and 12 opened entities per kind. Can include typed query text and external entity metadata. | **Normal privacy control** in Search. Hiding clear/remove makes search terms hard to erase. | Preserve server scope and normalization; clear should remove the selected server's entries only; PR, P1, UX. |
| Scrobble route: Last.fm | `settingsScrobbling.scrobbleRoutes[serverId].lastfm`; Scrobbling | `disabled` or `through-server`; no direct Last.fm route in this release. Missing entries derive from `serverScrobbleEnabled` (default true). | **Advanced, privacy-critical.** Keep visible with a clear description of what this server actually does. | Do not migrate absent routes; preserve through-server/disabled semantics and warning about duplicate external forwarders; PR, SEC, P2. |
| Scrobble route: ListenBrainz | `settingsScrobbling.scrobbleRoutes[serverId].listenbrainz`; Scrobbling | `disabled`, `through-server`, `direct`; legacy direct-LB boolean wins when deriving an absent route. `through-server` may mean scrobble or mark-as-played depending on adapter. | **Advanced, privacy-critical.** Must remain inspectable and distinct from metadata lookup. | Preserve per-server route and no-double-route invariant; PR, SEC, P2, PB. |
| Legacy scrobble booleans | `settingsScrobbling.serverScrobbleEnabled` (default true); `listenbrainz.byServer[].scrobbleEnabled` (default false) | No current independent toggles; selectors use them only when an explicit route is absent. New route setting overrides derived value. | Not a new UI control. Do not delete while legacy server records depend on it. | Test old server with absent route and fresh server; P2, PR. |

### 2.4 Appearance and accessibility

The appearance slice uses the MMKV key `settingsAppearance`. Most visual
fields are in `profiles[n].theme`; `liveAccent` is runtime-only and blacklisted
from persistence. `migrateAppearance` carries older loose appearance fields
and custom themes forward. Do not flatten profiles or create a second theme
configuration for visibility.

| Control / key | Current surface | Default / dependency | Proposed level and consequence if hidden | Compatibility and regression |
|---|---|---|---|---|
| Theme profile list and active profile (`profiles`, `activeProfileId`) | Appearance root → profile selector; add, rename, delete, switch | One uneditable Yuzic default profile; new profile copies current look. | **Advanced, but retain current profile name in a summary.** Hiding switch/edit controls locks users into the active look. | Preserve all profile IDs, custom themes, active selection and default-profile protection; P1, P2, UX. |
| Light/dark/system mode (`themeMode`) | Appearance → Colours | Default `system`. | **Normal.** Losing it can force the wrong scheme. | Same key/default; P1, P2, UX. |
| Accent color and follow-cover accent (`theme.accent`, `.accentFromCover`) | Appearance → Colours | First theme preset; cover-following false. | **Advanced.** Hiding preserves appearance but makes an active cover-derived accent hard to stop. | Preserve accent and follow flag separately; use existing cover extraction cache; P1, P2, UX. |
| Light/dark palette seeds (`theme.palettes.light/dark.{background,card,text}`) and reset | Appearance → Colours | Existing default palettes. Three seeds per scheme derive the other colors; reset restores palettes only, not the accent. | **Advanced.** Hiding cannot rewrite user colors or reset them. | Preserve both schemes and `derivePalette`; tests retain contrast and current values; P1, P2, UX. |
| Cover tint (`theme.surface.coverTint`) | Appearance → Colours | Default `true`; affects detail surfaces, not whether artwork lookup is allowed. | **Advanced.** Hiding must not change artwork source consent or cover tint. | Preserve theme migration and selector default; P1, P2, UX. |
| Background kind/image/crop (`theme.surface.background`) | Appearance → Background | Default `none`; choices none, user photo or current cover. Photo URI is app-owned; crop defaults centered at zoom 1. | **Advanced.** Hiding must not delete user image files or make another profile's background disappear. | Preserve profile-aware image reference counting and old no-crop fallback; P1, P2, SEC, UX. |
| Background scope (`theme.surface.backgroundScope`) | Appearance → Background | Default `tabs`; choices tabs/everywhere. | **Advanced.** Hiding leaves current scope; no migration to a new default. | Legacy `home` normalizes to `tabs`; P2, UX. |
| Background blur and dim (`theme.surface.backgroundBlur`, `.backgroundDim`) | Appearance → Background | Default 24 and 0.6; displayed when background is not none. | **Advanced.** Hide only the controls; do not change the stored veil or blur. | Normalize old theme with defaults; P2, UX. |
| Text scale (`theme.shape.textScale`) | Appearance → Layout | Default 1; choices 0.9, 1, 1.15, 1.3, in addition to system scaling. | **Normal accessibility control** or immediately discoverable under Appearance; never bury in Labs. | Missing theme field defaults to 1; preserve scaled leading; P1, P2, UX. |
| List density (`theme.shape.density`) | Appearance → Layout | Default density; choices compact/default/spacious. | **Advanced**, with a direct route from collection layout if hidden. | Theme normalization restores default; P1, P2, UX. |
| Corner radius (`theme.shape.radius`) | Appearance → Layout | Default radius; choices sharp/default/rounded. | **Advanced.** Hiding preserves current value. | Existing theme selector fallback and migration; P1, P2, UX. |
| Grid column count (`gridColumns`) | Appearance → Layout | Default 3; selectable 2–5. | **Advanced.** Hiding leaves current grid unchanged. | Preserve integer and window-layout behavior; P1, P2, UX. |
| Grid/list collection modes (`isGridView`, `libraryViewModes`) | Appearance → Layout and collection view controls | Global legacy fallback true; collection defaults: playlists/albums/artists grid; tracks/downloaded/wants/radio list. Missing per-kind key uses that kind's default. | **Advanced** and contextual collection toggle. Hiding must not collapse all kinds to one global mode. | Preserve per-collection overrides and additive fallback; P1, P2, UX. |
| Source headers (`showSourceHeaders`) | Appearance → Layout | Default `true`. | **Advanced.** If hidden, provider attribution must still be available where privacy, provenance or terms require it. | Preserve setting but never let it suppress required consent/source disclosure; P1, P2, PR. |
| Player layout (`theme.components.playerLayout`) | Appearance → Player | Default `artwork`; choices artwork/fullWidth/compact. | **Advanced.** Hiding keeps the current layout. | Theme normalization defaults; P1, P2, UX. |
| Player control visibility: speed/jump/volume/rating | `settingsPlayback.showPlaybackSpeed`, `.showJumpButtons`, `.showVolumeSlider`, `.showRating`; Appearance → Player | Defaults false/false/false/true; ratings capability-gated. | **Advanced.** Hiding must not change control layout or stored preferences. | Legacy rating defaults true; P1, P2, PB. |
| Quality badge (`showQualityBadge`) | Appearance → Player | Default `false`. | **Advanced.** Hiding leaves current display behavior. | Preserve value; P1, P2, UX. |
| Mini-player action (`playingBarAction`) | Appearance → Player | Default `skip`; choices are defined by `PLAYING_BAR_ACTIONS` and may be capability-gated. | **Advanced.** Hiding must not replace the action with another. | Preserve selected action and handle unavailable actions consistently; P1, P2, PB. |
| Dock surface/shape/tab labels (`theme.components.dock`, `.dockShape`, `.tabLabels`) | Appearance → Dock | Default solid, edge, labels off. | **Advanced**, except labels are an accessibility aid and must remain findable. | Preserve profile theme values; P1, P2, UX. |
| Language (`language`) | Appearance root → language selector | Default English; supported `en`, `it`, `fr`, `ja`, `zh`. | **Normal.** Never hide the language selector only behind an untranslated/technical route. | Preserve locale and all five translation bundles; UX, P1. |
| Haptics (`hapticsEnabled`) | Appearance → Dock | Default `true`. | **Advanced.** Hiding keeps current behavior. | Preserve default and value; P1, P2, UX. |
| Respect reduced motion (`respectReducedMotion`) | Appearance → Dock | Default `true`; follows system reduce-motion preference when enabled. | **Normal accessibility control** or directly discoverable; do not place exclusively in Labs. | Preserve system behavior and stored choice; P1, P2, UX. |

### 2.5 Operational actions and diagnostics

| Control / key | Current screen | Proposed level and consequence if hidden | Compatibility and regression |
|---|---|---|---|
| Listening summary and “Delete listening history” | Settings → Listening; `listening` slice, local-only event log and rollups | Summary **Normal**; deletion is a **Normal privacy action** and must not be removed by collapsing settings. Explain that server-reported play counts are owned by the server and may return after sync. | Deletion clears local events/rollups and must not re-seed legacy counters. PR, P1, UX. |
| Recent Search entry remove/clear | Search screen; `searchHistory.byServer[serverId]` | **Normal privacy action.** Hiding clear makes typed searches and opened-entity history hard to erase. | Preserve per-server clear, entity normalization and bounds. PR, P1, UX. |
| Diagnostics records, share, clear | Settings → About → Diagnostics; diagnostics store, no preference key | **Developer Diagnostics.** Share is an explicit export of logs that can include song titles and failed endpoints; clear removes in-memory and persisted records. Keep data preview, clear and explicit OS share action. | No credentials/host in export; preserve scrubbing and clear semantics. SEC, PR, UX. |
| Privacy policy and Terms | Settings → About; URL constants | **Normal / About.** Never make these disappear behind an experimental setting. | Keep URLs and route reachable; RT, UX. |
| Onboarding “discovery asked” state | `settingsOnboarding.onboardingDiscoveryPrompted`; onboarding flow only | Default false; flow-control flag, not a consent. Actual purpose consents are the `settingsSources.uses` keys. | Preserve ask-once behavior; prompt state must never substitute for the actual individual consents. P2, PR. |
| Cache/storage display and downloaded-item management | Library screens, not an independent settings preference | Normal for storage usage/deletion; player stream cache clear remains Advanced. Do not duplicate the Downloads screen in Settings. | Preserve separate caches, downloads and history; UX, PB. |

## 3. Exact current findings requiring owner decisions

1. **Identity Lookup after disconnect:** its per-server consent persists when
   ListenBrainz is disconnected; the credential is removed and the request
   cannot run, but reconnect makes the retained consent effective again.
   Decide whether this is intended consent retention or whether disconnect
   should clear it. Until approved, preserve current behavior and explain it.
2. **`homeServerSectionsEnabled`:** default true, read by Home to gate the
   complete server tier, and can be false in persisted state. Its reducer
   setter is not exported and there is no current UI writer. Decide to expose
   this existing value or retire the gate after checking legacy storage.
3. **`unifiedRecommendations`:** not a standalone slice field. `Explore`
   reads `homeShelfVisibility.unifiedRecommendations`, defaults it visible,
   and current Home Settings does not list it. There is no current explicit
   writer. Decide whether this is mandatory or should be managed through the
   existing generic shelf-visibility action.
4. **Search playlists:** playlists are local-index results, while the
   external Search filter deliberately has only song/album/artist. Decide
   whether Studio UI 2.0 adds a local-only playlist filter or a universal
   type filter; do not imply remote playlist support.
5. **Data disclosure wording:** the ListenBrainz source disclosure says a
   connected username can be sent, while the onboarding discovery copy says
   only artist/album/track names leave the device. Confirm the exact request
   fields per feature and approve corrected copy; no broader permission is
   implied by this correction.
6. **Settings before server selection:** the Settings root returns `null`
   without an active server, even though Appearance and language are
   device-level choices. Decide whether Studio UI 2.0 should expose device
   settings before server setup.
7. **6A baseline evidence:** the handover `07-CURRENT-STATE.md` is a
   historical 6A.4-W snapshot and `project-state.json` still says 6A.1. The
   owner now identifies 6A.6.1 as active and 6A.7 as suspended. These three
   documents do not prove the installed build or current device settings.
   Keep the owner directive authoritative for sequencing, but update evidence
   only after the APK/device baseline is verified.

## 4. Compatibility and release gates

- Do not alter Redux keys, MMKV migrations, defaults, or server scoping as a
  side effect of moving controls.
- Existing migrations to preserve include appearance v1/profile migration,
  Search v2, purpose-specific source-use import v1, ListenBrainz v2 metadata
  consent defaulting to false, and read-time legacy scrobble-route derivation.
- No render-time default dispatch, new broad source permission, automatic
  scrobble route, credential duplication, or "enable all Labs" action.
- Update all five locale files (`en`, `it`, `fr`, `ja`, `zh`) for every changed
  user-facing string. Keep provider names and technical details available in
  Advanced/Diagnostics, not as the only description of normal behavior.
- Validate with existing targeted state, screen, migration, consent, route,
  Search, artwork, autoplay and playback tests, then the documented CI gates
  before any implementation is considered complete.
