/**
 * Shared TypeScript interfaces for Meltem Modbus's Lit frontend, Lovelace
 * strategies, and Home Assistant WebSocket payloads.
 */

export interface HassEntityState {
  readonly state: string;
  readonly attributes?: Readonly<Record<string, unknown>>;
  readonly last_updated?: string;
  readonly last_changed?: string;
}

export type HassEntities = Readonly<Record<string, HassEntityState | undefined>>;

export interface HassWebSocketMessage {
  type: string;
  [key: string]: unknown;
}

export type HassConnectionEvent = "ready" | "disconnected" | "reconnect-error";

export type HassUnsubscribeFunc = () => void | Promise<void>;

export interface HassConnection {
  subscribeMessage?<T = unknown>(
    callback: (event: T) => void,
    subscribeMessage: Readonly<HassWebSocketMessage>,
  ): Promise<HassUnsubscribeFunc>;
  addEventListener?(event: HassConnectionEvent, listener: () => void): void;
  removeEventListener?(event: HassConnectionEvent, listener: () => void): void;
}

export type HassServiceTarget = {
  readonly entity_id?: string | readonly string[];
  readonly device_id?: string | readonly string[];
  readonly area_id?: string | readonly string[];
  readonly floor_id?: string | readonly string[];
  readonly label_id?: string | readonly string[];
};

export interface HomeAssistant {
  readonly language?: string;
  readonly locale?: {
    readonly language?: string;
    readonly number_format?: string;
    readonly time_format?: string;
  };
  readonly themes?: {
    readonly darkMode?: boolean;
    readonly theme?: string;
  };
  readonly user?: {
    readonly is_admin?: boolean;
  };
  readonly config?: {
    readonly unit_system?: {
      readonly temperature?: string;
      readonly length?: string;
      readonly volume?: string;
    };
  };
  readonly states?: HassEntities;
  readonly connection?: HassConnection | null;
  callWS<T = unknown>(msg: Readonly<HassWebSocketMessage>): Promise<T>;
  callService?(
    domain: string,
    service: string,
    serviceData?: Readonly<Record<string, unknown>>,
    target?: HassServiceTarget,
  ): Promise<unknown>;
}

export interface CustomCardRegistration {
  readonly type: string;
  readonly name: string;
  readonly description: string;
  readonly preview?: boolean;
  readonly documentationURL?: string;
}

declare global {
  interface Window {
    customCards?: CustomCardRegistration[];
  }
}

export type * from "./generated/ws_types.ts";
