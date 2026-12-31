# Removing the integration

The integration uses Home Assistant's standard removal flow. Remove the
Home Assistant config entry before uninstalling the integration files.

## Remove the Home Assistant config entry

1. Go to **Settings** → **Devices & services** → **Integrations**.
2. Open **Meltem Modbus**.
3. Open the integration's menu and select **Delete**.
4. Confirm the removal.

Home Assistant unloads the integration, stops any running per-unit self-test
(restoring the unit's airflow before closing), releases its connection to the
gateway, and removes its devices, entities, and repair notices. It also removes
the built-in **Meltem** sidebar dashboard (`/meltem-ventilation`, if managed by
this integration — foreign dashboards at that URL are never touched) and
deletes the persisted `.storage` data owned by the config entry (cumulative
communication counters, per-unit filter maintenance history and check
acknowledgements, and cached persistent device settings and weekly schedules).
You do not need to remove devices or entities individually.

## Remove a single unit

Each unit is listed as its own subentry under the gateway on the **Meltem
Modbus** integration page. Open the menu of that unit and select **Delete**.
Home Assistant removes the unit's device, entities, and any missing-sensor
repair notice for that unit, then reloads the integration; the other units keep
running. If the gateway still reports the unit, Home Assistant raises a repair
notice under **Settings** → **System** → **Repairs**; you can add the unit
again directly from that notice, or via **Add unit** or **Configure** →
**Rescan gateway units**.

## Uninstall the integration

If you installed the integration through the Marketplace, open **Settings** →
**Marketplace** → **Installed**, select **Meltem Modbus**, and uninstall it.
Restart Home Assistant afterwards.

If you installed it through HACS, open **HACS**, select **Meltem Modbus**, and
remove it from its menu. Restart Home Assistant afterwards.

If you installed it manually, remove the
`custom_components/meltem_ventilation/` directory from your Home Assistant
configuration directory, then restart Home Assistant.

The integration registers its frontend assets dynamically without adding a
Lovelace resource entry, so there is no separate dashboard resource to delete;
restarting Home Assistant clears the integration's frontend assets, dashboard
endpoints, and service actions. Remove any remaining user-created items
manually:

- **Blueprints:** If you imported any Meltem automation blueprints (via My Home
  Assistant, manual copy, or `tools/deploy_ha.py --blueprints`), delete any
  automations created from them and remove the blueprint files under
  **Settings** → **Automations & scenes** → **Blueprints** (or
  `blueprints/automation/meltem_ventilation/` in your Home Assistant
  configuration directory).
- **Custom dashboards & automations:** Remove any `custom:meltem-*` cards,
  `custom:meltem-ventilation` strategies, exported dashboard configurations, or
  automations referencing Meltem entities, service actions, or filter triggers
  and conditions (`filter_change_due`, `filter_check_recommended`). Saved
  cross-ventilation favorites live only in your browser's `localStorage` and
  leave no server-side files behind.

Removing the integration only affects Home Assistant. It does not reset or
change the gateway, ventilation units, or their settings in the Meltem app.
