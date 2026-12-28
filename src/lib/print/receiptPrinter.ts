
import type { Bill } from '@/types/api';

declare global {
  interface Window {
    posPrinter?: {
      printReceipt: (payload: {
        printer: {
          type: 'usb' | 'network' | 'bluetooth';
          name?: string;
          address?: string;
          port?: number;
        };
        receipt: {
          width: '58mm' | '80mm';
          html: string;
          billNo: string;
        };
      }) => Promise<{ success: boolean; message?: string }>;
    };
  }
}

const escapeHtml = (value: unknown) =>
  String(value ?? '').replace(/[&<>"']/g, (char) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  })[char] ?? char);

const money = (value: number, currency: string) =>
  new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency,
  }).format(value);

export async function printReceipt(bill: Bill) {
  if (typeof window === 'undefined') {
    throw new Error('Printing is only available in the browser.');
  }

  const bridge = window.posPrinter;

  if (!bridge?.printReceipt) {
    throw new Error(
      'Direct printing is not configured. Connect the printer helper first.'
    );
  }

  const width =
    bill.restaurant.receipt_paper_width === '58mm' ? '58mm' : '80mm';

  const rows = bill.items
    .map(
      (item) => `
        <div class="line">
          <span>${item.quantity} × ${escapeHtml(item.name)}</span>
          <b>${money(item.amount, bill.restaurant.currency)}</b>
        </div>
      `
    )
    .join('');

  const address = [
    bill.restaurant.address,
    bill.restaurant.location,
  ]
    .filter(Boolean)
    .map(escapeHtml)
    .join('<br>');

  const html = `
    <main class="receipt">
      <header class="center">
        <h1>${escapeHtml(bill.restaurant.name)}</h1>
        ${address ? `<div>${address}</div>` : ''}
        ${
          bill.restaurant.phone
            ? `<div>${escapeHtml(bill.restaurant.phone)}</div>`
            : ''
        }
        ${
          bill.restaurant.gst_number
            ? `<div>GSTIN: ${escapeHtml(bill.restaurant.gst_number)}</div>`
            : ''
        }
      </header>

      <hr>

      <div class="meta">
        <span>${escapeHtml(bill.table || 'Takeaway')}</span>
        <b>${escapeHtml(String(bill.bill_no))}</b>
      </div>

      <div>${escapeHtml(new Date(bill.date).toLocaleString('en-IN'))}</div>

      ${
        bill.offline_copy || bill.bill_no < 0
          ? '<p><b>OFFLINE COPY · SYNC PENDING</b></p>'
          : ''
      }

      <hr>
      ${rows}
      <hr>

      <div class="line total">
        <span>TOTAL</span>
        <b>${money(bill.total, bill.restaurant.currency)}</b>
      </div>

      <hr>
      <footer>${escapeHtml(
        bill.restaurant.receipt_footer || 'Thank you, visit again!'
      )}</footer>
    </main>
  `;

  const settings = JSON.parse(
    localStorage.getItem('pos_printer_settings') || 'null'
  );

  if (!settings?.type) {
    throw new Error('Please configure a receipt printer in POS settings.');
  }

  const result = await bridge.printReceipt({
    printer: {
      type: settings.type,
      name: settings.name,
      address: settings.address,
      port: settings.port,
    },
    receipt: {
      width,
      html,
      billNo: String(bill.bill_no),
    },
  });

  if (!result?.success) {
    throw new Error(result?.message || 'Direct printing failed.');
  }
}
