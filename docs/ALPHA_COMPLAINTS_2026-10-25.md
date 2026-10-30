# Alpha complaint audit - 2026-10-25

Reviewed the supplied screenshots/chat and eight sampled frames of video_2026-10-25_03-34-55.mp4 (13.32 seconds). The video shows repeated text while interacting with a phone keyboard.

- Remaining code path found: only Android selected MobileCodeEditor, leaving iPhone/iPad in Monaco. Native keyboard editing now covers iOS identifiers and touch-enabled desktop-mode iPads; desktop Monaco is retained.
- Mobile completion menus now close on deletion/history edits and deliberate caret moves. Suggestions stay hidden during IME composition and never apply without explicit selection. Source remains native, with spellcheck/autocorrect disabled.
- Mobile topbar was not sticky. It now remains at the top with a translucent blur and safe-area top padding.
- Old stuck-together card actions already have flex wrapping and 12px gaps. Personal-programme action already has 28px bottom space; accent heading has the recently added 28px top gap. Current browser geometry checks passed.
- Bottom navigation already uses separate glass pills and safe-area bottom spacing. Existing completion support includes explicit print insertion; it is not newly advertised as missing.
- Three prepared Python lessons remain a content limit, not proof of whole-language mastery or a finished Beta. This audit creates no new courses, release package or release-date promise.

Verification: 9 platform/completion unit tests, TypeScript and two isolated Chromium browser scenarios passed. Scenarios cover iPhone-UA explicit completion/deletion/reload/caret behavior/sticky topbar/action gaps and Android IME/fast typing/persistence. iOS Safari, Gboard and physical-device keyboard behavior remain unverified. No user browser storage was used, no commit/push or new COMPLETE snapshot.
