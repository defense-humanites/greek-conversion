# Releasing greek-conversion

Publication is deliberately disabled between releases. Creating a GitHub
release cannot publish anything until the repository variable described below
is explicitly enabled.

## One-time registry and repository setup

For the canonical `defense-humanites/greek-conversion` repository:

1. Create `@humanities/greek-conversion` on JSR and link it to the canonical
   GitHub repository and `.github/workflows/publish.yml`.
2. Configure npm trusted publishing for `@humanities/greek-conversion`
   package with repository `defense-humanites/greek-conversion`, workflow
   `publish.yml`, and environment `release`.
3. Create the protected GitHub environment `release`, restrict deployment to
   the intended tags, and add required reviewers.
4. Keep the repository variable `PUBLISH_ENABLED` absent or set to `false`
   until the first publication is explicitly approved.

Both registries use the same package name and version; PyPI receives the
Python package, under the same version in the spelling of PEP 440
(see [The Python package](#the-python-package)):

| Registry | Package |
| --- | --- |
| JSR | `@humanities/greek-conversion` |
| npm | `@humanities/greek-conversion` |
| PyPI | `greek-conversion` |

## Release checklist

1. Update the version in `package.json` (`npm version --no-git-tag-version
   <version>`, which updates `package-lock.json` too), `jsr.json`, and
   `CITATION.cff`, and replace `Unreleased` in `CHANGELOG.md` with the release
   date. `npm run check` fails while the four versions differ, and the publish
   workflow refuses a release whose tag differs from `package.json`. In
   `CHANGELOG.md`, open the release's section with a paragraph that sums it
   up, and add its comparison link at the end; in `MIGRATION.md`, name the
   new version in the installation section, which no check reads.
2. Run `npm run docs:bundles`, which writes the sizes of the release's
   bundles into the guide on smaller bundles, then `npm run check`,
   `npm test`, `npm run jsr:check`, and `npm run npm:check`.
3. Verify the generated npm archive, especially its ESM exports, declarations,
   license, README, migration guide, and documentation directory. This file is
   deliberately excluded from both packages.
4. Merge the exact release commit and wait for CI to succeed.
5. Create a draft GitHub release whose tag exactly matches the version with
   a `v` prefix, for example `v1.0.0`. Publish it as a GitHub release. The npm
   dist-tag is `latest` for a stable version, `beta` for a beta, and `next`
   for any other pre-release such as a release candidate. Earlier
   betas were intentionally published without GitHub's prerelease flag.
6. Confirm both trusted-publisher configurations and explicitly set
   `PUBLISH_ENABLED` to `true` only when publication is authorized.
7. Publish the GitHub release. The workflow publishes JSR first and npm second;
   the scoped npm package is explicitly published with public access.
8. Verify both registry pages, provenance, documentation, and installation
   commands, then reset `PUBLISH_ENABLED` to `false` if releases should require
   a fresh manual authorization. Until `1.0.0`, npm's `latest` tag has
   followed each release candidate, which the README's `npm install` and its
   npm badge then give: move it by hand
   (`npm dist-tag add @humanities/greek-conversion@<version> latest`).
9. Publishing the release also redeploys the site (`.github/workflows/
   pages.yml`): its root then shows this release's documentation and
   playground, and `/next/` those of `main`, for a stable version; a release
   candidate is the next release by nature, and changes nothing there. Check
   that the header's version selector names the new series (`1.x`), and the
   banner of `/next/` the new version.
10. Move the reference of the comparison with the previous release to the
    new release, in a pull request:
    `npm install --save-dev --save-exact greek-conversion-previous@npm:@humanities/greek-conversion@<version>`,
    and empty `MEANT` in `tests/meant.ts`, whose changes the release
    now holds, and `RENAMED_PRESETS` and `RENAMED_VALUES` in
    `tests/differential.ts`, whose names it now has; remove there any
    adaptation of the options given to the reference, such as the form of
    the acute that rc.19 changed.

## The Python package

The Python package (`python/`) is published to PyPI by the same workflow,
`publish.yml`: the job `python-build` builds the sdist and the wheel from the
release's tag and tests the wheel installed, and the job `pypi` publishes
them once JSR and npm have the release. If JSR or npm fails, PyPI receives
nothing, and its version, which cannot be uploaded twice, stays available.
The package's version is that of `package.json`, in the spelling of PEP 440
(`1.0.0-rc.15` → `1.0.0rc15`), generated when it is built: there is nothing
to update for it.

One-time setup:

1. Add a trusted publisher for the project `greek-conversion` of the PyPI
   organization `defense-humanites`, on the project's page if it exists, or
   otherwise as a pending publisher of the organization, which creates the
   project at the first upload: repository
   `defense-humanites/greek-conversion`, workflow `publish.yml`, environment
   `pypi`.
2. Create the protected GitHub environment `pypi`, as `release`.
3. Keep the repository variable `PYPI_PUBLISH_ENABLED` absent or set to
   `false` until the first publication to PyPI is approved. It is separate
   from `PUBLISH_ENABLED`, so that JSR and npm can publish without PyPI.

At a release, set `PYPI_PUBLISH_ENABLED` as `PUBLISH_ENABLED` (steps 6 to 8)
to publish the package too. Before, check the archives that `python-build`
leaves as the artifact `python-dist`, as the npm archive (step 3): the wheel
holds the package, its bundle, `py.typed`, and the license. After, check the
PyPI page and `pip install greek-conversion` in a new environment.

A fix of the Python package alone, between two releases, is a post-release:
a branch from the release's tag with the fix, from which the workflow is run
by hand (*Run workflow*), with the number of the post-release (`1` publishes
`1.0.0rc15.post1`). Only `python-build` and `pypi` run; the version must be
one already released.

## A slow JSR step

After `Publishing @humanities/greek-conversion@<version> ...`, `jsr publish`
waits for JSR to process the version, with no time limit. This usually takes
seconds, but `1.0.0-rc.1` took about 12 minutes on 2026-10-19 while other
packages published normally. Wait at least 30 minutes before cancelling, and
check the version page (`https://jsr.io/@humanities/greek-conversion@<version>`)
first: once it exists, JSR has accepted the version and the workflow will
continue with npm. Cancelling while JSR processes leaves nothing published on
either registry, and rerunning the same release is safe.

## Partial publication

Registry publication is not atomic and published versions are immutable. If
JSR succeeds and npm fails, do not change the version or republish JSR: correct
the npm configuration or build and rerun the workflow for the same GitHub
release. JSR will recognize the already-published version, while npm can finish
the coordinated release.

If JSR and npm succeed and PyPI fails, correct the cause and rerun the
failed jobs of the same run: `python-build` rebuilds the archives from the
release's tag, and `pypi` skips any file PyPI already has. A Python package
that must change after PyPI has accepted it is a post-release
([The Python package](#the-python-package)).

Do not reuse a version after any registry has accepted it. If package
contents must change, prepare a new version instead.
