# Social Tournival announcement priority — private release candidate, 29 Dec 2026

**Private branch only.** Baseline main commit 5bc5067d1d1efe320b5f0d54e7c84d3b1e9b7077; no production backend/entity changes, no live record writes, no publish or merge. Physical S23 KOTC music ducking was confirmed by Brian on court today; Social uses the same transient/finite audio-focus transport, not direct control of other apps. Real Social playback with Spotify/YouTube and Bluetooth is still a field check, not an outcome that automated browser tests prove.

## Behaviour
- Social timed host Live Scoring gets a 48px device-local Announcement Priority toggle, ON by default, with persistent opt-out (separate from KOTC preference; in-memory opt-out on storage denial).
- Sound check reproduces final 5,4,3,2,1 and Hand in your scores, without invoking any sporting state write; disabled once a wave is active or stale.
- Actual successful timed Start retains the original three beeps then Start round; each natural countdown takes one priority lease, then end cue and Hand in your scores; lease and media released after finite cue or hard 12-second deadline. Normal signals/speech retained when OFF or media play rejects.
- Starting host only; reopening/observing shared event doesn't announce. Player, assigned court scorer, Super Admin monitor and points-mode play do not receive additional audio controls. Pause, early ending, event changes and revoke paths release pending focus, while ordinary score, draw, names, history, authentication and recovery code remain unchanged.
- Shared helper adds one new three-beep finite WAV pattern for Social; existing KOTC cues/settings unchanged.

## Evidence
- Final exact node suite: 40/40 passed (15 audio cases plus 25 Social backend/engine/access/history/court-role checks). 
- Final browser gate: 5/5 passed in 34.3s: old opt-out three-beep/counted timer, mobile pause/reload/resume/early end with draft retained, approved host copy and independent signed-in court scorer with revocation, rolling points has no priority UI, 360px host native transient request/restore and no writes on test, follower and player silent.
- Three additional browser regressions passed on the same core candidate immediately before the final storage robustness improvement: two authorised accounts with score conflicts, court-scorer live synchronisation preserving drafts, host-history grouping/discard/delete.
- One obsolete pre-history-upgrade browser locator was corrected only in the test after original baseline source confirmed the current Ready to play/Resume card UI; the entire test then passed.
- Final npm run build exit 0. Date-stamped sitemap regeneration reverted to exact baseline, no unrelated artefacts in candidate.
- Synthetic isolated browser fixtures intercepted all remote traffic; no live use or claims about native physical device audio volume.

Release separately from the King of the Court per-round sporting change only after Brian's release approval; no backend sync required. On the first real Social use, play music on the same Android phone/speaker, use Test Full Announcement, confirm music quietens and returns, then start a short timed wave and verify. Switch OFF if browser/device doesn't support priority; normal cues remain.
