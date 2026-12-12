import type { DesktopInfo } from './lib/desktop';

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

// A layer selection arrives as raw bytes so the renderer reuses the same parser
// as the browser file input; a .shp comes with its .dbf and .prj sidecars.
type DesktopLayerFile = { name: string; data: ArrayBuffer };

type DesktopLayerResult = {
  canceled?: boolean;
  files?: DesktopLayerFile[];
};

declare global {
  interface Window {
    desktop?: {
      isDesktop: true;
      info: () => Promise<DesktopInfo>;
      openAnalysis: () => Promise<DesktopOpenResult | null>;
      takePendingOpen: () => Promise<DesktopOpenResult | null>;
      saveAnalysis: (content: string, suggestedName: string) => Promise<DesktopSaveResult>;
      exportCSV: (content: string, suggestedName: string) => Promise<DesktopSaveResult>;
      openLayer: () => Promise<DesktopLayerResult | null>;
      onOpenFile: (callback: (payload: DesktopOpenResult) => void) => void;
      onCommand: (callback: (command: 'open-analysis' | 'save-analysis' | 'export-csv' | 'about') => void) => void;
    };
  }
  var __APP_VERSION__: string;
}
