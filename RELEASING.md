# Releasing greek-conversion

A release is published from its tag: pushing `v<version>` runs
`.github/workflows/publish.yml`, which publishes the registries, creates the
GitHub release from the notes the release's pull request holds, and
redeploys the site. Publication is deliberately disabled between releases:
a tag cannot publish anything until the repository variable described below
is explicitly enabled.

## One-time registry and repository setup

For the canonical `defense-humanites/greek-conversion` repository:

1. Create `@humanities/greek-conversion` on JSR and link it to the canonical
   GitHub repository and `.github/workflows/publish.yml`.
2. Configure npm trusted publishing for `@humanities/greek-conversion`
   package with repository `defense-humanites/greek-conversion`, workflow
   `publish.yml`, and environment `release`.
3. Create the protected GitHub environment `release`, restrict deployment to
   the release tags (`v[1-9]*`), and add required reviewers: without them,
   a pushed tag publishes as soon as `PUBLISH_ENABLED` allows it, with no
   approval. Protect those tags too, with a tag ruleset that lets only the
   maintainers create, move, or delete them.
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

1. On a branch `release/<version>`, run `npm run release:prepare --
   <version>` (`--date YYYY-MM-DD` for another day than today). It sets the
   version in `package.json` and `package-lock.json` (through `npm
   version`), `jsr.json`, and `CITATION.cff`; dates the `Unreleased`
   section of `CHANGELOG.md` and turns its comparison link into the
   release's; names the version in the installation section of
   `MIGRATION.md`; and drafts the release notes,
   `release-notes/v<version>.md`, from the CHANGELOG's section. Then write
   by hand the paragraph that opens the CHANGELOG's section, the section of
   `MIGRATION.md` on updating from the previous version, and the notes: they
   are the body of the GitHub release, for its readers, and follow the
   format of [The release notes](#the-release-notes); the draft is only
   their material. They end with the comparison link, which
   `npm run check` verifies, with their lines and their links. `npm run check` also fails while the four
   versions differ, and the publish workflow refuses a tag that differs from
   `package.json`.
2. Run `npm run docs:bundles`, which writes the sizes of the release's
   bundles into the guide on smaller bundles, then `npm run check`,
   `npm test`, `npm run jsr:check`, and `npm run npm:check`.
3. Verify the generated npm archive, especially its ESM exports, declarations,
   license, README, migration guide, and documentation directory. This file
   and the release notes are deliberately excluded from both packages.
4. Merge the release's pull request and wait for CI to succeed.
5. Confirm both trusted-publisher configurations and explicitly set
   `PUBLISH_ENABLED` to `true` only when publication is authorized.
6. Tag the merge commit with the version, with a `v` prefix, and push the
   tag: `git tag v<version> <commit>`, then `git push origin v<version>`.
   Push one tag at a time: GitHub starts no workflow for more than three
   tags pushed at once. The workflow checks that the tag lies on `main` and
   names the version of its tree, waits for the approval of the environment
   `release` (setup, step 3), runs the checks, and publishes JSR first and npm second; the scoped npm package is
   explicitly published with public access. The npm dist-tag is `latest` for
   a stable version, `beta` for a beta, and `next` for any other pre-release
   such as a release candidate. PyPI follows
   ([The Python package](#the-python-package)). Then the workflow creates
   the GitHub release, named by the tag, with `release-notes/v<version>.md`
   as its body, and without GitHub's prerelease flag, as earlier releases;
   it is the latest release unless it is a pre-release and a stable version
   exists, or a stable version and a later one exists (a patch of an older
   minor version).
7. Verify the registry pages, provenance, documentation, installation
   commands, and the GitHub release, then reset `PUBLISH_ENABLED` to `false`
   if releases should require a fresh manual authorization. The workflow
   puts a stable version under npm's `latest` tag, and a pre-release under
   `next`. Until `1.0.0`, `latest` followed each release candidate by hand;
   once `1.0.0` is published, remove the tags `next` and `beta`, which name
   older pre-releases (`npm dist-tag rm @humanities/greek-conversion next`,
   then `beta`), until a pre-release of a later version sets `next` again.
8. The workflow last redeploys the site (`.github/workflows/pages.yml`,
   which it calls: a release created with the workflow's token starts no
   workflow of its own). Its root then shows this release's documentation
   and playground, and `/next/` those of `main`, for a stable version; a
   release candidate is the next release by nature, and changes nothing
   there. Check that the header's version selector names the new series
   (`1.x`), and the banner of `/next/` the new version.
9. Move the reference of the comparison with the previous release to the
   new release, in a pull request: `npm run release:compare -- <version>`,
   then `npm ci`. The script sets `greek-conversion-previous` to the version
   in `package.json` and `package-lock.json`, for that alias alone, and
   empties `MEANT` in `tests/meant.ts`, whose changes the release now holds,
   and `RENAMED_PRESETS`, `RENAMED_VALUES`, and `REMOVED_OPTIONS` in
   `tests/differential.ts`, whose names and options it now has; remove by hand any other adaptation of the
   options given to the reference, such as the form of the acute that
   rc.19 changed.

A release is published from `main` only: a maintenance release made on
another branch would need the workflow's check of `main` changed first.

## The release notes

`release-notes/v<version>.md` is the body of the GitHub release, as it is:
GitHub renders it as a comment, not as a page of the repository. The
notes of 1.0.0-rc.18, 1.0.0-rc.19, and 1.0.0-rc.21 show the format:

- **A short summary** of the release, in a paragraph.
- **Upgrading from the previous version** (*Upgrading from 1.0.0-rc.20*):
  a table of what changes for a user (names, errors, outputs), then a few points (outputs, preset
  metadata, the Python package, known limits), and a link to the
  migration guide.
- **The entries**, under *Added*, *Changed*, *Removed*, *Fixed*, and
  *Documentation* as the CHANGELOG has them: one or two sentences each,
  with the number of the pull request, the details left to the CHANGELOG
  and the migration guide. The notes do not copy the CHANGELOG's entries
  whole: they keep near 700 to 1,100 words.
- **The comparison link** last (`**Full changelog**: …`).

Each paragraph and each list item stands on one line: the release breaks
a paragraph at each of its lines, so the lines of the CHANGELOG, wrapped
at 76 columns, would show as such. Links are written in full
(`https://github.com/defense-humanites/greek-conversion/blob/main/…`),
since a relative link resolves against the release's own page. The draft
of `release:prepare` already joins the CHANGELOG's lines and completes its
links, and `npm run check` refuses a file of `release-notes/` with a
relative link, or with a line that goes on with the paragraph, the item, or
the table before it. The check reads tables whose rows start with `|`, code
blocks between fences, and headings written with `#`: other forms of them
are refused. It leaves quotations and blocks of HTML alone: write each of
their paragraphs on one line too.

A correction of the notes of a published release goes through a pull
request on `release-notes/`, then the workflow *Release notes*
(`.github/workflows/release-notes.yml`), run by hand with the tag, which
gives the release the notes of `main`; a later run of *Publish* for the tag
gives it those of `main` too.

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
2. Create the protected GitHub environment `pypi`, as `release`, but let
   it deploy from the branches of post-releases (`post-release/*`) as well
   as the release tags: a post-release runs on its branch.
3. Keep the repository variable `PYPI_PUBLISH_ENABLED` absent or set to
   `false` until the first publication to PyPI is approved. It is separate
   from `PUBLISH_ENABLED`, so that JSR and npm can publish without PyPI.

At a release, set `PYPI_PUBLISH_ENABLED` as `PUBLISH_ENABLED` (steps 5 to 7)
to publish the package too. Before, check the archives that `python-build`
leaves as the artifact `python-dist`, as the npm archive (step 3): the wheel
holds the package, its bundle, `py.typed`, and the license. After, check the
PyPI page and `pip install greek-conversion` in a new environment.

A fix of the Python package alone, between two releases, is a post-release: a
branch `post-release/<version>` from the release's tag with the fix, from
which the workflow is run by hand (*Run workflow*), with the number of the
post-release (`1` publishes `1.0.0rc15.post1`), on that branch rather than a
tag. Only `python-build` and `pypi` run; the version must be one already
released, and the branch must descend from its tag and leave `src`, the
package files, and `tsconfig.json` as the tag has them, so that PyPI gets
the JavaScript that npm has.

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
JSR succeeds and npm fails, do not change the version or move the tag: correct
the npm configuration and rerun the failed jobs of the run, or run *Publish*
by hand on the tag (*Use workflow from*, the tag, and no input): the run is
then the tag's, for the environment `release` and npm's provenance, which
a run on `main` would not be. JSR will recognize the already-published
version, npm skips a version it has, and the run continues to PyPI, the
GitHub release, and the site.

If JSR and npm succeed and PyPI fails, correct the cause and rerun the
failed jobs of the same run: `python-build` rebuilds the archives from the
release's tag, and `pypi` skips any file PyPI already has. A Python package
that must change after PyPI has accepted it is a post-release
([The Python package](#the-python-package)).

Do not reuse a version after any registry has accepted it. If package
contents must change, prepare a new version instead.

A tag pushed on a commit that does not declare its version, or that is not
on `main`, stops the run at its first checks, before any registry. If no
registry has the version and no GitHub release names the tag, delete the
tag (`git push --delete origin v<version>`, then `git tag -d v<version>`),
and push it again on the intended commit. Once anything is published under a
version, its tag never moves: a wrong publication is corrected by a new
version.
