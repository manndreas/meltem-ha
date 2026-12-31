import { describe, expect, it, vi } from "vitest";

import { MeltemRoomCard } from "../src/cards/room/room-card.ts";
import type { MeltemAirflowSlider } from "../src/components/airflow_slider.ts";
import { defineElementOnce } from "../src/registry.ts";
import { makeAlertItem, makeRoomPayload } from "./helpers/fixtures.ts";
import { captureEvents, makeSubHass, mockCallService, mountCard, settle } from "./helpers/hass.ts";
import {
  CARD_TAG,
  dispatchSlider,
  dispatchSliderCancel,
  mountSubscribedRoomCard,
  queryButton,
  queryRequired,
  querySlider,
  setRawConfig,
  shadowOf,
} from "./helpers/room_card.ts";

defineElementOnce(CARD_TAG, MeltemRoomCard);

describe("<meltem-room-card> tile layout & accessibility", () => {
  it("renders native-HA tile layout with cardSize 2, compact slider, max-3 KPIs, and alert/power/slider actions", async () => {
    const sub = makeSubHass(
      makeRoomPayload({
        extract_air_temperature: 21.8,
        humidity_extract_air: 54,
        co2_extract_air: 840,
        supports_voc: true,
        voc_supply_air: 260,
        days_until_filter_change: 20,
        alerts: [
          makeAlertItem({
            code: "unit_frost",
            severity: "warning",
            title: "Living Room: Frost protection active",
            detail: "One-sided paused",
            unit_key: "slave_2",
            entity_id: "binary_sensor.living_frost",
            navigation_path: "room-slave-2",
          }),
        ],
      }),
    );

    const card = mountCard<MeltemRoomCard>(CARD_TAG, {
      unit: "slave_2",
      layout: "tile",
      navigation_path: "room-slave-2",
    });
    expect(card.getCardSize()).toBe(2);
    expect(card.getGridOptions()).toEqual({ columns: 6, min_columns: 6, rows: "auto" });

    // Skeleton uses compact 2-bar placeholder before data loads.
    await card.updateComplete;
    expect(shadowOf(card).querySelectorAll(".mv-skel-box")).toHaveLength(2);

    card.hass = sub.hass;
    await settle(card);
    expect(shadowOf(card).querySelector(".mv-room-card.is-tile")).not.toBeNull();

    // No bulky toolbar, presets, intensive, sensor row, link toggle, alert stack, schedule chip, or footer.
    for (const selector of [
      ".mv-room-toolbar",
      ".mv-preset-segmented",
      ".mv-intensive-btn",
      ".mv-sensor-row",
      ".mv-coupling-bracket",
      ".mv-schedule-chip",
      ".mv-alert-stack",
      ".mv-card-footer",
    ]) {
      expect(shadowOf(card).querySelector(selector)).toBeNull();
    }

    // Row 1: Room name, airflow readout, mode pill, alert button with count 2, power button.
    expect(queryRequired(card, ".mv-tile-name").textContent).toBe("Living Room");
    expect(queryRequired(card, ".mv-tile-flow").textContent).toContain("40");
    expect(queryRequired(card, ".mv-tile-mode-chip").textContent).toContain("Manual");
    const alertBtn = queryButton(card, "button.mv-tile-alert");
    expect(queryRequired(card, ".mv-tile-alert-count").textContent).toBe("2");
    expect(alertBtn.getAttribute("aria-label")).toContain("2 alerts:");

    // Row 2: Compact slider with showTicks=false.
    const slider = querySlider(card, "mv-airflow-slider.mv-tile-slider");
    expect(slider.showTicks).toBe(false);
    expect(slider.value).toBe(40);

    // Row 3: Capped at max 3 KPIs (Room temp, Humidity, CO₂; VOC omitted by cap).
    const kpiItems = Array.from(
      shadowOf(card).querySelectorAll<HTMLButtonElement>(".mv-tile-kpis .mv-tile-kpi-item"),
    );
    expect(kpiItems).toHaveLength(3);
    expect(kpiItems[0].textContent?.trim()).toBe("21.8\u00a0°C");
    expect(kpiItems[0].getAttribute("aria-label")).toBe("Room: 21.8\u00a0°C");

    // Clicking KPI and alert dispatches hass-more-info; clicking tile main navigates to navigation_path.
    const moreInfo = captureEvents<{ entityId: string }>(card, "hass-more-info");
    const nav = captureEvents(window, "location-changed");
    kpiItems[0].click();
    alertBtn.click();
    expect(moreInfo.events.map((e) => e.entityId)).toEqual([
      "sensor.living_room_temp",
      "binary_sensor.living_frost",
    ]);
    queryButton(card, ".mv-tile-main-btn").click();
    expect(nav.events).toHaveLength(1);

    // Slider preview updates readout without Modbus call; cancel clears; commit sends atomic set_airflow once.
    dispatchSlider(slider, "airflow-preview", 65);
    await card.updateComplete;
    expect(sub.callService).not.toHaveBeenCalled();
    expect(queryRequired(card, ".mv-tile-flow").textContent).toContain("65");
    dispatchSliderCancel(slider);
    await card.updateComplete;
    expect(queryRequired(card, ".mv-tile-flow").textContent).toContain("40");

    dispatchSlider(slider, "airflow-commit", 60);
    await settle(card);
    expect(sub.callService).toHaveBeenCalledWith(
      "meltem_ventilation",
      "set_airflow",
      { supply_airflow: 60, extract_airflow: 60 },
      { device_id: "dev_living" },
    );

    // Power button turns room off cleanly and restores remembered airflow when turned back on.
    queryButton(card, ".mv-tile-power").click();
    await settle(card);
    expect(sub.callService).toHaveBeenCalledWith(
      "meltem_ventilation",
      "set_airflow",
      { supply_airflow: 0, extract_airflow: 0 },
      { device_id: "dev_living" },
    );

    sub.push(makeRoomPayload({ supply_level: 0, extract_level: 0, operation_mode: "off" }));
    await card.updateComplete;
    queryButton(card, ".mv-tile-power").click();
    await settle(card);
    expect(sub.callService).toHaveBeenCalledWith(
      "meltem_ventilation",
      "set_airflow",
      { supply_airflow: 40, extract_airflow: 40 },
      { device_id: "dev_living" },
    );
  });

  it("handles split flow, pending_balanced, write/offline badges, entity fallbacks, and YAML sanitization in tile layout", async () => {
    const { card, push, subscribeMessage } = await mountSubscribedRoomCard(
      {
        airflow_linked: false,
        supply_level: 55,
        extract_level: 30,
        supply_measured: 45,
        extract_measured: 30,
        level_source: "target",
        alerts: [],
      },
      { unit: "slave_2", layout: "tile", navigation_path: "room-slave-2" },
    );

    // Unbalanced split flow shows ↑/↓ readout inside <bdi dir="ltr"> & .mv-measured-note with exact numbers + tooltip.
    const splitFlow = queryRequired(card, ".mv-tile-flow.is-split");
    expect(splitFlow.textContent).toContain("55");
    expect(splitFlow.textContent).toContain("30");
    expect(splitFlow.querySelector('bdi[dir="ltr"]')).not.toBeNull();
    expect(queryRequired(card, ".mv-measured-note").textContent).toContain(
      "Measured: 45/30\u00a0m³/h",
    );
    expect(queryRequired(card, ".mv-measured-note mv-tooltip")).not.toBeNull();
    expect(querySlider(card, ".mv-tile-slider").measuredText).toBe("Measured 45/30 m³/h");
    expect(shadowOf(card).querySelector(".mv-tile-alert")).toBeNull();

    // Tile coupled slider previews, cancels, and ignores non-finite commits cleanly.
    const tileSlider = querySlider(card, ".mv-tile-slider");
    dispatchSlider(tileSlider, "airflow-preview", 60);
    await card.updateComplete;
    expect(tileSlider.value).toBe(60);
    dispatchSliderCancel(tileSlider);
    await card.updateComplete;
    dispatchSlider(tileSlider, "airflow-preview", Number.NaN);
    const badTileCommit = dispatchSlider(tileSlider, "airflow-commit", Number.NaN);
    expect(badTileCommit.defaultPrevented).toBe(true);
    dispatchSlider(tileSlider, "airflow-commit", 50);
    await settle(card);

    // pending_balanced pulses transition readout; transient write status replaces mode chip cleanly.
    push(
      makeRoomPayload({
        level_source: "pending",
        supply_level: 60,
        extract_level: 60,
        supply_measured: 40,
        extract_measured: 40,
        write_status: "pending",
        alerts: [],
      }),
    );
    await card.updateComplete;
    const tilePending = queryRequired(card, ".mv-tile-flow");
    expect(tilePending.textContent).toContain("40 → 60");
    expect(tilePending.classList.contains("mv-pending-pulse")).toBe(true);
    expect(queryRequired(card, ".mv-tile-mode-chip.is-write").textContent).toContain("Sending");

    // Single-unit offline in tile layout shows calm "— m³/h" hero + single error chip; kpi_mode="none" hides Row 3.
    card.setConfig({ unit: "slave_2", layout: "tile", kpi_mode: "none" });
    push(
      makeRoomPayload({
        available: false,
        gateway_connected: true,
        alerts: [
          makeAlertItem({
            code: "unit_offline",
            severity: "error",
            title: "Living Room unavailable",
          }),
        ],
      }),
    );
    await card.updateComplete;
    expect(shadowOf(card).querySelector(".mv-tile-kpis")).toBeNull();
    expect(queryRequired(card, ".mv-tile-mode-chip.is-error").textContent).toContain("Unavailable");
    expect(shadowOf(card).querySelector(".mv-tile-alert")).toBeNull();
    const tileOfflineFlow = queryRequired(card, ".mv-tile-flow.is-muted");
    expect(tileOfflineFlow.querySelector('[aria-hidden="true"]')?.textContent).toBe("—");
    // Mode chip adjacent to flow already announces Unavailable, so flow omits duplicate sr-only text and hides m³/h.
    expect(tileOfflineFlow.querySelector(".mv-sr-only")).toBeNull();
    expect(tileOfflineFlow.querySelector(".mv-tile-unit")?.textContent).toBe("m³/h");
    expect(tileOfflineFlow.querySelector(".mv-tile-unit")?.getAttribute("aria-hidden")).toBe(
      "true",
    );

    // Gateway offline in tile layout uses calm grey/off tone and neutral Gateway offline chip without duplicate SR text.
    push(makeRoomPayload({ available: false, gateway_connected: false, alerts: [] }));
    await card.updateComplete;
    expect(shadowOf(card).querySelector("ha-card.tone-grey")).not.toBeNull();
    expect(shadowOf(card).querySelector(".mv-tile-icon.is-off")).not.toBeNull();
    expect(queryRequired(card, ".mv-tile-icon ha-icon").getAttribute("icon")).toBe(
      "mdi:lan-disconnect",
    );
    const gwTileChip = queryRequired(card, ".mv-tile-mode-chip");
    expect(gwTileChip.classList.contains("is-error")).toBe(false);
    expect(gwTileChip.textContent).toContain("Gateway offline");
    expect(shadowOf(card).querySelector(".mv-tile-flow .mv-sr-only")).toBeNull();
    expect(queryRequired(card, ".mv-tile-unit").getAttribute("aria-hidden")).toBe("true");

    // When an inline write badge hides the mode chip while offline, tile flow keeps sr-only Gateway offline text.
    push(
      makeRoomPayload({
        available: false,
        gateway_connected: false,
        write_status: "pending",
        alerts: [],
      }),
    );
    await card.updateComplete;
    expect(queryRequired(card, ".mv-tile-flow .mv-sr-only").textContent?.trim()).toBe(
      "Gateway offline",
    );

    // Without navigation_path, tile header falls back through supply -> extract -> operation_mode -> connectivity -> static div.
    const moreInfo = captureEvents<{ entityId: string }>(card, "hass-more-info");
    card.setConfig({ unit: "slave_2", layout: "tile", kpi_mode: "overview" });
    const noticeAlert = makeAlertItem({
      code: "unit_notice",
      severity: "info",
      title: "Info only",
      detail: "No entity",
      unit_key: "slave_2",
    });
    for (const [entities, expectedEntity] of [
      [{ supply_level: "fan.living_supply" }, "fan.living_supply"],
      [{ extract_level: "fan.living_extract" }, "fan.living_extract"],
      [{ operation_mode: "select.living_mode" }, "select.living_mode"],
      [{ connectivity: "binary_sensor.living_conn" }, "binary_sensor.living_conn"],
    ] as const) {
      moreInfo.clear();
      push(makeRoomPayload({ available: true, alerts: [noticeAlert], entities }));
      await card.updateComplete;
      queryButton(card, ".mv-tile-main-btn").click();
      expect(moreInfo.events.map((e) => e.entityId)).toEqual([expectedEntity]);
    }
    expect(shadowOf(card).querySelector("span.mv-tile-alert")).not.toBeNull();
    expect(shadowOf(card).querySelector("span.mv-tile-kpi-item")).not.toBeNull();

    // When neither navigation_path nor fallback entities exist, header renders static <div class="mv-tile-main">.
    push(makeRoomPayload({ available: true, entities: {} }));
    await card.updateComplete;
    expect(shadowOf(card).querySelector(".mv-tile-main-btn")).toBeNull();
    expect(shadowOf(card).querySelector("div.mv-tile-main")).not.toBeNull();

    // show_header: false keeps airflow readout and power button without room name/icon.
    push(
      makeRoomPayload({
        available: true,
        alerts: [noticeAlert],
        entities: { supply_level: "fan.living_supply" },
      }),
    );
    card.setConfig({ unit: "slave_2", layout: "tile", show_header: false });
    await card.updateComplete;
    expect(shadowOf(card).querySelector(".mv-tile-name")).toBeNull();
    expect(shadowOf(card).querySelector(".mv-tile-icon")).toBeNull();
    expect(shadowOf(card).querySelector(".mv-tile-power")).not.toBeNull();

    // Alert with null entityId falls back to navigation_path when present.
    card.setConfig({
      unit: "slave_2",
      layout: "tile",
      show_header: true,
      navigation_path: "room-slave-2",
    });
    await card.updateComplete;
    const nav = captureEvents(window, "location-changed");
    queryButton(card, "button.mv-tile-alert").click();
    expect(nav.events).toHaveLength(1);

    // Non-string navigation_path and language values in YAML config are sanitized safely (falls back to more-info).
    nav.clear();
    moreInfo.clear();
    setRawConfig(card, {
      unit: "slave_2",
      layout: "tile",
      show_header: true,
      navigation_path: 123,
      language: 456,
    });
    await card.updateComplete;
    const sanitizedMainBtn = queryButton(card, ".mv-tile-main-btn");
    expect(sanitizedMainBtn.hasAttribute("title")).toBe(false);
    sanitizedMainBtn.click();
    expect(nav.events).toHaveLength(0);
    expect(moreInfo.events.map((e) => e.entityId)).toEqual(["fan.living_supply"]);

    // Leading/trailing whitespace in navigation_path and language is trimmed cleanly.
    setRawConfig(card, {
      unit: "slave_2",
      layout: "tile",
      show_header: true,
      navigation_path: "  room-slave-2  ",
      language: "  de  ",
    });
    await settle(card);
    const trimmedMainBtn = queryButton(card, ".mv-tile-main-btn");
    expect(trimmedMainBtn.getAttribute("title")).toBe("Details öffnen");
    trimmedMainBtn.click();
    expect(nav.events).toHaveLength(1);
    expect(subscribeMessage).toHaveBeenLastCalledWith(
      expect.any(Function),
      expect.objectContaining({ language: "de", unit: "slave_2" }),
    );
  });

  it("mounts persistent .mv-alert-stack.is-empty and uses .mv-sr-only instead of role=text or aria-label on generic spans", async () => {
    const { card, push } = await mountSubscribedRoomCard(
      {
        alerts: [],
        airflow_linked: false,
        supply_level: 55,
        extract_level: 30,
        supply_measured: 55,
        extract_measured: 30,
        write_status: null,
        entities: { supply_level: "fan.living_supply", extract_level: "fan.living_extract" },
      },
      { unit: "slave_2", layout: "compact", show_header: true },
    );

    // Persistent live-region alert stack mounted with .is-empty when alerts=[].
    const alertStack = queryRequired(card, '.mv-alert-stack[role="status"]');
    expect(alertStack.classList.contains("is-empty")).toBe(true);

    // No non-standard role="text" on .mv-split-readout; uses .mv-sr-only instead.
    const splitEl = queryRequired(card, ".mv-split-readout");
    expect(splitEl.hasAttribute("role")).toBe(false);
    expect(splitEl.hasAttribute("aria-label")).toBe(false);
    expect(splitEl.querySelector(".mv-sr-only")?.textContent).toContain("55");

    // Non-button balance chip span omits invalid aria-label and exposes .mv-sr-only full text.
    const staticBalance = queryRequired(card, "span.mv-balance-chip");
    expect(staticBalance.hasAttribute("aria-label")).toBe(false);
    expect(staticBalance.querySelector(".mv-sr-only")?.textContent).toContain("+25");

    // Unknown hero value & write badge span omit invalid aria-label and expose .mv-sr-only text.
    push(
      makeRoomPayload({
        alerts: [],
        airflow_linked: true,
        supply_level: null,
        extract_level: null,
        supply_measured: null,
        extract_measured: null,
        level_source: null,
        write_status: "pending",
        entities: { supply_level: "fan.living_supply" },
      }),
    );
    await card.updateComplete;
    const heroVal = queryRequired(card, ".mv-hero-value");
    expect(heroVal.hasAttribute("aria-label")).toBe(false);
    expect(heroVal.querySelector(".mv-sr-only")?.textContent).toBe("Unknown");
    const writeChip = queryRequired(card, ".mv-hero-write-chip");
    expect(writeChip.hasAttribute("aria-label")).toBe(false);

    // Tile unknown readout and static tile KPI span expose .mv-sr-only without invalid aria-label.
    card.setConfig({ unit: "slave_2", layout: "tile", kpi_mode: "overview" });
    await card.updateComplete;
    expect(queryRequired(card, ".mv-tile-flow .mv-sr-only").textContent).toBe("Unknown");
    const staticKpi = queryRequired(card, "span.mv-tile-kpi-item");
    expect(staticKpi.hasAttribute("aria-label")).toBe(false);
    expect(staticKpi.querySelector(".mv-sr-only")?.textContent).toContain("Room:");
    expect(staticKpi.querySelector(".mv-kpi-chip-val")?.textContent).toContain("21.5");
  });

  it("drives fan rotor via WAAPI FlowAnimationController, ignores drag preview, pauses off-screen/hidden, respects reduced motion, and animates write confirmation", async () => {
    vi.useFakeTimers();

    const ioCallbacks: IntersectionObserverCallback[] = [];
    const ioDisconnect = vi.fn();
    class FakeIntersectionObserver {
      constructor(cb: IntersectionObserverCallback) {
        ioCallbacks.push(cb);
      }
      observe(): void {}
      unobserve(): void {}
      disconnect = ioDisconnect;
    }
    vi.stubGlobal("IntersectionObserver", FakeIntersectionObserver);

    let reducedMotionMatches = false;
    const mqlListeners = new Set<(ev: MediaQueryListEvent) => void>();
    vi.stubGlobal("matchMedia", (query: string) => ({
      media: query,
      get matches() {
        return reducedMotionMatches;
      },
      addEventListener: (_type: string, cb: (ev: MediaQueryListEvent) => void) => {
        mqlListeners.add(cb);
      },
      removeEventListener: (_type: string, cb: (ev: MediaQueryListEvent) => void) => {
        mqlListeners.delete(cb);
      },
    }));

    const callService = mockCallService();
    const { card, push } = await mountSubscribedRoomCard(
      {
        supply_level: 40,
        extract_level: 40,
        supply_measured: 40,
        extract_measured: 40,
        level_source: "target",
        write_status: null,
        write_status_at: "2026-12-22T20:00:00Z",
        alerts: [],
      },
      { unit: "slave_2", layout: "full", show_header: true },
      { callService },
    );

    const rotor = queryRequired(card, ".mv-fan-rotor");
    expect(rotor.getAttribute("icon")).toBe("mdi:fan");
    expect(Number(rotor.getAttribute("data-mv-rate"))).toBeCloseTo(1.21, 2);
    expect(queryRequired(card, ".mv-room-icon-badge").classList.contains("is-fan")).toBe(true);

    // Drag preview must NOT alter WAAPI fan playback rate before commit.
    const supplySlider = queryRequired<MeltemAirflowSlider>(card, ".mv-split-slider");
    dispatchSlider(supplySlider, "airflow-preview", 95);
    await card.updateComplete;
    expect(queryRequired(card, ".mv-hero-value").textContent).toContain("95");
    expect(Number(rotor.getAttribute("data-mv-rate"))).toBeCloseTo(1.21, 2);

    // Committing updates WAAPI target playback rate immediately via committed target hold.
    dispatchSlider(supplySlider, "airflow-commit", 95);
    await vi.advanceTimersByTimeAsync(10);
    await card.updateComplete;
    expect(callService).toHaveBeenCalledTimes(1);
    expect(Number(rotor.getAttribute("data-mv-rate"))).toBeCloseTo(2.393, 2);

    // Pending state pulses readout, write chip, and sliders; IntersectionObserver pauses animations & sliders.
    push(
      makeRoomPayload({
        level_source: "pending",
        supply_level: 95,
        extract_level: 95,
        supply_measured: 40,
        extract_measured: 40,
        write_status: "pending",
        write_status_at: "2026-12-22T20:00:02Z",
        alerts: [],
      }),
    );
    await card.updateComplete;
    const pendingHero = queryRequired(card, ".mv-hero-value");
    const pendingChip = queryRequired(card, ".mv-hero-write-chip");
    expect(pendingHero.classList.contains("mv-pending-pulse")).toBe(true);
    expect(pendingChip.classList.contains("mv-pending-pulse")).toBe(true);
    expect(pendingHero.classList.contains("is-paused")).toBe(false);
    expect(pendingChip.classList.contains("is-paused")).toBe(false);
    expect(supplySlider.paused).toBe(false);

    ioCallbacks[0](
      [{ isIntersecting: false } as IntersectionObserverEntry],
      {} as IntersectionObserver,
    );
    await card.updateComplete;
    expect(pendingHero.classList.contains("is-paused")).toBe(true);
    expect(pendingChip.classList.contains("is-paused")).toBe(true);
    expect(supplySlider.paused).toBe(true);
    expect(rotor.getAnimations()[0]?.playState).toBe("paused");

    // Tile layout also propagates paused state to tile fan WAAPI animation, slider, and pending readout/chip.
    card.setConfig({ unit: "slave_2", layout: "tile", show_header: true });
    await card.updateComplete;
    const tileRotor = queryRequired(card, ".mv-tile-icon .mv-fan-rotor");
    expect(tileRotor.getAnimations()[0]?.playState).toBe("paused");
    expect(querySlider(card, ".mv-tile-slider").paused).toBe(true);
    expect(queryRequired(card, ".mv-tile-flow").classList.contains("is-paused")).toBe(true);
    expect(queryRequired(card, ".mv-tile-mode-chip.is-write").classList.contains("is-paused")).toBe(
      true,
    );

    // Scrolling back on-screen resumes animations; hiding document tab pauses them again.
    card.setConfig({ unit: "slave_2", layout: "full", show_header: true });
    await card.updateComplete;
    ioCallbacks[0](
      [{ isIntersecting: true } as IntersectionObserverEntry],
      {} as IntersectionObserver,
    );
    await card.updateComplete;
    expect(queryRequired(card, ".mv-fan-rotor").getAnimations()[0]?.playState).toBe("running");

    Object.defineProperty(document, "hidden", { value: true, configurable: true });
    Object.defineProperty(document, "visibilityState", { value: "hidden", configurable: true });
    document.dispatchEvent(new Event("visibilitychange"));
    await card.updateComplete;
    expect(queryRequired(card, ".mv-fan-rotor").getAnimations()[0]?.playState).toBe("paused");

    Object.defineProperty(document, "hidden", { value: false, configurable: true });
    Object.defineProperty(document, "visibilityState", { value: "visible", configurable: true });
    document.dispatchEvent(new Event("visibilitychange"));
    await card.updateComplete;
    expect(queryRequired(card, ".mv-fan-rotor").getAnimations()[0]?.playState).toBe("running");

    // prefers-reduced-motion cancels WAAPI animation immediately and zeroes data-mv-rate.
    reducedMotionMatches = true;
    for (const cb of mqlListeners) {
      cb({ matches: true } as MediaQueryListEvent);
    }
    expect(queryRequired(card, ".mv-fan-rotor").getAttribute("data-mv-rate")).toBe("0");
    expect(queryRequired(card, ".mv-fan-rotor").getAnimations()).toHaveLength(0);
    reducedMotionMatches = false;
    for (const cb of mqlListeners) {
      cb({ matches: false } as MediaQueryListEvent);
    }
    expect(
      Number(queryRequired(card, ".mv-fan-rotor").getAttribute("data-mv-rate")),
    ).toBeGreaterThan(0);

    // Confirmed readback enters with .mv-confirm-enter (no pulse) and clears after flash timer.
    push(
      makeRoomPayload({
        level_source: "target",
        supply_level: 95,
        extract_level: 95,
        supply_measured: 95,
        extract_measured: 95,
        write_status: "confirmed",
        write_status_at: "2026-12-22T20:00:05Z",
        alerts: [],
      }),
    );
    await card.updateComplete;
    const confirmedChip = queryRequired(card, ".mv-hero-write-chip");
    expect(confirmedChip.classList.contains("mv-confirm-enter")).toBe(true);
    expect(confirmedChip.classList.contains("mv-pending-pulse")).toBe(false);

    await vi.advanceTimersByTimeAsync(4_100);
    await card.updateComplete;
    expect(shadowOf(card).querySelector(".mv-hero-write-chip")).toBeNull();

    // Stopped unit renders static mdi:fan-off with data-mv-rate="0".
    push(
      makeRoomPayload({
        operation_mode: "off",
        supply_level: 0,
        extract_level: 0,
        supply_measured: 0,
        extract_measured: 0,
        write_status: null,
        alerts: [],
      }),
    );
    await card.updateComplete;
    const stoppedRotor = queryRequired(card, ".mv-fan-rotor");
    expect(stoppedRotor.getAttribute("icon")).toBe("mdi:fan-off");
    expect(stoppedRotor.getAttribute("data-mv-rate")).toBe("0");

    // Clicking Power On from off switches immediately to spinning mdi:fan during committed target hold.
    const powerBtn = queryRequired<HTMLButtonElement>(card, ".mv-power-btn");
    powerBtn.click();
    await vi.advanceTimersByTimeAsync(10);
    await card.updateComplete;
    const poweredOnRotor = queryRequired(card, ".mv-fan-rotor");
    expect(poweredOnRotor.getAttribute("icon")).toBe("mdi:fan");
    expect(Number(poweredOnRotor.getAttribute("data-mv-rate"))).toBeGreaterThan(0);

    // Settled running state, then clicking Power Off switches immediately to static mdi:fan-off
    // with target rate 0 even while residual measured flow (40 m³/h) is still reported.
    push(
      makeRoomPayload({
        operation_mode: "manual",
        supply_level: 40,
        extract_level: 40,
        supply_measured: 40,
        extract_measured: 40,
        level_source: "target",
        write_status: null,
        alerts: [],
      }),
    );
    await card.updateComplete;
    expect(
      Number(queryRequired(card, ".mv-fan-rotor").getAttribute("data-mv-rate")),
    ).toBeGreaterThan(0);
    queryRequired<HTMLButtonElement>(card, ".mv-power-btn").click();
    await vi.advanceTimersByTimeAsync(10);
    await card.updateComplete;
    const poweredOffRotor = queryRequired(card, ".mv-fan-rotor");
    expect(poweredOffRotor.getAttribute("icon")).toBe("mdi:fan-off");
    expect(poweredOffRotor.getAttribute("data-mv-rate")).toBe("0");

    card.remove();
    expect(ioDisconnect).toHaveBeenCalledOnce();
  });

  it("handles tile main more-info fallback, alert navigation fallback, and offline/initializing inline write announcements", async () => {
    const { card, push } = await mountSubscribedRoomCard(
      {
        alerts: [
          makeAlertItem({
            code: "unit_frost",
            severity: "warning",
            title: "Living Room: Frost protection active",
            entity_id: null,
          }),
        ],
      },
      { unit: "slave_2", layout: "tile" },
    );

    // Without navigation_path, clicking tile main dispatches hass-more-info for primary entity.
    const moreInfo = captureEvents<{ entityId: string }>(card, "hass-more-info");
    queryButton(card, ".mv-tile-main-btn").click();
    expect(moreInfo.events.map((e) => e.entityId)).toEqual(["fan.living_supply"]);

    // With navigation_path and alert having no entity_id, clicking tile alert navigates via navPath.
    card.setConfig({ unit: "slave_2", layout: "tile", navigation_path: "room-slave-2" });
    await card.updateComplete;
    const nav = captureEvents(window, "location-changed");
    queryButton(card, "button.mv-tile-alert").click();
    expect(nav.events).toHaveLength(1);

    // Offline + initializing with inline write badge keeps accessible sr-only status text.
    push(
      makeRoomPayload({
        available: false,
        initializing: true,
        gateway_connected: true,
        write_status: "pending",
        alerts: [],
      }),
    );
    await card.updateComplete;
    expect(queryRequired(card, ".mv-tile-flow .mv-sr-only").textContent?.trim()).toBe(
      "Initializing…",
    );

    push(
      makeRoomPayload({
        available: false,
        initializing: false,
        gateway_connected: true,
        write_status: "pending",
        alerts: [],
      }),
    );
    await card.updateComplete;
    expect(queryRequired(card, ".mv-tile-flow .mv-sr-only").textContent?.trim()).toBe(
      "Unavailable",
    );
  });

  it("renders direct room-settings header button on room detail views and targets settings workspace on click", async () => {
    window.localStorage.clear();
    const { card } = await mountSubscribedRoomCard(
      {
        unit_key: "slave_2",
        name: "Living Room",
        time_program_entity_id: "switch.living_schedule",
      },
      { unit: "slave_2", layout: "full", settings_path: "settings" },
    );

    // Header shows settings shortcut button when on room detail view (no navigation_path).
    const settingsLink = queryRequired(card, "a.mv-room-settings-btn") as HTMLAnchorElement;
    expect(settingsLink.getAttribute("aria-label")).toBe("Open room settings: Living Room");
    const navEvents = captureEvents(window, "location-changed");
    settingsLink.click();
    expect(navEvents.events).toHaveLength(1);
    expect(window.localStorage.getItem("meltem_disclosure_v1:settings_workspace_nav")).toBe(
      "room:slave_2",
    );
    expect(window.localStorage.getItem("meltem_disclosure_v1:settings_workspace_room_tab")).toBe(
      "keypad",
    );

    // Mode menu's "Configure schedule" link pre-selects the schedule subpage in Settings.
    queryButton(card, ".mv-mode-trigger").click();
    await card.updateComplete;
    const scheduleLink = queryRequired(card, ".mv-room-menu-footer-link") as HTMLElement;
    scheduleLink.click();
    expect(window.localStorage.getItem("meltem_disclosure_v1:settings_workspace_nav")).toBe(
      "room:slave_2",
    );
    expect(window.localStorage.getItem("meltem_disclosure_v1:settings_workspace_room_tab")).toBe(
      "schedule",
    );

    // On overview grid cards (with navigation_path), header omits the extra settings button.
    card.setConfig({
      unit: "slave_2",
      layout: "compact",
      navigation_path: "room-slave-2",
      settings_path: "settings",
    });
    await card.updateComplete;
    expect(shadowOf(card).querySelector("a.mv-room-settings-btn")).toBeNull();
  });
});
