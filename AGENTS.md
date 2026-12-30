## Frontend visual changes

Read [DESIGN.md](DESIGN.md) and use the [visual QA skill](.agents/skills/dekopon-visual-qa/SKILL.md) before editing public layouts, styles, or responsive components. It complements, rather than replaces, the content and implementation rules below.

# Dekopon website writing guide

This repository is the public voice of Dekopon. Write for someone who wants to
run useful AI agents on hardware they own, not for someone who already knows
the internal type names.

The rules below are deliberately **falsifiable**. A reviewer should be able to
point at a line and say "that breaks rule 3." An earlier version of this file
said things like "sound like a person" and "use concrete verbs" — every model
already agrees with those, none of them constrain anything, and the site they
produced was symmetrical, competent, and completely anonymous.

**The through-line, if you remember nothing else: compress and de-nominalize.
Do not dramatize.** The failure mode this guide corrects is flat prose. The
failure mode it can *cause* is a model over-correcting into folksy
storytelling. Blunt is welcome; theatrical is not. When a tighter version of
an existing sentence competes with a more dramatic rewrite, the tighter one
wins.

## Documentation hard rules

Docs are for humans: what a principal engineer can't derive from the code. Agents read the code,
`check` and `--help`. These rules hold on every page; a change that breaks one is not published.
Make the text that survives clear with the [`succinct-docs` skill](.claude/skills/succinct-docs/SKILL.md).

**When to document.** A page states only:

- one of Dekopon's four ideas:
  - credentials the agent never holds;
  - two-layer authority: Cedar decides who, constraint sets decide how far;
  - the memory ladder;
  - keyless model access for outside VMs;
- a design reason the code can't show;
- a security limit: what Dekopon deliberately doesn't protect;
- a step a human performs outside the repository.

Everything else is the code, `check` and `--help`; link it.

- **Derivation test.** No page states a key, field, default, event, error, limit or command that a
  type, serde attribute, constant, `values.yaml`, `--help` or test name states; link the path. A
  step names only the keys its reader sets.
- **Novelty test.** A section survives only if a principal engineer who knows agent gateways,
  Kubernetes, OpenTelemetry, Cedar and Slack couldn't predict it from its heading.
- **Idea, reason, limit or step.** Every paragraph is one of them; delete the rest. When a change
  makes a sentence wrong, delete it rather than reword it.
- **No indexes.** The site navigation is the only list of pages; a page links what its reader
  needs next, not everything related.
- **No history.** Dekopon is pre-1.0 and keeps no backwards compatibility. `/whats-new/` covers
  the release in `src/_data/whatsNew.json`, as release notes; a rewrite bumps that file. No "previously", migration steps, version minimums
  or compatibility guidance; name the current key, never the old one.
- **Versions live only in data.** `src/_data/release.json` (core), `src/_data/providerSdk.json`
  (SDK and contract pins; both written only by `scripts/repin.mjs`, which `pages.yml` runs on
  every core release and daily) and `providers.json` (providers); `check-site` fails on a version typed
  into a template.
- **`providers.json` is the official provider list.** It sits at the repository root and feeds
  `/providers/official/`, the ship guide and the Mac page. `scripts/repin.mjs` refreshes each
  `release` from GitHub and dates the snapshot when a release changes. Add or retire providers
  only there and check each row's facts against the provider's own source. Update `guideRelease`
  and `manifestDigest` together by hand when you recheck both guides' examples.
- **No run receipts.** No CI run links or IDs, OS or Homebrew patch versions, observed call counts
  or "we tested". `check-voice.mjs` fails on run links, any `x.y.z or later` and Homebrew version
  numbers.
- **Word budget.** `check-voice.mjs` warns when the rendered technical pages exceed their shared
  budget. It skips the landing page, `404`, the two games and the "Guide moved" stubs.
  `check-site.mjs` warns separately for the provider and ship guides. Neither warning blocks publication.
- **One fact, one owner.** Contracts live in the core docs; a page links the owning heading
  instead of restating it.
- **Verified blocks.** Every `<pre>` command or config is checked against the pinned release; a
  prose edit leaves blocks byte-identical.
- **Deployment positioning.** Kubernetes is the preferred deployment; the Mac path serves people
  moving from OpenClaw or Hermes. `/deploy/` shows both as equal buttons before its first
  section, Kubernetes first, and each install page links the other.
- **The landing page keeps its own voice.** `src/index.njk`, `src/_includes/sections/*` and
  `src/_data/home.json` stay conversational, witty, playful and fun rather than terse reference
  prose; voice rules 1–9 and the other hard rules still apply.
- **Re-pin checks anchors.** Core links pin `release.sourceUrl`; `scripts/check-pinned-links.mjs`
  fails a re-pin whose linked path is gone. Cite files, not line numbers: a re-pin moves lines.
  Links to core `main` must be fixed whenever core renames one.

## Technical guides: understanding per screen

Write for a senior engineer choosing what to build, not someone following a Rust lesson.

| This | Not that |
|---|---|
| One mental model, capability chooser, working example | Architecture essay + tutorial + API reference + deployment manual on one page |
| A relationship map: ownership, labeled calls, credential boundary | Equal boxes that merely repeat a numbered list |
| A tested, release-pinned example with commands and expected results | Screens of copied source or fragments the reader must assemble |
| Compact headings and task links in the first viewport | Giant chapter numbers, heroes, repeated release cards and 13-item rails |
| Tables for comparisons; code for executable instructions | A diagram for every paragraph |
| Security limits beside the claim they qualify | Absolute promises with distant fine print |
| Separate recipes/reference reached by specific links | The same long page hidden in accordions; duplicated coding-agent prompts |
| Less padding and repetition, readable type | Smaller fonts to cram more in |

Verify the pinned code, not historical prose. Review desktop and narrow viewport screenshots;
use full-page captures for rhythm, readable crops for content. Ask: who owns this, what can I
build, what must I change, and what proves it works? Don't retain a section just because it exists.

## Voice

### 1. At most three two-beat fragment pairs exist on the entire site

`Verb the noun. Verb the other noun.` Three-beat chants count too. This was
the site's signature tic: ~30 instances, so none of them landed and the
rhythm became the personality.

```
Small enough for home. Explicit enough to inspect.
  → The gateway and broker share one 0660 socket.
Capable now. Honest about the boundary.
  → What works now, and what doesn’t.
Reuse compiled code. Reset the dangerous state.
  → Reuse the compiled code, reset the dangerous state.
```

`npm test` fails the build at four. Before adding a fourth pair, remove an existing one. A pair earns its slot only when
beat two **withdraws** something beat one implied, or names a literal schema.
A pair whose beats merely rhyme is filler.

### 2. A heading states a fact

Prefer a number or a literal name over a benefit verb. A heading with
neither needs a reason to exist.

```
Give the same harness very different skills.  → Five providers, five separate repos.
The broker YAML makes every limit visible.    → Every limit lives in one YAML file.
Take the next concrete step.                  → Where to go next
Use the shell training models already have.   → A shell with no operating system underneath.
```

### 3. A kicker earns its slot or is deleted

The small label above a heading must carry a fact the heading doesn't.
"Technical deep dives," "Why Dekopon exists," and "Now inspect the authority"
were deleted outright; the templates render nothing when `kicker` is `""`.
Survivors say something: `policies.cedar`, `bash({ script })`,
`5 threats · 5 limits`, `Raspberry Pi · arm64`.

### 4. No sentence whose subject is a nominalization

Abstract nouns must not do the acting.

```
Permission should survive the prompt.   → Permission lives outside the prompt.
The training transfers                  → Models already know this
Ordinary effect records preserve the attribution. → The audit record keeps the attribution.
Decision and outcome remain linked.     → The decision and the result stay linked.
```

### 5. Never announce your own honesty

Saying you are being honest is what you write instead of being honest.

```
Dekopon names the safeguard and its limit. It does not claim to make models
trustworthy, stop prompt injection, or turn a pre-production local deployment
into a hardened multi-tenant service.
  → Dekopon doesn’t detect prompt injection or make a model trustworthy.
    It shrinks what a successful injection can reach.
```

### 6. Admit the limit flatly, in second person where it stings

Volunteering the weak spot reads as more confident than hedging it. No
compliance register, no "remains out of scope," no "scope that separately."

```
A compromised host or malicious process inside the current Unix UID trust
domain remains out of scope.
  → If something hostile is already running as your user, you’ve lost.
    This doesn’t help you there.

A permitted remote endpoint could still reflect the credential.
  → Allowlist a host that echoes headers back and the token walks out.
    Pick your hosts.

Audit durability depends on the configured telemetry exporter.
  → Lose the log exporter and you lose the audit, and nothing here un-posts
    a comment.
```

State it and stop. Don't open a negotiation ("if you need X, say so") and
don't soften an outcome into a hypothetical.

### 7. Enumerations cap at three on the persuasive pages

A long list used to make something sound thorough is the same tic as a
statistic used as justification. One vivid characterization beats the
inventory.

```
Models already know variables, functions, pipelines, structured filters,
conditionals, loops, exit codes, and defensive shell options.
  → Models already write bash fluently — pipes, loops, exit codes.
```

This is a rule about *function*, and a regex can't see function. So
`check-voice.mjs` fails the build only on the homepage, `/whats-new/`, and
`404` — the surfaces where a long list is almost always padding. Reference
pages get a printed count instead, because there a complete list often **is**
the spec (`UID 65532, no added capabilities, no privilege escalation,
read-only root filesystems, and RuntimeDefault seccomp` should stay whole).
Use judgment there; don't gut a specification to satisfy a number.

### 8. Contractions freely. No emoji, no lowercase affectation

Contract wherever speech would: "can't," "doesn't," "you've lost." Sentence
fragments are fine. Sentences opening with "And" or "So" are fine. What does
not belong on a page strangers land on: emoji, a shrugging `🙂`, or
deliberately lowercase sentences. Those are Slack, not the site.

### 9. First person is rare, and only defends a judgment call

Institutional by default — Dekopon and its components are the actors. "I"
appears only where a human made a tradeoff that needs owning, and even then
sparingly. It was tried in the security intro and rejected: the third-person
version was tighter. If you can't name the specific judgment being
defended, don't reach for "I."

## What is already good — do not "fix" it

- **The receipts.** `1 pod · 2 daemon containers · 0 default Services ·
  0660 socket`. Two executables. Two HTTP calls for the PR-comment example.
  Don’t copy an old size or provider count into a new release’s prose.
- **Real names.** `api.github.com`, Cedar, `gh.pull-request.comment`,
  `slack.example.u123`, RustPython, `dekopon-provider-sdk-testkit`. Never
  translate one of these into a category noun.
- **The Alice PR-commenter through-line.** One concrete story carried across
  the homepage, the Cedar guide, and the broker YAML.
- **The honest limit passages** in `guides/provider-sdk` and
  `guides/access`. They were already in the right register.
- **"The room is intentionally dark but not deceptive."** A metaphor that
  earns its place because it explains a real design decision. The ban is on
  decorative metaphor, not all metaphor.

## Order within a section

1. What does this let the reader do?
2. Why is that useful or safer?
3. How does Dekopon make it work?
4. What limits still apply?

An intro paragraph must add a fact the heading and the cards below don't
already carry. Compress it to one sentence rather than deleting it — the
section still needs something between the heading and the grid — but if you
can't find the fact, you're writing filler:

```
Each guide explains a complete mechanism before linking to the exact evolving
implementation contract.
  → Each one explains the mechanism before sending you to the code.

The practical goal is containment: narrow, attributable, reviewable, and
revocable authority around an untrusted model.
  → The goal is a small blast radius.
```

## Detail by page

- **Homepage:** outcomes first. Short paragraphs. No Rust type names or
  protocol field names unless a diagram needs them.
- **What's New:** name the feature, the benefit, one level of implementation
  detail. Release notes, not a design document.
- **How it works / guides:** technical detail is welcome and long lists are
  often correct, but every section opens with a plain-language claim.
- **Metadata, navigation, CTAs, alt text:** brief, literal, useful. Keep
  `og:image:alt` in step with the current tagline.

## Plain-language translations

| Internal wording | Public wording |
|---|---|
| capability-oriented control plane | secure rails for AI agents |
| proposal | request |
| proposal-only client | the agent can ask, but cannot approve its own action |
| authority boundary | permission boundary |
| exact policy | an exact allow/deny rule |
| constrained host I/O | permissioned I/O with hard limits |
| fresh bounded Wasmtime store | a fresh Wasm sandbox with memory and time limits |
| durable evidence linkage | an audit record tied to the result |
| OTLP exporter | sends standard OpenTelemetry data |
| implementation-grounded | based on the code that ships |

Use the precise internal term when it matters in a "How it works" guide, but
define it in plain language first.

## Public voice: mechanisms, not implementer doctrine

Each page has one task. Keep the landing relationship map; use compact ownership
maps and comparisons on technical pages. Identity and Cedar share one access
guide; files belong with runtime behavior; provider authors start at the SDK.

| This | Not that |
|---|---|
| Models already know shell workflows; these run in a controlled interpreter. | A fully compatible Bash shell or unrestricted tools. |
| The endpoint receives the injected credential; trust that endpoint. | Credentials are unleakable. |
| Static rules check declared access, not intent. | A public constitution, goals/non-goals manifesto, or repeated ask/approve slogan. |
| Collected traces link decisions to results; retention is your responsibility. | One complete trace, nothing withheld. |

Preserve old routes and fragments through meaningful section mappings and tests.
Do not turn removed essays into accordions. Keep body text readable at 320px.

## Accuracy and security guardrails

Natural writing must remain true. None of the voice rules above may be used
to justify weakening one of these.

- Never claim Dekopon is production-ready unless the pinned implementation and
  current project docs say so.
- Never use absolutes such as "impossible to leak," "unhackable," or
  "perfectly secure." Name the safeguard and its scope instead.
- The current release uses Cedar for authorization. Keep Cedar's decision
  separate from owner-authored execution constraints: policy decides who may
  act and cannot widen hosts, methods, storage scope, credentials, byte
  ceilings, or timeouts.
- Broker-owned destination-bound credentials and optional per-agent selection
  are current. Say where the value terminates and never imply the gateway,
  model, shell, or Wasm guest receives it.
- The gateway supplies a canonical subject attestation and agent name; it never
  supplies a trusted principal. The broker authenticates the peer, checks the
  attestor grant, and alone maps subject to principal.
- Keep **current**, **next**, and **not claimed** work visibly separate.
- Preserve important limits: a compromised gateway speaks for its whole attestor
  lane, audit lives only in the trace and dies with the exporter, no multi-tenant
  transport, history replay scoped to the authorized conversation, and no production-hardening
  claim. Journal-backed replay is opt-in and does not imply cross-agent memory.
- Audit records belong to the W3C trace; there is no durable local audit archive.
  The core release ships two daemons, `dekopon-gatewayd` and `dekopon-brokerd`, plus the optional
  `dekopon-console` client. The container image includes all three; the Homebrew console formula
  remains separate from the daemon formula.
  The gateway config API is `dekopon.dev/gatewayd/v1alpha1`.
- Providers implement the pinned `provider@0.4.0` byte-stream contract; old
  `provider@0.3.0` components are refused. Describe bounded byte pipelines,
  not JSON-value pipes.
- The latest application version lives only in `src/_data/release.json`. Derive
  headers, install commands, source links, and release CTAs from it rather than
  copying a version into page data. This is why the hero proof chips say "two
  arm64 executables" and not a byte count — `home.json` must not pin a version.
- Distinguish the application from the independently versioned chart. Read current
  pins from `release.json`, check registry publication before changing availability
  claims, and do not mistake a published chart for a live deployment.
- `scripts/repin.mjs` writes `crate` in `src/_data/providerSdk.json`. It picks the newest
  version at or below the core pin that crates.io lists as unyanked for both
  `dekopon-provider-sdk` and `dekopon-provider-sdk-testkit`.
- Homebrew archives, images and chart publication need their own remote receipts.
- Never claim the static model "prevents misuse" or "understands" anything. It
  decides an exact allow/deny against declared entities. Its whole value is that
  it cannot be talked into a different answer.
- Prefer scoped claims: "keeps credentials out of prompts and guest code" is
  better than "secrets cannot leak."
- Measurements need units and scope. The 200 KiB OpenObserve figure is
  an aggregate physical-allocation sample, not a per-prompt guarantee.

## Source of truth and checks

The canonical implementation is [dekopon-agents/dekopon](https://github.com/dekopon-agents/dekopon).
Use an available local checkout of that repository for inspection; do not assume
its directory name. "How it works" copy is
pinned to the revision in `src/_data/release.json`; do not move that snapshot
without rechecking the tagged code and docs.

Public concept pages must explain their subject completely before linking away.
Repository Markdown is supplemental and should appear through a closing "Read
the latest in the Dekopon docs" bridge for exact evolving fields and limits, not
as the page's substitute for explanation.

Before publishing copy changes, run:

```console
npm test
npm audit --audit-level=high
npm run check:release -- --remote
```

`npm test` includes release-validator regression tests, an isolated watch/rebuild
smoke test, HTML and local-link checks, and `scripts/check-voice.mjs`, which enforces voice rules
1, 3, 5 and 7, the banned-construction list and the run-receipt rule. It warns when the technical
pages exceed their word budget and lists history words for review. It cannot see voice rules
2, 4, 6, 8 or 9, the four-ideas rule, or the derivation and novelty tests. Those are on you.
Remote checks also verify the tag’s commit, source and published
chart metadata, the Homebrew tap formula’s Apple Silicon archive URL, and the SDK
toolchain/interface pins.

This repository uses a direct-to-`main` publishing workflow. Do not open a pull
request for website changes unless the user explicitly asks for one. Validate
the change, commit it on `main`, and push `main` to deploy through
`.github/workflows/pages.yml`.

After pushing, verify both the workflow and the live page.
