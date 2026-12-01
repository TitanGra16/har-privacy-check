# HAR Privacy Check

Check recorded HTTP traffic before committing Playwright fixtures. A local TypeScript CLI inspects supported HAR 1.2 fields and reports the entry number, field area and reason. A Git hook runs the same check on the bytes in the index. The included replay exercises a fictional profile endpoint.

[Get HAR Privacy Check on GitHub Marketplace](https://github.com/marketplace/actions/har-privacy-check) · [See the failing and passing demo](https://github.com/TitanGra16/har-privacy-check-demo/pull/1)

## See it in action

A Playwright recording can contain sensitive data even when the test passes.
This demo uses a fictional profile response containing a synthetic token and
email address.

| Fixture | GitHub Actions result |
| --- | --- |
| Synthetic token and email present | [2 findings — check failed](https://github.com/TitanGra16/har-privacy-check-demo/actions/runs/46766874863/job/143069821741) |
| Clean fixture restored | [0 findings — check passed](https://github.com/TitanGra16/har-privacy-check-demo/actions/runs/46767135607/job/143070733617) |

[See the change in the demo pull request](https://github.com/TitanGra16/har-privacy-check-demo/pull/1).
The scanner reports the affected entry and field area without printing the values.

## Quick start

Use Node.js 24.12+ and npm. From the project root:

```sh
npm ci --ignore-scripts
npm run typecheck
npm test
npm run check -- examples/clean.har
npm run check -- examples/synthetic-sensitive.json
```

The clean example returns 0. The second example intentionally exits 1 with two findings. Its JSON extension keeps the deliberately failing demo out of the index scan.

## Enable the local hook

Run these commands in this project's own repository:

```sh
git init -b main
chmod +x .githooks/pre-commit
git config --local core.hooksPath .githooks
git add .
npm run check:index
```

For an existing checkout, skip git init. Every clone needs its own hooksPath setting. The index check covers tracked files ending in .har (case-insensitive), including partially staged files. It catches issues before a local commit when the hook is enabled. GitHub Actions repeats the check after a push and on pull requests. A CI failure cannot remove data already pushed.

Real captures belong outside version control. The ignored private-captures directory is available for local work. New HAR files are ignored by default. To add a reviewed synthetic demo, add its exact path to the allowlist in .gitignore alongside clean.har.

## Browser replay

```sh
npx --no-install playwright install chromium --only-shell
npm run replay
```

On CachyOS you can instead install the chromium package and run:

```sh
env CHROMIUM_PATH=/usr/bin/chromium npm run replay
```

The demo uses Playwright's routeFromHAR, blocks service workers, and aborts unmatched requests. The page request must return the expected JSON for demo.invalid. The test validates this one example.

## What the rules cover

- Known field names such as authorization, session_id, access_token and email in structured fields.
- Cookies, URL user information, URL parameters, form data and nested JSON keys.
- Both copies of query parameters when present in the URL and the HAR query list.
- Manual-review findings for encoded content, external body references, non-JSON text bodies and malformed JSON payloads.
- Exit codes: 0 means no findings under these rules, 1 means findings or manual review, 2 means the check was incomplete.
- Sensitive query parameters in absolute and relative `response.redirectURL` targets.
- Manual-review findings for malformed redirect targets.

This starter checks plain JSON HAR up to 8 MiB per file. Opaque identifiers, arbitrary personal information, secrets under unrelated field names, path segments, fragments, Location headers and vendor extensions can fall outside these checks. Compressed archives and separate payload files are outside the index scan. A clean report does not certify a capture for publication. The tool reports findings and leaves correction to the author.

## Verify the hook with a synthetic file

Run from the root after enabling the hook. Use a fresh disposable path:

```sh
cp examples/synthetic-sensitive.json examples/hook-demo.har
git add -f examples/hook-demo.har
npm run check:index
```

Expect two findings. Cleaning up this disposable example requires only:

```sh
git rm -f -- examples/hook-demo.har
```

## Use in GitHub Actions

Create `.github/workflows/har-privacy.yml` in your repository:

```yaml
name: Check HAR privacy
on: [push, pull_request]

permissions:
  contents: read

jobs:
  check:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7.0.1
        with:
          persist-credentials: false
      - uses: TitanGra16/har-privacy-check@12aff46c4db620830034eb26c7901c042fdb114d # v0.1.1
```

The action checks tracked `.har` files and reports the entry number and field
area for each finding. A finding fails the job. For a reproducible workflow,
pin the action to the full commit SHA of a reviewed version.

## References

- [Chrome DevTools HAR export](https://developer.chrome.com/docs/devtools/network/reference/)
- [Playwright HAR recording and replay](https://playwright.dev/docs/mock)
