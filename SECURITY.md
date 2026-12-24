# Security Policy

## Supported Versions

Security fixes are provided for the **latest release** only. Please update to
the newest version before reporting an issue.

## Reporting a Vulnerability

Please **do not** open a public issue for security problems. Instead, report
them privately via
[GitHub Security Advisories](https://github.com/manndreas/meltem-ha/security/advisories/new).

Please include:

- A description of the vulnerability and its potential impact
- Steps to reproduce or a proof of concept
- Affected Meltem Modbus and Home Assistant versions

You will receive an acknowledgement as soon as possible. Once a fix is
available, the advisory is published together with the release.

## Scope

Meltem Modbus runs locally inside Home Assistant and communicates with physical
Meltem ventilation units over Modbus TCP/RTU. Reports about unintended Modbus
writes, bypassing write-confirmation or safety guards, or unsafe exposure of
frontend WebSocket commands are treated as security issues as well.
