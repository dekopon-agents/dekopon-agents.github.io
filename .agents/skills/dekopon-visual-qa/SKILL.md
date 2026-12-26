---
name: dekopon-visual-qa
description: Apply Dekopon's visual system and verify rendered changes to its public landing page, documentation, shared chrome, or responsive components. Not for prose-only edits or in-game styling.
---

# Dekopon visual QA

1. Read repository-root `DESIGN.md` and `AGENTS.md` before editing. Use the local tokens and the current information hierarchy. Add one new design role only when the existing roles cannot express the change.
2. Capture the affected route before and after. Run `npm run build && npm run test:layout` for shared layouts; inspect `_site-tests/layout/` and add a render of the exact route or feature if it isn't represented. Use the same widths for both revisions. Include 320px, a typical phone, a wide viewport, and each affected breakpoint ±1 CSS pixel.
3. Look at the rendered page, not just computed values. Find the first three things the eye goes to. Check that related controls align, whitespace groups the right items, and labels or long code don't spill outside their panel. Check the clean path and keyboard focus and dismissal; test reduced motion when a change affects motion. Preserve URLs, anchors, code blocks and diagrams.
4. Run `npm test`; report widths/routes inspected, what actually changed and any remaining verification gap. Do not describe a screenshot, a successful static build, or this skill as a full accessibility audit.
