export {};

type DesktopOpenResult = {
  canceled?: boolean;
  filePath?: string;
  name?: string;
  content?: string;
};

type DesktopSaveResult = {
  canceled: boolean;
  filePath?: string;
};

declare global {
  interface Window {
    desktop?: {
      isDesktop: true;
      openAnalysis: () => Promise<DesktopOpenResult | null>;
      takePendingOpen: () => Promise<DesktopOpenResult | null>;
      saveAnalysis: (content: string, suggestedName: string) => Promise<DesktopSaveResult>;
      exportCSV: (content: string, suggestedName: string) => Promise<DesktopSaveResult>;
      openLayer: () => Promise<DesktopOpenResult | null>;
      onOpenFile: (callback: (payload: DesktopOpenResult) => void) => void;
      onCommand: (callback: (command: 'open-analysis' | 'save-analysis' | 'export-csv') => void) => void;
    };
  }
}
