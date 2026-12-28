
import type { Bill } from '@/types/api';
import { getPrinterSettings } from './printerTypes';
import { connectQZ } from './qzClient';

function escapeHtml(value: unknown): string {
  return String(value ?? '').replace(
    /[&<>"']/g,
    (character) =>
      ({
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&#39;',
      })[character]!
  );
}


function receiptHtml(bill: Bill & { gst_rate?: number }): string {
  const is58 = bill.restaurant.receipt_paper_width === '58mm';
  // printable width: 80mm paper prints 72mm, 58mm paper prints 48mm
  const printWidth = is58 ? 48 : 72;
  const sidePad = is58 ? 2 : 3; // same space on left and right (mm)

  const money = (n: number) => `₹${n.toFixed(2)}`;

  const subtotal = bill.items.reduce((sum, item) => sum + Number(item.amount), 0);
  const gstRate = Number(bill.gst_rate ?? 5);
  // CGST and SGST are each half of the GST rate, rounded to paise
  const halfTax = Math.round((subtotal * gstRate) / 2) / 100;

  const rows = bill.items
    .map(
      (item) => `
        <tr>
          <td>${escapeHtml(item.name)}</td>
          <td>${item.quantity}</td>
          <td>${money(Number(item.amount))}</td>
        </tr>`
    )
    .join('');

  const date = new Date(bill.date).toLocaleString('en-IN', {
    dateStyle: 'medium',
    timeStyle: 'medium',
  });

  return `
    <!DOCTYPE html>
    <html>
      <head>
        <meta charset="UTF-8" />
        <style id="page-size">
          @page { margin: 0; }
        </style>
        <style>
          * { box-sizing: border-box; margin: 0; padding: 0; }
          body {
            width: ${printWidth}mm;
            font-family: Arial, Helvetica, sans-serif;
            font-variant-numeric: tabular-nums;
            -webkit-print-color-adjust: exact;
            print-color-adjust: exact;
            font-size: ${is58 ? '12px' : '13px'};
            font-weight: 700;
            line-height: 1.35;
            color: #000;
            background: #fff;
          }
          .receipt { width: 100%; padding: 2mm ${sidePad}mm; }
          h1 {
            font-size: ${is58 ? '16px' : '18px'};
            text-align: center;
            text-transform: uppercase;
            overflow-wrap: anywhere;
          }
          .center { margin-top: 4px; text-align: center; }
          table {
            width: 100%;
            margin-top: 8px;
            border-collapse: collapse;
            border-top: 1px dashed #000;
          }
          th, td { padding: 3px 0 3px 12px; text-align: right; vertical-align: top; white-space: nowrap; }
          th { border-bottom: 1px dashed #000; }
          th:first-child, td:first-child {
            padding-left: 0;
            text-align: left;
            white-space: normal;
            overflow-wrap: anywhere;
          }
          .row { display: flex; justify-content: space-between; gap: 8px; }
          .row span:last-child { white-space: nowrap; }
          .totals { padding-top: 6px; }
          .total {
            margin-top: 6px;
            padding: 4px 0;
            font-size: ${is58 ? '15px' : '17px'};
            border-top: 1px dashed #000;
            border-bottom: 1px dashed #000;
          }
          .footer { white-space: pre-wrap; overflow-wrap: anywhere; }
        </style>
      </head>
      <body>
        <div class="receipt">
          <h1>${escapeHtml(bill.restaurant.name)}</h1>
          <div class="center">Bill #${escapeHtml(bill.bill_no)} · ${escapeHtml(bill.table || 'Takeaway')}</div>
          <div class="center">${escapeHtml(date)}</div>

          <table>
            <thead>
              <tr><th>Item</th><th>Qty</th><th>Amount</th></tr>
            </thead>
            <tbody>${rows}</tbody>
          </table>

          <div class="totals">
            <div class="row"><span>Subtotal</span><span>${money(subtotal)}</span></div>
            <div class="row"><span>CGST ${gstRate / 2}%</span><span>${money(halfTax)}</span></div>
            <div class="row"><span>SGST ${gstRate / 2}%</span><span>${money(halfTax)}</span></div>
          </div>

          <div class="row total"><span>TOTAL</span><span>${money(Number(bill.total))}</span></div>

          <p class="center footer">${escapeHtml(bill.restaurant.receipt_footer || 'Thank you! Visit again.')}</p>
        </div>

        <script>
          // make the page only as long as the bill, so no blank paper is fed
          function fitPage() {
            var px = document.querySelector('.receipt').getBoundingClientRect().height;
            // height must stay above width, or the page turns to landscape
            var mm = Math.max(Math.ceil((px * 25.4) / 96) + 2, ${printWidth + 1});
            document.getElementById('page-size').textContent =
              '@page { size: ${printWidth}mm ' + mm + 'mm; margin: 0; }';
          }
          fitPage();
          window.onbeforeprint = fitPage;
        </script>
      </body>
    </html>
  `;
}
/**
 * Direct silent receipt printing.
 *
 * Windows:
 * Uses QZ Tray.
 *
 * Android:
 * Uses the locally installed Android printer helper.
 */
export async function printReceiptDirect(
  bill: Bill
): Promise<'qz' | 'android'> {
  const settings = getPrinterSettings();
  const html = receiptHtml(bill);

  // ------------------------------------------
  // ANDROID LOCAL PRINTER
  // ------------------------------------------
 
  // ------------------------------------------
  // ANDROID LOOPED LABS PRINTER
  // ------------------------------------------
  if (settings.connection === 'android-local') {
    if (typeof window === 'undefined') {
      throw new Error('Android printing requires a browser.');
    }

    // Check whether the JavaScript helper loaded.
    const PrintService = window.netPrintService;

    if (!PrintService) {
      throw new Error(
        'Looped Labs printing helper is not loaded. Refresh the POS page and try again.'
      );
    }

    // Create Android print service instance.
    const printer = new PrintService();

    if (!printer.supportedPlatform) {
      throw new Error(
        'Looped Labs direct printing is supported on Android only.'
      );
    }

    // Initialize printing service.
    printer.init();

    if (printer.status > 0 || !printer.ready) {
      throw new Error(
        printer.message || 'Unable to initialize Android printing service.'
      );
    }

    // Send existing POS receipt HTML to Android.
    const success = printer.printHtml(html, 1);

    if (!success) {
      throw new Error(
        printer.message || 'Unable to send receipt to Android printer.'
      );
    }

    return 'android';
  }


  // ------------------------------------------
  // WINDOWS QZ TRAY SILENT PRINTER
  // ------------------------------------------
  if (settings.connection === 'qz') {
    try {
      // Configure certificate/signature and connect to QZ Tray.
      const qz = await connectQZ();

      // Use selected printer or Windows default printer.
      const printer = settings.printerName
        ? await qz.printers.find(settings.printerName)
        : await qz.printers.getDefault();

      if (!printer) {
        throw new Error(
          'No printer found. Check that your thermal printer is installed and connected to Windows.'
        );
      }

      // Configure receipt paper.
      const config = qz.configs.create(printer, {
        size: {
          width: settings.paperWidth === '58mm' ? 58 : 80,
          height: 200,
        },
        units: 'mm',
        margins: 0,
      });

      // Send receipt directly to the printer.
      await qz.print(config, [
        {
          type: 'html',
          format: 'plain',
          data: html,
        },
      ]);

      return 'qz';
    } catch (error) {
      console.error('QZ Tray printing error:', error);

      if (error instanceof Error) {
        throw new Error(`Thermal printer error: ${error.message}`);
      }

      throw new Error('Unable to print receipt through QZ Tray.');
    }
  }

  // ------------------------------------------
  // BROWSER PRINTING IS NOT SILENT
  // ------------------------------------------
  throw new Error(
    'Silent printing is not configured. Select QZ Tray or the Android local printer helper in printer settings.'
  );
}
