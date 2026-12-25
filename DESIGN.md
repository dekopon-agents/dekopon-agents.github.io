# Dekopon website design

Dekopon is technical documentation with a bright front door. Preserve the citrus mascot, navy text, warm accents, and the actual architecture diagram. The visual priority is what it does, how control works, then where to install it. The homepage isn't an admin dashboard and the docs aren't a splash page.

## Use these roles

| Role | Rule |
|---|---|
| Page frame | Use `.shell` and its shared gutter: 16px through 650px, 20px through 900px, otherwise 24px; maximum width 1200px. Align header, hero, and content to it. |
| Section rhythm | Use the 4px-base `--space-*` scale in `src/assets/styles.css`. Start with 8–12px inside related groups, 16–24px between groups, and 32–64px between major regions; larger intervals should mark real transitions. Optical details (borders, icons, arrow shafts) can use smaller values. |
| Type | Keep brand typography. Size headings for the reading order and use `--reading-measure` for documentation prose, not a diagram or reference table. Prefer wrapping over smaller type. |
| Actions | One primary action per group. Use the existing button variants and `--button-height`; use `--control-height` (44px) for compact navigation controls. Keep labels visible and distinguish links from buttons. |
| Shape and color | Use `--radius-panel` and `--radius-pill` for their named roles. The background can suggest citrus; substantive labels use solid ink. Keep semantic boundary colors and explicit labels together; don't encode meaning in color alone. |
| Focus | Preserve a visible, dual-color focus treatment. Test with the keyboard on a light surface and over the dark footer, and return focus to the trigger when dismissing mobile navigation. |
| Reflow | Keep content order unchanged: headline and actions precede the architecture. Collapse the main hero and header navigation at 900px; the diagram has its own compact arrangement at 500px because its labels need it. Keep necessary horizontal scrolling inside a detailed component rather than the page. |

The homepage and shared UI are in `src/assets/styles.css` and `src/assets/release.css`. Documentation prose and tables are in `src/assets/field-guide.css`. Feature-specific assets can add local tokens when the design really requires them. Don't change the arcade's separate game UI to match a docs token and don't sweep unrelated legacy styles into a visual PR.

## What to borrow

- [Apple HIG: Layout](https://developer.apple.com/design/human-interface-guidelines/layout): hierarchy, alignment and useful whitespace first.
- [Material 3: Canonical layouts](https://m3.material.io/foundations/layout/canonical-examples/overview) and [Android's adaptive layout examples](https://developer.android.com/develop/ui/compose/layouts/adaptive/canonical-layouts): reflow panes when their content stops fitting, rather than squeezing labels.
- [Fluent 2: Layout](https://fluent2.microsoft.design/layout): one predictable 4px spacing rhythm.
- [Carbon: Spacing](https://carbondesignsystem.com/building-blocks/foundations/spacing/overview): differentiate dense technical references from comfortable prose.
- [Atlassian: Spacing](https://atlassian.design/foundations/spacing/): name and reuse tokens; avoid one-off component padding.
- [Ant Design: Layout](https://ant.design/docs/spec/layout/): a useful grid reference if a dense data comparison needs one; don't retrofit its 24-column grid onto the landing page.
- [LLM UI Smells](https://gist.github.com/birep/bb865b2799d3f86d55fde62d7911afbb): challenge generic cards, badges and decoration. Retain flourishes that carry the identity or help a reader orient. Don't remove substantive visual content just to make it minimalist.

## Verify the rendered result

Run `npm run build && npm run test:layout`. Open the screenshots under `_site-tests/layout/` (not committed). Check 320px, representative phone and desktop widths, and both sides of the relevant breakpoint. The test checks selected layout and keyboard contracts; it is not an accessibility audit. Manually inspect hierarchy, legibility, focus, and link behavior. Run `npm test` before requesting review. See the [visual QA skill](.agents/skills/dekopon-visual-qa/SKILL.md) for the workflow.
