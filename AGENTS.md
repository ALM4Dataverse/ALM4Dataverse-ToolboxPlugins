# Repository guidance

## User documentation style

User-facing documentation in this repository includes the root `README.md`, `pptb/setup/README.md`
and `xrmtoolbox/setup/Alm4Dataverse.XrmToolBox/README.md`, plus the docs-site landing page in
`alm4dataverse.github.io/projects/alm4dataverse-toolbox`. Write these for people using the tool:

- Lead with installation, requirements, the main workflow, expected results and recovery or
  troubleshooting. State supported hosts and prerequisites plainly and recommend the normal path.
- Keep Preview/Apply safety wording accurate: distinguish actions confirmed earlier from deferred
  actions reviewed in Preview, explain what is not rolled back, and name what the results contain.
- Use plain language. Expand necessary acronyms and avoid implementation or maintainer language such
  as worker/React/contract/protocol details, SHA-256 implementation notes, NuGet feeds, package
  layout, build/test commands or internal log mechanics unless the user must act on them.
- Do not put developer menu instructions, internal package identifiers, build steps, test harnesses
  or maintainer links in user READMEs or on the landing page. Keep contributor instructions in
  `docs/development.md`, `docs/releasing.md` and `docs/launcher-integration.md`.
- Make troubleshooting steps actionable for users (what to check, what to update, what log path to
  include). Avoid telling users to install internal worker packages or change developer settings.
- Keep READMEs, guide pages and landing-page copy consistent. Landing-page links must point to
  existing headings/anchors in the published README, and screenshot captions must match the images
  shown. Do not put maintainer steps or links on the landing page.
- Keep package metadata, release artifacts and generated GitHub release notes linked to the
  documentation for the release tag (`/vX.Y.Z/`), never a floating URL. Keep `release:prepare`,
  `release:check`, package metadata and release notes aligned with the version.
- When UI text, safety behavior, requirements, install steps or screenshots change, update every
  affected README, screenshot, docs-site landing page and release note in the same change. Validate
  Markdown links, heading anchors, code fences, `check-release` and screenshot references before
  merging.
