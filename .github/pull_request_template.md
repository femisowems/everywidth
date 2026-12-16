## Summary

<!-- What changed and why. Link the issue if there is one. -->

## Screenshots / video (UI changes)

<!-- Before/after at phone and desktop widths. Everywidth share links
     of the affected setup are welcome evidence. Delete if not UI. -->

## Test plan

- [ ] `npm run typecheck`
- [ ] `npm run lint`
- [ ] `npm test`
- [ ] `npm run build`
- [ ] Manual check: <!-- demo preview / URL preview / presets / sweep / share-state restore, as relevant -->

## Accessibility checks

- [ ] Keyboard: every new control reachable, visible focus, dialogs trap and return focus
- [ ] Labels: icon/compact buttons have accessible names; live regions announce results
- [ ] Contrast and target sizes hold in light and dark themes
- [ ] Reduced motion respected (no new animation without a reduced path)

## Performance / iframe budget

<!-- New live iframes, bundle weight, or pointer-frequency work?
     State the live-frame count impact and confirm drag/sweep/scroll
     work stays out of React state (refs + rAF, commit on settle). -->

## Rollback notes

<!-- How to revert safely. Note any localStorage/share-state schema
     impact: old links and saved setups must keep restoring. -->
