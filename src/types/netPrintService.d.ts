
export {};

declare global {
  interface Window {
    netPrintService?: new () => {
      status: number;
      message: string;
      supportedPlatform: boolean;
      ready: boolean;
      init: () => void;
      printHtml: (
        html: string,
        copies?: number,
        openCashDrawer?: number
      ) => boolean;
    };
  }
}
