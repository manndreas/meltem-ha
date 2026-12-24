/**
 * Shared TypeScript interfaces for Meltem Modbus's Lit frontend, Lovelace
 * strategies, and Home Assistant WebSocket payloads.
 */

export interface HassEntityState {
  state: string;
  attributes?: Record<string, unknown>;
  last_updated?: string;
  last_changed?: string;
}

export interface HassConnection {
  subscribeMessage?<T = unknown>(
    callback: (event: T) => void,
    subscribeMessage: Record<string, unknown>,
  ): Promise<() => void | Promise<void>>;
  addEventListener?(event: string, listener: () => void): void;
  removeEventListener?(event: string, listener: () => void): void;
}

export interface HassUser {
  id?: string;
  name?: string;
  is_admin?: boolean;
  is_owner?: boolean;
}

export interface HomeAssistant {
  language?: string;
  locale?: {
    language?: string;
  };
  config?: {
    unit_system?: {
      temperature?: string;
    };
  };
  user?: HassUser;
  states?: Record<string, HassEntityState | undefined>;
  connection?: HassConnection;
  callWS<T = unknown>(msg: Record<string, unknown>): Promise<T>;
  callService?(
    domain: string,
    service: string,
    serviceData?: Record<string, unknown>,
    target?: Record<string, unknown>,
  ): Promise<unknown>;
}

export interface CustomCardRegistration {
  type: string;
  name: string;
  description: string;
  preview?: boolean;
  documentationURL?: string;
}

declare global {
  interface Window {
    customCards?: CustomCardRegistration[];
  }
}

export type {
  ActiveCrossVentilationPayload,
  AlertItemPayload,
  AlertSeverity,
  ClimateChartScope,
  ClimateCompareUnitPayload,
  ClimateHistoryMetaPayload,
  ClimateHistoryUnitOptionPayload,
  ClimateMatrixPayload,
  ClimateMatrixUnitPayload,
  ConnectionKind,
  CrossVentilationPayload,
  CrossVentilationUnitPayload,
  FilterMaintenanceItemPayload,
  FilterMaintenancePayload,
  HouseOverviewPayload,
  HouseUnitSummaryPayload,
  LevelSourceKind,
  RoomOverviewPayload,
  SettingFieldPayload,
  SystemHealthCumulativeCountersPayload,
  SystemHealthGatewayPayload,
  SystemHealthPayload,
  SystemHealthReadGroupPayload,
  SystemHealthUnitPayload,
  SystemHealthWriteItemPayload,
  UnitSettingsPayload,
  WriteStatusKind,
} from "./generated/ws_types.ts";
