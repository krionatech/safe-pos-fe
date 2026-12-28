export type PrinterConnection = 'qz' | 'android-local' | 'browser';
export interface PrinterSettings {
  connection: PrinterConnection;
  printerName: string;
  paperWidth: '58mm' | '80mm';
  androidBridgeUrl: string;
}
export const DEFAULT_PRINTER_SETTINGS: PrinterSettings = {
  connection: 'qz', printerName: '', paperWidth: '80mm', androidBridgeUrl: 'http://127.0.0.1:17890',
};
const KEY = 'pos.printer.settings.v1';
export function getPrinterSettings(): PrinterSettings {
  if (typeof window === 'undefined') return DEFAULT_PRINTER_SETTINGS;
  try {
    const parsed = JSON.parse(localStorage.getItem(KEY) || '{}') as Partial<PrinterSettings>;
    return { ...DEFAULT_PRINTER_SETTINGS, ...parsed };
  } catch { return DEFAULT_PRINTER_SETTINGS; }
}
export function savePrinterSettings(settings: PrinterSettings) {
  if (typeof window === 'undefined') return;
  localStorage.setItem(KEY, JSON.stringify(settings));
}