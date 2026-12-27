# Support

## Before opening an issue

Many questions are already answered in the documentation:

- **Something behaves unexpectedly:** Check **Data health**, repairs, and
  troubleshooting in [Diagnostics & Polling](./docs/DIAGNOSTICS.md).
- **Setup, gateway wiring, or profiles:** See the
  [Setup Guide](./docs/SETUP.md) and [Control Behavior](./docs/CONTROLS.md).
- **Built-in dashboard and custom cards:** See the
  [Dashboard Guide](./docs/DASHBOARD.md).

Only the **latest release** is supported — please update first and check
whether the problem persists.

## Reporting a bug or requesting a feature

Search the [existing issues](https://github.com/manndreas/meltem-ha/issues)
first, then use one of the templates:

- [Bug report](https://github.com/manndreas/meltem-ha/issues/new?template=bug_report.yml)
- [Feature request](https://github.com/manndreas/meltem-ha/issues/new?template=feature_request.yml)

Please include enough detail to reproduce the problem:

- Home Assistant version (**Settings → About**) and Meltem Modbus version
  (**Settings → Devices & services → Meltem Modbus**)
- Unit series (`M-WRG-S` or `M-WRG-II`) and the selected profile
- Gateway connection type (USB serial, RTU over TCP, or Modbus TCP/MBAP)
- Whether the issue happens during setup, discovery, reading, or writing
- Whether another integration, for example a Modbus hub in
  `configuration.yaml`, shares the same serial port or network endpoint
- What you expected to happen, what happened instead, whether it is
  reproducible, and whether it started after an update or configuration change
- A diagnostics download (**Settings → Devices & services → Meltem Modbus → ⋮ →
  Download diagnostics**). Serial ports, network hosts, and unit app setup
  codes (R-codes) are redacted automatically, but please review the file before
  attaching it.
- A debug log excerpt covering the problem (see below)

## Enabling debug logging

Open **Settings → Devices & services → Meltem Modbus → ⋮ → Enable debug
logging**, reproduce the problem, then select **Disable debug logging** to
download the log. To keep debug logging enabled across restarts, add this to
`configuration.yaml`:

```yaml
logger:
  default: warning
  logs:
    custom_components.meltem_ventilation: debug
```

You can also inspect recent logs under **Settings → System → Logs** or with the
`Terminal & SSH` add-on:

```bash
ha core logs | grep meltem_ventilation
```

## Security issues

Please **do not** report security vulnerabilities in public issues. Follow the
[Security Policy](./SECURITY.md) instead.
