import { describe, expect, it, vi } from "vitest";

import { MeltemRoomCard } from "../src/cards/room/room-card.ts";
import type { RoomOverviewPayload } from "../src/generated/ws_types.ts";
import { defineElementOnce } from "../src/registry.ts";
import { dismissFallbackToast } from "../src/toast.ts";
import { makeRoomPayload } from "./helpers/fixtures.ts";
import {
  captureEvents,
  createDeferred,
  makeMockHass,
  makeSubHass,
  mockCallService,
  mockCallWS,
  mountCard,
  settle,
} from "./helpers/hass.ts";
import {
  CARD_TAG,
  dispatchSlider,
  dispatchSliderCancel,
  mountSubscribedRoomCard,
  queryButton,
  queryButtonByText,
  queryRequired,
  querySlider,
  querySliders,
  setRawConfig,
  shadowOf,
} from "./helpers/room_card.ts";

defineElementOnce(CARD_TAG, MeltemRoomCard);

async function flushFakeTimers(card: MeltemRoomCard, ms = 10): Promise<void> {
  await vi.advanceTimersByTimeAsync(ms);
  await card.updateComplete;
}

describe("<meltem-room-card> airflow controls & split mode", () => {
  it("commits atomic set_airflow once on release, cancels preview cleanly, and switches coupled/split modes", async () => {
    const { card, callService } = await mountSubscribedRoomCard(
      { write_status: "mismatch", write_status_detail: "Expected 40, got 30" },
      { unit: "slave_2", layout: "full", navigation_path: "room-slave-2" },
    );
    expect(queryRequired(card, ".mv-room-name").textContent).toBe("Living Room");

    // Inline write-issue banner shows mismatch detail directly with a Retry button (no hidden tooltip).
    const writeBanner = queryRequired(card, ".mv-write-issue-row");
    expect(writeBanner.textContent).toContain("Readback mismatch");
    expect(writeBanner.textContent).toContain("Expected 40, got 30");
    expect(shadowOf(card).querySelector(".mv-status-strip mv-tooltip")).toBeNull();
    queryButton(card, ".mv-write-retry-btn").click();
    await settle(card);
    expect(callService).toHaveBeenCalledWith(
      "meltem_ventilation",
      "set_airflow",
      { supply_airflow: 40, extract_airflow: 40 },
      { device_id: "dev_living" },
    );
    callService.mockClear();
    document.getElementById("mv-fallback-toast")?.remove();

    // Preview updates hero without calling any service; cancel restores settled value.
    const slider = querySlider(card);
    dispatchSlider(slider, "airflow-preview", 65);
    await card.updateComplete;
    expect(callService).not.toHaveBeenCalled();
    expect(queryRequired(card, ".mv-hero-value").textContent?.trim()).toBe("65");

    dispatchSliderCancel(slider);
    await card.updateComplete;
    expect(queryRequired(card, ".mv-hero-value").textContent?.trim()).toBe("40");

    // Commit calls atomic set_airflow once and suppresses redundant info toast on single-room slider writes.
    dispatchSlider(slider, "airflow-commit", 65);
    await settle(card);
    expect(callService).toHaveBeenCalledWith(
      "meltem_ventilation",
      "set_airflow",
      { supply_airflow: 65, extract_airflow: 65 },
      { device_id: "dev_living" },
    );
    expect(document.getElementById("mv-fallback-toast")).toBeNull();

    // Toggle Coupled -> Split via clickable coupling bracket syncs link_airflow switch and shows 2 sliders.
    const linkBtn = queryButton(card, ".mv-coupling-bracket");
    expect(linkBtn.getAttribute("role")).toBe("switch");
    expect(linkBtn.getAttribute("aria-checked")).toBe("true");
    expect(linkBtn.classList.contains("is-linked")).toBe(true);
    expect(linkBtn.getAttribute("title")).toContain("Linked");
    linkBtn.click();
    await settle(card);
    expect(callService).toHaveBeenCalledWith("switch", "turn_off", {
      entity_id: "switch.living_link",
    });
    expect(linkBtn.getAttribute("aria-checked")).toBe("false");
    expect(linkBtn.classList.contains("is-linked")).toBe(false);
    expect(linkBtn.classList.contains("is-split")).toBe(true);
    expect(linkBtn.getAttribute("title")).toContain("Split");

    const splitSliders = querySliders(card);
    expect(splitSliders).toHaveLength(2);
    dispatchSlider(splitSliders[0], "airflow-preview", 55);
    dispatchSlider(splitSliders[0], "airflow-commit", 55);
    await settle(card);
    expect(callService).toHaveBeenCalledWith(
      "meltem_ventilation",
      "set_airflow",
      { supply_airflow: 55, extract_airflow: 65 },
      { device_id: "dev_living" },
    );

    dispatchSlider(splitSliders[1], "airflow-preview", 25);
    dispatchSlider(splitSliders[1], "airflow-commit", 25);
    await settle(card);
    expect(callService).toHaveBeenCalledWith(
      "meltem_ventilation",
      "set_airflow",
      { supply_airflow: 55, extract_airflow: 25 },
      { device_id: "dev_living" },
    );
  });

  it("toggles coupled/split without slider flicker, survives balanced echo and rapid double-toggles, and rolls back on failure", async () => {
    const queue: Array<ReturnType<typeof createDeferred<void>>> = [];
    const callService = mockCallService(() => {
      const next = createDeferred<void>();
      queue.push(next);
      return next.promise;
    });
    const { card, push } = await mountSubscribedRoomCard(
      {
        airflow_linked: true,
        supply_level: 50,
        extract_level: 50,
        supply_measured: 50,
        extract_measured: 50,
      },
      { unit: "slave_2", layout: "full" },
      { callService },
    );
    expect(querySliders(card)).toHaveLength(2);
    expect(shadowOf(card).querySelector(".mv-slider-group.is-linked")).not.toBeNull();
    expect(shadowOf(card).querySelector(".mv-slider-group.is-split")).toBeNull();
    expect(shadowOf(card).querySelector(".mv-hero-end mv-tooltip")).toBeNull();
    expect(queryButton(card, ".mv-coupling-bracket").getAttribute("aria-label")).toBe(
      "Link supply and extract air",
    );
    expect(queryButton(card, ".mv-coupling-bracket").getAttribute("title")).toBe(
      "Linked — Link supply and extract air",
    );

    // Dragging or committing the extract slider while linked previews both sliders synchronously and sends balanced airflow.
    const linkedSliders = querySliders(card);
    dispatchSlider(linkedSliders[1], "airflow-preview", 65);
    await card.updateComplete;
    expect(linkedSliders[0].value).toBe(65);
    expect(linkedSliders[1].value).toBe(65);
    dispatchSliderCancel(linkedSliders[1]);
    await card.updateComplete;
    expect(linkedSliders[0].value).toBe(50);
    expect(linkedSliders[1].value).toBe(50);
    dispatchSlider(linkedSliders[1], "airflow-commit", 60);
    await settle(card);
    expect(callService).toHaveBeenLastCalledWith(
      "meltem_ventilation",
      "set_airflow",
      { supply_airflow: 60, extract_airflow: 60 },
      { device_id: "dev_living" },
    );
    queue.shift()?.resolve();
    await settle(card);
    document.getElementById("mv-fallback-toast")?.remove();
    callService.mockClear();

    // Click Split while balanced: switches immediately to independent mode without layout jump or flicker.
    queryButton(card, ".mv-coupling-bracket").click();
    await card.updateComplete;
    const splitSliders = querySliders(card);
    expect(splitSliders).toHaveLength(2);
    expect(shadowOf(card).querySelector(".mv-slider-group.is-split")).not.toBeNull();
    expect(shadowOf(card).querySelector(".mv-slider-group.is-linked")).toBeNull();
    expect(splitSliders.every((s) => !s.disabled && !s.pending)).toBe(true);

    // Resolve switch.turn_off and echo airflow_linked=false with balanced 50/50: must stay in Split.
    queue.shift()?.resolve();
    await settle(card);
    push(
      makeRoomPayload({
        airflow_linked: false,
        supply_level: 50,
        extract_level: 50,
        supply_measured: 50,
        extract_measured: 50,
      }),
    );
    await card.updateComplete;
    expect(shadowOf(card).querySelector(".mv-slider-group.is-split")).not.toBeNull();

    // External toggle turning link_airflow ON still switches back to Coupled cleanly.
    push(
      makeRoomPayload({
        airflow_linked: true,
        supply_level: 50,
        extract_level: 50,
        supply_measured: 50,
        extract_measured: 50,
      }),
    );
    await card.updateComplete;
    expect(shadowOf(card).querySelector(".mv-slider-group.is-linked")).not.toBeNull();

    // Rapid double-toggle while turn_off is still in flight sends turn_on and ignores stale turn_off rejection.
    callService.mockClear();
    queryButton(card, ".mv-coupling-bracket").click();
    await card.updateComplete;
    expect(shadowOf(card).querySelector(".mv-slider-group.is-split")).not.toBeNull();
    queryButton(card, ".mv-coupling-bracket").click();
    await card.updateComplete;
    expect(shadowOf(card).querySelector(".mv-slider-group.is-linked")).not.toBeNull();
    expect(callService).toHaveBeenNthCalledWith(1, "switch", "turn_off", {
      entity_id: "switch.living_link",
    });
    expect(callService).toHaveBeenNthCalledWith(2, "switch", "turn_on", {
      entity_id: "switch.living_link",
    });
    queue.shift()?.reject(new Error("stale turn_off failed"));
    queue.shift()?.resolve();
    await settle(card);
    expect(shadowOf(card).querySelector(".mv-slider-group.is-linked")).not.toBeNull();
    expect(document.getElementById("mv-fallback-toast")).toBeNull();

    // Standalone failed link toggle reverts back to previous mode cleanly and shows error toast.
    queryButton(card, ".mv-coupling-bracket").click();
    await card.updateComplete;
    expect(shadowOf(card).querySelector(".mv-slider-group.is-split")).not.toBeNull();
    queue.shift()?.reject(new Error("link switch failed"));
    await settle(card);
    expect(shadowOf(card).querySelector(".mv-slider-group.is-linked")).not.toBeNull();
    expect(document.getElementById("mv-fallback-toast")?.textContent).toContain(
      "link switch failed",
    );

    // Without a link_airflow entity, split toggle switches UI locally with zero service calls.
    callService.mockClear();
    push(
      makeRoomPayload({
        airflow_linked: true,
        entities: {
          supply_level: "fan.living_supply",
          extract_level: "fan.living_extract",
        },
      }),
    );
    await card.updateComplete;
    queryButton(card, ".mv-coupling-bracket").click();
    await card.updateComplete;
    expect(shadowOf(card).querySelector(".mv-slider-group.is-split")).not.toBeNull();
    expect(callService).not.toHaveBeenCalled();
  });

  it("keeps the balance chip steady while dragging split sliders and holds committed targets until WS catches up", async () => {
    const { card, push, callService } = await mountSubscribedRoomCard(
      {
        airflow_linked: false,
        supply_level: 45,
        extract_level: 50,
        supply_measured: 50,
        extract_measured: 50,
        alerts: [],
      },
      { unit: "slave_2", layout: "compact", show_header: true },
    );
    expect(querySliders(card)).toHaveLength(2);

    const balanceBefore = queryRequired(card, ".mv-balance-chip");
    expect(balanceBefore.textContent).toContain("−5");
    expect(balanceBefore.classList.contains("is-dragging")).toBe(false);

    // Dragging supply slider updates hero numbers live, but freezes balance chip and dims it.
    const supplySlider = querySliders(card)[0];
    dispatchSlider(supplySlider, "airflow-preview", 40);
    await card.updateComplete;
    expect(queryRequired(card, ".mv-supply-val").textContent).toContain("40");
    const balanceDuringDrag = queryRequired(card, ".mv-balance-chip");
    expect(balanceDuringDrag.textContent).toContain("−5");
    expect(balanceDuringDrag.classList.contains("is-dragging")).toBe(true);

    // Committing updates target & balance cleanly once without snapping back before WS push.
    dispatchSlider(supplySlider, "airflow-commit", 40);
    await settle(card);
    expect(callService).toHaveBeenCalledWith(
      "meltem_ventilation",
      "set_airflow",
      { supply_airflow: 40, extract_airflow: 50 },
      { device_id: "dev_living" },
    );
    expect(queryRequired(card, ".mv-supply-val").textContent).toContain("40");
    const balanceCommitted = queryRequired(card, ".mv-balance-chip");
    expect(balanceCommitted.textContent).toContain("−10");
    expect(balanceCommitted.classList.contains("is-dragging")).toBe(false);

    // Once WS push catches up, committed hold clears and server state drives the readout.
    push(
      makeRoomPayload({
        airflow_linked: false,
        supply_level: 40,
        extract_level: 50,
        supply_measured: 40,
        extract_measured: 50,
        alerts: [],
      }),
    );
    await card.updateComplete;
    expect(queryRequired(card, ".mv-balance-chip").textContent).toContain("−10");
  });

  it("offers one-tap Balance when switching an unbalanced room to coupled and avoids German label duplication", async () => {
    const { card, callService } = await mountSubscribedRoomCard(
      {
        airflow_linked: false,
        supply_level: 30,
        extract_level: 35,
      },
      { unit: "slave_3", layout: "compact", show_profile_badge: false },
    );
    expect(shadowOf(card).querySelector(".mv-room-profile")).toBeNull();
    expect(querySliders(card, ".mv-split-slider")).toHaveLength(2);

    // Switching unbalanced split room to Coupled shows one-tap Balance (33) chip without unexpected write.
    queryButton(card, ".mv-coupling-bracket").click();
    await settle(card);
    expect(callService).toHaveBeenCalledWith("switch", "turn_on", {
      entity_id: "switch.living_link",
    });

    // Switching unbalanced split room to Coupled shows one-tap Balance (33) inline in the hero row (zero extra status-strip row).
    expect(shadowOf(card).querySelector(".mv-status-strip")).toBeNull();
    const balanceApplyBtn = queryButton(card, ".mv-hero-status-slot .mv-balance-apply-btn");
    expect(balanceApplyBtn.textContent).toContain("Balance (33)");
    // WCAG 2.5.3 Label in Name: no overriding aria-label; visible text starts the accessible name.
    expect(balanceApplyBtn.hasAttribute("aria-label")).toBe(false);
    expect(balanceApplyBtn.textContent?.trim().startsWith("Balance (33)")).toBe(true);
    balanceApplyBtn.click();
    await settle(card);
    expect(callService).toHaveBeenCalledWith(
      "meltem_ventilation",
      "set_airflow",
      { supply_airflow: 33, extract_airflow: 33 },
      { device_id: "dev_living" },
    );

    // German unified sliders use directional labels ("Zuluft" / "Abluft"), switch chip shows "Gekoppelt"/"Getrennt",
    // and balanced split chip avoids "Bilanz Ausgeglichen".
    const deMount = await mountSubscribedRoomCard(
      {
        language: "de",
        name: "Wohnzimmer",
        airflow_linked: true,
        supply_level: 40,
        extract_level: 40,
        supply_measured: 40,
        extract_measured: 40,
      },
      { unit: "slave_2", layout: "full", language: "de" },
    );
    const deSliders = querySliders(deMount.card);
    expect(deSliders.map((s) => s.label)).toEqual(["Wohnzimmer Zuluft", "Wohnzimmer Abluft"]);
    expect(queryButton(deMount.card, ".mv-coupling-bracket").getAttribute("title")).toContain(
      "Gekoppelt",
    );

    queryButton(deMount.card, ".mv-coupling-bracket").click();
    await settle(deMount.card);
    expect(queryButton(deMount.card, ".mv-coupling-bracket").getAttribute("title")).toContain(
      "Getrennt",
    );
    expect(shadowOf(deMount.card).querySelector(".mv-balance-chip")).toBeNull();
    expect(queryRequired(deMount.card, ".mv-hero-label").textContent?.trim()).toBe(
      "Luftstrom · Ausgeglichen",
    );
  });

  it("blocks commits safely on null opposite targets, busy state, and non-finite slider events", async () => {
    let pendingGate: ReturnType<typeof createDeferred<void>> | null = null;
    const callService = mockCallService(() => pendingGate?.promise ?? Promise.resolve());
    const sub = makeSubHass(
      makeRoomPayload({
        supply_level: 50,
        extract_level: null,
        supply_measured: 50,
        extract_measured: null,
        airflow_linked: false,
      }),
      { callService },
    );
    const card = mountCard<MeltemRoomCard>(CARD_TAG, undefined, sub.hass);
    setRawConfig(card, { unit: 2, layout: "full", navigation_path: "room-slave-2" });
    await settle(card);

    // In split mode with extract=null, supply slider is disabled & commit is prevented (never writes extract=0).
    queryButton(card, ".mv-coupling-bracket").click();
    await card.updateComplete;
    const splitSliders = querySliders(card);
    expect(splitSliders).toHaveLength(2);
    expect(splitSliders[0].disabled).toBe(true);
    const blockedSupply = dispatchSlider(splitSliders[0], "airflow-commit", 70);
    expect(blockedSupply.defaultPrevented).toBe(true);
    expect(callService).not.toHaveBeenCalled();

    // Non-finite preview on enabled split extract slider is ignored cleanly.
    dispatchSlider(splitSliders[1], "airflow-preview", Number.NaN);
    await card.updateComplete;
    expect(queryRequired(card, ".mv-extract-val").textContent).toContain("—");

    // Split mode with supply=null disables extract slider, blocks commit, and cancels supply preview cleanly.
    sub.push(
      makeRoomPayload({
        airflow_linked: false,
        supply_level: null,
        extract_level: 45,
        supply_measured: null,
        extract_measured: 45,
        entities: { supply_level: "fan.living_supply", extract_level: "fan.living_extract" },
      }),
    );
    await card.updateComplete;
    expect(queryRequired(card, ".mv-split-readout .mv-sr-only").textContent).toContain(
      "Supply Unknown",
    );
    const partialSliders = querySliders(card);
    expect(partialSliders).toHaveLength(2);
    expect(partialSliders[1].disabled).toBe(true);
    const blockedExtract = dispatchSlider(partialSliders[1], "airflow-commit", 50);
    expect(blockedExtract.defaultPrevented).toBe(true);
    dispatchSlider(partialSliders[0], "airflow-preview", 60);
    await card.updateComplete;
    expect(queryRequired(card, ".mv-supply-val").textContent).toContain("60");
    dispatchSliderCancel(partialSliders[0]);
    dispatchSliderCancel(partialSliders[1]);
    await card.updateComplete;
    expect(queryRequired(card, ".mv-supply-val").textContent).toContain("—");

    // Coupled two-slider layout keeps real per-direction values (0 / 50) visible when extract-only,
    // while committing from either slider balances both directions.
    sub.push(
      makeRoomPayload({
        airflow_linked: true,
        supply_level: 0,
        extract_level: 50,
        supply_measured: 0,
        extract_measured: 50,
      }),
    );
    await card.updateComplete;
    const coupledSliders = querySliders(card);
    expect(coupledSliders).toHaveLength(2);
    expect(coupledSliders[0].value).toBe(0);
    expect(coupledSliders[1].value).toBe(50);
    const coupledSlider = coupledSliders[0];

    // Non-finite coupled preview/commit events are ignored/prevented without calling service.
    dispatchSlider(coupledSlider, "airflow-preview", Number.NaN);
    const nanCommit = dispatchSlider(coupledSlider, "airflow-commit", Number.NaN);
    expect(nanCommit.defaultPrevented).toBe(true);
    expect(callService).not.toHaveBeenCalled();

    // While _busy is true, slider is disabled and any commit is prevented.
    pendingGate = createDeferred<void>();
    queryButton(card, ".mv-mode-trigger").click();
    await card.updateComplete;
    queryButtonByText(card, ".mv-mode-menu .mv-menu-item", "High").click();
    await card.updateComplete;
    expect(coupledSlider.disabled).toBe(true);
    dispatchSlider(coupledSlider, "airflow-preview", 80);
    const busyCommit = dispatchSlider(coupledSlider, "airflow-commit", 80);
    expect(busyCommit.defaultPrevented).toBe(true);
    pendingGate.resolve();
    pendingGate = null;
    await settle(card);
    expect(coupledSlider.disabled).toBe(false);
  });

  it("enforces frost-protection split lock, preserves intensive on non-zero slider writes, and retries failed preset/intensive/mode writes", async () => {
    const { card, push, callService } = await mountSubscribedRoomCard({
      frost_protection_active: true,
      airflow_linked: true,
      supply_level: 40,
      extract_level: 40,
      supply_measured: 40,
      extract_measured: 40,
    });

    // When frost protection is active in linked mode, switch to split is aria-disabled, blocks toggling,
    // shows frost lock notice inline, and displays frost_split_blocked warning toast on activation.
    const linkBtn = queryButton(card, ".mv-coupling-bracket");
    expect(linkBtn.getAttribute("aria-disabled")).toBe("true");
    expect(linkBtn.querySelector("ha-icon")?.getAttribute("icon")).toBe("mdi:lock-outline");
    expect(queryRequired(card, ".mv-frost-lock-chip").textContent).toContain(
      "Frost protection active — unbalanced airflow is disabled.",
    );

    // When a unit_frost alert banner is already visible, omit the duplicate inline frost lock chip.
    push(
      makeRoomPayload({
        frost_protection_active: true,
        airflow_linked: true,
        supply_level: 40,
        extract_level: 40,
        supply_measured: 40,
        extract_measured: 40,
        alerts: [
          {
            code: "unit_frost",
            severity: "warning",
            unit_key: "slave_2",
            title: "Living Room: Frost protection active",
            detail: "Unbalanced ventilation paused.",
            entity_id: "binary_sensor.living_frost",
            navigation_path: null,
          },
        ],
      }),
    );
    await card.updateComplete;
    expect(shadowOf(card).querySelector(".mv-alert-row")?.textContent).toContain(
      "Frost protection active",
    );
    expect(shadowOf(card).querySelector(".mv-frost-lock-chip")).toBeNull();

    push(
      makeRoomPayload({
        frost_protection_active: true,
        airflow_linked: true,
        supply_level: 40,
        extract_level: 40,
        supply_measured: 40,
        extract_measured: 40,
      }),
    );
    await card.updateComplete;
    linkBtn.click();
    await settle(card);
    expect(callService).not.toHaveBeenCalled();
    expect(linkBtn.getAttribute("aria-checked")).toBe("true");
    expect(document.getElementById("mv-fallback-toast")?.textContent).toContain(
      "Frost protection active",
    );
    document.getElementById("mv-fallback-toast")?.remove();

    // If unit is already unbalanced when frost protection engages, unbalanced slider commits are blocked
    // while balanced recovery commits and returning to Linked remain allowed.
    push(
      makeRoomPayload({
        frost_protection_active: true,
        airflow_linked: false,
        supply_level: 40,
        extract_level: 20,
        supply_measured: 40,
        extract_measured: 20,
      }),
    );
    await card.updateComplete;
    expect(queryButton(card, ".mv-coupling-bracket").hasAttribute("aria-disabled")).toBe(false);
    const [supplySlider, extractSlider] = querySliders(card);
    const blockedSupply = dispatchSlider(supplySlider, "airflow-commit", 0);
    expect(blockedSupply.defaultPrevented).toBe(true);
    expect(callService).not.toHaveBeenCalled();
    expect(document.getElementById("mv-fallback-toast")?.textContent).toContain(
      "Frost protection active",
    );
    document.getElementById("mv-fallback-toast")?.remove();

    const blockedExtract = dispatchSlider(extractSlider, "airflow-commit", 0);
    expect(blockedExtract.defaultPrevented).toBe(true);
    expect(callService).not.toHaveBeenCalled();

    // Balanced recovery write (20/20) succeeds even during frost protection.
    dispatchSlider(supplySlider, "airflow-commit", 20);
    await settle(card);
    expect(callService).toHaveBeenCalledWith(
      "meltem_ventilation",
      "set_airflow",
      { supply_airflow: 20, extract_airflow: 20 },
      { device_id: "dev_living" },
    );

    // Retry replays a failed split airflow write, and blocks it cleanly if frost protection engages before retry.
    callService.mockClear();
    push(
      makeRoomPayload({
        frost_protection_active: false,
        airflow_linked: false,
        supply_level: 40,
        extract_level: 20,
        supply_measured: 40,
        extract_measured: 20,
        write_status: null,
      }),
    );
    await card.updateComplete;
    dispatchSlider(querySliders(card)[0], "airflow-commit", 55);
    await settle(card);
    callService.mockClear();
    push(
      makeRoomPayload({
        frost_protection_active: false,
        airflow_linked: false,
        supply_level: 40,
        extract_level: 20,
        write_status: "failed",
        write_status_detail: "Split write timeout",
      }),
    );
    await card.updateComplete;
    queryButton(card, ".mv-write-retry-btn").click();
    await settle(card);
    expect(callService).toHaveBeenCalledWith(
      "meltem_ventilation",
      "set_airflow",
      { supply_airflow: 55, extract_airflow: 20 },
      { device_id: "dev_living" },
    );
    callService.mockClear();
    push(
      makeRoomPayload({
        frost_protection_active: true,
        airflow_linked: false,
        supply_level: 40,
        extract_level: 20,
        write_status: "failed",
        write_status_detail: "Split write timeout",
      }),
    );
    await card.updateComplete;
    queryButton(card, ".mv-write-retry-btn").click();
    await settle(card);
    expect(callService).not.toHaveBeenCalled();
    expect(document.getElementById("mv-fallback-toast")?.textContent).toContain(
      "Frost protection active",
    );
    document.getElementById("mv-fallback-toast")?.remove();

    // Optimistic split-brain fix: non-zero slider write during intensive keeps intensive_active=true,
    // while powering off (0/0) clears intensive_active immediately.
    callService.mockClear();
    push(
      makeRoomPayload({
        frost_protection_active: false,
        intensive_active: true,
        airflow_linked: true,
        supply_level: 80,
        extract_level: 80,
        supply_measured: 80,
        extract_measured: 80,
      }),
    );
    await card.updateComplete;
    dispatchSlider(querySlider(card), "airflow-commit", 60);
    await settle(card);
    expect(queryButton(card, ".mv-intensive-btn").classList.contains("is-active")).toBe(true);
    expect(querySlider(card).tone).toBe("intensive");

    queryButton(card, ".mv-power-btn").click();
    await settle(card);
    expect(queryButton(card, ".mv-intensive-btn").classList.contains("is-active")).toBe(false);
    expect(querySlider(card).tone).toBe("supply");

    // Inline write-issue Retry replays last preset, intensive, and mode write intents cleanly.
    push(
      makeRoomPayload({
        intensive_active: false,
        supply_level: 40,
        extract_level: 40,
        write_status: null,
      }),
    );
    await card.updateComplete;
    queryButton(card, ".mv-mode-trigger").click();
    await card.updateComplete;
    queryButtonByText(card, ".mv-mode-menu .mv-menu-item", "High").click();
    await settle(card);
    callService.mockClear();
    push(makeRoomPayload({ write_status: "failed", write_status_detail: "Preset bus timeout" }));
    await card.updateComplete;
    queryButton(card, ".mv-write-retry-btn").click();
    await settle(card);
    expect(callService).toHaveBeenCalledWith("select", "select_option", {
      entity_id: "select.living_preset",
      option: "high",
    });

    callService.mockClear();
    queryButton(card, ".mv-intensive-btn").click();
    await settle(card);
    callService.mockClear();
    push(makeRoomPayload({ write_status: "unconfirmed", write_status_detail: "No echo" }));
    await card.updateComplete;
    queryButton(card, ".mv-write-retry-btn").click();
    await settle(card);
    expect(callService).toHaveBeenCalledWith("switch", "turn_on", {
      entity_id: "switch.living_intensive",
    });

    callService.mockClear();
    queryButton(card, ".mv-mode-trigger").click();
    await card.updateComplete;
    queryButtonByText(card, ".mv-mode-menu .mv-menu-item", "Humidity").click();
    await settle(card);
    callService.mockClear();
    push(makeRoomPayload({ write_status: "mismatch", write_status_detail: "Mode reverted" }));
    await card.updateComplete;
    queryButton(card, ".mv-write-retry-btn").click();
    await settle(card);
    expect(callService).toHaveBeenCalledWith("select", "select_option", {
      entity_id: "select.living_mode",
      option: "humidity_control",
    });
  });

  it("falls back to fan.set_percentage when device_id is absent across coupled, extract-only, and split modes", async () => {
    const { card, push, callService } = await mountSubscribedRoomCard(
      {
        device_id: null,
        airflow_linked: false,
        language: "de",
        heat_recovery_efficiency: null,
        heat_recovery_status: "fans_stopped",
        supports_voc: true,
        voc_supply_air: 280,
        operation_mode: "co2_control",
        level_source: "measured",
        entities: {
          supply_level: "fan.living_supply",
          extract_level: "fan.living_extract",
        },
      },
      {
        unit: "slave_3",
        entity: "fan.living_supply",
        layout: "full",
        show_header: false,
        language: "de",
      },
      {
        states: {
          "fan.living_supply": { state: "on", last_updated: "2026-12-22T20:00:00Z" },
        },
      },
    );
    expect(shadowOf(card).textContent).not.toContain("Geräteautomatik");
    expect(shadowOf(card).querySelector(".mv-card-header")).toBeNull();
    // Power button remains available in hero end when show_header is false.
    expect(shadowOf(card).querySelector(".mv-hero-end .mv-power-btn")).not.toBeNull();

    dispatchSlider(querySlider(card), "airflow-commit", 50);
    await settle(card);
    expect(callService).toHaveBeenCalledWith("fan", "set_percentage", {
      entity_id: "fan.living_supply",
      percentage: 50,
    });
    expect(callService).toHaveBeenCalledWith("fan", "set_percentage", {
      entity_id: "fan.living_extract",
      percentage: 50,
    });

    // Extract-only linked fallback still sends fan.set_percentage to extract_level instead of silently skipping.
    callService.mockClear();
    push(
      makeRoomPayload({
        device_id: null,
        airflow_linked: true,
        supply_level: 40,
        extract_level: 40,
        entities: { extract_level: "fan.living_extract" },
      }),
    );
    await card.updateComplete;
    dispatchSlider(querySlider(card), "airflow-commit", 55);
    await settle(card);
    expect(callService).toHaveBeenCalledWith("fan", "set_percentage", {
      entity_id: "fan.living_extract",
      percentage: 55,
    });

    // Split fallback with airflow_linked=true turns off link_airflow and updates both fans.
    push(
      makeRoomPayload({
        device_id: null,
        airflow_linked: true,
        supply_level: 55,
        extract_level: 55,
        entities: {
          supply_level: "fan.living_supply",
          extract_level: "fan.living_extract",
          link_airflow: "switch.living_link",
        },
      }),
    );
    await card.updateComplete;
    push(
      makeRoomPayload({
        device_id: null,
        airflow_linked: true,
        supply_level: 40,
        extract_level: 40,
        entities: {
          supply_level: "fan.living_supply",
          extract_level: "fan.living_extract",
          link_airflow: "switch.living_link",
        },
      }),
    );
    await card.updateComplete;
    queryButton(card, ".mv-coupling-bracket").click();
    await settle(card);
    callService.mockClear();
    dispatchSlider(querySliders(card)[0], "airflow-commit", 65);
    await settle(card);
    expect(callService).toHaveBeenCalledWith("switch", "turn_off", {
      entity_id: "switch.living_link",
    });
    expect(callService).toHaveBeenCalledWith("fan", "set_percentage", {
      entity_id: "fan.living_supply",
      percentage: 65,
    });
    expect(callService).toHaveBeenCalledWith("fan", "set_percentage", {
      entity_id: "fan.living_extract",
      percentage: 40,
    });

    // Service error displays toast cleanly.
    callService.mockRejectedValueOnce(new Error("Modbus busy"));
    push(
      makeRoomPayload({
        device_id: null,
        airflow_linked: true,
        entities: { supply_level: "fan.living_supply" },
      }),
    );
    await card.updateComplete;
    dispatchSlider(querySlider(card), "airflow-commit", 30);
    await settle(card);
    expect(document.getElementById("mv-fallback-toast")?.textContent).toContain("Modbus busy");

    // Fan fallback without any target entity disables airflow controls cleanly.
    push(makeRoomPayload({ device_id: null, entities: {} }));
    await card.updateComplete;
    expect(querySlider(card).disabled).toBe(true);
  });
});

describe("<meltem-room-card> write lifecycle, timers & races", () => {
  it("flashes inline Confirmed status for 4s, ignores stale link_airflow confirmation, and clears on pending or async failure", async () => {
    vi.useFakeTimers();
    let mode: "normal" | "mismatch" = "normal";
    let pushSub!: (p: RoomOverviewPayload) => void;
    const callService = mockCallService(async () => {
      if (mode === "mismatch") {
        pushSub(
          makeRoomPayload({
            write_status: "mismatch",
            write_status_detail: "Expected 60, unit reported 40.",
            write_status_at: "2026-12-22T20:02:00Z",
          }),
        );
      }
    });

    const { hass, push } = makeSubHass(
      makeRoomPayload({
        write_status: "confirmed",
        write_status_at: "2026-12-22T19:59:00Z",
      }),
      { callService },
    );
    pushSub = push;
    const card = mountCard<MeltemRoomCard>(CARD_TAG, { unit: "slave_2", language: "en" }, hass);
    await flushFakeTimers(card);

    // Toggling in-memory link_airflow must NOT flash stale "Confirmed" badge.
    queryButton(card, ".mv-coupling-bracket").click();
    await flushFakeTimers(card);
    push(
      makeRoomPayload({
        airflow_linked: false,
        write_status: "confirmed",
        write_status_at: "2026-12-22T19:59:00Z",
      }),
    );
    await card.updateComplete;
    expect(shadowOf(card).querySelector(".mv-hero-write-chip")).toBeNull();
    expect(shadowOf(card).querySelector(".mv-status-strip")).toBeNull();

    // Fresh write confirmation flashes "Confirmed" inline in hero (0 px CLS) and auto-clears after 4s.
    const slider = querySlider(card);
    dispatchSlider(slider, "airflow-commit", 60);
    await flushFakeTimers(card);
    push(
      makeRoomPayload({
        supply_level: 60,
        extract_level: 60,
        write_status: "confirmed",
        write_status_at: "2026-12-22T20:01:00Z",
      }),
    );
    await card.updateComplete;
    expect(queryRequired(card, '.mv-live-region.mv-sr-only[role="status"]').textContent).toContain(
      "Confirmed",
    );
    expect(queryRequired(card, ".mv-hero-write-chip").textContent).toContain("Confirmed");
    expect(shadowOf(card).querySelector(".mv-status-strip")).toBeNull();
    await flushFakeTimers(card, 4_100);
    expect(shadowOf(card).querySelector(".mv-hero-write-chip")).toBeNull();

    // Previous Confirmed flash clears immediately when write_status moves to pending.
    dispatchSlider(slider, "airflow-commit", 55);
    await flushFakeTimers(card);
    push(
      makeRoomPayload({
        supply_level: 55,
        extract_level: 55,
        write_status: "confirmed",
        write_status_at: "2026-12-22T20:01:30Z",
      }),
    );
    await card.updateComplete;
    expect(queryRequired(card, ".mv-hero-write-chip").textContent).toContain("Confirmed");
    push(
      makeRoomPayload({
        supply_level: 55,
        extract_level: 55,
        write_status: "pending",
        write_status_at: "2026-12-22T20:01:40Z",
      }),
    );
    await card.updateComplete;
    expect(queryRequired(card, ".mv-hero-write-chip").textContent).toContain("Sending");

    // Immediate readback mismatch shows honest warning toast instead of success toast.
    mode = "mismatch";
    dispatchSlider(slider, "airflow-commit", 70);
    await flushFakeTimers(card);
    expect(document.getElementById("mv-fallback-toast")?.classList.contains("is-warning")).toBe(
      true,
    );
    expect(document.getElementById("mv-fallback-toast")?.textContent).toContain(
      "Expected 60, unit reported 40.",
    );

    // Async terminal write failure clears _awaitingConfirm so a later unrelated confirmed push does not flash.
    mode = "normal";
    dispatchSlider(slider, "airflow-commit", 50);
    await flushFakeTimers(card);
    push(
      makeRoomPayload({
        supply_level: 55,
        extract_level: 55,
        write_status: "failed",
        write_status_at: "2026-12-22T20:03:00Z",
      }),
    );
    await card.updateComplete;
    push(
      makeRoomPayload({
        supply_level: 55,
        extract_level: 55,
        write_status: "confirmed",
        write_status_at: "2026-12-22T20:04:00Z",
      }),
    );
    await card.updateComplete;
    expect(shadowOf(card).querySelector(".mv-hero-write-chip")).toBeNull();
  });

  it("sets aria-busy, guards stale write timestamps, and hands off committed targets cleanly", async () => {
    vi.useFakeTimers();
    let svcGate: ReturnType<typeof createDeferred<void>> | null = null;
    let pushDuringCall: (() => void) | null = null;
    const callService = mockCallService(() => {
      if (pushDuringCall) {
        const fn = pushDuringCall;
        pushDuringCall = null;
        fn();
      }
      return svcGate?.promise ?? Promise.resolve();
    });

    const { hass, push } = makeSubHass(
      makeRoomPayload({
        supply_level: 0,
        extract_level: 0,
        supply_measured: 0,
        extract_measured: 0,
        operation_mode: "off",
        write_status: "mismatch",
        write_status_detail: "Old mismatch",
        write_status_at: "2026-12-22T19:50:00Z",
      }),
      { callService },
    );
    const card = mountCard<MeltemRoomCard>(CARD_TAG, { unit: "slave_2" }, hass);
    await flushFakeTimers(card);

    // In-flight action sets aria-busy="true" on toolbar & power button; stale T1 mismatch push does not falsely warn.
    svcGate = createDeferred<void>();
    pushDuringCall = () => {
      push(
        makeRoomPayload({
          supply_level: 0,
          extract_level: 0,
          supply_measured: 0,
          extract_measured: 0,
          operation_mode: "off",
          extract_air_temperature: 21.8,
          write_status: "mismatch",
          write_status_detail: "Old mismatch",
          write_status_at: "2026-12-22T19:50:00Z",
        }),
      );
    };
    const powerBtn = queryButton(card, ".mv-power-btn");
    powerBtn.click();
    await card.updateComplete;
    expect(powerBtn.getAttribute("aria-busy")).toBe("true");
    expect(queryRequired(card, ".mv-room-toolbar").getAttribute("aria-busy")).toBe("true");

    svcGate.resolve();
    svcGate = null;
    await flushFakeTimers(card);
    expect(powerBtn.hasAttribute("aria-busy")).toBe(false);
    expect(document.getElementById("mv-fallback-toast")?.classList.contains("is-info")).toBe(true);
    expect(powerBtn.classList.contains("is-on")).toBe(true);

    // Unrelated telemetry push with pre-commit 0/0 preserves committed hold (40).
    push(
      makeRoomPayload({
        supply_level: 0,
        extract_level: 0,
        supply_measured: 0,
        extract_measured: 0,
        operation_mode: "off",
        extract_air_temperature: 21.9,
      }),
    );
    await card.updateComplete;
    expect(queryRequired(card, ".mv-hero-value").textContent?.trim()).toBe("40");

    // Another client moving target to 70/70 immediately clears committed hold instead of masking server state.
    push(
      makeRoomPayload({
        supply_level: 70,
        extract_level: 70,
        supply_measured: 70,
        extract_measured: 70,
        operation_mode: "manual",
      }),
    );
    await card.updateComplete;
    expect(queryRequired(card, ".mv-hero-value").textContent?.trim()).toBe("70");

    // Fresh failed write with blank detail shows error toast with localized fallback label.
    pushDuringCall = () => {
      push(
        makeRoomPayload({
          supply_level: 70,
          extract_level: 70,
          write_status: "failed",
          write_status_detail: "   ",
          write_status_at: "2026-12-22T20:05:00Z",
        }),
      );
    };
    const slider = querySlider(card);
    dispatchSlider(slider, "airflow-commit", 55);
    await flushFakeTimers(card);
    expect(document.getElementById("mv-fallback-toast")?.classList.contains("is-error")).toBe(true);
    expect(document.getElementById("mv-fallback-toast")?.textContent).toBe("Command failed");

    // Fresh superseded write clears committed hold immediately instead of masking server target.
    dispatchSlider(slider, "airflow-commit", 45);
    await flushFakeTimers(card);
    expect(queryRequired(card, ".mv-hero-value").textContent?.trim()).toBe("45");
    push(
      makeRoomPayload({
        supply_level: 70,
        extract_level: 70,
        write_status: "superseded",
        write_status_at: "2026-12-22T20:06:00Z",
      }),
    );
    await card.updateComplete;
    expect(queryRequired(card, ".mv-hero-value").textContent?.trim()).toBe("70");

    // Committed hold auto-clears after 3s timeout when no WS update arrives.
    dispatchSlider(slider, "airflow-commit", 50);
    await flushFakeTimers(card);
    expect(queryRequired(card, ".mv-hero-value").textContent?.trim()).toBe("50");
    await flushFakeTimers(card, 3_100);
    expect(queryRequired(card, ".mv-hero-value").textContent?.trim()).toBe("70");
  });

  it("resets transient state on silent unit switches, found=false, and mid-flight config changes", async () => {
    vi.useFakeTimers();
    let svcGate: ReturnType<typeof createDeferred<void>> | null = null;
    const callService = mockCallService(() => svcGate?.promise ?? Promise.resolve());
    const { hass, push } = makeSubHass(makeRoomPayload({ airflow_linked: true }), { callService });
    const card = mountCard<MeltemRoomCard>(CARD_TAG, { unit: "slave_2" }, hass);
    await flushFakeTimers(card);

    // Silent unit switch in payload resets split override; found: false clears cleanly.
    queryButton(card, ".mv-coupling-bracket").click();
    await flushFakeTimers(card);
    expect(shadowOf(card).querySelector(".mv-slider-group.is-split")).not.toBeNull();
    push(makeRoomPayload({ unit_key: "slave_3", name: "Bedroom", airflow_linked: true }));
    await card.updateComplete;
    expect(shadowOf(card).querySelector(".mv-slider-group.is-linked")).not.toBeNull();
    expect(shadowOf(card).querySelector(".mv-slider-group.is-split")).toBeNull();
    push(makeRoomPayload({ found: false }));
    await card.updateComplete;
    expect(shadowOf(card).querySelector(".mv-empty-state")).not.toBeNull();

    // Switching config mid-flight prevents stale _sendAirflow completion from clobbering new unit preview.
    push(
      makeRoomPayload({
        unit_key: "slave_3",
        name: "Bedroom",
        supply_level: 40,
        extract_level: 40,
      }),
    );
    await card.updateComplete;
    svcGate = createDeferred<void>();
    dispatchSlider(querySlider(card), "airflow-commit", 80);
    await card.updateComplete;
    card.setConfig({ unit: "slave_4" });
    await flushFakeTimers(card);
    push(
      makeRoomPayload({
        unit_key: "slave_4",
        name: "Office",
        supply_level: 30,
        extract_level: 30,
      }),
    );
    await card.updateComplete;
    dispatchSlider(querySlider(card), "airflow-preview", 65);
    await card.updateComplete;
    svcGate.resolve();
    svcGate = null;
    await flushFakeTimers(card);
    expect(queryRequired(card, ".mv-hero-value").textContent?.trim()).toBe("65");
  });

  it("cancels active confirmed-flash and committed-hold timers on disconnect", async () => {
    vi.useFakeTimers();
    const { hass, push } = makeSubHass(
      makeRoomPayload({ supply_level: 40, extract_level: 40, write_status: null }),
    );
    const card = mountCard<MeltemRoomCard>(CARD_TAG, { unit: "slave_2", layout: "full" }, hass);
    await flushFakeTimers(card);

    // Arm committed-hold timer (3s) and verify disconnect cancels all timers cleanly.
    dispatchSlider(querySlider(card), "airflow-commit", 60);
    await flushFakeTimers(card);
    expect(queryRequired(card, ".mv-hero-value").textContent?.trim()).toBe("60");
    dismissFallbackToast();
    expect(vi.getTimerCount()).toBeGreaterThanOrEqual(1);
    card.remove();
    expect(vi.getTimerCount()).toBe(0);

    // Re-attaching reflects server state (40) without stale committed hold; arm confirmed-flash
    // timer (4s) and verify disconnect cancels all timers and clears the inline badge too.
    document.body.appendChild(card);
    await flushFakeTimers(card);
    expect(queryRequired(card, ".mv-hero-value").textContent?.trim()).toBe("40");

    dispatchSlider(querySlider(card), "airflow-commit", 60);
    await flushFakeTimers(card);
    push(
      makeRoomPayload({
        supply_level: 60,
        extract_level: 60,
        write_status: "confirmed",
        write_status_at: "2026-12-22T20:01:00Z",
      }),
    );
    await card.updateComplete;
    expect(queryRequired(card, ".mv-hero-write-chip").textContent).toContain("Confirmed");
    dismissFallbackToast();
    expect(vi.getTimerCount()).toBeGreaterThanOrEqual(1);
    card.remove();
    expect(vi.getTimerCount()).toBe(0);

    document.body.appendChild(card);
    await flushFakeTimers(card);
    expect(shadowOf(card).querySelector(".mv-hero-write-chip")).toBeNull();
  });

  it("refreshes after link toggles and actions in fallback callWS mode", async () => {
    const callWS = mockCallWS(() => makeRoomPayload());
    const callService = mockCallService(async () => {});
    const card = mountCard<MeltemRoomCard>(
      CARD_TAG,
      { unit: "slave_2", language: "en" },
      makeMockHass({ callWS, callService }),
    );
    await settle(card);

    const wsBefore = callWS.mock.calls.length;
    queryButton(card, ".mv-coupling-bracket").click();
    await settle(card);
    expect(callWS.mock.calls.length).toBeGreaterThan(wsBefore);

    const wsAfterLink = callWS.mock.calls.length;
    queryButton(card, ".mv-intensive-btn").click();
    await settle(card);
    expect(callWS.mock.calls.length).toBeGreaterThan(wsAfterLink);
  });

  it("surfaces a missing-target error toast when retrying airflow without device_id or fan entities", async () => {
    const toasts = captureEvents<{ message: string }>(window, "hass-notification");
    const { hass, push } = makeSubHass(makeRoomPayload({ write_status: null }));
    const card = mountCard<MeltemRoomCard>(
      CARD_TAG,
      { unit: "slave_2", layout: "full", language: "en" },
      hass,
    );
    await settle(card);

    // Record a prior airflow intent, then drop device_id and entities when the write fails.
    dispatchSlider(querySlider(card), "airflow-commit", 60);
    await settle(card);
    toasts.clear();

    push(
      makeRoomPayload({
        device_id: null,
        write_status: "failed",
        entities: {},
      }),
    );
    await card.updateComplete;

    queryButton(card, ".mv-write-retry-btn").click();
    await settle(card);

    expect(toasts.events.length).toBeGreaterThan(0);
    expect(toasts.events.at(-1)?.message).toContain(
      "No controllable ventilation entity available.",
    );
  });
});
