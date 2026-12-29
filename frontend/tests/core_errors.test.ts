import { describe, expect, it } from "vitest";

import {
  defaultErrorFallback,
  extractHaErrorCode,
  extractHaErrorMessage,
  localizeHaErrorCode,
} from "../src/errors.ts";

describe("errors", () => {
  it("extracts messages from Error, strings, HA objects, nested errors, codes, and fallback", () => {
    expect(extractHaErrorMessage(new Error("  Modbus timeout "))).toBe("Modbus timeout");
    expect(extractHaErrorMessage(new Error(""))).toBe("Error");
    expect(extractHaErrorMessage("  Plain failure  ")).toBe("Plain failure");
    expect(extractHaErrorMessage("   ", "Fallback")).toBe("Fallback");
    expect(extractHaErrorMessage({ message: "Write refused" })).toBe("Write refused");
    expect(extractHaErrorMessage({ error: { message: "Nested err" } })).toBe("Nested err");
    expect(extractHaErrorMessage({ error: "String err" })).toBe("String err");
    expect(extractHaErrorMessage({ code: "invalid_format" })).toBe("Invalid request format");
    expect(extractHaErrorMessage({ code: "invalid_format" }, undefined, "de")).toBe(
      "Ungültiges Anfrageformat",
    );
    expect(extractHaErrorMessage({ code: "custom_unlisted_code" })).toBe("custom_unlisted_code");
    expect(extractHaErrorMessage({ detail: 42 })).toBe('{"detail":42}');
    const circular: Record<string, unknown> = {};
    circular.self = circular;
    expect(extractHaErrorMessage(circular, "Cycle")).toBe("Cycle");
    expect(extractHaErrorMessage(null, "Empty")).toBe("Empty");
    expect(defaultErrorFallback("de-DE")).toBe("Unbekannter Fehler");
    expect(defaultErrorFallback("en")).toBe("Unknown error");
    expect(extractHaErrorMessage(null, undefined, "de")).toBe("Unbekannter Fehler");
  });

  it("extracts HA WebSocket, REST/body, service-call messages and error codes consistently", () => {
    expect(extractHaErrorMessage({ code: "home_assistant_error", message: "Modbus timeout" })).toBe(
      "Modbus timeout",
    );
    expect(extractHaErrorCode({ code: "home_assistant_error", message: "Modbus timeout" })).toBe(
      "home_assistant_error",
    );
    expect(
      extractHaErrorMessage({ error: { code: "unknown_command", message: "Unknown command" } }),
    ).toBe("Unknown command");
    expect(
      extractHaErrorCode({ error: { code: "unknown_command", message: "Unknown command" } }),
    ).toBe("unknown_command");
    expect(extractHaErrorMessage({ error: { code: "unknown_command" } })).toBe("Unknown command");
    expect(extractHaErrorMessage({ error: { code: "unknown_command", message: " \n " } })).toBe(
      "Unknown command",
    );
    expect(
      extractHaErrorMessage(
        { error: { code: "unknown_command", message: "Unknown command" } },
        undefined,
        "de",
      ),
    ).toBe("Unbekannter Befehl");
    expect(
      extractHaErrorMessage({ code: "unauthorized", message: "Unauthorized" }, undefined, "de"),
    ).toBe("Nicht autorisiert");
    expect(
      extractHaErrorMessage({ code: "not_found", message: "Entity not found." }, undefined, "de"),
    ).toBe("Nicht gefunden");
    expect(
      extractHaErrorMessage(
        { code: "home_assistant_error", message: "Home Assistant error" },
        undefined,
        "de",
      ),
    ).toBe("Home-Assistant-Fehler");
    expect(
      extractHaErrorMessage(
        { code: "service_validation_error", message: "Service validation error" },
        undefined,
        "de",
      ),
    ).toBe("Ungültige Dienstparameter");
    expect(extractHaErrorMessage({ code: "too_many_subscriptions" }, undefined, "de")).toBe(
      "Maximale Anzahl an Meltem-Abonnements pro Verbindung erreicht",
    );
    expect(localizeHaErrorCode("unauthorized", "de")).toBe("Nicht autorisiert");
    expect(localizeHaErrorCode("unauthorized", "en")).toBe("Unauthorized");
    expect(localizeHaErrorCode("connection_lost", "de")).toBe(
      "Verbindung zu Home Assistant verloren",
    );
    expect(localizeHaErrorCode("timeout", "de")).toBe("Zeitüberschreitung der Anfrage");
    expect(localizeHaErrorCode("unrecognized_code", "de")).toBeNull();
    expect(localizeHaErrorCode(null, "de")).toBeNull();
    expect(
      extractHaErrorMessage({
        error: "Response error: 400",
        status_code: 400,
        body: { message: "Supply airflow out of range" },
      }),
    ).toBe("Supply airflow out of range");
    expect(
      extractHaErrorMessage({
        error: "Response error: 500",
        status_code: 500,
        body: "   ",
      }),
    ).toBe("Response error: 500");
    expect(
      extractHaErrorMessage({
        status_code: 503,
        body: "  Service Unavailable\r\n",
      }),
    ).toBe("Service Unavailable");
    expect(
      extractHaErrorMessage({
        status_code: 400,
        body: { error: { code: "service_validation_error", message: "Invalid level" } },
      }),
    ).toBe("Invalid level");
    expect(
      extractHaErrorCode({
        status_code: 400,
        body: { error: { code: "service_validation_error" } },
      }),
    ).toBe("service_validation_error");
    expect(
      extractHaErrorMessage({
        error: { code: "bad_request" },
        body: { message: "Body detail wins over code" },
      }),
    ).toBe("Body detail wins over code");
    expect(extractHaErrorCode({ code: "   ", error: { code: "  unauthorized\n" } })).toBe(
      "unauthorized",
    );
    expect(extractHaErrorCode(null)).toBeNull();
    expect(extractHaErrorCode(undefined)).toBeNull();
    expect(extractHaErrorCode("unknown_command")).toBeNull();
    expect(extractHaErrorCode(500)).toBeNull();
    expect(extractHaErrorCode(new Error("plain"))).toBeNull();
    expect(extractHaErrorCode(new DOMException("Aborted", "AbortError"))).toBeNull();
    expect(extractHaErrorCode(Object.assign(new Error("boom"), { code: "ECONNRESET" }))).toBe(
      "ECONNRESET",
    );
    expect(
      extractHaErrorCode(
        new Error("wrapped", { cause: { code: "timeout", message: "Timed out" } }),
      ),
    ).toBe("timeout");
  });

  it("handles DOMException, Error cause chains, cross-realm error-like values, and blank names", () => {
    expect(extractHaErrorMessage(new DOMException("Operation aborted", "AbortError"))).toBe(
      "Operation aborted",
    );
    expect(extractHaErrorMessage(new DOMException("", "AbortError"))).toBe("AbortError");
    expect(extractHaErrorMessage(new DOMException(" \t\n ", "TimeoutError"))).toBe(
      "Request timed out",
    );
    expect(extractHaErrorMessage(new DOMException(" \t\n ", "TimeoutError"), undefined, "de")).toBe(
      "Zeitüberschreitung der Anfrage",
    );
    expect(extractHaErrorMessage(new Error("", { cause: new Error("Socket closed") }))).toBe(
      "Socket closed",
    );
    expect(extractHaErrorMessage(new Error("Top failure", { cause: new Error("Inner") }))).toBe(
      "Top failure",
    );
    expect(extractHaErrorMessage(new Error("", { cause: { message: "Gateway busy" } }))).toBe(
      "Gateway busy",
    );
    expect(extractHaErrorMessage(new Error("", { cause: { code: "timeout" } }))).toBe(
      "Request timed out",
    );
    expect(extractHaErrorMessage({ error: new DOMException("", "AbortError") })).toBe("AbortError");

    const blankErr = new Error("   ");
    blankErr.name = "   ";
    expect(extractHaErrorMessage(blankErr, undefined, "de")).toBe("Unbekannter Fehler");
    expect(extractHaErrorMessage(blankErr, undefined, "en")).toBe("Unknown error");
    expect(extractHaErrorMessage({ error: blankErr }, undefined, "de")).toBe("Unbekannter Fehler");

    const realmErr = {
      [Symbol.toStringTag]: "Error",
      name: "CrossRealmError",
      message: "",
    };
    const realmDomErr = {
      [Symbol.toStringTag]: "DOMException",
      name: "NetworkError",
      message: "  ",
    };
    expect(extractHaErrorMessage(realmErr)).toBe("CrossRealmError");
    expect(extractHaErrorMessage(realmDomErr)).toBe("Connection to Home Assistant lost");
    expect(extractHaErrorMessage(realmDomErr, undefined, "de")).toBe(
      "Verbindung zu Home Assistant verloren",
    );
    expect(extractHaErrorMessage({ name: "Living Room" })).toBe('{"name":"Living Room"}');
  });

  it("normalizes whitespace/control chars, preserves NBSP, localizes fallbacks, and survives hostile objects", () => {
    expect(
      extractHaErrorMessage("  Line 1\r\n\tLine 2\u2028Line 3\u2029\u0000\u0007\u001b  "),
    ).toBe("Line 1 Line 2 Line 3");
    expect(extractHaErrorMessage("Zuluft: 40\u00a0m³/h\nfehlt")).toBe("Zuluft: 40\u00a0m³/h fehlt");
    expect(extractHaErrorMessage("\u0000\u0007\r\n\t  ", undefined, "de-AT")).toBe(
      "Unbekannter Fehler",
    );
    expect(extractHaErrorMessage(null, "   ", "de_CH")).toBe("Unbekannter Fehler");
    expect(extractHaErrorMessage(null, "", "en-US")).toBe("Unknown error");
    expect(extractHaErrorMessage(null, "  Custom fallback\n ", "de")).toBe("Custom fallback");
    expect(defaultErrorFallback(null)).toBe("Unknown error");
    expect(defaultErrorFallback(undefined)).toBe("Unknown error");
    expect(defaultErrorFallback("de")).toBe("Unbekannter Fehler");
    expect(defaultErrorFallback("fr")).toBe("Unknown error");

    for (const primitive of [undefined, 0, 404, false, Symbol("err"), () => {}]) {
      expect(extractHaErrorMessage(primitive, "Fallback")).toBe("Fallback");
    }

    const nullProto = Object.assign(Object.create(null) as Record<string, unknown>, {
      message: "Null-proto error",
    });
    expect(extractHaErrorMessage(nullProto)).toBe("Null-proto error");
    expect(extractHaErrorMessage(Object.create(null), "Empty")).toBe("Empty");
    expect(extractHaErrorMessage({}, "Empty")).toBe("Empty");
    expect(extractHaErrorMessage([], "Empty")).toBe("Empty");
    expect(extractHaErrorMessage({ message: "   " }, "Empty")).toBe("Empty");
    expect(extractHaErrorMessage({ code: "  ", message: "" }, undefined, "de")).toBe(
      "Unbekannter Fehler",
    );
    expect(extractHaErrorMessage({ error: "   " }, "Empty")).toBe("Empty");
    expect(extractHaErrorMessage({ error: { message: " \n " } }, "Empty")).toBe("Empty");
    expect(extractHaErrorMessage({ error: {} }, "Empty")).toBe("Empty");
    expect(extractHaErrorMessage({ body: "   " }, "Empty")).toBe("Empty");
    expect(extractHaErrorMessage({ error: { detail: 42 } })).toBe('{"error":{"detail":42}}');
    expect(extractHaErrorMessage({ a: undefined }, "Empty")).toBe("Empty");
    expect(extractHaErrorMessage({ toJSON: () => [] }, "Empty")).toBe("Empty");
    expect(extractHaErrorMessage({ toJSON: () => undefined }, "Empty")).toBe("Empty");
    expect(extractHaErrorMessage({ value: 1n }, "BigInt")).toBe("BigInt");

    const { proxy: revoked, revoke } = Proxy.revocable({}, {});
    revoke();
    expect(extractHaErrorMessage(revoked, "Revoked")).toBe("Revoked");

    const nestedCycle: Record<string, unknown> = {};
    nestedCycle.error = nestedCycle;
    expect(extractHaErrorMessage(nestedCycle, "Cycle")).toBe("Cycle");
    expect(extractHaErrorCode(nestedCycle)).toBeNull();

    const causeCycle = new Error("");
    causeCycle.cause = causeCycle;
    expect(extractHaErrorMessage(causeCycle)).toBe("Error");

    let deepMsg: Record<string, unknown> = { message: "Too deep", code: "deep_code" };
    for (let i = 0; i < 7; i += 1) {
      deepMsg = { error: deepMsg };
    }
    expect(extractHaErrorCode(deepMsg)).toBeNull();
    expect(extractHaErrorMessage(deepMsg, "TooDeep")).toBe("TooDeep");

    const throwingGetter = { code: "timeout" };
    Object.defineProperty(throwingGetter, "message", {
      get() {
        throw new Error("boom");
      },
    });
    expect(extractHaErrorMessage(throwingGetter)).toBe("Request timed out");
    expect(extractHaErrorMessage(throwingGetter, undefined, "de")).toBe(
      "Zeitüberschreitung der Anfrage",
    );

    const hostileTag = {};
    Object.defineProperty(hostileTag, Symbol.toStringTag, {
      get() {
        throw new Error("tag boom");
      },
    });
    expect(extractHaErrorMessage(hostileTag, "Safe")).toBe("Safe");
  });
});
