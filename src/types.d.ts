export {};

declare global {
  type KhpReportType = "khp" | "total";

  type KhpFileState = {
    path: string;
    name: string;
    error?: string;
  };

  type KhpDetectedFilesResult = {
    assigned: Record<string, KhpFileState>;
    unknown: string[];
    duplicates: string[];
  };

  type KhpProgressEvent = {
    percent: number;
    message: string;
  };

  type KhpWorkerValidationError = {
    slot?: string;
    label?: string;
    error: string;
    missing?: string[];
  };

  type KhpRunResultPayload = {
    ok?: boolean;
    errors?: KhpWorkerValidationError[];
    [key: string]: unknown;
  };

  type KhpHistoryRecord = {
    jobId?: string;
    reportType?: KhpReportType;
    startedAt: string;
    finishedAt?: string;
    output?: string;
    logPath?: string;
    ok: boolean;
    code?: number;
    stdout?: string;
    stderr?: string;
    error?: string;
    result?: KhpRunResultPayload | null;
  };

  type KhpFilterConfig = {
    filters: Record<string, string[]>;
  };

  type KhpRunReportPayload = {
    outputPath: string;
    inputs: Record<string, string>;
    reportType?: KhpReportType;
  };

  interface Window {
    khpApi?: {
      selectInputFile: () => Promise<KhpFileState | null>;
      selectSmpCatosFiles: () => Promise<KhpFileState[] | null>;
      autoDetectSmpCatosFiles: (filePaths: string[]) => Promise<KhpDetectedFilesResult | null>;
      selectOutputFile: (defaultName: string) => Promise<string | null>;
      runReport: (payload: KhpRunReportPayload) => Promise<KhpHistoryRecord>;
      getFilterConfig: () => Promise<KhpFilterConfig>;
      saveFilterConfig: (config: KhpFilterConfig) => Promise<KhpFilterConfig>;
      resetFilterConfig: () => Promise<KhpFilterConfig>;
      onReportProgress: (callback: (progress: KhpProgressEvent) => void) => () => void;
      getHistory: () => Promise<KhpHistoryRecord[]>;
      openPath: (targetPath: string) => Promise<boolean>;
    };
  }
}
