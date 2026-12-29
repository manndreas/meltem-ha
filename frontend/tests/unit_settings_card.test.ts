import { describe, expect, it, vi } from "vitest";

import { MeltemUnitSettingsCard } from "../src/cards/unit_settings/unit-settings-card.ts";
import type { UnitSettingsCardConfig } from "../src/cards/unit_settings/unit-settings-logic.ts";
import type { MeltemTooltip } from "../src/components/tooltip.ts";
import { defineElementOnce } from "../src/registry.ts";
import { makeSettingField, makeUnitSettingsPayload as sampleSettings } from "./helpers/fixtures.ts";
import { captureEvents, makeMockHass, makeSubHass, mockCallWS } from "./helpers/hass.ts";
import {
  CARD_TAG,
  commitInput,
  getNumInput,
  getNumInputs,
  getSaveBtn,
  getValidationAlert,
  mountSettingsCard,
  requireEl,
} from "./helpers/unit_settings.ts";

defineElementOnce(CARD_TAG, MeltemUnitSettingsCard);

function getDisclosureBtn(
  host: HTMLElement,
  attr: "curve" | "section",
  value: string,
): HTMLButtonElement {
  return requireEl<HTMLButtonElement>(host, `.us-disclosure-btn[data-${attr}="${value}"]`);
}

describe("MeltemUnitSettingsCard rendering & configuration", () => {
  it("renders loading skeleton before initial push, shows unavailable control banner, and prunes applied overrides", async () => {
    const { hass, push, subscribeMessage, unsubscribe, subscriberCount } = makeSubHass(
      sampleSettings(),
      { emitInitial: false },
    );
    const el = mountSettingsCard(
      {
        entity: "number.living_humidity_start",
        show_header: false,
        default_expand_curves: true,
      },
      hass,
    );
    await el.updateComplete;
    expect(el.shadowRoot?.querySelector(".mv-skeleton")).not.toBeNull();

    await vi.waitFor(() => {
      expect(subscriberCount()).toBe(1);
    });
    expect(subscribeMessage).toHaveBeenCalledTimes(1);
    expect(subscribeMessage.mock.calls[0]?.[1]).toMatchObject({
      type: "meltem_ventilation/subscribe_unit_settings",
      entity_id: "number.living_humidity_start",
    });

    push(sampleSettings({ control_settings_available: false }));
    await el.updateComplete;
    expect(el.shadowRoot?.querySelector(".mv-card-header")).toBeNull();
    expect(el.shadowRoot?.textContent).toContain("waiting for a fresh readback");

    // Push available payload, save one setting (+1 -> 61), then push confirmed value 61 to prune _applied.
    push(sampleSettings());
    await el.updateComplete;
    const plusBtn = el.shadowRoot?.querySelectorAll<HTMLButtonElement>(".us-step-btn")[1];
    expect(plusBtn).toBeDefined();
    plusBtn?.click();
    await el.updateComplete;
    getSaveBtn(el).click();
    await vi.waitFor(() => {
      expect(document.getElementById("mv-fallback-toast")).not.toBeNull();
    });
    expect(getNumInput(el, 0).value).toBe("61");

    const confirmed = sampleSettings();
    confirmed.humidity_settings[0].value = 61;
    push(confirmed);
    await el.updateComplete;
    expect(getNumInput(el, 0).value).toBe("61");

    // Subsequent push reverting to preValue (60) displays 60 immediately, proving _applied was pruned.
    push(sampleSettings());
    await el.updateComplete;
    expect(getNumInput(el, 0).value).toBe("60");

    el.remove();
    expect(unsubscribe).toHaveBeenCalledTimes(1);
    expect(subscriberCount()).toBe(0);
  });

  it("renders pre-hass skeleton, initial WS error with retry, and unit-not-found empty state", async () => {
    const preHassEl = mountSettingsCard({ unit: "" });
    await preHassEl.updateComplete;
    expect(preHassEl.shadowRoot?.querySelector(".mv-skeleton")).not.toBeNull();
    expect(preHassEl.shadowRoot?.textContent).not.toContain("not found");
    preHassEl.remove();

    let fail = true;
    const el = mountSettingsCard(
      { unit: "slave_2" },
      makeMockHass({
        callWS: async () => {
          if (fail) throw new Error("WS failed");
          return sampleSettings({ found: false });
        },
      }),
    );
    await vi.waitFor(() => {
      expect(el.shadowRoot?.querySelector(".mv-error-box")).not.toBeNull();
    });
    fail = false;
    requireEl<HTMLButtonElement>(el, ".mv-retry-btn").click();
    await vi.waitFor(() => {
      expect(el.shadowRoot?.querySelector(".mv-empty-state")).not.toBeNull();
    });
  });

  it("starts curves collapsed without noisy mode or collapsed live chips, shows unsaved count badge, and expands on demand", async () => {
    const manualPayload = sampleSettings({
      operation_mode: "manual",
      humidity_extract_air: 48, // below 60% starting point -> idle (outdoor accent)
      co2_extract_air: 950, // above 800 ppm starting point -> active (warn accent)
    });
    const el = mountSettingsCard(
      { unit: "slave_2", language: "en" },
      makeMockHass({ callWS: async () => manualPayload }),
    );
    await vi.waitFor(() => {
      expect(el.shadowRoot?.querySelectorAll(".us-disclosure-btn")).toHaveLength(2);
    });

    // Collapsed by default: short title ("Sensor control"), no inactive mode chip, profile badge defaults to false,
    // no SVGs mounted, and persistent .mv-live-region.is-empty containers mounted for dynamic alerts/statuses.
    expect(requireEl(el, "h2.mv-card-title").textContent?.trim()).toBe("Sensor control");
    expect(el.shadowRoot?.querySelector(".mv-icon-badge")).not.toBeNull();
    expect(el.shadowRoot?.querySelectorAll("svg.us-curve-svg")).toHaveLength(0);
    expect(el.shadowRoot?.querySelector(".mv-alert-row.sev-info")).toBeNull();
    expect(el.shadowRoot?.querySelector(".mv-card-header")?.textContent).not.toContain(
      "Inactive · Manual",
    );
    expect(el.shadowRoot?.querySelector(".mv-card-header")?.textContent).not.toContain(
      "M-WRG-II (-FC)",
    );
    expect(
      el.shadowRoot?.querySelectorAll(".mv-live-region.is-empty").length,
    ).toBeGreaterThanOrEqual(5);

    // Collapsed curve rows expose parameter summaries & collapsed write-issue indicator without live sensor chips.
    const humBtn = getDisclosureBtn(el, "curve", "humidity");
    const co2Btn = getDisclosureBtn(el, "curve", "co2");
    expect(humBtn.getAttribute("aria-expanded")).toBe("false");
    expect(humBtn.getAttribute("aria-controls")).toBeNull();
    const humChevron = humBtn.querySelector(".us-chevron");
    expect(humChevron?.getAttribute("icon")).toBe("mdi:chevron-down");
    expect(humChevron?.classList.contains("is-open")).toBe(false);
    expect(humBtn.querySelector(".us-disclosure-sub")?.textContent).toContain("From 60% · 20–50%");
    expect(humBtn.textContent).not.toContain("48%");
    expect(co2Btn.querySelector(".us-disclosure-sub")?.textContent).toContain(
      "From 800\u00a0ppm · 30–80%",
    );
    expect(co2Btn.textContent).not.toContain("950\u00a0ppm");
    expect(co2Btn.querySelector(".us-row-issue-icon.is-error")).not.toBeNull();

    // Expanding humidity curve mounts SVG + live sensor chip + steppers, rotates chevron, shows manual-mode hint, and sets aria-controls.
    humBtn.click();
    await el.updateComplete;
    expect(humBtn.getAttribute("aria-expanded")).toBe("true");
    expect(humChevron?.getAttribute("icon")).toBe("mdi:chevron-down");
    expect(humChevron?.classList.contains("is-open")).toBe(true);
    const humBodyId = humBtn.getAttribute("aria-controls") ?? "";
    expect(humBodyId).toBeTruthy();
    expect(el.shadowRoot?.getElementById(humBodyId)).not.toBeNull();
    expect(requireEl(el, ".mv-alert-row.sev-info").textContent).toContain("manual mode");
    expect(requireEl(el, ".us-curve-plot-head").textContent).toContain("Now: 48%");
    expect(requireEl(el, ".us-curve-plot-head .us-live-dot").classList.contains("is-active")).toBe(
      false,
    );

    // Edit humidity starting point then collapse: accessible unsaved_count badge + summary update + confirm bar stay visible.
    await commitInput(el, getNumInput(el, 0), "65");
    humBtn.click();
    await el.updateComplete;
    expect(humBtn.classList.contains("is-dirty")).toBe(true);
    expect(humBtn.querySelector(".us-unsaved-chip")?.textContent?.trim()).toBe("1 unsaved");
    expect(humBtn.querySelector(".us-dirty-dot")).toBeNull();
    expect(humBtn.querySelector(".us-disclosure-sub")?.textContent).toContain("From 65% · 20–50%");
    expect(el.shadowRoot?.querySelector(".mv-confirm-bar")).not.toBeNull();

    // Display-only config change (show_header) preserves user's manual toggle state & draft.
    el.setConfig({
      unit: "slave_2",
      show_profile_badge: false,
      show_header: false,
      language: "en",
    });
    await el.updateComplete;
    expect(humBtn.getAttribute("aria-expanded")).toBe("false");
    expect(el.shadowRoot?.querySelector(".mv-confirm-bar")).not.toBeNull();

    // Changing default_expand_curves to true expands both curves and colors live markers & dots honestly.
    el.setConfig({
      unit: "slave_2",
      show_profile_badge: false,
      default_expand_curves: true,
      language: "en",
    });
    await el.updateComplete;
    expect(el.shadowRoot?.querySelectorAll("svg.us-curve-svg")).toHaveLength(2);
    expect(el.shadowRoot?.querySelectorAll(".us-num-unit").length).toBeGreaterThanOrEqual(6);
    const liveDots = Array.from(
      el.shadowRoot?.querySelectorAll(".us-curve-plot-head .us-live-dot") ?? [],
    );
    expect(liveDots).toHaveLength(2);
    expect(liveDots[0]?.classList.contains("is-active")).toBe(false);
    expect(liveDots[1]?.classList.contains("is-active")).toBe(true);
    const circles = Array.from(el.shadowRoot?.querySelectorAll("svg.us-curve-svg circle") ?? []);
    expect(circles[0]?.getAttribute("fill")).toContain("--mv-outdoor-color");
    expect(circles[1]?.getAttribute("fill")).toContain("--warning-color");
    expect(el.shadowRoot?.querySelectorAll("svg.us-curve-svg .us-svg-level")).toHaveLength(4);

    // Validation error persists visually on the collapsed curve button too.
    await commitInput(el, getNumInput(el, 1), "90");
    humBtn.click();
    await el.updateComplete;
    expect(humBtn.classList.contains("is-invalid")).toBe(true);
    expect(humBtn.querySelector(".us-row-issue-icon.is-error")).not.toBeNull();
  });

  it("renders off-mode badge tone and expanded hint, partial curve summaries, automatic badges, and single-curve profiles", async () => {
    // 1) Off mode: muted icon badge tone, partial/null summary formatting, warn-only write issue, and expanded off-mode hint.
    const offPayload = sampleSettings({
      operation_mode: "off",
      humidity_extract_air: null,
      co2_extract_air: null,
    });
    offPayload.humidity_settings[1] = { ...offPayload.humidity_settings[1], value: null };
    offPayload.co2_settings[0] = { ...offPayload.co2_settings[0], value: null };
    offPayload.co2_settings[1] = {
      ...offPayload.co2_settings[1],
      write_status: "unconfirmed",
      write_status_detail: "Pending check",
    };
    const offEl = mountSettingsCard(
      { unit: "slave_2", language: "en" },
      makeMockHass({ callWS: async () => offPayload }),
    );
    await vi.waitFor(() => {
      expect(offEl.shadowRoot?.querySelectorAll(".us-disclosure-btn")).toHaveLength(2);
    });
    expect(offEl.shadowRoot?.querySelector(".mv-icon-badge.is-off")).not.toBeNull();
    expect(offEl.shadowRoot?.querySelector(".mv-card-header")?.textContent).not.toContain(
      "Inactive · Off",
    );
    expect(
      getDisclosureBtn(offEl, "curve", "humidity").querySelector(".us-disclosure-sub")?.textContent,
    ).toBe("From 60%");
    expect(
      getDisclosureBtn(offEl, "curve", "co2").querySelector(".us-disclosure-sub")?.textContent,
    ).toBe("30–80%");
    expect(
      getDisclosureBtn(offEl, "curve", "co2").querySelector(".us-row-issue-icon.is-warn"),
    ).not.toBeNull();

    // Expanding a curve while off displays the explicit off-mode info hint inside a persistent live region.
    getDisclosureBtn(offEl, "curve", "humidity").click();
    await offEl.updateComplete;
    expect(requireEl(offEl, ".mv-alert-row.sev-info").textContent).toContain(
      "Unit is currently off",
    );
    offEl.remove();

    // 2) Automatic mode shows ok header badge tone and Active chips on both curves.
    const autoEl = mountSettingsCard(
      { unit: "slave_2", language: "de" },
      makeMockHass({
        language: "de",
        callWS: async () => sampleSettings({ operation_mode: "automatic" }),
      }),
    );
    await vi.waitFor(() => {
      expect(autoEl.shadowRoot?.querySelectorAll(".us-disclosure-btn")).toHaveLength(2);
    });
    expect(autoEl.shadowRoot?.querySelector(".mv-icon-badge.is-ok")).not.toBeNull();
    expect(
      autoEl.shadowRoot?.querySelectorAll(".us-disclosure-title-row .mv-chip.is-ok"),
    ).toHaveLength(2);
    autoEl.remove();

    // 3) Humidity-only (-F) profile renders a single-column curve grid without CO2 section.
    const humOnlyEl = mountSettingsCard(
      { unit: "slave_3", language: "en" },
      makeMockHass({
        callWS: async () =>
          sampleSettings({
            unit_key: "slave_3",
            profile_label: "M-WRG-II (-F)",
            operation_mode: "humidity_control",
            supports_humidity_control: true,
            supports_co2_control: false,
            co2_settings: [],
          }),
      }),
    );
    await vi.waitFor(() => {
      expect(humOnlyEl.shadowRoot?.querySelectorAll(".us-disclosure-btn")).toHaveLength(1);
    });
    expect(requireEl(humOnlyEl, ".us-curves-grid").classList.contains("has-two")).toBe(false);
    expect(humOnlyEl.shadowRoot?.querySelector('.us-disclosure-btn[data-curve="co2"]')).toBeNull();
    expect(
      getDisclosureBtn(humOnlyEl, "curve", "humidity").querySelector(".mv-chip.is-ok"),
    ).not.toBeNull();
    expect(humOnlyEl.getCardSize()).toBe(3);
    getDisclosureBtn(humOnlyEl, "curve", "humidity").click();
    await humOnlyEl.updateComplete;
    expect(humOnlyEl.getCardSize()).toBe(4);
    humOnlyEl.remove();

    // 4) CO2-only profile renders only the CO2 curve section with Active badge in co2_control mode.
    const co2OnlyEl = mountSettingsCard(
      { unit: "slave_4", language: "en" },
      makeMockHass({
        callWS: async () =>
          sampleSettings({
            unit_key: "slave_4",
            operation_mode: "co2_control",
            supports_humidity_control: false,
            supports_co2_control: true,
            humidity_settings: [],
          }),
      }),
    );
    await vi.waitFor(() => {
      expect(co2OnlyEl.shadowRoot?.querySelectorAll(".us-disclosure-btn")).toHaveLength(1);
    });
    expect(
      co2OnlyEl.shadowRoot?.querySelector('.us-disclosure-btn[data-curve="humidity"]'),
    ).toBeNull();
    expect(
      getDisclosureBtn(co2OnlyEl, "curve", "co2").querySelector(".mv-chip.is-ok"),
    ).not.toBeNull();
  });

  it("hides disabled 230V input for non-admins, demotes to 1-line admin footnote, and keeps full editable disclosure when enabled", async () => {
    const nav = captureEvents(window, "location-changed");

    // 1) Disabled external input with admin device_url -> compact 1-line footnote link (no collapsible disclosure).
    const el = mountSettingsCard(
      { unit: "slave_2", language: "de" },
      makeMockHass({ language: "de", callWS: async () => sampleSettings() }),
    );
    await vi.waitFor(() => {
      expect(el.shadowRoot?.querySelector(".us-ext-footnote")).not.toBeNull();
    });
    expect(
      el.shadowRoot?.querySelector('.us-disclosure-btn[data-section="external_input"]'),
    ).toBeNull();
    expect(requireEl(el, ".us-ext-footnote").textContent).toContain("Externer 230-V-Steuereingang");
    const devLink = requireEl<HTMLAnchorElement>(el, ".us-ext-footnote a.us-ext-footnote-link");
    expect(devLink.getAttribute("href")).toBe("/config/devices/device/dev_living");
    devLink.click();
    expect(nav.events).toHaveLength(1);
    nav.clear();
    el.remove();

    // 2) Disabled external input for non-admins (device_url === null) -> hidden completely.
    const nonAdminEl = mountSettingsCard(
      { unit: "slave_2", language: "en" },
      makeMockHass({ callWS: async () => sampleSettings({ device_url: null }) }),
    );
    await vi.waitFor(() => {
      expect(nonAdminEl.shadowRoot?.querySelectorAll(".us-disclosure-btn")).toHaveLength(2);
    });
    expect(nonAdminEl.shadowRoot?.querySelector('[data-section="external_input"]')).toBeNull();
    nonAdminEl.remove();

    // 3) Plain unit with 1 enabled external-input entity uses full title, auto-expands external input & shows partial hint.
    const plainWithExt = sampleSettings({
      profile_label: "M-WRG-S",
      supports_humidity_control: false,
      supports_co2_control: false,
      humidity_settings: [],
      co2_settings: [],
      external_input_enabled: true,
      external_input_settings: [
        makeSettingField({
          key: "external_input_level",
          entity_id: "number.bath_ext_level",
          enabled: true,
          value: null,
          min_value: 10,
        }),
        makeSettingField({
          key: "external_input_on_delay",
          enabled: false,
          value: null,
          max_value: 240,
          step: 1,
          unit: "min",
        }),
        makeSettingField({
          key: "external_input_run_on",
          enabled: false,
          value: null,
          max_value: 240,
          step: 1,
          unit: "min",
        }),
      ],
    });
    const plainEl = mountSettingsCard(
      { unit: "slave_3", language: "en" },
      makeMockHass({ callWS: async () => plainWithExt }),
    );
    await vi.waitFor(() => {
      expect(plainEl.shadowRoot?.querySelector(".us-disclosure-body")).not.toBeNull();
    });
    expect(requireEl(plainEl, "h2.mv-card-title").textContent?.trim()).toBe(
      "Sensor control & input",
    );
    expect(plainEl.shadowRoot?.textContent).toContain("Waiting for readback from the unit");
    expect(plainEl.shadowRoot?.textContent).toContain("Some external input entities are disabled");
    const partialDevLink = requireEl<HTMLAnchorElement>(
      plainEl,
      ".us-optin-box a.mv-btn-secondary",
    );
    expect(partialDevLink.getAttribute("href")).toBe("/config/devices/device/dev_living");
    partialDevLink.click();
    expect(nav.events).toHaveLength(1);
    // External input controls stay disabled while field.value is null (waiting for readback).
    expect(
      requireEl<HTMLInputElement>(plainEl, ".us-disclosure-body input.us-num-input").disabled,
    ).toBe(true);
    plainEl.remove();

    // 4) German external input fields localize "min" as "Min.", use full German title, validate bounds, and save over callService.
    const { hass, callService } = makeSubHass(
      sampleSettings({
        language: "de",
        external_input_enabled: true,
        external_input_settings: [
          makeSettingField({
            key: "external_input_on_delay",
            entity_id: "number.living_ext_delay",
            enabled: true,
            value: 5,
            min_value: 0,
            max_value: 30,
            step: 1,
            unit: "min",
          }),
        ],
      }),
    );
    const deExtEl = mountSettingsCard({ unit: "slave_2", language: "de" }, hass);
    await vi.waitFor(() => {
      expect(
        deExtEl.shadowRoot?.querySelector('.us-disclosure-btn[data-section="external_input"]'),
      ).not.toBeNull();
    });
    expect(requireEl(deExtEl, "h2.mv-card-title").textContent?.trim()).toBe(
      "Sensorregelung & Steuereingang",
    );
    const extBtn = getDisclosureBtn(deExtEl, "section", "external_input");
    extBtn.click();
    await deExtEl.updateComplete;
    expect(requireEl(deExtEl, ".us-num-unit").textContent).toBe("Min.");
    expect(requireEl(deExtEl, ".us-field-foot").textContent).toContain("0–30\u00a0Min.");

    // Out-of-range edit surfaces localized "Min." validation alert and scoped external-input label.
    const delayInput = getNumInput(deExtEl, 0);
    await commitInput(deExtEl, delayInput, "45");
    const extAlert = getValidationAlert(deExtEl).textContent ?? "";
    expect(extAlert).toContain("Externer 230-V-Steuereingang");
    expect(extAlert).toContain("30\u00a0Min.");
    expect(getSaveBtn(deExtEl).disabled).toBe(true);

    // Valid edit shows German unsaved_count badge when collapsed and saves cleanly via number.set_value.
    await commitInput(deExtEl, delayInput, "12");
    extBtn.click();
    await deExtEl.updateComplete;
    expect(extBtn.classList.contains("is-dirty")).toBe(true);
    expect(extBtn.querySelector(".us-unsaved-chip")?.textContent?.trim()).toBe("1 ungespeichert");
    getSaveBtn(deExtEl).click();
    await vi.waitFor(() => expect(callService).toHaveBeenCalledTimes(1));
    expect(callService.mock.calls[0]).toEqual([
      "number",
      "set_value",
      { entity_id: "number.living_ext_delay", value: 12 },
    ]);
  });

  it("provides accessible tooltips, scoped German form ARIA, locale SVG labels, safe static field labels, and dynamic card size", async () => {
    const moreInfo = captureEvents<{ entityId?: string }>(window, "hass-more-info");
    const payload = sampleSettings({
      language: "de",
      name: "Wohnzimmer",
      operation_mode: "manual",
      external_input_enabled: true,
      external_input_settings: [
        makeSettingField({
          key: "external_input_level",
          entity_id: "number.living_ext_level",
          enabled: true,
          value: 40,
          min_value: 10,
        }),
      ],
      entities: {
        humidity_extract_air: "sensor.living_humidity",
        co2_extract_air: "sensor.living_co2",
      },
    });
    payload.humidity_settings[1] = {
      ...payload.humidity_settings[1],
      write_status: "pending",
      write_status_detail: "Queued",
    };
    payload.co2_settings[2] = {
      ...payload.co2_settings[2],
      write_status: "confirmed",
      write_status_detail: "Verified",
    };

    const el = mountSettingsCard();
    expect(el.getCardSize()).toBe(3);
    el.setConfig({ unit: "slave_2", language: "de", show_profile_badge: true });
    el.hass = makeMockHass({ language: "de", callWS: async () => payload });
    await vi.waitFor(() => {
      expect(el.shadowRoot?.querySelectorAll(".us-disclosure-btn")).toHaveLength(3);
    });
    expect(el.getCardSize()).toBe(3);

    // Expand both curves via their disclosure buttons.
    getDisclosureBtn(el, "curve", "humidity").click();
    await el.updateComplete;
    expect(el.getCardSize()).toBe(5);
    getDisclosureBtn(el, "curve", "co2").click();
    await el.updateComplete;
    expect(el.getCardSize()).toBe(6);

    // Header displays unit room name alongside opt-in profile badge, and manual hint avoids spatial "oben".
    expect(requireEl(el, ".us-unit-name").textContent).toBe("Wohnzimmer");
    expect(requireEl(el, ".mv-card-header .mv-chip:not(.us-unit-name)").textContent).toBe(
      "M-WRG-II (-FC)",
    );
    const hintText = requireEl(el, ".mv-alert-row.sev-info").textContent ?? "";
    expect(hintText.toLowerCase()).not.toContain("oben");

    // SVG uses --mv-co2-color, no inline fill on .us-svg-level, German % spacing,
    // and no fabricated heuristic ramp-end axis ticks ("78 %" / "1100").
    const svgs = Array.from(el.shadowRoot?.querySelectorAll("svg.us-curve-svg") ?? []);
    const humSvgText = svgs[0]?.textContent ?? "";
    const co2SvgText = svgs[1]?.textContent ?? "";
    expect(humSvgText).toContain("60\u00a0%");
    expect(humSvgText).toContain("100\u00a0%");
    expect(humSvgText).not.toContain("78\u00a0%");
    expect(co2SvgText).not.toContain("1100");
    for (const levelText of Array.from(el.shadowRoot?.querySelectorAll(".us-svg-level") ?? [])) {
      expect(levelText.getAttribute("fill")).toBeNull();
    }
    const co2Section = el.shadowRoot?.querySelectorAll<HTMLElement>(".us-section")[1];
    expect(co2Section?.getAttribute("style")).toContain("--mv-co2-color");

    // Actionable/detailed write tags use <mv-tooltip>; detail-free confirmed/pending use role="img".
    const tips = Array.from(
      el.shadowRoot?.querySelectorAll<MeltemTooltip>("mv-tooltip.us-write-tip") ?? [],
    );
    expect(tips.length).toBeGreaterThanOrEqual(4);
    const mismatchTip = tips.find((t) => t.text.includes("Readback 790"));
    expect(mismatchTip).toBeDefined();
    const confirmedImg = requireEl(el, '.us-write-tag.is-confirmed[role="img"]');
    expect(confirmedImg.getAttribute("aria-label")).toContain("Feuchte-Regelkurve: Startpunkt");

    // All 6 inputs have distinct scoped aria-labels, groups have role="group",
    // invalid inputs wire aria-invalid + aria-describedby to foot hint and persistent validation alert id.
    const inputs = getNumInputs(el);
    const labels = inputs.map((i) => i.getAttribute("aria-label"));
    expect(new Set(labels).size).toBe(6);
    expect(labels[0]).toBe("Feuchte-Regelkurve: Startpunkt");
    expect(labels[3]).toBe("CO₂-Regelkurve: Startpunkt");
    expect(el.shadowRoot?.querySelectorAll('.us-field[role="group"]')).toHaveLength(6);

    await commitInput(el, inputs[0], "95");
    expect(inputs[0].getAttribute("aria-invalid")).toBe("true");
    const describedIds = (inputs[0].getAttribute("aria-describedby") ?? "").split(/\s+/);
    expect(describedIds).toHaveLength(2);
    for (const id of describedIds) {
      expect(el.shadowRoot?.getElementById(id)).not.toBeNull();
    }
    expect(getValidationAlert(el).textContent).toContain("zwischen 40 und 80\u00a0% liegen.");

    // External input disclosure links aria-controls only while expanded.
    const discBtn = getDisclosureBtn(el, "section", "external_input");
    expect(discBtn.getAttribute("aria-controls")).toBeNull();
    discBtn.click();
    await el.updateComplete;
    const controlsId = discBtn.getAttribute("aria-controls") ?? "";
    expect(controlsId).toBeTruthy();
    expect(el.shadowRoot?.getElementById(controlsId)).not.toBeNull();

    // Dynamic getCardSize reacts to curves and disclosure expansion.
    expect(el.getCardSize()).toBe(7); // 2 expanded curves + expanded external input
    discBtn.click();
    await el.updateComplete;
    expect(el.getCardSize()).toBe(6); // 2 expanded curves + collapsed external input

    // Editable field labels render as static spans (never clickable more-info bypass buttons);
    // clicking the read-only live sensor chip still dispatches hass-more-info.
    expect(el.shadowRoot?.querySelector(".us-field-label-btn")).toBeNull();
    expect(el.shadowRoot?.querySelectorAll("span.us-field-label").length).toBeGreaterThanOrEqual(6);
    requireEl<HTMLButtonElement>(el, ".us-live-chip").click();
    expect(moreInfo.events.map((e) => e.entityId)).toEqual(["sensor.living_humidity"]);
  });

  it("respects header badge flags, resets drafts on device_id target switches, and assigns unique gradient IDs across cards", async () => {
    // 1) Plain unit (0 curves) reports compact card size 3 and toggles unit/profile badge flags.
    const plainEl = mountSettingsCard(
      { unit: "slave_3", show_profile_badge: false, language: "en" },
      makeMockHass({
        callWS: async () =>
          sampleSettings({
            name: "Hallway",
            supports_humidity_control: false,
            supports_co2_control: false,
            humidity_settings: [],
            co2_settings: [],
          }),
      }),
    );
    await vi.waitFor(() => {
      expect(plainEl.shadowRoot?.querySelector(".mv-empty-state")).not.toBeNull();
    });
    expect(plainEl.getCardSize()).toBe(3);
    expect(requireEl(plainEl, ".us-unit-name").textContent).toBe("Hallway");
    expect(
      plainEl.shadowRoot?.querySelector(".mv-card-header .mv-chip:not(.us-unit-name)"),
    ).toBeNull();

    plainEl.setConfig({
      unit: "slave_3",
      show_unit_badge: false,
      show_profile_badge: false,
      language: "en",
    });
    await plainEl.updateComplete;
    expect(plainEl.shadowRoot?.querySelector(".us-unit-name")).toBeNull();
    expect(plainEl.shadowRoot?.querySelector(".us-header-meta")).toBeNull();

    plainEl.setConfig({
      unit: "slave_3",
      show_unit_badge: false,
      show_profile_badge: true,
      language: "en",
    });
    await plainEl.updateComplete;
    expect(plainEl.shadowRoot?.querySelector(".us-unit-name")).toBeNull();
    expect(requireEl(plainEl, ".us-header-meta").textContent).toContain("M-WRG-II (-FC)");
    plainEl.remove();

    // 2) Switching unit via device_id resets dirty draft cleanly and uses singular unsaved-change text.
    const switchEl = mountSettingsCard(
      { unit: "dev_living", default_expand_curves: true, language: "en" },
      makeMockHass({
        callWS: async (msg) =>
          msg.unit === "dev_bedroom"
            ? sampleSettings({ unit_key: "slave_3", name: "Bedroom" })
            : sampleSettings({ unit_key: "slave_2", name: "Living" }),
      }),
    );
    await vi.waitFor(() => {
      expect(getNumInputs(switchEl).length).toBeGreaterThan(0);
    });
    await commitInput(switchEl, getNumInput(switchEl, 0), "68");
    const confirmText = requireEl(switchEl, ".mv-confirm-bar").textContent ?? "";
    expect(confirmText).toContain("1 unsaved change");
    expect(confirmText).not.toContain("change(s)");
    switchEl.setConfig({ unit: "dev_bedroom", default_expand_curves: true, language: "en" });
    await vi.waitFor(() => {
      expect(switchEl.shadowRoot?.querySelector(".us-unit-name")?.textContent).toBe("Bedroom");
    });
    expect(switchEl.shadowRoot?.querySelector(".mv-confirm-bar")).toBeNull();
    switchEl.remove();

    // 3) Multiple cards on the same dashboard receive distinct SVG linearGradient IDs.
    const payload = sampleSettings();
    const cardA = mountSettingsCard(
      { unit: "slave_2", default_expand_curves: true },
      makeMockHass({ callWS: async () => payload }),
    );
    const cardB = mountSettingsCard(
      { unit: "slave_3", default_expand_curves: true },
      makeMockHass({ callWS: async () => payload }),
    );
    await vi.waitFor(() => {
      expect(cardA.shadowRoot?.querySelectorAll("svg.us-curve-svg")).toHaveLength(2);
      expect(cardB.shadowRoot?.querySelectorAll("svg.us-curve-svg")).toHaveLength(2);
    });

    const svgs = [
      ...Array.from(cardA.shadowRoot?.querySelectorAll("svg.us-curve-svg") ?? []),
      ...Array.from(cardB.shadowRoot?.querySelectorAll("svg.us-curve-svg") ?? []),
    ];
    const gradIds = svgs.map((svgEl) => {
      const grad = svgEl.querySelector("linearGradient");
      const id = grad?.getAttribute("id") ?? "";
      const areaPath = svgEl.querySelector('path[fill^="url(#"]');
      expect(id).toBeTruthy();
      expect(areaPath?.getAttribute("fill")).toBe(`url(#${id})`);
      return id;
    });
    expect(new Set(gradIds).size).toBe(4);
  });

  it("guards display-only setConfig updates, normalizes malformed config, exposes metadata, and falls back to data.language", async () => {
    expect(MeltemUnitSettingsCard.getStubConfig()).toMatchObject({
      type: "custom:meltem-unit-settings-card",
      show_header: true,
    });
    expect(MeltemUnitSettingsCard.getConfigForm()).toHaveProperty("schema");

    const callWS = mockCallWS(async () => sampleSettings({ language: "de" }));
    const hass = makeMockHass({ language: "", callWS });
    const el = mountSettingsCard(
      { type: "custom:meltem-unit-settings-card", unit: "slave_2" },
      hass,
    );
    expect(el.hass).toBe(hass);
    expect(el.getGridOptions()).toEqual({ columns: "full", rows: "auto" });

    await vi.waitFor(() => {
      expect(el.shadowRoot?.querySelector("h2.mv-card-title")).not.toBeNull();
    });
    // Falls back to payload data.language ("de") when config.language and hass.language are empty,
    // and uses short title ("Sensorregelung") while external input is disabled.
    expect(requireEl(el, "h2.mv-card-title").textContent?.trim()).toBe("Sensorregelung");
    expect(callWS).toHaveBeenCalledTimes(1);

    // Display-only config updates re-render without spamming WebSocket refetches.
    el.setConfig({ unit: "slave_2", show_header: false, show_unit_badge: false });
    await el.updateComplete;
    expect(el.shadowRoot?.querySelector(".mv-card-header")).toBeNull();
    expect(callWS).toHaveBeenCalledTimes(1);

    el.setConfig({ unit: "slave_2", show_header: true, default_expand_curves: true });
    await el.updateComplete;
    expect(el.shadowRoot?.querySelectorAll(".us-curve-svg")).toHaveLength(2);
    expect(callWS).toHaveBeenCalledTimes(1);

    // Changing language triggers a fresh WS fetch with the updated language parameter.
    el.setConfig({ unit: "slave_2", language: "de", default_expand_curves: true });
    await vi.waitFor(() => {
      expect(callWS).toHaveBeenCalledTimes(2);
    });
    expect(callWS.mock.calls[1]?.[0]).toMatchObject({ language: "de", unit: "slave_2" });

    // Malformed configs (null, array, wrong field types) normalize cleanly to safe defaults (profile badge defaults to false).
    el.setConfig(null);
    el.setConfig([] as unknown as UnitSettingsCardConfig);
    el.setConfig({
      show_header: "false" as unknown as boolean,
      show_unit_badge: 1 as unknown as boolean,
      show_profile_badge: "no" as unknown as boolean,
      default_expand_curves: "yes" as unknown as boolean,
      language: "   ",
    });
    await vi.waitFor(() => {
      expect(callWS).toHaveBeenCalledTimes(3);
      expect(el.shadowRoot?.querySelector(".mv-card-header")).not.toBeNull();
      expect(el.shadowRoot?.querySelectorAll(".us-curve-svg")).toHaveLength(0);
    });
    expect(el.shadowRoot?.querySelector(".us-unit-name")).not.toBeNull();
    expect(el.shadowRoot?.querySelector(".mv-card-header .mv-chip:not(.us-unit-name)")).toBeNull();

    // Detaching hass resets the getter to undefined cleanly.
    el.hass = null;
    expect(el.hass).toBeUndefined();
  });

  it("enforces writability parity, safe device URLs, non-finite live guards, DIN 5008 CO2 grouping, and write tag variants", async () => {
    const payload = sampleSettings({
      language: "de",
      device_url: "javascript:alert(1)",
      humidity_extract_air: Number.NaN,
      co2_extract_air: Number.POSITIVE_INFINITY,
      external_input_enabled: true,
      external_input_settings: [
        makeSettingField({
          key: "external_input_level",
          entity_id: "   ",
          enabled: true,
          value: 40,
          min_value: 10,
        }),
        makeSettingField({
          key: "custom_extra_setting",
          entity_id: "number.living_custom_extra",
          enabled: true,
          value: 12,
          min_value: 0,
          max_value: 100,
          step: 1,
        }),
      ],
    });
    // Null max partner disables min field so user cannot enter an unsaveable dead-end.
    payload.humidity_settings[2] = { ...payload.humidity_settings[2], value: null };
    payload.co2_settings[0] = {
      ...payload.co2_settings[0],
      value: 1080,
      write_status: "unverifiable",
      write_status_detail: "   ",
    };
    payload.co2_settings[2] = {
      ...payload.co2_settings[2],
      write_status: "superseded",
      write_status_detail: "Replaced",
    };

    const { hass, push } = makeSubHass(payload);
    const el = mountSettingsCard(
      { unit: "slave_2", language: "de", default_expand_curves: true },
      hass,
    );
    await vi.waitFor(() => {
      expect(getNumInputs(el).length).toBeGreaterThanOrEqual(6);
    });

    // Non-finite live readings never render "NaN ppm" or "Now: —" badges.
    expect(el.shadowRoot?.querySelector(".us-curve-plot-head")).toBeNull();
    expect(el.shadowRoot?.textContent).not.toContain("NaN");

    // German CO2 summary & range footer use DIN 5008 thousand grouping (1.080 ppm, 500–1.200 ppm).
    expect(
      getDisclosureBtn(el, "curve", "co2").querySelector(".us-disclosure-sub")?.textContent,
    ).toContain("1.080\u00a0ppm");
    expect(el.shadowRoot?.textContent).toContain("500–1.200\u00a0ppm");

    // Humidity min is disabled while its max partner is null; max itself remains enabled.
    expect(getNumInput(el, 1).disabled).toBe(true);
    expect(getNumInput(el, 2).disabled).toBe(false);

    // Unverifiable renders info tooltip; superseded renders no write tag.
    expect(el.shadowRoot?.querySelector("mv-tooltip.us-write-tip.is-pending")).not.toBeNull();
    expect(el.shadowRoot?.textContent).not.toContain("Replaced");

    // Expand external input: blank entity_id renders static <span> label & disabled input; unsafe device_url renders no link.
    getDisclosureBtn(el, "section", "external_input").click();
    await el.updateComplete;
    expect(el.shadowRoot?.querySelector(".us-field-label")).not.toBeNull();
    expect(el.shadowRoot?.querySelector(".us-optin-box a")).toBeNull();

    // Offline unit with enabled external input suppresses misleading "Waiting for readback" empty state.
    push(
      sampleSettings({
        language: "en",
        available: false,
        device_url: null,
        external_input_enabled: true,
        external_input_settings: [
          makeSettingField({
            key: "external_input_level",
            entity_id: "number.living_ext_level",
            enabled: true,
            value: null,
            min_value: 10,
          }),
        ],
      }),
    );
    await el.updateComplete;
    expect(el.shadowRoot?.textContent).not.toContain("Waiting for readback");
    expect(el.shadowRoot?.querySelector(".us-optin-box a")).toBeNull();

    // Inconsistent external_input_enabled=true with zero enabled fields and unsafe device_url hides the section cleanly.
    push(
      sampleSettings({
        language: "en",
        device_url: "https://evil.example/config",
        external_input_enabled: true,
        external_input_settings: [
          makeSettingField({ key: "external_input_level", enabled: false, value: null }),
        ],
      }),
    );
    await el.updateComplete;
    expect(el.shadowRoot?.querySelector('[data-section="external_input"]')).toBeNull();
    expect(el.shadowRoot?.querySelector(".us-optin-box")).toBeNull();
  });

  it("renders non-admin payload strictly read-only with all controls disabled and no admin links or service calls", async () => {
    const base = sampleSettings({
      language: "en",
      device_url: null,
      external_input_enabled: true,
    });
    const nonAdminPayload = {
      ...base,
      humidity_settings: base.humidity_settings.map((field) => ({
        ...field,
        enabled: true,
        entity_id: null,
      })),
      co2_settings: base.co2_settings.map((field) => ({
        ...field,
        enabled: true,
        entity_id: null,
      })),
      external_input_settings: [
        makeSettingField({
          key: "external_input_level",
          entity_id: null,
          enabled: true,
          value: 40,
          min_value: 10,
          max_value: 100,
          step: 10,
        }),
        makeSettingField({
          key: "external_input_on_delay",
          entity_id: null,
          enabled: true,
          value: 5,
          min_value: 0,
          max_value: 240,
          step: 1,
          unit: "min",
        }),
        makeSettingField({
          key: "external_input_run_on",
          entity_id: null,
          enabled: false,
          value: null,
          min_value: 0,
          max_value: 240,
          step: 1,
          unit: "min",
        }),
      ],
    };

    const { hass, callService } = makeSubHass(nonAdminPayload);
    const el = mountSettingsCard(
      { unit: "slave_2", language: "en", default_expand_curves: true },
      hass,
    );
    await vi.waitFor(() => {
      expect(getNumInputs(el)).toHaveLength(6);
    });

    // Expand the external input section so all enabled read-only controls are mounted.
    getDisclosureBtn(el, "section", "external_input").click();
    await el.updateComplete;

    // Current values still render read-only across humidity, CO2, and external-input fields.
    const inputs = getNumInputs(el);
    expect(inputs.map((input) => input.value)).toEqual([
      "60",
      "20",
      "50",
      "800",
      "30",
      "80",
      "40",
      "5",
    ]);

    // Every numeric input and every -/+ stepper button must be disabled.
    for (const input of inputs) {
      expect(input.disabled).toBe(true);
    }
    const stepButtons = Array.from(
      el.shadowRoot?.querySelectorAll<HTMLButtonElement>(".us-step-btn") ?? [],
    );
    expect(stepButtons).toHaveLength(inputs.length * 2);
    for (const btn of stepButtons) {
      expect(btn.disabled).toBe(true);
    }

    // No Save bar and no admin-only "Open device settings" link render.
    expect(el.shadowRoot?.querySelector(".mv-confirm-bar")).toBeNull();
    expect(el.shadowRoot?.querySelector(".us-optin-box")).toBeNull();
    expect(el.shadowRoot?.querySelector(".us-ext-footnote-link")).toBeNull();
    expect(el.shadowRoot?.querySelector("a")).toBeNull();
    expect(el.shadowRoot?.textContent).not.toContain("Open device settings");

    // Interacting with disabled steppers does not create drafts, show a Save bar, or call services.
    for (const btn of stepButtons) {
      btn.click();
    }
    await el.updateComplete;
    expect(el.shadowRoot?.querySelector(".mv-confirm-bar")).toBeNull();
    expect(callService).not.toHaveBeenCalled();
  });
});
