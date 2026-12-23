declare module "vitest/browser" {
  interface BrowserCommands {
    setReducedMotion: (mode: "reduce" | "no-preference" | null) => Promise<void>;
  }
}

export {};
