# Exchange odds (optional / read-only)

With `SENA_ODDS_API_URL` unset, the existing demo engine and demo point actions remain unchanged. When set, exchange mode is read-only and demo point placement is disabled on both the browser and server; existing records and settlement are unchanged. Exchange quotes are never used with the demo settlement engine.

Configuration on the server:
- `SENA_ODDS_API_URL`: an approved HTTPS odds endpoint, no key or token in the URL. With The Odds API use a real cricket sport key from its sports list, the appropriate region and `markets=h2h&oddsFormat=decimal`. The generic cricket group is not a sport key.
- `SENA_ODDS_API_KEY`: optional provider credential, sent as `x-api-key`; never include it in frontend files or chat.
- `SENA_ODDS_EXCHANGE_KEY`: the exact authorized bookmaker/exchange key for the same-source Back and Lay pair. No fetch occurs until this is also set.
- `SENA_ODDS_POLL_MS`: optional interval, default 15 seconds. Configure a quota that covers the chosen interval and regions before enabling. Fifteen-second continuous polling exceeds the provider's free monthly quota. Rate-limited responses back off.

Feed shape: The Odds API-compatible array of events with `home_team`, `away_team`, `commence_time`, and `bookmakers` keyed by source. The approved source must supply both `h2h` and genuine `h2h_lay` for both exact runners. Each market must provide a verifiable update timestamp via `last_update`, or the bookmaker snapshot must provide it. Some matches offer only sportsbook Back prices, which are deliberately excluded. Market coverage depends on the provider.

A quote is displayed only for one exact normalized team pair and fixture start, where both timestamps are no more than 60 seconds old and not in the future. Market, runner or fixture ambiguity, suspended/closed state, stale timestamps and provider errors show **Odds unavailable**. No generated rates are substituted. The feed is used to display data in Sena Bhai, not as a public redistribution service. No provider is configured by this release.

## Separate Market Odds tab (BBL)
This uses the same server-only `SENA_ODDS_API_KEY`. Set `SENA_ODDS_TAB_ENABLED=1`
only after approval for the account's intended display and quota. Do **not**
set the old `SENA_ODDS_API_URL` to enable this tab; the old mode still affects
the existing points workflow. The new tab is signed-in, display-only, with
no input for placing points. The server requests just `cricket_big_bash`,
`betfair_ex_uk`, and `h2h` (using the exchange-provided `h2h_lay` pair).
It never polls the provider in the background or spends a request opening a tab;
refresh is explicit, with a process-wide 5-minute cooldown and 12 attempts per
UTC day. The provider's monthly cap remains authoritative, especially across
restarts. Over-limit, disabled, missing, stale, suspended, closed or uncertain
rates are never replaced by generated values.
