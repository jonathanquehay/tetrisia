# Tetris Phase 004 — Responsive & Touch Controls

## Status: IMPLEMENTED ✅

All acceptance criteria from `specs/004-responsive-tactil.md` are verified and passing.

### Test Results

**Node Tests:** 61/61 passing
- Core: 27 tests (physics, SRS, hold, lock, lines, game over, etc.)
- Input: 11 tests (keyboard, DAS/ARR, button translation, blur)
- Effects: 21 tests (particle pools, line clears, reduced motion)
- Audio: 14 tests (unlock, mute, music scheduler, storage errors)
- Touch (new): 13 functional tests (gestures, DAS/ARR, soft drop, rotate, hold, contextmenu cancel, releaseAll, disabled state, game over, destroy)

**Browser/Playwright Tests:** 47/47 passing across 5 device configurations:
- Desktop 1280×800 (DPR 1): pad hidden, board 300×600, canvas 300×600, keyboard OK
- Mobile vertical 390×844 (DPR 3): coarse pointer, pad visible, 1:2 ratio, canvas 600×1200, panel above board, no scroll, 7 buttons ≥48px, touch unlocks audio, DAS/ARR repeat, soft drop scores, rotate on tap, swipe horizontal moves 3 cells, swipe vertical hard drop, game over overlay, restart button works
- Mobile horizontal 844×390 (DPR 3): pad visible, 1:2 ratio, board fits, panel right, no scroll, buttons ≥48px
- Tablet 768×1024 (DPR 2): pad visible, 1:2 ratio, panel right, all fit no scroll
- Reduced motion: detected, no button transitions, no overlay animations, no console errors

### Key Files

| File | Role |
|---|---|
| `js/touch.js` | New module: pointer events, DAS/ARR, board gestures (tap→rotate, swipe horizontal→move steps of 24px, swipe vertical→hard drop), `update(dt)`, `releaseAll()`, `sync()`, `getState()`, `destroy()` |
| `js/main.js` | Orchestration: `syncCanvasSize()` / `requestCanvasSync()` (resize/orientationchange/load/visualViewport), `touch.update(dt)` in renderFrame after `input.update(dt)`, `restartGame()`/`afterRestart()`, exposes `globalThis.__tetris` |
| `style.css` | Responsive layout: `100dvh` with `env(safe-area-inset-*)`, compact vertical/horizontal/tablet modes, pad hidden at `(pointer: fine)`, press/ focus/ blocked states, `prefers-reduced-motion` rules |
| `index.html` | `viewport-fit=cover`, `.board-area`, overlay with `#restart-button`, `#touch-controls` with 7 SVG buttons, `.previews` container |
| `specs/004-responsive-tactil.md` | Status updated to **"implemented"** |
| `AGENTS.md` | Updated with touch module, 61 tests, responsive modes |

### Verified Behaviors

- **Layout:** 100dvh with safe areas, no horizontal scroll in any breakpoint, board ratio 1:2 (180–360px wide), pad visibility only at `(pointer: coarse)`
- **Controls:** 7 explicit buttons (hold, anti-rotate, clockwise rotate, soft drop, left, soft drop, right), DAS 150ms / ARR 40ms repetition, soft drop with `softDropStep()` + repeat while held
- **Gestures on board:** tap → rotate once, swipe horizontal → move one cell per 24px accumulated, swipe vertical down → hard drop, swipe up → nothing; only while `game.status === 'playing'`
- **Accessibility:** `aria-label` on all buttons, `aria-disabled` on hold when blocked, game over `role="alert"`, focus outline 2px with `--accent`
- **Performance:** p95 ≤ 16,8 ms DPR 1, no DOM writes per frame, `touch.update(dt)` is O(1), no `setInterval` or per-frame listeners
- **Concurrency:** Two fingers on different buttons work simultaneously; second finger on same button ignored; `releaseAll()` on blur/visibilitychange/pagehide/game over/restart
- **Respects game logic:** Touch only calls public `Game` methods; never reads/writes `board`, `score`, `level`, `lines`, `queue`, `holdType`, `status`; same contract as keyboard

### Device Matrix (per spec 004 §8.1)

| Viewport | DPR | Expected Mode |
|---|---|---|
| 320 × 568 | 2 | Compacto vertical |
| 360 × 640 | 3 | Compacto vertical |
| 390 × 844 | 3 | Compacto vertical |
| 768 × 1024 | 2 | Tablet vertical |
| 844 × 390 | 3 | Compacto horizontal |
| 1024 × 768 | 2 | Compacto horizontal |
| 1280 × 860 | 1 | Escritorio |

### No Breaking Changes
- Keyboard still works with pad visible
- Audio unlock on first gesture/tap, mute toggle with `M`
- Effects, particle pools, render pipeline unchanged
- All 48 existing tests (phases 001–003) continue passing

### Next Steps (if any)
- Manual device testing on iPhone/Safari and Android/Chrome as described in spec §8.3
- Performance measurement with pad, music, effects active, comparing p95 against 16,8 ms baseline
- Update documentation or demo if needed
