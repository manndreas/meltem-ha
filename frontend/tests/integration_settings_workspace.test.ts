import { render } from "lit";
import { afterEach, describe, expect, it, vi } from "vitest";

import {
  draftFromPayload,
  type IntegrationSettingsDraft,
  type IntegrationSettingsSectionId,
  type IntegrationSettingsValidationError,
} from "../src/cards/integration_settings/integration-settings-logic.ts";
import {
  formatValidationError,
  type IntegrationSettingsSectionContext,
  renderIntegrationSettingsSectionBody,
  renderSectionSummary,
  safeInternalUrl,
  sectionIcon,
  sectionTitleKey,
} from "../src/cards/integration_settings/integration-settings-sections.ts";
import {
  extractRoomKeyFromNode,
  isIntegrationSectionNode,
  parseWorkspaceRoomSubpage,
  renderAdminRequiredCard,
  renderSettingsWorkspace,
  resolveRoomSubpage,
  resolveWorkspaceNode,
  roomSubpagesFor,
  type SettingsWorkspaceRenderContext,
} from "../src/cards/integration_settings/integration-settings-workspace.ts";
import { tCard } from "../src/cards/shared.ts";
import { COMMON_UI_I18N } from "../src/generated/i18n/common.ts";
import { INTEGRATION_SETTINGS_CARD_I18N } from "../src/generated/i18n/integration_settings.ts";
import type { IntegrationSettingsPayload, IntegrationSettingsRoomPayload } from "../src/types.ts";
import { makeDeviceConfigHubPayload, makeDeviceConfigHubUnit } from "./helpers/fixtures.ts";
import { captureEvents, makeMockHass } from "./helpers/hass.ts";

function makeRoom(
  overrides: Partial<IntegrationSettingsRoomPayload> = {},
): IntegrationSettingsRoomPayload {
  return {
    key: "living",
    name: "Wohnzimmer",
    profile_label: "M-WRG-II (-FC)",
    slave: 2,
    floor_name: "Erdgeschoss",
    has_humidity_sensor: true,
    volume_m3: 80,
    surface_temperature_entity: "sensor.wall_living",
    device_url: "/config/devices/device/dev_living",
    ...overrides,
  };
}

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
      makeRoom(),
      makeRoom({
        key: "office",
        name: "Büro",
        profile_label: "M-WRG-S",
        slave: 3,
        floor_name: null,
        has_humidity_sensor: false,
        volume_m3: null,
        surface_temperature_entity: null,
      }),
    ],
    gateway: {
      connected: true,
      model_id: "BRDG-02EM23",
      sw_version: "65332",
      sw_build_date: "2023-10-18",
      clock_status: "synced",
      free_slot_count: 13,
      free_slaves: [4, 5, 6],
      max_units: 15,
      self_test_running: false,
    },
    pairing: null,
    ...overrides,
  };
}

function makeSectionCtx(
  overrides: Partial<IntegrationSettingsSectionContext> = {},
): IntegrationSettingsSectionContext {
  const payload = overrides.payload ?? makePayload();
  const draft = overrides.draft ?? draftFromPayload(payload);
  const lang = overrides.lang ?? "de";
  return {
    uid: "t1",
    lang,
    payload,
    draft,
    canManage: payload.can_manage,
    saving: false,
    sensors: [
      { entityId: "sensor.outdoor_temp", label: "Außen (sensor.outdoor_temp)" },
      { entityId: "sensor.wall_living", label: "Wand (sensor.wall_living)" },
    ],
    errors: [],
    t: (key, vars) => tCard(INTEGRATION_SETTINGS_CARD_I18N, lang, key, vars),
    tc: (key, vars) => tCard(COMMON_UI_I18N, lang, key, vars),
    onUpdateDraft: vi.fn(),
    onMoveRoom: vi.fn(),
    ...overrides,
  };
}

function makeWorkspaceCtx(
  overrides: Partial<SettingsWorkspaceRenderContext> = {},
): SettingsWorkspaceRenderContext {
  const host = Object.assign(document.createElement("div"), {
    updateComplete: Promise.resolve(true),
  });
  document.body.append(host);
  const sec = makeSectionCtx(overrides);
  return {
    ...sec,
    host,
    hass: makeMockHass({ callWS: async () => ({ found: false }) }),
    showHeader: true,
    showSupportLinks: true,
    entryId: "entry_1",
    roomNavigationEnabled: true,
    hubPayload: makeDeviceConfigHubPayload({
      units: [
        makeDeviceConfigHubUnit({
          key: "living",
          name: "Wohnzimmer",
          available: true,
          initializing: false,
          schedule_count: 3,
          room_path: "room-living",
          profile_label: "M-WRG-II (-FC)",
        }),
        makeDeviceConfigHubUnit({
          key: "office",
          name: "Büro",
          available: false,
          initializing: true,
          schedule_count: 0,
          room_path: "",
          profile_label: "",
        }),
      ],
    }),
    activeNode: "dashboard",
    roomSubpage: "keypad",
    devicesExpanded: true,
    dirtySections: new Set(),
    dirtyCount: 0,
    reloadRecommended: false,
    holdingOver: false,
    pairingBadge: null,
    unbindDisabled: false,
    widgetError: null,
    actionError: null,
    onSelectNode: vi.fn(),
    onSelectRoomSubpage: vi.fn(),
    onOpenUnbindModal: vi.fn(),
    onToggleDevicesBranch: vi.fn(),
    onRetryWidget: vi.fn(),
    onReloadPage: vi.fn(),
    onDismissActionError: vi.fn(),
    onDiscard: vi.fn(),
    onSubmit: vi.fn(),
    ...overrides,
  };
}

afterEach(() => {
  document.body.innerHTML = "";
  vi.restoreAllMocks();
});

describe("integration-settings-sections", () => {
  it("returns icons and title keys for all 4 sections", () => {
    const sections: IntegrationSettingsSectionId[] = [
      "dashboard",
      "physics",
      "filters",
      "advanced",
    ];
    for (const s of sections) {
      expect(sectionIcon(s)).toMatch(/^mdi:/);
      expect(sectionTitleKey(s)).toBe(`section_${s}`);
    }
  });

  it("renders section summaries across all conditional branches", () => {
    // Dashboard: sidebar off, 1 room, multiple rooms
    const oneRoomPayload = makePayload({ rooms: [makeRoom()] });
    expect(
      renderSectionSummary(
        "dashboard",
        makeSectionCtx({
          payload: oneRoomPayload,
          draft: { ...draftFromPayload(oneRoomPayload), show_sidebar_dashboard: false },
        }),
      ),
    ).toContain("Etage & Name");
    expect(
      renderSectionSummary("dashboard", makeSectionCtx({ payload: oneRoomPayload })),
    ).toContain("1");
    expect(renderSectionSummary("dashboard", makeSectionCtx())).toContain("2");

    // Physics: integer area, fractional area, invalid area + planner_nl, nl-only, planner-only, unconfigured
    const base = draftFromPayload(makePayload());
    expect(renderSectionSummary("physics", makeSectionCtx({ draft: base }))).toContain("140");
    expect(
      renderSectionSummary(
        "physics",
        makeSectionCtx({ draft: { ...base, living_area_m2: "140.5" } }),
      ),
    ).toContain("140,5");
    expect(
      renderSectionSummary(
        "physics",
        makeSectionCtx({
          draft: { ...base, living_area_m2: "abc", planner_nominal_m3h: "120" },
        }),
      ),
    ).toContain("abc");
    expect(
      renderSectionSummary(
        "physics",
        makeSectionCtx({
          draft: { ...base, living_area_m2: "", planner_nominal_m3h: "120" },
        }),
      ),
    ).toContain("120,0");
    expect(
      renderSectionSummary(
        "physics",
        makeSectionCtx({
          draft: { ...base, living_area_m2: "", planner_reduced_m3h: "80" },
        }),
      ),
    ).toBeTruthy();
    expect(
      renderSectionSummary("physics", makeSectionCtx({ draft: { ...base, living_area_m2: "" } })),
    ).toBeTruthy();

    // Filters: off, half_year, custom with value, custom blank fallback, season hint on/off
    expect(
      renderSectionSummary(
        "filters",
        makeSectionCtx({
          draft: { ...base, filter_check_mode: "off", filter_heating_season_hint: false },
        }),
      ),
    ).toBeTruthy();
    expect(
      renderSectionSummary(
        "filters",
        makeSectionCtx({
          draft: {
            ...base,
            filter_check_mode: "custom",
            filter_check_days: "90",
            filter_heating_season_hint: true,
          },
        }),
      ),
    ).toContain("90");
    expect(
      renderSectionSummary(
        "filters",
        makeSectionCtx({
          draft: {
            ...base,
            filter_check_mode: "custom",
            filter_check_days: "   ",
            filter_heating_season_hint: false,
          },
        }),
      ),
    ).toContain("182");

    // Advanced: valid number vs non-finite string
    expect(
      renderSectionSummary(
        "advanced",
        makeSectionCtx({ draft: { ...base, max_requests_per_second: "bad" } }),
      ),
    ).toContain("bad");
  });

  it("formats all 6 validation error kinds including missing roomName fallback", () => {
    const ctx = makeSectionCtx();
    const errs: IntegrationSettingsValidationError[] = [
      { section: "physics", field: "living_area_m2", kind: "living_area" },
      { section: "physics", field: "planner_nominal_m3h", kind: "planner_range" },
      { section: "physics", field: "planner_order", kind: "planner_order" },
      { section: "physics", field: "room_volume_living", kind: "room_volume", roomName: "Bad" },
      { section: "physics", field: "room_volume_x", kind: "room_volume" },
      { section: "filters", field: "filter_check_days", kind: "filter_days" },
      { section: "advanced", field: "max_requests_per_second", kind: "request_rate" },
    ];
    for (const err of errs) {
      expect(formatValidationError(err, ctx).length).toBeGreaterThan(0);
    }
  });

  it("renders dashboard section and invokes sort mode, move up/down, and sidebar switch handlers", () => {
    const container = document.createElement("div");
    document.body.append(container);
    let currentDraft = draftFromPayload(makePayload());
    const onMoveRoom = vi.fn();
    const ctx = makeSectionCtx({
      draft: currentDraft,
      onUpdateDraft: (updater) => {
        currentDraft = updater(currentDraft);
      },
      onMoveRoom,
    });
    render(renderIntegrationSettingsSectionBody("dashboard", ctx), container);

    // Click "name" sort mode (non-custom keeps prev.room_order)
    const segBtns = Array.from(container.querySelectorAll<HTMLButtonElement>(".ig-seg-btn"));
    segBtns[1].click();
    expect(currentDraft.room_sort_mode).toBe("name");

    // Click "custom" sort mode (captures previewRooms keys)
    segBtns[3].click();
    expect(currentDraft.room_sort_mode).toBe("custom");
    expect(currentDraft.room_order).toEqual(["living", "office"]);

    // Click move down on first room & move up on second room
    const moveBtns = Array.from(container.querySelectorAll<HTMLButtonElement>(".ig-move-btn"));
    moveBtns[1].click();
    moveBtns[2].click();
    expect(onMoveRoom).toHaveBeenNthCalledWith(1, 0, 1);
    expect(onMoveRoom).toHaveBeenNthCalledWith(2, 1, -1);

    // Toggle sidebar switch
    container.querySelector<HTMLButtonElement>('button[role="switch"]')!.click();
    expect(currentDraft.show_sidebar_dashboard).toBe(false);

    // Also render with empty rooms list
    const emptyPayload = makePayload({ rooms: [] });
    render(
      renderIntegrationSettingsSectionBody(
        "dashboard",
        makeSectionCtx({ payload: emptyPayload, draft: draftFromPayload(emptyPayload) }),
      ),
      container,
    );
    expect(container.querySelector(".ig-room-order-list")).toBeNull();
  });

  it("renders physics section with unavailable sensors, validation errors, and fires all input/change handlers", () => {
    const container = document.createElement("div");
    document.body.append(container);
    const payload = makePayload({ outdoor_temperature_entity: "sensor.missing_outdoor" });
    let currentDraft: IntegrationSettingsDraft = {
      ...draftFromPayload(payload),
      room_volumes_m3: {}, // exercises ?? "" fallback
      surface_temperature_entities: {}, // exercises ?? "" fallback
    };
    const errors: IntegrationSettingsValidationError[] = [
      { section: "physics", field: "living_area_m2", kind: "living_area" },
      { section: "physics", field: "planner_nominal_m3h", kind: "planner_range" },
      { section: "physics", field: "planner_order", kind: "planner_order" },
      {
        section: "physics",
        field: "room_volume_living",
        kind: "room_volume",
        roomName: "Wohnzimmer",
      },
    ];
    const ctx = makeSectionCtx({
      payload,
      draft: currentDraft,
      errors,
      onUpdateDraft: (updater) => {
        currentDraft = updater(currentDraft);
      },
    });
    render(renderIntegrationSettingsSectionBody("physics", ctx), container);

    // Unavailable sensor option rendered
    expect(container.textContent).toContain("sensor.missing_outdoor");

    // Living area input
    const areaInput = container.querySelector<HTMLInputElement>('input[name="living_area_m2"]')!;
    areaInput.value = "160";
    areaInput.dispatchEvent(new Event("input"));
    expect(currentDraft.living_area_m2).toBe("160");

    // Insulation select: change to "low" and back to "high"
    const insSelect = container.querySelector<HTMLSelectElement>(
      'select[name="din_insulation_level"]',
    )!;
    insSelect.value = "low";
    insSelect.dispatchEvent(new Event("change"));
    expect(currentDraft.din_insulation_level).toBe("low");
    insSelect.value = "high";
    insSelect.dispatchEvent(new Event("change"));
    expect(currentDraft.din_insulation_level).toBe("high");

    // All 4 planner inputs
    for (const field of [
      "planner_moisture_protection_m3h",
      "planner_reduced_m3h",
      "planner_nominal_m3h",
      "planner_intensive_m3h",
    ] as const) {
      const input = container.querySelector<HTMLInputElement>(`input[name="${field}"]`)!;
      input.value = "99";
      input.dispatchEvent(new Event("input"));
      expect(currentDraft[field]).toBe("99");
    }

    // Outdoor sensor select
    const outSelect = container.querySelector<HTMLSelectElement>(
      'select[name="outdoor_temperature_entity"]',
    )!;
    outSelect.value = "sensor.outdoor_temp";
    outSelect.dispatchEvent(new Event("change"));
    expect(currentDraft.outdoor_temperature_entity).toBe("sensor.outdoor_temp");

    // Room volume input & surface temperature select
    const volInput = container.querySelector<HTMLInputElement>('input[name="volume_living"]')!;
    volInput.value = "85";
    volInput.dispatchEvent(new Event("input"));
    expect(currentDraft.room_volumes_m3.living).toBe("85");

    const surfSelect = container.querySelector<HTMLSelectElement>('select[name="surface_living"]')!;
    surfSelect.value = "sensor.wall_living";
    surfSelect.dispatchEvent(new Event("change"));
    expect(currentDraft.surface_temperature_entities.living).toBe("sensor.wall_living");

    // Empty rooms list hides room physics section
    const emptyPayload = makePayload({ rooms: [] });
    render(
      renderIntegrationSettingsSectionBody(
        "physics",
        makeSectionCtx({ payload: emptyPayload, draft: draftFromPayload(emptyPayload) }),
      ),
      container,
    );
    expect(container.querySelector(".ig-room-physics-list")).toBeNull();
    expect(container.querySelector(".ig-din-preview")?.textContent).toContain("40");
    expect(container.querySelector(".ig-din-preview")?.textContent).toContain("173");

    // Volumes-only layout when no room has a humidity sensor: omits 3rd column, adds .is-volumes-only, and shows total volume
    const volumesOnlyPayload = makePayload({
      living_area_m2: null,
      rooms: [
        makeRoom({
          key: "r1",
          name: "Schlafzimmer",
          has_humidity_sensor: false,
          volume_m3: 45.5,
          surface_temperature_entity: null,
        }),
        makeRoom({
          key: "r2",
          name: "Büro",
          has_humidity_sensor: false,
          volume_m3: 30,
          surface_temperature_entity: null,
        }),
      ],
    });
    render(
      renderIntegrationSettingsSectionBody(
        "physics",
        makeSectionCtx({
          payload: volumesOnlyPayload,
          draft: draftFromPayload(volumesOnlyPayload),
        }),
      ),
      container,
    );
    expect(container.querySelector(".ig-din-preview")).toBeNull();
    expect(container.querySelector(".ig-subheading")?.textContent?.trim()).toBe("Raumvolumina");
    expect(container.querySelector(".ig-volume-total")?.textContent).toContain("75,5");
    expect(container.querySelector(".ig-volume-total")?.textContent).toContain("2/2");
    const volOnlyRows = Array.from(container.querySelectorAll(".ig-room-physics-row"));
    expect(volOnlyRows).toHaveLength(2);
    expect(volOnlyRows.every((row) => row.classList.contains("is-volumes-only"))).toBe(true);
    expect(
      volOnlyRows.every((row) => row.querySelectorAll(".ig-room-physics-cell").length === 1),
    ).toBe(true);

    // Integer room-volume total without decimal and hidden total when no rooms have a volume
    const intVolPayload = makePayload({
      rooms: [
        makeRoom({ key: "r1", has_humidity_sensor: true, volume_m3: 50 }),
        makeRoom({ key: "r2", has_humidity_sensor: false, volume_m3: null }),
      ],
    });
    render(
      renderIntegrationSettingsSectionBody(
        "physics",
        makeSectionCtx({
          payload: intVolPayload,
          draft: draftFromPayload(intVolPayload),
        }),
      ),
      container,
    );
    expect(container.querySelector(".ig-volume-total")?.textContent).toContain("50");
    expect(container.querySelector(".ig-volume-total")?.textContent).toContain("1/2");
    expect(
      container.querySelectorAll(".ig-room-physics-row")[0].classList.contains("is-volumes-only"),
    ).toBe(false);
    expect(
      container
        .querySelectorAll(".ig-room-physics-row")[0]
        .querySelectorAll(".ig-room-physics-cell"),
    ).toHaveLength(2);

    render(
      renderIntegrationSettingsSectionBody(
        "physics",
        makeSectionCtx({
          payload: intVolPayload,
          draft: { ...draftFromPayload(intVolPayload), room_volumes_m3: {} },
        }),
      ),
      container,
    );
    expect(container.querySelector(".ig-volume-total")).toBeNull();
  });

  it("renders filters and advanced sections with error states and fires all handlers", () => {
    const container = document.createElement("div");
    document.body.append(container);
    let currentDraft: IntegrationSettingsDraft = {
      ...draftFromPayload(makePayload()),
      filter_check_mode: "custom",
    };
    const updateDraft = (updater: (prev: IntegrationSettingsDraft) => IntegrationSettingsDraft) => {
      currentDraft = updater(currentDraft);
    };

    // Filters section with custom days error
    render(
      renderIntegrationSettingsSectionBody(
        "filters",
        makeSectionCtx({
          draft: currentDraft,
          errors: [{ section: "filters", field: "filter_check_days", kind: "filter_days" }],
          onUpdateDraft: updateDraft,
        }),
      ),
      container,
    );
    const modeBtns = Array.from(container.querySelectorAll<HTMLButtonElement>(".ig-seg-btn"));
    expect(container.querySelector("#t1-filter-mode-hint")?.textContent).toContain("182");
    expect(container.querySelector(".ig-segmented")?.getAttribute("aria-describedby")).toBe(
      "t1-filter-mode-hint",
    );
    modeBtns[0].click();
    expect(currentDraft.filter_check_mode).toBe("off");
    const daysInput = container.querySelector<HTMLInputElement>('input[name="filter_check_days"]')!;
    daysInput.value = "150";
    daysInput.dispatchEvent(new Event("input"));
    expect(currentDraft.filter_check_days).toBe("150");
    container.querySelector<HTMLButtonElement>('button[role="switch"]')!.click();
    expect(currentDraft.filter_heating_season_hint).toBe(false);

    // Filters section with custom days valid (no error) and season hint off
    render(
      renderIntegrationSettingsSectionBody(
        "filters",
        makeSectionCtx({
          draft: {
            ...currentDraft,
            filter_check_mode: "custom",
            filter_heating_season_hint: false,
          },
          errors: [],
          onUpdateDraft: updateDraft,
        }),
      ),
      container,
    );
    expect(container.querySelector(".ig-error-text")).toBeNull();
    expect(container.querySelector('button[role="switch"]')?.getAttribute("aria-checked")).toBe(
      "false",
    );

    // Advanced section with request rate error & integration URL
    render(
      renderIntegrationSettingsSectionBody(
        "advanced",
        makeSectionCtx({
          draft: currentDraft,
          errors: [{ section: "advanced", field: "max_requests_per_second", kind: "request_rate" }],
          onUpdateDraft: updateDraft,
        }),
      ),
      container,
    );
    const rateInput = container.querySelector<HTMLInputElement>(
      'input[name="max_requests_per_second"]',
    )!;
    rateInput.value = "3.5";
    rateInput.dispatchEvent(new Event("input"));
    expect(currentDraft.max_requests_per_second).toBe("3.5");
    expect(container.querySelector(".ig-error-text")).not.toBeNull();
    const gwLink = container.querySelector<HTMLAnchorElement>(
      'a.ig-link-btn[href="/config/devices/device/dev_gateway"]',
    )!;
    expect(gwLink).not.toBeNull();
    const gwNav = captureEvents(window, "location-changed");
    gwLink.click();
    expect(gwNav.events.length).toBeGreaterThanOrEqual(1);
    expect(window.location.pathname).toBe("/config/devices/device/dev_gateway");

    // Advanced section without gateway device link or integration URL
    render(
      renderIntegrationSettingsSectionBody(
        "advanced",
        makeSectionCtx({
          payload: makePayload({ gateway_device_url: null, integration_url: null }),
          draft: currentDraft,
          errors: [],
          onUpdateDraft: updateDraft,
        }),
      ),
      container,
    );
    expect(container.querySelector("a.ig-link-btn")).toBeNull();
  });
});

describe("integration-settings-workspace", () => {
  it("parses and resolves workspace nodes and room subpages cleanly", () => {
    expect(parseWorkspaceRoomSubpage(null)).toBe("keypad");
    expect(parseWorkspaceRoomSubpage(undefined)).toBe("keypad");
    expect(parseWorkspaceRoomSubpage("settings")).toBe("keypad");
    expect(parseWorkspaceRoomSubpage("schedule")).toBe("schedule");
    expect(parseWorkspaceRoomSubpage("unknown")).toBe("keypad");

    const withHumidity = makeRoom({ has_humidity_sensor: true });
    const withoutHumidity = makeRoom({ key: "office", has_humidity_sensor: false });
    expect(roomSubpagesFor(withHumidity)).toContain("sensors");
    expect(roomSubpagesFor(withoutHumidity)).not.toContain("sensors");
    expect(resolveRoomSubpage("sensors", withHumidity)).toBe("sensors");
    expect(resolveRoomSubpage("sensors", withoutHumidity)).toBe("keypad");

    expect(isIntegrationSectionNode("dashboard")).toBe(true);
    expect(isIntegrationSectionNode("physics")).toBe(true);
    expect(isIntegrationSectionNode("filters")).toBe(true);
    expect(isIntegrationSectionNode("advanced")).toBe(true);
    expect(isIntegrationSectionNode("hub")).toBe(false);
    expect(isIntegrationSectionNode("room:living")).toBe(false);

    expect(extractRoomKeyFromNode("room:living")).toBe("living");
    expect(extractRoomKeyFromNode("dashboard")).toBeNull();

    const rooms = [withHumidity, withoutHumidity];
    expect(resolveWorkspaceNode(null, rooms)).toBe("dashboard");
    expect(resolveWorkspaceNode("physics", rooms)).toBe("physics");
    expect(resolveWorkspaceNode("filters", rooms)).toBe("filters");
    expect(resolveWorkspaceNode("advanced", rooms)).toBe("advanced");
    expect(resolveWorkspaceNode("hub", rooms)).toBe("hub");
    expect(resolveWorkspaceNode("hub", [])).toBe("dashboard");
    expect(resolveWorkspaceNode("room:living", rooms)).toBe("room:living");
    expect(resolveWorkspaceNode("room:missing", rooms)).toBe("dashboard");
    expect(resolveWorkspaceNode("bogus", rooms)).toBe("dashboard");
  });

  it("renders workspace header, nav metadata, sidebar states, and callbacks across all branches", () => {
    const container = document.createElement("div");
    document.body.append(container);

    // 0 rooms, showHeader true, no integration_url, empty area, filters off, non-finite rate,
    // readonly, actionError, widgetError
    const emptyPayload = makePayload({
      rooms: [],
      can_manage: false,
      integration_url: null,
    });
    const emptyDraft: IntegrationSettingsDraft = {
      ...draftFromPayload(emptyPayload),
      living_area_m2: "",
      filter_check_mode: "off",
      max_requests_per_second: "bad",
    };
    const onRetryWidget = vi.fn();
    const onDismissActionError = vi.fn();
    const ctx0 = makeWorkspaceCtx({
      payload: emptyPayload,
      draft: emptyDraft,
      canManage: false,
      hubPayload: null,
      errors: [{ section: "advanced", field: "max_requests_per_second", kind: "request_rate" }],
      widgetError: "Load failed",
      actionError: "Save failed",
      onRetryWidget,
      onDismissActionError,
    });
    render(renderSettingsWorkspace(ctx0), container);
    expect(container.querySelector(".ig-issue-icon")).not.toBeNull();
    expect(container.querySelector(".mv-alert-row")).not.toBeNull();
    expect(container.querySelector(".ig-ws-save-bar")).toBeNull();
    // Click post-load retry and action error dismiss
    container
      .querySelector<HTMLButtonElement>(".mv-post-load-error button, .mv-alert-row button")
      ?.click();
    const buttons = Array.from(container.querySelectorAll<HTMLButtonElement>("button"));
    const retryBtn = buttons.find((b) => b.textContent?.includes("Erneut"));
    retryBtn?.click();
    expect(onRetryWidget).toHaveBeenCalled();
    const dismissBtn = container.querySelector<HTMLButtonElement>(
      ".ig-ws-form .mv-live-region .mv-retry-btn",
    );
    dismissBtn?.click();
    expect(onDismissActionError).toHaveBeenCalled();

    // 1 room, fractional area, custom filter days (empty fallback), reloadRecommended, showHeader false
    const oneRoomPayload = makePayload({ rooms: [makeRoom()] });
    const onReloadPage = vi.fn();
    const onToggleDevicesBranch = vi.fn();
    const ctx1 = makeWorkspaceCtx({
      payload: oneRoomPayload,
      draft: {
        ...draftFromPayload(oneRoomPayload),
        living_area_m2: "140.5",
        filter_check_mode: "custom",
        filter_check_days: " ",
      },
      showHeader: false,
      devicesExpanded: false,
      reloadRecommended: true,
      onReloadPage,
      onToggleDevicesBranch,
    });
    render(renderSettingsWorkspace(ctx1), container);
    expect(container.querySelector(".ig-ws-header")).toBeNull();
    expect(container.querySelector(".ig-ws-room-list")).toBeNull();
    container.querySelector<HTMLButtonElement>(".ig-ws-branch-btn")!.click();
    expect(onToggleDevicesBranch).toHaveBeenCalledTimes(1);
    const reloadBtn = container.querySelector<HTMLButtonElement>(".ig-ws-save-bar button")!;
    reloadBtn.click();
    expect(onReloadPage).toHaveBeenCalledTimes(1);

    // Non-finite living_area_m2 meta + dirtyCount === 1 vs dirtyCount === 2 + saving + discard + submit
    const onDiscard = vi.fn();
    const onSubmit = vi.fn((ev: Event) => ev.preventDefault());
    const ctxDirty = makeWorkspaceCtx({
      payload: oneRoomPayload,
      draft: { ...draftFromPayload(oneRoomPayload), living_area_m2: "abc" },
      dirtyCount: 2,
      dirtySections: new Set(["physics"]),
      saving: false,
      onDiscard,
      onSubmit,
    });
    render(renderSettingsWorkspace(ctxDirty), container);
    expect(container.querySelector(".ig-ws-header-actions .mv-chip")).not.toBeNull();
    const saveBarBtns = Array.from(
      container.querySelectorAll<HTMLButtonElement>(".ig-ws-save-bar button"),
    );
    saveBarBtns[0].click();
    expect(onDiscard).toHaveBeenCalledTimes(1);
    container.querySelector("form")!.dispatchEvent(new Event("submit", { cancelable: true }));
    expect(onSubmit).toHaveBeenCalledTimes(1);

    // Saving state + dirtyCount === 1
    render(
      renderSettingsWorkspace(
        makeWorkspaceCtx({
          dirtyCount: 1,
          saving: true,
        }),
      ),
      container,
    );
    expect(
      container.querySelector<HTMLButtonElement>('.ig-ws-save-bar button[type="submit"]')?.disabled,
    ).toBe(true);
  });

  it("renders dot tones, hub pane without entryId, mobile nav selects, and room detail pane with navigation", () => {
    const container = document.createElement("div");
    document.body.append(container);

    // Hub pane with entryId = null and gateway disconnected + offline unit + missing unit dot tones
    const payload = makePayload({
      rooms: [
        makeRoom({ key: "living", name: "Wohnzimmer" }),
        makeRoom({ key: "office", name: "Büro", floor_name: null, has_humidity_sensor: false }),
        makeRoom({ key: "missing_hub", name: "Keller", slave: 9, floor_name: null }),
      ],
    });
    const hubOffline = makeDeviceConfigHubPayload({
      gateway_connected: true,
      units: [
        makeDeviceConfigHubUnit({
          key: "living",
          name: "Wohnzimmer",
          available: true,
          initializing: false,
        }),
        makeDeviceConfigHubUnit({
          key: "office",
          name: "Büro",
          available: false,
          initializing: false,
        }),
      ],
    });
    const onSelectHub = vi.fn();
    render(
      renderSettingsWorkspace(
        makeWorkspaceCtx({
          payload,
          hubPayload: hubOffline,
          activeNode: "hub",
          entryId: null,
          onSelectNode: onSelectHub,
        }),
      ),
      container,
    );
    expect(container.querySelectorAll(".ig-ws-status-dot.tone-ok").length).toBe(1);
    expect(container.querySelectorAll(".ig-ws-status-dot.tone-error").length).toBe(1);
    expect(container.querySelectorAll(".ig-ws-status-dot.tone-muted").length).toBe(1);
    // Click Hub button in sidebar (5th nav button after 4 integration sections)
    const hubNavBtn = container.querySelectorAll<HTMLButtonElement>(".ig-ws-nav-btn")[4];
    hubNavBtn.click();
    expect(onSelectHub).toHaveBeenCalledWith("hub");

    // Gateway disconnected makes all dots error
    render(
      renderSettingsWorkspace(
        makeWorkspaceCtx({
          payload,
          hubPayload: makeDeviceConfigHubPayload({ gateway_connected: false, units: [] }),
          activeNode: "hub",
        }),
      ),
      container,
    );
    expect(container.querySelectorAll(".ig-ws-status-dot.tone-error").length).toBe(3);

    // Room detail pane with overflow actions menu, mobile nav selects, and schedule subpage
    const onSelectNode = vi.fn();
    const onSelectRoomSubpage = vi.fn();
    const onToggleRoomMenu = vi.fn();
    const onCloseRoomMenu = vi.fn();
    const onRefreshUnit = vi.fn();
    const onCopyUnit = vi.fn();
    const onOpenUnbindModal = vi.fn();
    const ctxRoom = makeWorkspaceCtx({
      activeNode: "room:living",
      roomSubpage: "keypad",
      roomMenuOpen: true,
      roomNavigationEnabled: true,
      pairingBadge: { label: "Kopplung läuft", tone: "info" },
      onSelectNode,
      onSelectRoomSubpage,
      onToggleRoomMenu,
      onCloseRoomMenu,
      onRefreshUnit,
      onCopyUnit,
      onOpenUnbindModal,
    });
    render(renderSettingsWorkspace(ctxRoom), container);

    // Sidebar and mobile select reflect active pairing badge on Advanced & gateway.
    expect(container.querySelector(".ig-ws-pairing-chip")?.textContent?.trim()).toBe(
      "Kopplung läuft",
    );
    expect(
      container.querySelector('#t1-ws-mobile-sel option[value="advanced"]')?.textContent,
    ).toContain("Kopplung läuft");

    // Mobile section select & subpage select
    const mobileSel = container.querySelector<HTMLSelectElement>("#t1-ws-mobile-sel")!;
    mobileSel.value = "filters";
    mobileSel.dispatchEvent(new Event("change"));
    expect(onSelectNode).toHaveBeenCalledWith("filters");

    const mobileSub = container.querySelector<HTMLSelectElement>("#t1-ws-mobile-subpage")!;
    mobileSub.value = "schedule";
    mobileSub.dispatchEvent(new Event("change"));
    expect(onSelectRoomSubpage).toHaveBeenCalledWith("schedule");

    // Click overflow menu trigger and all 5 menu actions (refresh, copy, device page, open room, unbind)
    container.querySelector<HTMLButtonElement>(".ig-ws-room-menu-btn")!.click();
    expect(onToggleRoomMenu).toHaveBeenCalledTimes(1);

    const menuItems = Array.from(
      container.querySelectorAll<HTMLElement>(".ig-ws-room-menu .mv-menu-item"),
    );
    expect(menuItems).toHaveLength(5);
    menuItems[0].click();
    expect(onRefreshUnit).toHaveBeenCalledTimes(1);

    menuItems[1].click();
    expect(onCopyUnit).toHaveBeenCalledTimes(1);

    const navEvents = captureEvents(window, "location-changed");
    const openDeviceLink = menuItems[2] as HTMLAnchorElement;
    expect(openDeviceLink.getAttribute("href")).toBe("/config/devices/device/dev_living");
    openDeviceLink.click();
    expect(window.location.pathname).toBe("/config/devices/device/dev_living");
    menuItems[3].click();
    expect(navEvents.events.length).toBeGreaterThanOrEqual(2);
    expect(menuItems[4].classList.contains("is-danger")).toBe(true);
    menuItems[4].click();
    expect(onOpenUnbindModal).toHaveBeenCalledWith({ name: "Wohnzimmer", slave: 2 });
    expect(onCloseRoomMenu).toHaveBeenCalledTimes(5);

    // Render room detail pane for schedule subpage with entryId = null, no gateway/device_url/floor/profile,
    // and muted pairingBadge tone.
    render(
      renderSettingsWorkspace(
        makeWorkspaceCtx({
          payload: makePayload({
            gateway: null,
            rooms: [
              makeRoom(),
              makeRoom({
                key: "office",
                name: "Büro",
                profile_label: "",
                slave: 3,
                floor_name: null,
                has_humidity_sensor: false,
                volume_m3: null,
                surface_temperature_entity: null,
                device_url: null,
              }),
            ],
          }),
          activeNode: "room:office",
          roomSubpage: "schedule",
          entryId: null,
          roomNavigationEnabled: false,
          pairingBadge: { label: "Bereit", tone: "muted" },
          holdingOver: true,
          showSupportLinks: false,
        }),
      ),
      container,
    );
    expect(container.querySelector(".ig-ws-room-menu-btn")).toBeNull();
    expect(container.querySelector("mv-embedded-card-host")).not.toBeNull();
    expect(container.querySelector(".ig-reload-banner.is-workspace")).not.toBeNull();
    expect(container.querySelector(".ig-support-footer")).toBeNull();

    // Schedule subpage for admin WITH gateway still shows overflow menu containing only Unbind (no leading divider).
    render(
      renderSettingsWorkspace(
        makeWorkspaceCtx({
          payload: makePayload({
            rooms: [
              makeRoom({
                key: "office",
                name: "Büro",
                profile_label: "M-WRG-S",
                slave: 3,
                floor_name: null,
                has_humidity_sensor: false,
                volume_m3: null,
                surface_temperature_entity: null,
                device_url: null,
              }),
            ],
          }),
          activeNode: "room:office",
          roomSubpage: "schedule",
          roomMenuOpen: true,
          roomNavigationEnabled: false,
        }),
      ),
      container,
    );
    expect(container.querySelectorAll(".ig-ws-room-menu .mv-menu-item")).toHaveLength(1);
    expect(container.querySelector(".ig-ws-room-menu .mv-menu-divider")).toBeNull();
  });

  it("sanitizes integration_url links across workspace header and advanced section", () => {
    expect(safeInternalUrl("/config/integrations/integration/meltem_ventilation")).toBe(
      "/config/integrations/integration/meltem_ventilation",
    );
    expect(safeInternalUrl("  /config/repairs  ")).toBe("/config/repairs");
    for (const unsafe of [
      null,
      undefined,
      "",
      "   ",
      "javascript:alert(1)",
      "JAVASCRIPT:alert(1)",
      "//evil.example/config",
      "https://evil.example/config",
      "/config\\evil",
      "/config\n/evil",
      "relative/path",
    ]) {
      expect(safeInternalUrl(unsafe)).toBeNull();
    }

    const container = document.createElement("div");
    document.body.append(container);

    // Unsafe integration_url is omitted in both workspace header and advanced section.
    const unsafePayload = makePayload({
      integration_url: "javascript:alert(1)",
      gateway_device_url: "//evil.example/device",
    });
    render(renderSettingsWorkspace(makeWorkspaceCtx({ payload: unsafePayload })), container);
    expect(container.querySelector(".ig-ws-header-actions a")).toBeNull();

    render(
      renderIntegrationSettingsSectionBody(
        "advanced",
        makeSectionCtx({ payload: unsafePayload, draft: draftFromPayload(unsafePayload) }),
      ),
      container,
    );
    expect(container.querySelector("a.ig-link-btn")).toBeNull();

    // Safe integration_url renders and navigates via SPA router without full-page reload.
    render(renderSettingsWorkspace(makeWorkspaceCtx()), container);
    const headerLink = container.querySelector<HTMLAnchorElement>(".ig-ws-header-actions a")!;
    expect(headerLink.getAttribute("href")).toBe(
      "/config/integrations/integration/meltem_ventilation",
    );
    const headerNav = captureEvents(window, "location-changed");
    headerLink.click();
    expect(headerNav.events.length).toBeGreaterThanOrEqual(1);
    expect(window.location.pathname).toBe("/config/integrations/integration/meltem_ventilation");

    render(renderIntegrationSettingsSectionBody("advanced", makeSectionCtx()), container);
    const advLink = container.querySelector<HTMLAnchorElement>(
      'a.ig-link-btn[href="/config/integrations/integration/meltem_ventilation"]',
    )!;
    expect(advLink).not.toBeNull();
    const advNav = captureEvents(window, "location-changed");
    advLink.click();
    expect(advNav.events.length).toBeGreaterThanOrEqual(1);
  });

  it("renders a calm admin-required state when workspace receives unauthorized error or non-admin user", () => {
    const container = document.createElement("div");
    document.body.append(container);

    render(
      renderSettingsWorkspace(
        makeWorkspaceCtx({
          widgetError: "Unauthorized",
          showHeader: true,
        }),
      ),
      container,
    );
    expect(container.querySelector(".ig-ws-split")).toBeNull();
    expect(container.querySelector(".mv-retry-btn")).toBeNull();
    expect(container.querySelector(".mv-card-title")?.textContent?.trim()).toBe("Einstellungen");
    expect(container.querySelector(".mv-alert-row")?.textContent).toContain("Administratorrechte");

    render(
      renderSettingsWorkspace(
        makeWorkspaceCtx({
          hass: makeMockHass({
            user: { is_admin: false },
          } as unknown as Parameters<typeof makeMockHass>[0]),
          showHeader: false,
        }),
      ),
      container,
    );
    expect(container.querySelector(".ig-ws-split")).toBeNull();
    expect(container.querySelector(".mv-card-header")).toBeNull();
    expect(container.querySelector(".mv-alert-row")?.textContent).toContain("Administratorrechte");

    render(
      renderAdminRequiredCard({
        showHeader: true,
        title: "Settings",
        message: "Admin required",
      }),
      container,
    );
    expect(container.querySelector(".mv-card-title")?.textContent?.trim()).toBe("Settings");
    expect(container.textContent).toContain("Admin required");
  });
});
