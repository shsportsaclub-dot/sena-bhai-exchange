# Approved IPTV matching

Set the server-only Render variable `SENA_IPTV_PROGRAMMES_JSON` if a broadcaster or the owner has supplied a direct HTTPS HLS channel authorized for this site's audience. Do not enter subscription tokens, credential-bearing URLs, unverified directory entries, or a full provider webpage. With no configuration the feature stays off.

The value is an object with `channels` and `programmes`. Each channel has `id`, `url` (a direct credential-free .m3u8 URL), and `authorizedForSite: true`. Each programme has `channelId`, exactly two `teams` using the Scoreline feed names, and three UTC timestamps (`YYYY-MM-DDTHH:mm:ssZ`): `eventStart` (fixture start), `from` and `until` (broadcast window, end exclusive). Refresh this curated schedule from the rights holder; there is no bulk playlist import or remote restreaming.

The player appears for a real started match only when both normalized team names, event start time and the approved channel's current programme window match exactly one entry. Ambiguity, a completed match, or an unavailable channel leaves the existing fallback intact. Playback goes directly from the broadcaster to the viewer.

## Optional automatic programme sync

Set `SENA_IPTV_GUIDE_URL` to the operator-approved broadcaster's public HTTPS JSON guide. It must return an object with a `programmes` array in the schema above. The worker refreshes on startup and every hour; its last successful schedule expires after two hours. Only the locally configured approved channels can play: remote guide entries can update the times and participants but cannot add any channel or stream URL. If the guide setting is absent, existing manual programme entries continue to work. If a configured guide is invalid or stale, no automated player is shown. No M3U proxy, cookies, authorization headers, credentialed playback or click-to-play site scraping is used.

## XMLTV guide exporter (optional)

The `Update IPTV JSON Guide` workflow runs hourly at minute 17 and supports manual runs. It skips until the repository has `SENA_EPG_XMLTV_URL` (approved direct XML/XML.GZ metadata URL) and `SENA_EPG_CHANNEL_MAP` (JSON mapping XMLTV IDs to your existing approved channel IDs). `SENA_EPG_FIXTURES_URL` is optional; the default is the same Scoring Heroes live match list used by Sena Bhai. No auth token or video URL is published. The workflow commits changed programme metadata only; do not point Render at the raw guide URL until a real guide exists and one channel has separately approved playback.

The converter uses explicit XMLTV time offsets and the fixture source's `dateTimeGMT` for event start. It includes only explicit live entries, never replays, guessed start times, or ambiguous fixtures. It accepts direct plain XML or gzip and does not follow redirects. Configuration and production activation are deliberately separate.

## Automatic Live TV (watch-guide.mjs)

Every match's Live TV panel is filled in automatically by `GET /api/watch-options?id=`:

1. Approved TV for this match (above) and the official video an admin saved.
2. Official YouTube lives of the sport's own channels (BWF, WTT, Volleyball World, ICC), matched by team names.
3. Free-TV playlists (`IPTV_PLAYLISTS`, iptv-org by default). A channel is linked only when its stream runs on the
   channel's own broadcaster or on a host listed in `IPTV_ALLOWED_HOSTS`. Relays, links that need faked headers,
   tokens, plain http and geo-blocked entries are rejected and listed with the reason under "How this match was linked".
   Linked streams are health-checked every 10 minutes; a dead one is skipped and the player moves to the next.
4. Official broadcaster buttons for India (JioHotstar, Star Sports, Sony LIV, FanCode, DD Sports, …).

Sena Bhai never plays a demo or test video in a match panel; when nothing real is available the panel says so.
Nothing is proxied or re-hosted, and no Scoring Heroes channel is used here.
