# National T20 Cup Silver 2026/27 logo intake

Confirm the team and season with the [Pakistan Cricket Board](https://www.pcb.com.pk/news-detail/national-t20-cup-silver-to-begin-from-friday-with-plenty-of-national-stars-set-to-be-in-action.html).
The [historical gallery](https://www.pcb.com.pk/photos-gallery/-203.html) and current match-centre images are research references, not distribution permission. The [PCB rights FAQ](https://www.pcb.com.pk/pcb-faqs.html) describes its authorization requirements.

1. Receive current-season PNG or WebP from the rights holder or an authorized media pack. Review the exact team, season, and reuse scope. Keep approval evidence outside the public repo if it contains confidential material.
2. Save the verified file under `public/team-logos/pk-silver-2026-27/<exact-team-key>.png` (or WebP). Add the entry to `APPROVED_SILVER_LOGOS` with `file`, `rights: 'approved'`, `season: '2026-27'`, and a shareable HTTPS source reference. Do not copy references into the deployed asset folder.
3. Run `node --test test/*.test.mjs`. Verify the logo is visible in the top fixture strip and grouped Match Centre, with the same name, score, current layout, and controls.
4. Keep the temporary initials where no approved asset is recorded. Never borrow the crest of Sialkot Stallions for Sialkot Bisons, Peshawar Panthers for Peshawar Markhors, or Lahore Lions for Lahore Eagles. Do not infer official identity from a city or short code.

No official 2026/27 assets are bundled by this change.
