# Working on the website

This repository is the public site for [Dekopon](https://github.com/dekopon-agents/dekopon). Its
readers don't have the source: somebody deciding whether to use Dekopon, somebody installing it,
somebody writing a provider.

Before you change a layout, a style or a responsive component, read [DESIGN.md](DESIGN.md) and use
the [visual QA skill](.agents/skills/dekopon-visual-qa/SKILL.md). Zest Coast has [its own
guide](game/zest/AGENTS.md).

## Documentation

This is the standard in dekopon's
[AGENTS.md](https://github.com/dekopon-agents/dekopon/blob/main/AGENTS.md#documentation), for a
website. Where the two differ, that one wins.

Most changes need none. An agent with the source finds what the code does in under a minute, and a
document that repeats it goes out of date.

**Write it when it's one of these, and nothing says it yet to the person who needs it,** whether in
the code, `--help`, `check`, an error or an example:

1. **Why**, when somebody sensible would otherwise undo it: what was refused, what breaks, or a
   rule of ours that no check catches.
2. **What we leave open**: what can happen to an operator who trusted us to stop it.
3. **A loss nobody can undo**, before the step that causes it.
4. **Somebody else's product**: a step, permission or limit in Slack, GitHub, AWS or macOS that the
   reader has to act on.
5. **The way in**, for people who don't have the source: what this is, install, first answer,
   upgrade, licence, where to report a hole. Whole, in order, ready to paste, even where the code
   says the same.

Yes: "Comments from strangers wait as quotes, and can steer the next speaker's logins."
No: "Comments from strangers wait as quotes until somebody registered writes."

**Never:** a list, table, example or description of settings, defaults, limits, commands, flags,
errors, events or files; how a feature works; what a release added; what was tested; a version, unless
an older one fails; what the compiler or CI already enforces; the same fact twice.

**How long.** One line. When it takes a paragraph, the setting, the error or the help needs the work.

**When your change makes a sentence false,** find it, in tables too. If it's one of the five, an
exception to a rule of ours included, put it right in no more words than it had. If not, it goes. Leave
its neighbours alone.

**In the pull request,** say for each sentence you added who would come to harm without it, and how.
"They wouldn't know about it" isn't harm: take it out.

**A reviewer looks twice.** First at each sentence and comment that was added: quote the ones that
fail and ask for them to go, not to be reworded. Then at the change without its documents: what must
somebody do in another product, or what can they lose or leave open, that nothing tells them? Ask for
that line.

On this site:

- A fact lives in the core docs or a provider's README, and a page links the heading that owns it.
- `scripts/repin.mjs` writes `release.json` and `providerSdk.json` in `src/_data/`, and each `release`
  in `providers.json`. Take every version from there, never type one.
- Add or retire providers only in `providers.json`, check each row against the provider's source and update `guideRelease` and `manifestDigest` together by hand when you recheck both guides' examples.
- Leave each `<pre>` byte for byte as it is, unless you've run the new one against the pinned
  release.
- Links to core's `main` aren't checked. Look at them when core renames a heading.
- Keep an old address or anchor working when you move a page.
- **Word budget.** `check-voice.mjs` warns when the rendered technical pages exceed their shared
  budget. It skips the landing page, `404`, the two games and the "Guide moved" stubs.
  `check-site.mjs` warns separately for the provider and ship guides. Neither warning blocks publication.

## What pages may claim

- Dekopon is pre-production. Never say it's ready for production, that a leak is impossible, or that
  it prevents misuse. Name the safeguard and what it covers: "keeps credentials out of prompts and
  guest code", not "secrets can't leak".
- Put a limit beside the claim it qualifies.
- Say what the pinned release does, not what is planned, and check it in that release's source.
- Kubernetes is the preferred deployment. The Mac path is for people moving from OpenClaw or Hermes.
  `/deploy/` shows both as equal buttons, Kubernetes first, and each links the other.

## Voice

Compress; don't dramatize. When a tighter version of a sentence competes with a livelier one, the
tighter one wins. The landing page is the exception: it stays playful and witty, and just as true.

- A heading states a fact, with a number or a real name in it if it can.
- The subject of a sentence is a person or a thing, not an abstract noun: "Permission lives outside
  the prompt", not "Permission should survive the prompt".
- Admit a limit flatly, to the reader's face: "Allowlist a host that echoes headers back and the
  token walks out. Pick your hosts." Never announce your own honesty.
- Use real names, `api.github.com` or Cedar, not a word for their kind.
- Use contractions. No emoji.
- "I" appears only where a person has to own a judgment.

## Check and publish

`npm test` holds some sentences in place. When you mean to remove one, change the check in the same
pull request. It warns when the technical pages exceed their word budget and lists history words for
review.

A merge to `main` publishes the site. Then look at the live page.
