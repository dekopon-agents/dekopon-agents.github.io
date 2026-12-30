# Website design

Dekopon is technical documentation with a bright front door. Keep the citrus mascot, the navy text,
the warm accents and the real architecture diagram. A reader should see what it does, then how
control works, then where to install it.

The sizes, colors and spacing are named in `src/assets/styles.css`. Use those names before you add
one. These are the choices the names don't explain:

- Header, hero and content share one frame, `.shell`, so their edges line up.
- One primary action in a group.
- Wrap text before you make it smaller.
- Never let color alone carry a meaning. The boundary colors always come with a label.
- Keyboard focus has to show on a light surface and on the dark footer. Closing the mobile menu
  returns focus to its button.
- On a narrow screen the order stays the same: headline and actions, then the architecture. A wide
  table or diagram scrolls inside itself, never the page. The diagram needs a narrow layout of its
  own because of its labels.
- Don't trim a flourish that carries the identity just to look minimal.
- The games have their own look. Leave it out of a change to the docs.

The [visual QA skill](.agents/skills/dekopon-visual-qa/SKILL.md) says how to check the result.
