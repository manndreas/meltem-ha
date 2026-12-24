export interface DirectoryDiff {
  equal: boolean;
  expectedCount: number;
  missing: string[];
  extra: string[];
  changed: string[];
}

export interface RunBuildOptions {
  check?: boolean;
  targetOutdir?: string;
}

export declare function minifyLitTemplates(source: string): string;
export declare function compareDirectories(
  expectedDir: string,
  actualDir: string,
): DirectoryDiff;
export declare function runBuild(options?: RunBuildOptions): Promise<boolean>;
