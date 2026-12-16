# Security Policy

## Reporting a vulnerability

Please report security issues privately — do not open a public issue.

- Preferred: GitHub private vulnerability reporting on
  `femisowems/everywidth` (Security tab → "Report a vulnerability"), once
  enabled on the repository.
- Include: what you found, how to reproduce it, and the impact you believe
  it has. A proof of concept against your own deployment or localhost is
  ideal.

You will get an acknowledgement, an assessment, and credit in the release
notes if you want it. Please give a reasonable window to fix before public
disclosure.

## Security model (what to test against)

Everywidth is a client-side tool with no accounts, no database, and no
server-side storage of user data:

- Previewed URLs are loaded directly by the visitor's browser into sandboxed
  iframes (`allow-scripts allow-same-origin allow-forms allow-popups`,
  `referrerpolicy="no-referrer"`). They are never sent to or logged by the
  Everywidth origin.
- Share state lives in the URL fragment, which browsers do not send to
  servers. Saved setups live in localStorage on the visitor's device.
- Deploy-time headers (see `next.config.ts`) restrict scripts to self while
  deliberately allowing `frame-src https: http:` — previewing arbitrary
  sites is the product. Reports that merely restate "the tool can frame
  websites" are not vulnerabilities.
- URL input rejects dangerous schemes (`javascript:`, `data:`, `file:`, …);
  bypasses of that validation are in scope.
- State import parses untrusted JSON through a sanitizer; prototype
  pollution or stored-XSS via imported/shared state is in scope.

## Supported versions

The latest release on `main` is supported. There are no long-term support
branches; fixes land on `develop` and ship in the next release PR.
