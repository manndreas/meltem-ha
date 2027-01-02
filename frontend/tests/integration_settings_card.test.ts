import { afterEach, describe, expect, it, vi } from "vitest";

import { MeltemIntegrationSettingsCard } from "../src/cards/integration_settings/integration-settings-card.ts";
import { defineElementOnce } from "../src/registry.ts";
import {
  DEVICE_CONFIG_SELECT_UNIT_EVENT,
  DEVICE_CONFIG_SIBLING_READY_EVENT,
  type DeviceConfigSelectUnitDetail,
  WS_COMMANDS,
} from "../src/shared/ws_commands.ts";
import type {
  DeviceConfigHubPayload,
  HomeAssistant,
  IntegrationSettingsPayload,
  SetIntegrationSettingsResponsePayload,
} from "../src/types.ts";
import {
  makeDeviceConfigHubPayload,
  makeDeviceConfigHubUnit,
  makeGatewayPairingPayload,
} from "./helpers/fixtures.ts";
import {
  captureEvents,
  createDeferred,
  makeMockHass,
  makeSubHass,
  settle,
} from "./helpers/hass.ts";

const TAG = "meltem-integration-settings-card-test";
defineElementOnce(TAG, class extends MeltemIntegrationSettingsCard {});

function makePayload(
  overrides: Partial<IntegrationSettingsPayload> = {},
): IntegrationSettingsPayload {
  return {
    found: true,
    language: "de",
    server_now_utc: "2026-12-31T18:00:00Z",
    entry_id: "entry_1",
    can_manage: true,
    integration_url: "/config/integrations/integration/meltem_ventilation",
    gateway_device_url: "/config/devices/device/dev_gateway",
    show_sidebar_dashboard: true,
    room_sort_mode: "floor_and_name",
    room_order: [],
    living_area_m2: 140,
    din_insulation_level: "high",
    planner_moisture_protection_m3h: null,
    planner_reduced_m3h: null,
    planner_nominal_m3h: null,
    planner_intensive_m3h: null,
    resolved_nominal_m3h: 132.8,
    outdoor_temperature_entity: "sensor.outdoor_temp",
    filter_check_mode: "half_year",
    filter_check_days: 182,
    filter_heating_season_hint: true,
    max_requests_per_second: 4.0,
    min_requests_per_second: 0.5,
    max_requests_per_second_limit: 10.0,
    rooms: [
      {
        key: "living",
        name: "Wohnzimmer",
        profile_label: "M-WRG-II (-FC)",
        slave: 2,
        floor_name: "Erdgeschoss",
        has_humidity_sensor: true,
        volume_m3: 80,
        surface_temperature_entity: null,
        device_url: "/config/devices/device/dev_living",
      },
      {
        key: "bath",
        name: "Badezimmer",
        profile_label: "M-WRG-II (-F)",
        slave: 5,
        floor_name: "Obergeschoss",
        has_humidity_sensor: true,
        volume_m3: 25,
        surface_temperature_entity: null,
        device_url: "/config/devices/device/dev_bath",
      },
    ],
    gateway: {
      connected: true,
      model_id: "BRDG-02EM23",
      sw_version: "65332",
      sw_build_date: "2023-10-18",
      clock_status: "synced",
      free_slot_count: 13,
      free_slaves: [3, 4, 6, 7],
      max_units: 15,
      self_test_running: false,
    },
    pairing: makeGatewayPairingPayload({ status: "idle" }),
    ...overrides,
  };
}

function mountCard(hass: HomeAssistant, config: Record<string, unknown> = {}) {
  const el = document.createElement(TAG) as MeltemIntegrationSettingsCard;
  el.setConfig({ show_header: true, language: "de", ...config });
  el.hass = hass;
  document.body.append(el);
  return el;
}

afterEach(() => {
  document.body.innerHTML = "";
  localStorage.clear();
  try {
    window.history.replaceState(null, "", window.location.pathname + window.location.search);
  } catch {
    // Ignore history API restrictions in synthetic origins.
  }
  vi.restoreAllMocks();
});

describe("MeltemIntegrationSettingsCard", () => {
  it("renders 4 collapsed flat hairline disclosures with live summaries and computes card size", async () => {
    const payload = makePayload();
    const hass = makeMockHass({
      callWS: async () => payload,
      states: {
        "sensor.outdoor_temp": {
          state: "8.2",
          attributes: { device_class: "temperature", friendly_name: "Außen" },
        },
      },
    });
    const card = mountCard(hass);
    expect(card.getCardSize()).toBeGreaterThan(0);
    await vi.waitFor(() => {
      expect(card.shadowRoot?.querySelectorAll(".ig-disclosure-btn").length).toBe(4);
    });
    const buttons = Array.from(
      card.shadowRoot!.querySelectorAll<HTMLButtonElement>(".ig-disclosure-btn"),
    );
    expect(buttons.every((b) => b.getAttribute("aria-expanded") === "false")).toBe(true);
    expect(buttons[0].textContent).toContain("Etage & Name");
    expect(buttons[1].textContent).toContain("140");
    expect(buttons[1].textContent).toContain("132,8");
    expect(buttons[2].textContent).toContain("182");
    expect(buttons[3].textContent).toContain("4,0");
  });

  it("renders loading, error with retry, and empty states when data is not found", async () => {
    const deferred = createDeferred<IntegrationSettingsPayload>();
    let fail = true;
    const callWS = vi.fn(async () => {
      if (fail) {
        fail = false;
        throw new Error("WS unavailable");
      }
      return deferred.promise;
    });
    const card = mountCard(makeMockHass({ callWS }), { show_header: false });

    await vi.waitFor(() => {
      expect(card.shadowRoot?.textContent).toContain("WS unavailable");
    });
    // Click retry -> enters loading state
    card.shadowRoot!.querySelector<HTMLButtonElement>("button")!.click();
    await card.updateComplete;
    expect(callWS).toHaveBeenCalledTimes(2);

    // Resolve with found: false -> empty state
    deferred.resolve(makePayload({ found: false }));
    await settle(card);
    expect(card.shadowRoot?.querySelector(".ig-disclosure-btn")).toBeNull();
  });

  it("reorders rooms, switches to custom mode, saves via WS, shows reload hint, and triggers reload", async () => {
    const initial = makePayload();
    const savedPayload = makePayload({
      room_sort_mode: "custom",
      room_order: ["bath", "living"],
      rooms: [initial.rooms[1], initial.rooms[0]],
    });
    const calls: Record<string, unknown>[] = [];
    const hass = makeMockHass({
      callWS: async (msg) => {
        calls.push(msg);
        if (msg.type === WS_COMMANDS.setIntegrationSettings) {
          const resp: SetIntegrationSettingsResponsePayload = {
            settings: savedPayload,
            changed: true,
            dashboard_reload_recommended: true,
          };
          return resp;
        }
        return initial;
      },
    });
    const card = mountCard(hass);
    await vi.waitFor(() => {
      expect(card.shadowRoot?.querySelector(".ig-disclosure-btn")).not.toBeNull();
    });

    // Open and close section via toggle, then re-open
    const firstBtn = card.shadowRoot!.querySelectorAll<HTMLButtonElement>(".ig-disclosure-btn")[0];
    firstBtn.click();
    await card.updateComplete;
    expect(firstBtn.getAttribute("aria-expanded")).toBe("true");
    firstBtn.click();
    await card.updateComplete;
    expect(firstBtn.getAttribute("aria-expanded")).toBe("false");
    firstBtn.click();
    await card.updateComplete;

    // Move second room ("Badezimmer") up
    const moveUpButtons = card.shadowRoot!.querySelectorAll<HTMLButtonElement>(".ig-move-btn");
    moveUpButtons[2].click();
    await card.updateComplete;

    // Save bar appears (dirtyCount === 2)
    const saveBtn = card.shadowRoot!.querySelector<HTMLButtonElement>(".mv-btn-primary");
    expect(saveBtn).not.toBeNull();
    saveBtn!.click();

    await vi.waitFor(() => {
      expect(calls.some((c) => c.type === WS_COMMANDS.setIntegrationSettings)).toBe(true);
    });
    const setCall = calls.find((c) => c.type === WS_COMMANDS.setIntegrationSettings);
    expect(setCall?.settings).toEqual({
      room_sort_mode: "custom",
      room_order: ["bath", "living"],
    });
    await vi.waitFor(() => {
      expect(card.shadowRoot?.textContent).toContain("Neu laden");
    });

    // Click reload button
    const reloadSpy = vi.spyOn(window.location, "reload").mockImplementation(() => {});
    const reloadBtn = Array.from(
      card.shadowRoot!.querySelectorAll<HTMLButtonElement>("button"),
    ).find((b) => b.textContent?.includes("Neu laden"))!;
    reloadBtn.click();
    expect(reloadSpy).toHaveBeenCalledTimes(1);
  });

  it("handles discard, empty submit toast, validation auto-expand, saving state, and WS save error dismissal", async () => {
    const payload = makePayload({ entry_id: "" });
    const saveDeferred = createDeferred<SetIntegrationSettingsResponsePayload>();
    let rejectNext = false;
    const callWS = vi.fn(async (msg: Record<string, unknown>) => {
      if (msg.type === WS_COMMANDS.setIntegrationSettings) {
        if (rejectNext) throw new Error("Save denied");
        return saveDeferred.promise;
      }
      return payload;
    });
    const card = mountCard(makeMockHass({ callWS }));
    await vi.waitFor(() => {
      expect(card.shadowRoot?.querySelectorAll(".ig-disclosure-btn").length).toBe(4);
    });

    // Expand all -> Collapse all
    const expandAllBtn = card.shadowRoot!.querySelector<HTMLButtonElement>(".ig-toolbar-btn")!;
    expandAllBtn.click();
    await card.updateComplete;
    expect(expandAllBtn.getAttribute("aria-expanded")).toBe("true");
    expandAllBtn.click();
    await card.updateComplete;
    expect(expandAllBtn.getAttribute("aria-expanded")).toBe("false");

    // Submit form with no changes -> toast_no_changes (no WS call)
    const toasts = captureEvents(window, "hass-notification");
    card
      .shadowRoot!.querySelector("form")!
      .dispatchEvent(new Event("submit", { cancelable: true }));
    await settle(card);
    expect(callWS).not.toHaveBeenCalledWith(
      expect.objectContaining({ type: WS_COMMANDS.setIntegrationSettings }),
    );
    expect(toasts.events.length).toBeGreaterThanOrEqual(1);

    // Open physics, enter invalid living area -> close section -> submit auto-expands physics section
    const discBtns = Array.from(
      card.shadowRoot!.querySelectorAll<HTMLButtonElement>(".ig-disclosure-btn"),
    );
    discBtns[1].click();
    await card.updateComplete;
    const areaInput = card.shadowRoot!.querySelector<HTMLInputElement>(
      'input[name="living_area_m2"]',
    )!;
    areaInput.value = "5";
    areaInput.dispatchEvent(new Event("input"));
    await card.updateComplete;
    expect(card.shadowRoot!.querySelector(".ig-issue-icon")).not.toBeNull();
    // dirtyCount === 1 branch
    expect(card.shadowRoot!.querySelector(".ig-save-bar")).not.toBeNull();

    // Collapse physics then submit -> validation opens physics back up
    discBtns[1].click();
    await card.updateComplete;
    expect(discBtns[1].getAttribute("aria-expanded")).toBe("false");
    card
      .shadowRoot!.querySelector("form")!
      .dispatchEvent(new Event("submit", { cancelable: true }));
    await card.updateComplete;
    expect(discBtns[1].getAttribute("aria-expanded")).toBe("true");

    // Discard restores clean state
    const discardBtn = card.shadowRoot!.querySelector<HTMLButtonElement>(
      ".ig-save-actions .mv-btn-secondary",
    )!;
    discardBtn.click();
    await card.updateComplete;
    expect(card.shadowRoot!.querySelector(".ig-save-bar")).toBeNull();

    // Make a valid change and start save -> shows saving state & ignores duplicate submit
    const validInput = card.shadowRoot!.querySelector<HTMLInputElement>(
      'input[name="living_area_m2"]',
    )!;
    validInput.value = "155";
    validInput.dispatchEvent(new Event("input"));
    await card.updateComplete;
    card
      .shadowRoot!.querySelector("form")!
      .dispatchEvent(new Event("submit", { cancelable: true }));
    await card.updateComplete;
    const saveSubmitBtn = card.shadowRoot!.querySelector<HTMLButtonElement>(
      '.ig-save-actions button[type="submit"]',
    )!;
    expect(saveSubmitBtn.disabled).toBe(true);
    // Duplicate submit while saving is ignored
    card
      .shadowRoot!.querySelector("form")!
      .dispatchEvent(new Event("submit", { cancelable: true }));
    await settle(card);

    // Resolve save with dashboard_reload_recommended: false
    saveDeferred.resolve({
      settings: makePayload({ entry_id: "", living_area_m2: 155 }),
      changed: true,
      dashboard_reload_recommended: false,
    });
    await settle(card);
    expect(card.shadowRoot!.querySelector(".ig-save-bar")).toBeNull();

    // Trigger save failure -> displays action error box and dismisses it
    rejectNext = true;
    const areaInput2 = card.shadowRoot!.querySelector<HTMLInputElement>(
      'input[name="living_area_m2"]',
    )!;
    areaInput2.value = "165";
    areaInput2.dispatchEvent(new Event("input"));
    await card.updateComplete;
    card
      .shadowRoot!.querySelector("form")!
      .dispatchEvent(new Event("submit", { cancelable: true }));
    await vi.waitFor(() => {
      expect(card.shadowRoot?.textContent).toContain("Save denied");
    });
    const dismissBtn = card.shadowRoot!.querySelector<HTMLButtonElement>(
      ".mv-live-region .mv-retry-btn",
    )!;
    dismissBtn.click();
    await card.updateComplete;
    expect(card.shadowRoot?.textContent).not.toContain("Save denied");
  });

  it("ignores stale pushes after save, preserves dirty edits across pushes, refreshes clean pushes, and handles config changes", async () => {
    const initial = makePayload({ server_now_utc: "2026-12-31T18:00:00Z", living_area_m2: 140 });
    const sub = makeSubHass<IntegrationSettingsPayload>(initial, {
      callWS: async (msg) => {
        if (msg.type === WS_COMMANDS.setIntegrationSettings) {
          return {
            settings: makePayload({
              server_now_utc: "2026-12-31T18:05:00Z",
              living_area_m2: 150,
            }),
            changed: true,
            dashboard_reload_recommended: false,
          };
        }
        return initial;
      },
    });
    const card = mountCard(sub.hass, { entry_id: "entry_1" });
    await vi.waitFor(() => {
      expect(card.shadowRoot?.querySelectorAll(".ig-disclosure-btn").length).toBe(4);
    });

    // Clean background push updates draft
    sub.push(makePayload({ server_now_utc: "2026-12-31T18:01:00Z", living_area_m2: 145 }));
    await card.updateComplete;
    expect(card.shadowRoot!.querySelectorAll(".ig-disclosure-btn")[1].textContent).toContain("145");

    // Make draft dirty -> background push preserves draft
    card.shadowRoot!.querySelectorAll<HTMLButtonElement>(".ig-disclosure-btn")[1].click();
    await card.updateComplete;
    const areaInput = card.shadowRoot!.querySelector<HTMLInputElement>(
      'input[name="living_area_m2"]',
    )!;
    areaInput.value = "150";
    areaInput.dispatchEvent(new Event("input"));
    await card.updateComplete;
    sub.push(makePayload({ server_now_utc: "2026-12-31T18:02:00Z", living_area_m2: 148 }));
    await card.updateComplete;
    expect(areaInput.value).toBe("150");

    // Save sets _savedOverride (18:05:00Z); older push (18:04:00Z) is ignored
    card
      .shadowRoot!.querySelector("form")!
      .dispatchEvent(new Event("submit", { cancelable: true }));
    await settle(card);
    sub.push(makePayload({ server_now_utc: "2026-12-31T18:04:00Z", living_area_m2: 120 }));
    await card.updateComplete;
    expect(card.shadowRoot!.querySelectorAll(".ig-disclosure-btn")[1].textContent).toContain("150");

    // Newer push (>= 18:05:00Z) clears _savedOverride and updates draft
    sub.push(makePayload({ server_now_utc: "2026-12-31T18:06:00Z", living_area_m2: 160 }));
    await card.updateComplete;
    expect(card.shadowRoot!.querySelectorAll(".ig-disclosure-btn")[1].textContent).toContain("160");

    // Push found: false clears draft
    sub.push(makePayload({ server_now_utc: "2026-12-31T18:07:00Z", found: false }));
    await card.updateComplete;
    expect(card.shadowRoot?.querySelector(".ig-disclosure-btn")).toBeNull();

    // Push found: true re-initializes draft
    sub.push(makePayload({ server_now_utc: "2026-12-31T18:08:00Z", found: true }));
    await card.updateComplete;
    expect(card.shadowRoot?.querySelectorAll(".ig-disclosure-btn").length).toBe(4);

    // Changing language triggers soft config reset; changing entry_id triggers full clear
    card.setConfig({ show_header: true, entry_id: "entry_1", language: "en" });
    await settle(card);
    card.setConfig({ show_header: true, entry_id: "entry_2", language: "en" });
    await settle(card);
    expect(sub.subscribeMessage).toHaveBeenCalled();
  });

  it("aborts in-flight save resolution and rejection cleanly if card disconnects mid-save", async () => {
    const payload = makePayload();
    const resolveDeferred = createDeferred<SetIntegrationSettingsResponsePayload>();
    const card1 = mountCard(
      makeMockHass({
        callWS: async (msg) => {
          if (msg.type === WS_COMMANDS.setIntegrationSettings) return resolveDeferred.promise;
          return payload;
        },
      }),
    );
    await vi.waitFor(() => {
      expect(card1.shadowRoot?.querySelector(".ig-disclosure-btn")).not.toBeNull();
    });
    card1.shadowRoot!.querySelectorAll<HTMLButtonElement>(".ig-disclosure-btn")[0].click();
    await card1.updateComplete;
    card1.shadowRoot!.querySelector<HTMLButtonElement>('button[role="switch"]')!.click();
    await card1.updateComplete;
    card1
      .shadowRoot!.querySelector("form")!
      .dispatchEvent(new Event("submit", { cancelable: true }));
    await card1.updateComplete;
    card1.remove();
    resolveDeferred.resolve({
      settings: payload,
      changed: true,
      dashboard_reload_recommended: false,
    });
    await settle(card1);

    // Same for rejection (clear localStorage so section 0 starts closed)
    localStorage.clear();
    const rejectDeferred = createDeferred<SetIntegrationSettingsResponsePayload>();
    const card2 = mountCard(
      makeMockHass({
        callWS: async (msg) => {
          if (msg.type === WS_COMMANDS.setIntegrationSettings) return rejectDeferred.promise;
          return payload;
        },
      }),
    );
    await vi.waitFor(() => {
      expect(card2.shadowRoot?.querySelector(".ig-disclosure-btn")).not.toBeNull();
    });
    card2.shadowRoot!.querySelectorAll<HTMLButtonElement>(".ig-disclosure-btn")[0].click();
    await card2.updateComplete;
    card2.shadowRoot!.querySelector<HTMLButtonElement>('button[role="switch"]')!.click();
    await card2.updateComplete;
    card2
      .shadowRoot!.querySelector("form")!
      .dispatchEvent(new Event("submit", { cancelable: true }));
    await card2.updateComplete;
    card2.remove();
    rejectDeferred.reject(new Error("aborted"));
    await settle(card2);
  });

  it("renders read-only banner and disables inputs for non-admin users", async () => {
    const payload = makePayload({ can_manage: false, integration_url: null });
    const hass = makeMockHass({ callWS: async () => payload });
    const card = mountCard(hass);
    await vi.waitFor(() => {
      expect(card.shadowRoot?.querySelector(".mv-alert-row")).not.toBeNull();
    });
    expect(card.shadowRoot!.textContent).toContain("Administratorrechte");

    // Expand all sections and check inputs/switches are disabled
    card.shadowRoot!.querySelector<HTMLButtonElement>(".ig-toolbar-btn")!.click();
    await card.updateComplete;
    const inputs = Array.from(
      card.shadowRoot!.querySelectorAll<HTMLInputElement>("input, select, button[role='switch']"),
    );
    expect(inputs.length).toBeGreaterThan(0);
    expect(inputs.every((el) => el.disabled)).toBe(true);
  });

  it("persists disclosure open state and handles localStorage exceptions gracefully", async () => {
    const payload = makePayload();
    const hass = makeMockHass({ callWS: async () => payload });
    const card1 = mountCard(hass);
    await vi.waitFor(() => {
      expect(card1.shadowRoot?.querySelectorAll(".ig-disclosure-btn").length).toBe(4);
    });
    card1.shadowRoot!.querySelectorAll<HTMLButtonElement>(".ig-disclosure-btn")[2].click();
    await card1.updateComplete;
    card1.remove();

    const card2 = mountCard(hass);
    await vi.waitFor(() => {
      const btns = card2.shadowRoot?.querySelectorAll<HTMLButtonElement>(".ig-disclosure-btn");
      expect(btns?.[2]?.getAttribute("aria-expanded")).toBe("true");
      expect(btns?.[0]?.getAttribute("aria-expanded")).toBe("false");
    });
    card2.remove();

    // Throw on localStorage read/write -> card still mounts & navigates safely
    const card3 = document.createElement(TAG) as MeltemIntegrationSettingsCard;
    card3.setConfig({ show_header: true, language: "de", layout: "workspace" });
    card3.hass = hass;
    Object.defineProperty(card3, "ownerDocument", {
      value: {
        defaultView: {
          localStorage: {
            getItem() {
              throw new Error("storage disabled");
            },
            setItem() {
              throw new Error("quota exceeded");
            },
          },
          addEventListener: window.addEventListener.bind(window),
          removeEventListener: window.removeEventListener.bind(window),
          dispatchEvent: window.dispatchEvent.bind(window),
        },
      },
      configurable: true,
    });
    document.body.append(card3);
    await vi.waitFor(() => {
      expect(card3.shadowRoot?.querySelector(".ig-ws-sidebar")).not.toBeNull();
    });
    const navBtns = card3.shadowRoot!.querySelectorAll<HTMLButtonElement>(".ig-ws-nav-btn");
    navBtns[1].click();
    await card3.updateComplete;
    expect(card3.shadowRoot?.querySelector(".ig-ws-detail-title")).not.toBeNull();
  });

  it("handles compact post-load error retry, defaultView fallback, null draft/data guards, and workspace hub fallback", async () => {
    // getCardSize before setConfig exercises _config.layout ?? "compact"
    const bare = document.createElement(TAG) as MeltemIntegrationSettingsCard;
    expect(bare.getCardSize()).toBeGreaterThan(0);

    // Guards when data is not loaded (!data?.found) and _handleSelectUnitEvent in compact mode
    const bareInternal = bare as unknown as {
      _updateDraft(fn: (d: unknown) => unknown): void;
      _moveRoom(idx: number, delta: -1 | 1): void;
      _discardChanges(): void;
      _handleSelectUnitEvent(ev: Event): void;
      _reloadPage(): void;
      _draft: unknown;
      _saveChanges(): Promise<void>;
      _widget: { refresh: () => Promise<void> };
    };
    bareInternal._updateDraft((d) => d);
    bareInternal._moveRoom(0, 1);
    bareInternal._discardChanges();
    bareInternal._handleSelectUnitEvent(
      new CustomEvent(DEVICE_CONFIG_SELECT_UNIT_EVENT, {
        detail: {
          unitKey: "living",
          entryId: "e1",
          force: false,
          checkOnly: false,
          handled: false,
        },
      }),
    );

    // Compact mode post-load error banner + retry
    const payload = makePayload({ entry_id: undefined as unknown as string });
    let failRefresh = false;
    const callWS = vi.fn(async (msg: Record<string, unknown>) => {
      if (msg.type === WS_COMMANDS.deviceConfigHub) {
        return { found: false };
      }
      if (failRefresh) throw new Error("Compact refresh failed");
      return payload;
    });
    const card = mountCard(makeMockHass({ callWS }), { layout: "compact" });
    await vi.waitFor(() => {
      expect(card.shadowRoot?.querySelectorAll(".ig-disclosure-btn").length).toBe(4);
    });
    const cardInternal = card as unknown as typeof bareInternal;

    // Trigger post-load error in compact mode and click Retry
    failRefresh = true;
    await cardInternal._widget.refresh();
    await vi.waitFor(() => {
      expect(card.shadowRoot?.textContent).toContain("Compact refresh failed");
    });
    failRefresh = false;
    const retryBtn = Array.from(
      card.shadowRoot!.querySelectorAll<HTMLButtonElement>("button"),
    ).find((b) => b.textContent?.includes("Erneut"))!;
    retryBtn.click();
    await settle(card);

    // Null _draft fallbacks in _updateDraft, _moveRoom, _saveChanges, and render
    cardInternal._draft = null;
    card.requestUpdate();
    await card.updateComplete;
    cardInternal._draft = null;
    cardInternal._updateDraft((d) => d);
    cardInternal._draft = null;
    cardInternal._moveRoom(0, 1);
    cardInternal._draft = null;
    await cardInternal._saveChanges();

    // Workspace mode with missing entry_id & hubPayload found: false + ownerDocument.defaultView null fallback
    const reloadSpy = vi.spyOn(window.location, "reload").mockImplementation(() => {});
    const wsCard = document.createElement(TAG) as MeltemIntegrationSettingsCard;
    wsCard.setConfig({ show_header: true, language: "de", layout: "workspace" });
    wsCard.hass = makeMockHass({ callWS });
    Object.defineProperty(wsCard, "ownerDocument", {
      value: { defaultView: null },
      configurable: true,
    });
    document.body.append(wsCard);
    await vi.waitFor(() => {
      expect(wsCard.shadowRoot?.querySelector(".ig-ws-sidebar")).not.toBeNull();
    });
    // Trigger writeStorageString, syncWorkspaceWindowListener, reloadPage with defaultView === null
    wsCard.shadowRoot!.querySelectorAll<HTMLButtonElement>(".ig-ws-nav-btn")[2].click();
    await wsCard.updateComplete;
    (wsCard as unknown as { _reloadPage(): void })._reloadPage();
    expect(reloadSpy).toHaveBeenCalledTimes(1);

    // Select-unit event when expectedEntry is null (neither config nor payload has entry_id)
    const noEntryDetail: DeviceConfigSelectUnitDetail = {
      unitKey: "living",
      entryId: "any_entry",
      force: false,
      checkOnly: true,
      handled: false,
    };
    window.dispatchEvent(
      new CustomEvent(DEVICE_CONFIG_SELECT_UNIT_EVENT, { detail: noEntryDetail }),
    );
    expect(noEntryDetail.handled).toBe(true);
  });

  it("renders workspace tree navigation, restores storage, handles select-unit events, validation, save, discard, error, and layout switching", async () => {
    localStorage.setItem("meltem_disclosure_v1:settings_workspace_nav", "filters");
    localStorage.setItem("meltem_disclosure_v1:settings_workspace_room_tab", "programs");
    localStorage.setItem("meltem_disclosure_v1:settings_workspace:devices_branch", "0");

    const payload = makePayload();
    const hubPayload: DeviceConfigHubPayload = makeDeviceConfigHubPayload({
      language: "de",
      units: [
        makeDeviceConfigHubUnit({
          key: "living",
          name: "Wohnzimmer",
          schedule_count: 4,
          differs_from_majority: false,
        }),
        makeDeviceConfigHubUnit({
          key: "bath",
          name: "Badezimmer",
          schedule_count: 2,
          differs_from_majority: true,
        }),
      ],
    });
    let failSave = false;
    let failPostLoad = false;
    const callWS = vi.fn(async (msg: Record<string, unknown>) => {
      if (msg.type === WS_COMMANDS.deviceConfigHub) return hubPayload;
      if (msg.type === WS_COMMANDS.unitSettings || msg.type === WS_COMMANDS.unitSchedule) {
        return { found: false };
      }
      if (msg.type === WS_COMMANDS.setIntegrationSettings) {
        if (failSave) throw new Error("Workspace save failed");
        return {
          settings: makePayload({ show_sidebar_dashboard: false }),
          changed: true,
          dashboard_reload_recommended: true,
        };
      }
      if (failPostLoad) throw new Error("Refresh failed");
      return payload;
    });
    const hass = makeMockHass({ callWS });

    const readyEvents = captureEvents(window, DEVICE_CONFIG_SIBLING_READY_EVENT);
    const card = mountCard(hass, { layout: "workspace", room_navigation_enabled: true });
    expect(card.getCardSize()).toBeGreaterThan(0);
    expect(readyEvents.events.length).toBeGreaterThanOrEqual(1);

    await vi.waitFor(() => {
      expect(card.shadowRoot?.querySelector(".ig-ws-sidebar")).not.toBeNull();
    });

    const root = card.shadowRoot!;
    // Restored activeNode = "filters" and devicesExpanded = false
    expect(root.querySelector(".ig-ws-detail-title")?.textContent).toContain("Filterwartung");
    expect(root.querySelector(".ig-ws-room-list")).toBeNull();

    // Expand devices branch via toggle button
    root.querySelector<HTMLButtonElement>(".ig-ws-branch-btn")!.click();
    await card.updateComplete;
    expect(root.querySelectorAll(".ig-ws-nav-btn").length).toBe(7);

    // Switch to Dashboard and toggle sidebar -> dirty
    const navButtons = Array.from(root.querySelectorAll<HTMLButtonElement>(".ig-ws-nav-btn"));
    navButtons[0].click();
    await card.updateComplete;
    root.querySelector<HTMLButtonElement>('button[role="switch"]')!.click();
    await card.updateComplete;
    expect(root.querySelector(".ig-dirty-dot")).not.toBeNull();

    // Discard restores clean state
    root.querySelector<HTMLButtonElement>(".ig-ws-save-bar .mv-btn-secondary")!.click();
    await card.updateComplete;
    expect(root.querySelector(".ig-dirty-dot")).toBeNull();

    // Introduce validation error on Physics, switch to Dashboard, submit -> jumps to Physics
    navButtons[1].click();
    await card.updateComplete;
    const areaInput = root.querySelector<HTMLInputElement>('input[name="living_area_m2"]')!;
    areaInput.value = "5";
    areaInput.dispatchEvent(new Event("input"));
    await card.updateComplete;
    navButtons[0].click();
    await card.updateComplete;
    root.querySelector("form")!.dispatchEvent(new Event("submit", { cancelable: true }));
    await card.updateComplete;
    expect(root.querySelector(".ig-ws-detail-title")?.textContent).toContain("DIN");

    // Discard invalid area, toggle sidebar on Dashboard, fail save, dismiss action error, then succeed
    root.querySelector<HTMLButtonElement>(".ig-ws-save-bar .mv-btn-secondary")!.click();
    await card.updateComplete;
    navButtons[0].click();
    await card.updateComplete;
    root.querySelector<HTMLButtonElement>('button[role="switch"]')!.click();
    await card.updateComplete;

    failSave = true;
    root.querySelector("form")!.dispatchEvent(new Event("submit", { cancelable: true }));
    await vi.waitFor(() => {
      expect(root.textContent).toContain("Workspace save failed");
    });
    root.querySelector<HTMLButtonElement>(".mv-live-region .mv-retry-btn")!.click();
    await card.updateComplete;

    failSave = false;
    root.querySelector("form")!.dispatchEvent(new Event("submit", { cancelable: true }));
    await vi.waitFor(() => {
      expect(root.textContent).toContain("Neu laden");
    });

    // Click workspace reload button
    const reloadSpy = vi.spyOn(window.location, "reload").mockImplementation(() => {});
    root.querySelector<HTMLButtonElement>(".ig-ws-save-bar button")!.click();
    expect(reloadSpy).toHaveBeenCalledTimes(1);

    // Trigger post-load error banner in workspace mode and click retry
    failPostLoad = true;
    (card as unknown as { _widget: { refresh: () => Promise<void> } })._widget.refresh();
    await vi.waitFor(() => {
      expect(root.textContent).toContain("Refresh failed");
    });
    failPostLoad = false;
    const retryBtn = Array.from(root.querySelectorAll<HTMLButtonElement>("button")).find((b) =>
      b.textContent?.includes("Erneut"),
    )!;
    retryBtn.click();
    await settle(card);

    // Select-unit event edge cases: empty unitKey, mismatched entryId, checkOnly: true, then real selection
    const emptyDetail: DeviceConfigSelectUnitDetail = {
      unitKey: "",
      entryId: "entry_1",
      force: false,
      checkOnly: false,
      handled: false,
    };
    window.dispatchEvent(new CustomEvent(DEVICE_CONFIG_SELECT_UNIT_EVENT, { detail: emptyDetail }));
    expect(emptyDetail.handled).toBe(false);

    const wrongEntryDetail: DeviceConfigSelectUnitDetail = {
      unitKey: "bath",
      entryId: "other_entry",
      force: false,
      checkOnly: false,
      handled: false,
    };
    window.dispatchEvent(
      new CustomEvent(DEVICE_CONFIG_SELECT_UNIT_EVENT, { detail: wrongEntryDetail }),
    );
    expect(wrongEntryDetail.handled).toBe(false);

    const checkOnlyDetail: DeviceConfigSelectUnitDetail = {
      unitKey: "bath",
      entryId: "entry_1",
      force: false,
      checkOnly: true,
      handled: false,
    };
    window.dispatchEvent(
      new CustomEvent(DEVICE_CONFIG_SELECT_UNIT_EVENT, { detail: checkOnlyDetail }),
    );
    expect(checkOnlyDetail.handled).toBe(true);

    // Real selection opens bath room with restored subpage ("programs")
    const selectDetail: DeviceConfigSelectUnitDetail = {
      unitKey: "bath",
      entryId: "entry_1",
      force: false,
      checkOnly: false,
      handled: false,
    };
    window.dispatchEvent(
      new CustomEvent(DEVICE_CONFIG_SELECT_UNIT_EVENT, { detail: selectDetail }),
    );
    expect(selectDetail.handled).toBe(true);
    await card.updateComplete;

    expect(root.querySelector(".ig-ws-crumb-room")?.textContent).toBe("Badezimmer");
    const subpages = Array.from(root.querySelectorAll<HTMLButtonElement>(".ig-ws-subpage-btn"));
    expect(subpages.length).toBe(7);
    expect(subpages[1].classList.contains("is-active")).toBe(true);

    // Open room overflow menu, exercise outside pointer close, and trigger embedded refresh & copy bridges
    const menuTrigger = root.querySelector<HTMLButtonElement>(".ig-ws-room-menu-btn")!;
    menuTrigger.click();
    await card.updateComplete;
    expect(root.querySelector(".ig-ws-room-menu")).not.toBeNull();

    // Pointer inside anchor keeps menu open; pointer outside closes it
    menuTrigger.dispatchEvent(new Event("pointerdown", { bubbles: true, composed: true }));
    await card.updateComplete;
    expect(root.querySelector(".ig-ws-room-menu")).not.toBeNull();
    document.body.dispatchEvent(new Event("pointerdown", { bubbles: true }));
    await card.updateComplete;
    expect(root.querySelector(".ig-ws-room-menu")).toBeNull();

    // Trigger refresh & copy menu items against the embedded unit-settings host
    const embedHost = root.querySelector<
      HTMLElement & {
        mountedElement?:
          | (HTMLElement & {
              triggerRefresh?: () => void;
              toggleCopyPanel?: () => void;
            })
          | null;
      }
    >("mv-embedded-card-host")!;
    await vi.waitFor(() => {
      expect(embedHost.mountedElement).not.toBeNull();
    });
    const refreshSpy = vi.fn();
    const copySpy = vi.fn();
    // Exercise both direct card methods and lazy-wrapper Light-DOM child delegation
    Object.assign(embedHost.mountedElement!, {
      triggerRefresh: refreshSpy,
      toggleCopyPanel: undefined,
    });
    const lazyInner = document.createElement("div");
    Object.assign(lazyInner, { toggleCopyPanel: copySpy });
    embedHost.mountedElement!.replaceChildren(lazyInner);
    menuTrigger.click();
    await card.updateComplete;
    root.querySelectorAll<HTMLElement>(".ig-ws-room-menu .mv-menu-item")[0].click();
    await card.updateComplete;
    expect(refreshSpy).toHaveBeenCalledTimes(1);
    expect(root.querySelector(".ig-ws-room-menu")).toBeNull();

    menuTrigger.click();
    await card.updateComplete;
    root.querySelectorAll<HTMLElement>(".ig-ws-room-menu .mv-menu-item")[1].click();
    await card.updateComplete;
    expect(copySpy).toHaveBeenCalledTimes(1);

    // Click Weekly schedule subpage
    subpages[6].click();
    await card.updateComplete;
    expect(subpages[6].classList.contains("is-active")).toBe(true);
    expect(root.querySelector(".ig-ws-detail-title")?.textContent).toBe("Wochenzeitprogramm");

    // Clicking Wohnzimmer auto-collapses Badezimmer and preserves the selected subpage
    const roomButtons = Array.from(root.querySelectorAll<HTMLButtonElement>(".ig-ws-room-btn"));
    roomButtons[0].click();
    await card.updateComplete;
    expect(roomButtons[0].getAttribute("aria-expanded")).toBe("true");
    expect(roomButtons[1].getAttribute("aria-expanded")).toBe("false");
    expect(root.querySelector(".ig-ws-crumb-room")?.textContent).toBe("Wohnzimmer");

    // Switch layout from workspace -> compact detaches workspace listener
    card.setConfig({ show_header: true, language: "de", layout: "compact" });
    await card.updateComplete;
    const afterDetach: DeviceConfigSelectUnitDetail = {
      unitKey: "bath",
      entryId: "entry_1",
      force: false,
      checkOnly: false,
      handled: false,
    };
    window.dispatchEvent(new CustomEvent(DEVICE_CONFIG_SELECT_UNIT_EVENT, { detail: afterDetach }));
    expect(afterDetach.handled).toBe(false);
  });

  it("renders EN/DE support footer in compact and workspace layouts and respects show_support_links", async () => {
    const enPayload = makePayload({ language: "en", can_manage: true });
    const card = mountCard(makeMockHass({ language: "en", callWS: async () => enPayload }), {
      language: "en",
      layout: "compact",
    });
    await vi.waitFor(() => {
      expect(card.shadowRoot?.querySelector(".ig-support-footer")).not.toBeNull();
    });
    const footer = card.shadowRoot!.querySelector(".ig-support-footer")!;
    expect(footer.querySelector(".ig-support-prefix")?.textContent?.trim()).toBe(
      "Meltem Modbus is free & open source · Support development:",
    );
    const links = Array.from(footer.querySelectorAll<HTMLAnchorElement>("a.mv-ext-link"));
    expect(links).toHaveLength(2);
    expect(links.map((a) => a.getAttribute("href"))).toEqual([
      "https://github.com/sponsors/manndreas",
      "https://ko-fi.com/manndreas",
    ]);
    expect(links.map((a) => a.getAttribute("aria-label"))).toEqual([
      "GitHub Sponsors (opens in a new tab)",
      "Ko-fi (opens in a new tab)",
    ]);

    card.setConfig({
      show_header: true,
      language: "en",
      layout: "compact",
      show_support_links: false,
    });
    await card.updateComplete;
    expect(card.shadowRoot?.querySelector(".ig-support-footer")).toBeNull();

    // Workspace layout renders full-width German support footer when enabled, hides when false.
    const dePayload = makePayload({ language: "de", can_manage: false });
    const wsCard = mountCard(
      makeMockHass({
        language: "de",
        callWS: async (msg) =>
          msg.type === WS_COMMANDS.deviceConfigHub ? makeDeviceConfigHubPayload() : dePayload,
      }),
      { language: "de", layout: "workspace" },
    );
    await vi.waitFor(() => {
      expect(wsCard.shadowRoot?.querySelector(".ig-support-footer.is-workspace")).not.toBeNull();
    });
    expect(wsCard.shadowRoot?.querySelector(".ig-support-prefix")?.textContent?.trim()).toBe(
      "Meltem Modbus ist kostenlos & Open Source · Entwicklung unterstützen:",
    );
    wsCard.setConfig({
      show_header: true,
      language: "de",
      layout: "workspace",
      show_support_links: false,
    });
    await wsCard.updateComplete;
    expect(wsCard.shadowRoot?.querySelector(".ig-support-footer")).toBeNull();
  });

  it("handles gateway management actions, paired-units disclosure, Reboot & Unbind dialogs, reload holdover, and room overflow unbind", async () => {
    const wsCalls: Array<Record<string, unknown>> = [];
    let failSync = false;
    let dstSupported = false;
    let failReboot = false;
    let failUnbind = false;
    const basePayload = makePayload({
      language: "en",
      entry_id: "entry_1",
      can_manage: true,
      gateway: {
        connected: true,
        model_id: "BRDG-02EM23",
        sw_version: "65332",
        sw_build_date: "2023-10-18",
        clock_status: "tz_mismatch",
        free_slot_count: 13,
        free_slaves: [3, 4, 6],
        max_units: 15,
        self_test_running: false,
      },
    });
    const { hass: rawHass, push } = makeSubHass(basePayload, {
      callWS: async (msg) => {
        wsCalls.push(msg);
        if (msg.type === WS_COMMANDS.deviceConfigHub) {
          return makeDeviceConfigHubPayload({
            units: [
              makeDeviceConfigHubUnit({ key: "living", name: "Wohnzimmer" }),
              makeDeviceConfigHubUnit({ key: "bath", name: "Badezimmer" }),
            ],
          });
        }
        if (msg.type === WS_COMMANDS.syncGatewayTimeSettings) {
          if (failSync) throw new Error("Sync failed");
          return { dst_rule_supported: dstSupported };
        }
        if (msg.type === WS_COMMANDS.rebootGateway) {
          if (failReboot) throw new Error("Reboot blocked");
          return { rebooted: true };
        }
        if (msg.type === WS_COMMANDS.unbindUnit) {
          if (failUnbind) throw new Error("Unbind blocked");
          return { slave: msg.slave, removed_from_ha: true, reloading: true };
        }
        return { found: false };
      },
    });
    const origSub = rawHass.connection!.subscribeMessage!;
    const hass: HomeAssistant = {
      ...rawHass,
      connection: {
        ...rawHass.connection!,
        subscribeMessage: (cb, msg) => {
          if (msg.type === WS_COMMANDS.subscribeIntegrationSettings) {
            return origSub(cb, msg);
          }
          if (msg.type === WS_COMMANDS.subscribeDeviceConfigHub) {
            cb(
              makeDeviceConfigHubPayload({
                units: [
                  makeDeviceConfigHubUnit({ key: "living", name: "Wohnzimmer" }),
                  makeDeviceConfigHubUnit({ key: "bath", name: "Badezimmer" }),
                ],
              }) as never,
            );
            return Promise.resolve(() => {});
          }
          cb({ found: false } as never);
          return Promise.resolve(() => {});
        },
      },
    };

    const card = mountCard(hass, { language: "en", layout: "compact" });
    await vi.waitFor(() => {
      expect(card.shadowRoot?.querySelectorAll(".ig-disclosure-btn").length).toBe(4);
    });

    // Open Advanced & gateway section.
    card.shadowRoot!.querySelectorAll<HTMLButtonElement>(".ig-disclosure-btn")[3].click();
    await card.updateComplete;
    expect(card.shadowRoot?.querySelector(".ig-gw-hw-sub")?.textContent?.trim()).toBe(
      "BRDG-02EM23 · FW 65332 (2023-10-18)",
    );
    expect(card.shadowRoot?.querySelector(".ig-gw-chips")?.textContent).toContain(
      "Timezone mismatch",
    );
    expect(card.shadowRoot?.querySelector(".ig-gw-chips")?.textContent).toContain(
      "13 of 15 slots free",
    );

    // Sync timezone error -> alert appears and dismisses (with focus restoration); success with EU & non-EU DST.
    failSync = true;
    card.shadowRoot!.querySelector<HTMLButtonElement>('[data-action="sync-tz"]')!.click();
    await vi.waitFor(() => {
      expect(
        card.shadowRoot?.querySelector(".ig-gw-action-error .mv-error-box")?.textContent,
      ).toContain("Sync failed");
    });
    const dismissErrBtn = card.shadowRoot!.querySelector<HTMLButtonElement>(
      ".ig-gw-action-error .mv-retry-btn",
    )!;
    dismissErrBtn.focus();
    dismissErrBtn.click();
    await card.updateComplete;
    expect(card.shadowRoot?.querySelector(".ig-gw-action-error .mv-error-box")).toBeNull();

    failSync = false;
    dstSupported = false;
    card.shadowRoot!.querySelector<HTMLButtonElement>('[data-action="sync-tz"]')!.click();
    await vi.waitFor(() => {
      expect(wsCalls.filter((m) => m.type === WS_COMMANDS.syncGatewayTimeSettings)).toHaveLength(2);
    });
    await settle(card);
    dstSupported = true;
    card.shadowRoot!.querySelector<HTMLButtonElement>('[data-action="sync-tz"]')!.click();
    await vi.waitFor(() => {
      expect(wsCalls.filter((m) => m.type === WS_COMMANDS.syncGatewayTimeSettings)).toHaveLength(3);
    });
    await settle(card);

    // Reboot modal: cancel, error + dismiss with focus, confirm success -> arms 10 s holdover.
    card.shadowRoot!.querySelector<HTMLButtonElement>('[data-action="reboot"]')!.click();
    await card.updateComplete;
    const confirmDlg = card.shadowRoot!.querySelector<HTMLDialogElement>(
      "dialog.ig-confirm-dialog",
    )!;
    expect(confirmDlg.open).toBe(true);
    card.shadowRoot!.querySelector<HTMLButtonElement>(".ig-dialog-cancel")!.click();
    await card.updateComplete;
    expect(confirmDlg.open).toBe(false);

    failReboot = true;
    card.shadowRoot!.querySelector<HTMLButtonElement>('[data-action="reboot"]')!.click();
    await card.updateComplete;
    card.shadowRoot!.querySelector<HTMLButtonElement>('[data-action="confirm-modal"]')!.click();
    await vi.waitFor(() => {
      expect(confirmDlg.open).toBe(true);
      expect(
        confirmDlg.querySelector('.ig-dialog-error[role="alert"] .mv-error-box')?.textContent,
      ).toContain("Reboot blocked");
    });
    expect(card.shadowRoot?.querySelector(".ig-gw-action-error .mv-error-box")).toBeNull();
    const modalDismiss = confirmDlg.querySelector<HTMLButtonElement>(
      ".ig-dialog-error .mv-retry-btn",
    )!;
    modalDismiss.focus();
    modalDismiss.click();
    await card.updateComplete;
    expect(confirmDlg.querySelector(".ig-dialog-error .mv-error-box")).toBeNull();

    failReboot = false;
    card.shadowRoot!.querySelector<HTMLButtonElement>('[data-action="confirm-modal"]')!.click();
    await vi.waitFor(() => {
      expect(confirmDlg.open).toBe(false);
    });

    // Soft-reboot does NOT arm misleading entry-reload holdover (only unbind/reload does).
    expect(card.shadowRoot?.querySelector(".ig-reload-banner")).toBeNull();

    // Paired ventilation units disclosure is collapsed by default; expanding shows rows with Unbind.
    const pairedToggle = card.shadowRoot!.querySelector<HTMLButtonElement>(".ig-paired-toggle")!;
    expect(pairedToggle.getAttribute("aria-expanded")).toBe("false");
    pairedToggle.click();
    await card.updateComplete;
    expect(pairedToggle.getAttribute("aria-expanded")).toBe("true");
    const pairedRows = card.shadowRoot!.querySelectorAll(".ig-paired-row");
    expect(pairedRows).toHaveLength(2);
    expect(pairedRows[0].textContent).toContain("Wohnzimmer");
    expect(pairedRows[0].textContent).toContain("M-WRG-II (-FC)");
    expect(pairedRows[0].textContent).toContain("#2");

    // Unbind from paired-units list: error stays visible in dialog, then retry succeeds.
    failUnbind = true;
    pairedRows[0].querySelector<HTMLButtonElement>('[data-action="unbind"]')!.click();
    await card.updateComplete;
    expect(confirmDlg.open).toBe(true);
    card.shadowRoot!.querySelector<HTMLButtonElement>('[data-action="confirm-modal"]')!.click();
    await vi.waitFor(() => {
      expect(confirmDlg.querySelector(".ig-dialog-error .mv-error-box")?.textContent).toContain(
        "Unbind blocked",
      );
    });
    failUnbind = false;
    card.shadowRoot!.querySelector<HTMLButtonElement>('[data-action="confirm-modal"]')!.click();
    await vi.waitFor(() => {
      expect(confirmDlg.open).toBe(false);
      expect(wsCalls.filter((m) => m.type === WS_COMMANDS.unbindUnit)).toHaveLength(2);
    });

    // Self-test running and gateway offline states show hints and disable actions.
    push({
      ...basePayload,
      gateway: { ...basePayload.gateway!, self_test_running: true },
    });
    await card.updateComplete;
    expect(card.shadowRoot?.textContent).toContain("paused while a unit self-test is running");
    expect(
      card.shadowRoot!.querySelector<HTMLButtonElement>('[data-action="sync-tz"]')!.disabled,
    ).toBe(true);

    push({
      ...basePayload,
      gateway: { ...basePayload.gateway!, connected: false, self_test_running: false },
    });
    await card.updateComplete;
    expect(card.shadowRoot?.textContent).toContain("Connect the Meltem gateway");
    expect(card.shadowRoot!.querySelector<HTMLButtonElement>(".ig-gw-pair-btn")!.disabled).toBe(
      true,
    );

    // Switch to workspace layout and trigger Unbind from room overflow ⋮ menu -> opens root modal outside <form>.
    push(basePayload);
    card.setConfig({ show_header: true, language: "en", layout: "workspace" });
    await card.updateComplete;
    const roomBtn = card.shadowRoot!.querySelector<HTMLButtonElement>(".ig-ws-room-btn")!;
    roomBtn.click();
    await card.updateComplete;
    card.shadowRoot!.querySelector<HTMLButtonElement>(".ig-ws-room-menu-btn")!.click();
    await card.updateComplete;
    const dangerItem = card.shadowRoot!.querySelector<HTMLButtonElement>(
      ".ig-ws-room-menu .mv-menu-item.is-danger",
    )!;
    expect(dangerItem).not.toBeNull();
    dangerItem.click();
    await card.updateComplete;
    const wsConfirmDlg = card.shadowRoot!.querySelector<HTMLDialogElement>(
      "dialog.ig-confirm-dialog",
    )!;
    expect(wsConfirmDlg.open).toBe(true);
    expect(wsConfirmDlg.closest("form")).toBeNull();

    // Live admin revocation closes open confirm modal and hides gateway management.
    push({ ...basePayload, can_manage: false, pairing: null });
    await card.updateComplete;
    expect(wsConfirmDlg.open).toBe(false);
    expect(card.shadowRoot?.querySelector("dialog.ig-confirm-dialog")).toBeNull();
  });

  it("handles Day-1 empty-gateway initial workspace nav, resumable pairing auto-expand, lazy pairing dialog, holdover timer, and disconnect cleanup", async () => {
    vi.useFakeTimers();
    try {
      const emptyPayload = makePayload({
        language: "en",
        rooms: [],
        gateway: {
          connected: true,
          model_id: "BRDG-02EM23",
          sw_version: "65332",
          sw_build_date: null,
          clock_status: "synced",
          free_slot_count: 15,
          free_slaves: [2, 3, 4],
          max_units: 15,
          self_test_running: false,
        },
        pairing: makeGatewayPairingPayload({ status: "idle" }),
      });

      const { hass, push } = makeSubHass(emptyPayload, {
        callWS: async (msg) => {
          if (msg.type === WS_COMMANDS.deviceConfigHub)
            return makeDeviceConfigHubPayload({ units: [] });
          return { ok: true };
        },
      });

      // 1. Day-1 empty gateway in workspace mode auto-selects "advanced" once, but never overrides later tab switches.
      const wsCard = mountCard(hass, { language: "en", layout: "workspace" });
      await vi.advanceTimersByTimeAsync(0);
      await wsCard.updateComplete;
      const activeNav = wsCard.shadowRoot!.querySelector<HTMLButtonElement>(
        ".ig-ws-nav-btn.is-active",
      );
      expect(activeNav?.textContent).toContain("Advanced & gateway");
      expect(wsCard.shadowRoot?.querySelector('[data-action="pair-first"]')).not.toBeNull();

      // Switch to Dashboard, then push another empty payload -> stays on Dashboard!
      wsCard.shadowRoot!.querySelectorAll<HTMLButtonElement>(".ig-ws-nav-btn")[0].click();
      await wsCard.updateComplete;
      push({ ...emptyPayload, server_now_utc: "2026-12-31T18:01:00Z" });
      await wsCard.updateComplete;
      expect(
        wsCard.shadowRoot!.querySelector<HTMLButtonElement>(".ig-ws-nav-btn.is-active")
          ?.textContent,
      ).toContain("Dashboard");

      // Switch back to Advanced & open lazy <mv-pairing-dialog>.
      wsCard.shadowRoot!.querySelectorAll<HTMLButtonElement>(".ig-ws-nav-btn")[3].click();
      await wsCard.updateComplete;
      wsCard.shadowRoot!.querySelector<HTMLButtonElement>('[data-action="pair-first"]')!.click();
      await vi.waitFor(() => {
        const dlg = wsCard.shadowRoot?.querySelector<HTMLElement & { open?: boolean }>(
          "mv-pairing-dialog",
        );
        expect(dlg?.open).toBe(true);
      });

      // Dispatch completed (reloading=true) -> arms holdover -> push found=false -> advance 10.5 s clears holdover.
      const pairingEl = wsCard.shadowRoot!.querySelector("mv-pairing-dialog")!;
      pairingEl.dispatchEvent(
        new CustomEvent("mv-pairing-completed", {
          detail: { unitKey: "slave_2", slave: 2, name: "Living", reloading: true },
          bubbles: true,
          composed: true,
        }),
      );
      await wsCard.updateComplete;
      push({ ...emptyPayload, found: false, gateway: null });
      await wsCard.updateComplete;
      expect(wsCard.shadowRoot?.querySelector(".ig-reload-banner.is-workspace")).not.toBeNull();
      await vi.advanceTimersByTimeAsync(10_500);
      await wsCard.updateComplete;
      expect(wsCard.shadowRoot?.querySelector(".ig-reload-banner")).toBeNull();

      // Failed pairing chip appears until acknowledged via mv-pairing-failure-acknowledged.
      push({
        ...emptyPayload,
        pairing: makeGatewayPairingPayload({
          status: "failed",
          error_code: "no_answer",
          started_at: "2026-12-30T12:00:00Z",
          finished_at: "2026-12-30T12:00:45Z",
          slave: 2,
        }),
      });
      await wsCard.updateComplete;
      expect(wsCard.shadowRoot?.querySelector(".ig-ws-pairing-chip")?.textContent?.trim()).toBe(
        "Pairing failed",
      );
      wsCard.shadowRoot!.querySelector("mv-pairing-dialog")!.dispatchEvent(
        new CustomEvent("mv-pairing-failure-acknowledged", {
          detail: {},
          bubbles: true,
          composed: true,
        }),
      );
      await wsCard.updateComplete;
      expect(wsCard.shadowRoot?.querySelector(".ig-ws-pairing-chip")).toBeNull();
      wsCard
        .shadowRoot!.querySelector("mv-pairing-dialog")!
        .dispatchEvent(new CustomEvent("mv-pairing-undone", { bubbles: true, composed: true }));
      wsCard
        .shadowRoot!.querySelector("mv-pairing-dialog")!
        .dispatchEvent(new CustomEvent("mv-pairing-refresh", { bubbles: true, composed: true }));
      wsCard
        .shadowRoot!.querySelector("mv-pairing-dialog")!
        .dispatchEvent(new CustomEvent("mv-pairing-close", { bubbles: true, composed: true }));
      wsCard.remove();

      // 2. Compact mode: resumable pairing auto-expands "advanced", respects user collapse via _toggleSection & _toggleAllSections.
      localStorage.clear();
      const { hass: compactHass, push: pushCompact } = makeSubHass(
        makePayload({
          language: "en",
          pairing: makeGatewayPairingPayload({ status: "running", slave: 3 }),
        }),
      );
      const compactCard = mountCard(compactHass, { language: "en", layout: "compact" });
      await vi.advanceTimersByTimeAsync(0);
      await compactCard.updateComplete;
      const advBtn =
        compactCard.shadowRoot!.querySelectorAll<HTMLButtonElement>(".ig-disclosure-btn")[3];
      expect(advBtn.getAttribute("aria-expanded")).toBe("true");
      expect(advBtn.textContent).toContain("Pairing in progress");

      // Collapse via toggleSection -> stays collapsed on subsequent running push.
      advBtn.click();
      await compactCard.updateComplete;
      expect(advBtn.getAttribute("aria-expanded")).toBe("false");
      pushCompact(
        makePayload({
          language: "en",
          server_now_utc: "2026-12-31T18:02:00Z",
          pairing: makeGatewayPairingPayload({ status: "running", slave: 3 }),
        }),
      );
      await compactCard.updateComplete;
      expect(advBtn.getAttribute("aria-expanded")).toBe("false");

      // Expand all -> collapse all while pairing resumable -> sets userCollapsed flag cleanly.
      const toggleAllBtn =
        compactCard.shadowRoot!.querySelector<HTMLButtonElement>(".ig-toolbar-btn")!;
      toggleAllBtn.click();
      await compactCard.updateComplete;
      expect(advBtn.getAttribute("aria-expanded")).toBe("true");
      toggleAllBtn.click();
      await compactCard.updateComplete;
      expect(advBtn.getAttribute("aria-expanded")).toBe("false");

      // 3. Non-subscribed fallback refreshes both _widget and _hubWidget, blocks Escape while busy, and cleans up on disconnect/hass=null.
      let settingsCalls = 0;
      let hubCalls = 0;
      const pendingReboot = createDeferred<unknown>();
      const fallbackHass = makeMockHass({
        callWS: (msg) => {
          if (msg.type === WS_COMMANDS.integrationSettings) {
            settingsCalls += 1;
            return Promise.resolve(
              makePayload({ language: "en", rooms: [makePayload().rooms[0]] }),
            );
          }
          if (msg.type === WS_COMMANDS.deviceConfigHub) {
            hubCalls += 1;
            return Promise.resolve(makeDeviceConfigHubPayload());
          }
          if (msg.type === WS_COMMANDS.rebootGateway) return pendingReboot.promise;
          if (msg.type === WS_COMMANDS.syncGatewayTimeSettings) {
            return Promise.resolve({ dst_rule_supported: true });
          }
          return Promise.resolve({ ok: true });
        },
      });
      const fbCard = mountCard(fallbackHass, { language: "en", layout: "workspace" });
      await vi.advanceTimersByTimeAsync(0);
      await fbCard.updateComplete;
      fbCard.shadowRoot!.querySelectorAll<HTMLButtonElement>(".ig-ws-nav-btn")[3].click();
      await fbCard.updateComplete;

      // Single-unit paired count label ("1 unit")
      expect(fbCard.shadowRoot?.querySelector(".ig-paired-toggle")?.textContent).toContain(
        "1 unit",
      );

      const beforeSync = settingsCalls;
      const beforeHubSync = hubCalls;
      fbCard.shadowRoot!.querySelector<HTMLButtonElement>('[data-action="sync-tz"]')!.click();
      await Promise.resolve();
      await Promise.resolve();
      await vi.advanceTimersByTimeAsync(0);
      await fbCard.updateComplete;
      expect(settingsCalls).toBeGreaterThan(beforeSync);
      expect(hubCalls).toBeGreaterThan(beforeHubSync);

      // Confirm dialog @cancel idle vs busy + cancel when dialog.open is false.
      fbCard.shadowRoot!.querySelector<HTMLButtonElement>('[data-action="reboot"]')!.click();
      await fbCard.updateComplete;
      const dlg = fbCard.shadowRoot!.querySelector<HTMLDialogElement>("dialog.ig-confirm-dialog")!;
      const idleCancel = new Event("cancel", { cancelable: true });
      dlg.dispatchEvent(idleCancel);
      expect(idleCancel.defaultPrevented).toBe(false);

      fbCard.shadowRoot!.querySelector<HTMLButtonElement>('[data-action="confirm-modal"]')!.click();
      await fbCard.updateComplete;
      const busyCancel = new Event("cancel", { cancelable: true });
      dlg.dispatchEvent(busyCancel);
      expect(busyCancel.defaultPrevented).toBe(true);

      pendingReboot.resolve({ rebooted: true });
      await Promise.resolve();
      await Promise.resolve();
      await vi.advanceTimersByTimeAsync(0);
      await fbCard.updateComplete;
      expect(dlg.open).toBe(false);

      // Cancel when dialog.open attribute already removed clears modal cleanly.
      fbCard.shadowRoot!.querySelector<HTMLButtonElement>('[data-action="reboot"]')!.click();
      await fbCard.updateComplete;
      dlg.removeAttribute("open");
      fbCard.shadowRoot!.querySelector<HTMLButtonElement>(".ig-dialog-cancel")!.click();
      await fbCard.updateComplete;

      // Setting hass = null & changing entry_id resets transient gateway state cleanly.
      fbCard.hass = null as unknown as HomeAssistant;
      await fbCard.updateComplete;
      fbCard.setConfig({
        show_header: true,
        language: "en",
        layout: "workspace",
        entry_id: "entry_2",
      });
      await fbCard.updateComplete;
      fbCard.remove();
      compactCard.remove();

      // 4. Empty & non-empty gateway with unknown clock/no hw subtitle, disconnect mid-flight, unfocused error dismiss, and unbind reloading=false.
      const syncOkDef = createDeferred<{ dst_rule_supported: boolean }>();
      const syncErrDef = createDeferred<unknown>();
      const rebootErrDef = createDeferred<unknown>();
      const unbindDef = createDeferred<{ reloading: boolean }>();
      const bareGwPayload = makePayload({
        language: "en",
        entry_id: null,
        rooms: [],
        gateway: {
          connected: true,
          model_id: null,
          sw_version: null,
          sw_build_date: null,
          clock_status: "unknown",
          free_slot_count: 15,
          free_slaves: [2],
          max_units: 15,
          self_test_running: false,
        },
        pairing: makeGatewayPairingPayload({ status: "idle" }),
      });

      const { hass: bareHass, push: pushBare } = makeSubHass(bareGwPayload, {
        callWS: (msg) => {
          if (msg.type === WS_COMMANDS.syncGatewayTimeSettings)
            return Promise.reject(new Error("Sync err"));
          if (msg.type === WS_COMMANDS.unbindUnit) return Promise.resolve({ reloading: false });
          return Promise.resolve({ ok: true });
        },
      });
      const bareCard = mountCard(bareHass, { language: "en", layout: "compact" });
      await vi.advanceTimersByTimeAsync(0);
      await bareCard.updateComplete;
      bareCard.shadowRoot!.querySelectorAll<HTMLButtonElement>(".ig-disclosure-btn")[3].click();
      await bareCard.updateComplete;
      expect(bareCard.shadowRoot?.querySelector(".ig-gw-hw-sub")).toBeNull();
      expect(bareCard.shadowRoot?.querySelector(".ig-gw-chips")).toBeNull();

      // Dismiss gateway action error without focus inside error box.
      bareCard.shadowRoot!.querySelector<HTMLButtonElement>('[data-action="sync-tz"]')!.click();
      await Promise.resolve();
      await Promise.resolve();
      await bareCard.updateComplete;
      bareCard
        .shadowRoot!.querySelector<HTMLButtonElement>(".ig-gw-action-error .mv-retry-btn")!
        .click();
      await bareCard.updateComplete;
      expect(bareCard.shadowRoot?.querySelector(".ig-gw-action-error .mv-error-box")).toBeNull();

      // Non-empty gateway with unknown clock, no hw subtitle, active pairing, and unbind with reloading=false.
      pushBare({
        ...bareGwPayload,
        rooms: [makePayload().rooms[0]],
        pairing: makeGatewayPairingPayload({ status: "awaiting_completion", slave: 3 }),
      });
      await bareCard.updateComplete;
      expect(bareCard.shadowRoot?.querySelector(".ig-gw-hw-sub")).toBeNull();
      expect(bareCard.shadowRoot?.querySelector(".ig-gw-chips")?.textContent).toContain(
        "Unit paired",
      );
      bareCard.shadowRoot!.querySelector<HTMLButtonElement>(".ig-paired-toggle")!.click();
      await bareCard.updateComplete;
      bareCard.shadowRoot!.querySelector<HTMLButtonElement>('[data-action="unbind"]')!.click();
      await bareCard.updateComplete;
      bareCard
        .shadowRoot!.querySelector<HTMLButtonElement>('[data-action="confirm-modal"]')!
        .click();
      await Promise.resolve();
      await Promise.resolve();
      await bareCard.updateComplete;
      expect(bareCard.shadowRoot?.querySelector(".ig-reload-banner")).toBeNull();

      // Open pairing dialog, dispatch mv-pairing-completed with reloading=false (does NOT arm holdover).
      bareCard.shadowRoot!.querySelector<HTMLButtonElement>(".ig-gw-pair-btn")!.click();
      await Promise.resolve();
      await Promise.resolve();
      await bareCard.updateComplete;
      bareCard.shadowRoot!.querySelector("mv-pairing-dialog")?.dispatchEvent(
        new CustomEvent("mv-pairing-completed", {
          detail: { unitKey: "slave_3", slave: 3, name: "Study", reloading: false },
          bubbles: true,
          composed: true,
        }),
      );
      pushBare({ ...bareGwPayload, found: false, gateway: null });
      await bareCard.updateComplete;
      expect(bareCard.shadowRoot?.querySelector(".ig-reload-banner")).toBeNull();
      bareCard.remove();

      // Disconnect mid-flight on sync-tz (resolve + reject), reboot (reject), and unbind (resolve).
      const midPayload = makePayload({ language: "en" });
      localStorage.clear();
      const mid1 = mountCard(makeSubHass(midPayload, { callWS: () => syncOkDef.promise }).hass, {
        language: "en",
        layout: "compact",
      });
      await vi.advanceTimersByTimeAsync(0);
      await mid1.updateComplete;
      mid1.shadowRoot!.querySelectorAll<HTMLButtonElement>(".ig-disclosure-btn")[3].click();
      await mid1.updateComplete;
      mid1.shadowRoot!.querySelector<HTMLButtonElement>('[data-action="sync-tz"]')!.click();
      mid1.remove();
      syncOkDef.resolve({ dst_rule_supported: true });

      localStorage.clear();
      const mid2 = mountCard(makeSubHass(midPayload, { callWS: () => syncErrDef.promise }).hass, {
        language: "en",
        layout: "compact",
      });
      await vi.advanceTimersByTimeAsync(0);
      await mid2.updateComplete;
      mid2.shadowRoot!.querySelectorAll<HTMLButtonElement>(".ig-disclosure-btn")[3].click();
      await mid2.updateComplete;
      mid2.shadowRoot!.querySelector<HTMLButtonElement>('[data-action="sync-tz"]')!.click();
      mid2.remove();
      syncErrDef.reject(new Error("late sync err"));

      localStorage.clear();
      const mid3 = mountCard(makeSubHass(midPayload, { callWS: () => rebootErrDef.promise }).hass, {
        language: "en",
        layout: "compact",
      });
      await vi.advanceTimersByTimeAsync(0);
      await mid3.updateComplete;
      mid3.shadowRoot!.querySelectorAll<HTMLButtonElement>(".ig-disclosure-btn")[3].click();
      await mid3.updateComplete;
      mid3.shadowRoot!.querySelector<HTMLButtonElement>('[data-action="reboot"]')!.click();
      await mid3.updateComplete;
      mid3.shadowRoot!.querySelector<HTMLButtonElement>('[data-action="confirm-modal"]')!.click();
      mid3.remove();
      rebootErrDef.reject(new Error("late reboot err"));

      localStorage.clear();
      const mid4 = mountCard(makeSubHass(midPayload, { callWS: () => unbindDef.promise }).hass, {
        language: "en",
        layout: "compact",
      });
      await vi.advanceTimersByTimeAsync(0);
      await mid4.updateComplete;
      mid4.shadowRoot!.querySelectorAll<HTMLButtonElement>(".ig-disclosure-btn")[3].click();
      await mid4.updateComplete;
      mid4.shadowRoot!.querySelector<HTMLButtonElement>(".ig-paired-toggle")!.click();
      await mid4.updateComplete;
      mid4.shadowRoot!.querySelector<HTMLButtonElement>('[data-action="unbind"]')!.click();
      await mid4.updateComplete;
      mid4.shadowRoot!.querySelector<HTMLButtonElement>('[data-action="confirm-modal"]')!.click();
      mid4.remove();
      unbindDef.resolve({ reloading: true });
      await Promise.resolve();
      await Promise.resolve();
    } finally {
      vi.useRealTimers();
    }
  });

  it("enforces DirtyGuard on unsaved integration and embedded edits, performs 3-way baseline merge, syncs URL hash, and surfaces gateway clock alerts", async () => {
    const basePayload = makePayload({
      gateway: {
        ...makePayload().gateway!,
        clock_status: "no_ntp",
      },
    });
    const { hass, push } = makeSubHass(basePayload);
    const card = mountCard(hass, { language: "en", layout: "workspace" });
    await settle(card);

    const navBtns = () =>
      Array.from(card.shadowRoot!.querySelectorAll<HTMLButtonElement>(".ig-ws-nav-btn"));

    // Gateway clock warning alert is surfaced in the advanced / gateway section (index 3).
    navBtns()[3].click();
    await card.updateComplete;
    expect(window.location.hash).toBe("#section=advanced");
    expect(card.shadowRoot!.querySelector(".mv-alert-row")?.textContent).toContain("NTP");

    // 3-way baseline merge: user edits living_area while backend updates outdoor_temperature_entity -> both preserved!
    navBtns()[1].click();
    await card.updateComplete;
    const areaInput = card.shadowRoot!.querySelector<HTMLInputElement>(
      'input[name="living_area_m2"]',
    )!;
    areaInput.value = "145";
    areaInput.dispatchEvent(new Event("input", { bubbles: true }));
    await card.updateComplete;

    push(
      makePayload({
        outdoor_temperature_entity: "sensor.updated_outdoor",
        living_area_m2: 140,
      }),
    );
    await card.updateComplete;
    expect(
      card.shadowRoot!.querySelector<HTMLInputElement>('input[name="living_area_m2"]')!.value,
    ).toBe("145");

    // DirtyGuard blocks silent switch to advanced section when physics draft has unsaved changes.
    navBtns()[3].click();
    await card.updateComplete;
    expect(card.shadowRoot!.querySelector(".ig-ws-dirty-guard")).not.toBeNull();
    expect(window.location.hash).toBe("#section=physics");

    // Stay keeps the user on building with edits intact.
    card.shadowRoot!.querySelector<HTMLButtonElement>(".ig-ws-dirty-stay")!.click();
    await card.updateComplete;
    expect(card.shadowRoot!.querySelector(".ig-ws-dirty-guard")).toBeNull();
    expect(
      card.shadowRoot!.querySelector<HTMLInputElement>('input[name="living_area_m2"]')!.value,
    ).toBe("145");

    // Discard navigates cleanly to advanced and clears unsaved edits.
    navBtns()[3].click();
    await card.updateComplete;
    card.shadowRoot!.querySelector<HTMLButtonElement>(".ig-ws-dirty-discard")!.click();
    await card.updateComplete;
    expect(card.shadowRoot!.querySelector(".ig-ws-dirty-guard")).toBeNull();
    expect(window.location.hash).toBe("#section=advanced");

    // URL hash navigation switches cleanly to a room subpage.
    window.history.replaceState(null, "", "#section=room&unit=living&page=schedule");
    window.dispatchEvent(new HashChangeEvent("hashchange"));
    await card.updateComplete;
    expect(card.shadowRoot!.querySelector(".ig-ws-detail-title")?.textContent).toBe(
      "Weekly schedule",
    );
  });
});
