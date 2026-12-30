declare module "vitest/browser" {
  interface BrowserCommands {
    setReducedMotion: (mode: "reduce" | "no-preference" | null) => Promise<void>;
    setForcedColors: (mode: "active" | "none" | null) => Promise<void>;
  }
}

export {};
