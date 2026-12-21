# Approved IPTV matching

Set the server-only Render variable `SENA_IPTV_PROGRAMMES_JSON` if a broadcaster or the owner has supplied a direct HTTPS HLS channel authorized for this site's audience. Do not enter subscription tokens, credential-bearing URLs, unverified directory entries, or a full provider webpage. With no configuration the feature stays off.

The value is an object with `channels` and `programmes`. Each channel has `id`, `url` (a direct credential-free .m3u8 URL), and `authorizedForSite: true`. Each programme has `channelId`, exactly two `teams` using the Scoreline feed names, and three UTC timestamps (`YYYY-MM-DDTHH:mm:ssZ`): `eventStart` (fixture start), `from` and `until` (broadcast window, end exclusive). Refresh this curated schedule from the rights holder; there is no bulk playlist import or remote restreaming.

The player appears for a real started match only when both normalized team names, event start time and the approved channel's current programme window match exactly one entry. Ambiguity, a completed match, or an unavailable channel leaves the existing fallback intact. Playback goes directly from the broadcaster to the viewer.
