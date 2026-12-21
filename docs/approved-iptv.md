# Approved IPTV matching

Set the server-only Render variable `SENA_IPTV_PROGRAMMES_JSON` if a broadcaster or the owner has supplied a direct HTTPS HLS channel authorized for this site's audience. Do not enter subscription tokens, credential-bearing URLs, unverified directory entries, or a full provider webpage. With no configuration the feature stays off.

The value is an object with `channels` and `programmes`. Each channel has `id`, `url` (a direct credential-free .m3u8 URL), and `authorizedForSite: true`. Each programme has `channelId`, exactly two `teams` using the Scoreline feed names, and three UTC timestamps (`YYYY-MM-DDTHH:mm:ssZ`): `eventStart` (fixture start), `from` and `until` (broadcast window, end exclusive). Refresh this curated schedule from the rights holder; there is no bulk playlist import or remote restreaming.

The player appears for a real started match only when both normalized team names, event start time and the approved channel's current programme window match exactly one entry. Ambiguity, a completed match, or an unavailable channel leaves the existing fallback intact. Playback goes directly from the broadcaster to the viewer.

## Optional automatic programme sync

Set `SENA_IPTV_GUIDE_URL` to the operator-approved broadcaster's public HTTPS JSON guide. It must return an object with a `programmes` array in the schema above. The worker refreshes on startup and every hour; its last successful schedule expires after two hours. Only the locally configured approved channels can play: remote guide entries can update the times and participants but cannot add any channel or stream URL. If the guide setting is absent, existing manual programme entries continue to work. If a configured guide is invalid or stale, no automated player is shown. No M3U proxy, cookies, authorization headers, credentialed playback or click-to-play site scraping is used.

## XMLTV guide exporter (optional)

The `Update IPTV JSON Guide` workflow runs hourly at minute 17 and supports manual runs. It skips until the repository has `SENA_EPG_XMLTV_URL` (approved direct XML/XML.GZ metadata URL) and `SENA_EPG_CHANNEL_MAP` (JSON mapping XMLTV IDs to your existing approved channel IDs). `SENA_EPG_FIXTURES_URL` is optional; the default is the same Scoring Heroes live match list used by Sena Bhai. No auth token or video URL is published. The workflow commits changed programme metadata only; do not point Render at the raw guide URL until a real guide exists and one channel has separately approved playback.

The converter uses explicit XMLTV time offsets and the fixture source's `dateTimeGMT` for event start. It includes only explicit live entries, never replays, guessed start times, or ambiguous fixtures. It accepts direct plain XML or gzip and does not follow redirects. Configuration and production activation are deliberately separate.
