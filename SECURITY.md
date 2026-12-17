# Security policy

## Reporting a vulnerability

Do not report vulnerabilities, credentials, or other sensitive details in public
issues, pull requests, or discussions. Never post secrets, connection strings,
API keys, personal data, or database dumps in a public issue.

Use the repository's private vulnerability reporting if it is available:
open the GitHub **Security** tab and choose **Report a vulnerability**. If
private reporting is not enabled, open a minimal public issue asking the
maintainer to establish a private channel, without describing the vulnerability
or including any sensitive data, and wait for a reply before sharing details.

Once a private channel is established, include the affected commit or version,
impact, and minimal reproduction steps. Reports are handled on a best-effort
basis; no response time or bounty is promised.

## Secrets in the repository or issues

If you find a committed secret, do not copy it into an issue. Report it
privately using the steps above so it can be removed and rotated. Treat any
secret that was pushed publicly as compromised.
