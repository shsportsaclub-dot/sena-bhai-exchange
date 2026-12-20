# Sena Bhai · Free Points Exchange

Free points prediction game for friends. No money anywhere.

LOCKED RULES
1. Points are free only: every new ID gets the same starting points, everyone gets the same daily points. No buying, deposits or payments.
2. Nobody, admin included, can add, remove, sell or transfer points. There is no API for it.

Admin can: create IDs + passwords, reset passwords, block/unblock, set limits that apply to everyone (min/max per bet, per-match limit, special limit for one match).

Run: `node server.js` (Node 20+). First visit asks to create the main admin.
Settings (env): PORT, DATABASE_URL (free Neon Postgres, keeps data safe across restarts), FEED_URL (live match feed, default Scoring Heroes server), DATA_FILE.
