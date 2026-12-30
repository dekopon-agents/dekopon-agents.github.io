# dekopon-agents.github.io

The public site for [Dekopon](https://github.com/dekopon-agents/dekopon), published at
[dekopon-agents.github.io](https://dekopon-agents.github.io/). It's a static site built with
[Eleventy](https://www.11ty.dev/), with two games.

Before you change it, read [AGENTS.md](AGENTS.md).

## Run it

You need the Node.js version `package.json` names, and Python 3 for the browser tests.

```console
npm ci
npx playwright install chromium
npm run serve
```

Before a pull request:

```console
npm test
npm audit --audit-level=high
```

Reload the page yourself after a game rebuilds.

- **Eleventy is pinned to a prerelease on purpose.** The stable line depended on a `braces` with a
  known hole. Go back when a stable release passes `npm audit`.
- **A waiting core release never blocks a change here.** Only the job that pins a new release checks
  it against what was published.

## The sharing image

After you change `social-card.svg`, render it in a browser at exactly 1200×630 and replace
`social-card.png`. The SVG loads the mascot from a file beside it, and image converters leave it out.

## Games

- **Play Nice** is `game/`.
- **Zest Coast** is `game/zest/`. Start at [its design notes](game/zest/design/README.md). Its models
  come from the Blender scripts in `game/zest/models/`; CI never runs Blender, so commit what they
  make.

## Where the art and libraries come from

Deke and the footer portraits adapt this site's surfing mascot under the MIT license. The title art,
level backgrounds and office sprites were generated for the game. The four office scenes and
tournament props adapt illustrations supplied by the site owner. Phaser uses the MIT license and
Press Start 2P uses the SIL Open Font License.

Zest Coast's key art, storyboard, clouds, foam and spray sheets were generated for the game. three.js
uses the MIT license; Fredoka and Lilita One use the SIL Open Font License.

## License

The site is available under [MIT](LICENSE-MIT) or [Apache-2.0](LICENSE-APACHE), at your option.
[Report a vulnerability privately](https://github.com/dekopon-agents/dekopon/security/advisories/new).
