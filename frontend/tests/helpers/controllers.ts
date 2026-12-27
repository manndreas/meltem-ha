import type { ReactiveController, ReactiveControllerHost } from "lit";

export class TestHost implements ReactiveControllerHost {
  controllers: ReactiveController[] = [];
  updates = 0;
  isConnected?: boolean;

  constructor(isConnected?: boolean) {
    if (isConnected !== undefined) {
      this.isConnected = isConnected;
    }
  }

  addController(controller: ReactiveController): void {
    this.controllers.push(controller);
  }
  removeController(controller: ReactiveController): void {
    this.controllers = this.controllers.filter((c) => c !== controller);
  }
  requestUpdate(): void {
    this.updates += 1;
  }
  get updateComplete(): Promise<boolean> {
    return Promise.resolve(true);
  }
  connect(): void {
    for (const c of this.controllers) c.hostConnected?.();
  }
  updated(): void {
    for (const c of this.controllers) c.hostUpdated?.();
  }
  disconnect(): void {
    for (const c of this.controllers) c.hostDisconnected?.();
  }
}

export type ElementControllerHost = HTMLElement &
  ReactiveControllerHost & {
    controllers: ReactiveController[];
    updates: number;
  };

export function createElementHost(doc: Document = document): ElementControllerHost {
  const el = doc.createElement("div") as unknown as ElementControllerHost;
  el.controllers = [];
  el.updates = 0;
  el.addController = (controller: ReactiveController) => {
    el.controllers.push(controller);
  };
  el.removeController = (controller: ReactiveController) => {
    el.controllers = el.controllers.filter((c) => c !== controller);
  };
  el.requestUpdate = () => {
    el.updates += 1;
  };
  Object.defineProperty(el, "updateComplete", {
    value: Promise.resolve(true),
    configurable: true,
  });
  return el;
}

export function setDocumentVisibility(
  doc: Document,
  hidden: boolean,
  visibilityState: DocumentVisibilityState = hidden ? "hidden" : "visible",
): void {
  Object.defineProperty(doc, "hidden", { value: hidden, configurable: true });
  Object.defineProperty(doc, "visibilityState", { value: visibilityState, configurable: true });
}
