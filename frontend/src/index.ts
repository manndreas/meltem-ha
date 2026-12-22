/**
 * Meltem Modbus Frontend Bundle Entry Point.
 *
 * Registers Lovelace strategies (dashboard, view, section) and lightweight
 * lazy-loading custom-element shells for Meltem cards.
 */

import "./strategy.ts";
import { registerAllLazyCards } from "./cards/lazy_wrappers.ts";

registerAllLazyCards();
