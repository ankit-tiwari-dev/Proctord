# Security policy

Proctord shows what AI coding agents did on your machine, including the commands they ran and the files they touched. It is built to be reachable only from your own browser and to show secrets only redacted. A report that breaks either promise is welcome.

## Report a vulnerability privately

Do not open a public issue. Use GitHub's private reporting instead: on this repository, open the **Security** tab and choose **Report a vulnerability**. Only the maintainer sees the report.

If you cannot use GitHub, email **proctord.dev@gmail.com** instead.

Include:

- what another website, another machine or a crafted audit log can make the dashboard do;
- the steps, and the Proctord version or commit (or the Docker image tag);
- your OS, browser, Node version, and whether you ran it with Node or Docker.

You will get a reply once the report has been read. A fix is released before the details are made public, and you are credited in the advisory unless you ask not to be.

## What counts

- Another website, or another machine on the network, reads the API, the live stream or the dashboard.
- A secret from the audit log is shown unredacted.
- Content from the audit log runs as script or HTML in the dashboard.
- The dashboard writes to a project, or opens anything other than the project's audit log read-only.

A way for an agent to get around the supervisor itself belongs to [proctord-cli](https://github.com/ankit-tiwari-dev/proctord-cli/security/policy).

## Supported versions

Fixes go into the latest release and `main`.
