import { jsPDF } from 'jspdf';
import { StoreSettings } from '../types';

const RECEIPT_LOGO_URL = '/patel-logo.svg';
let receiptLogoDataUrl: string | null = null;

/** Rasterises the SVG logo to a PNG data URL once, because jsPDF cannot embed SVG. */
export function preloadReceiptLogo(): void {
  if (receiptLogoDataUrl || typeof window === 'undefined') return;
  const image = new Image();
  image.onload = () => {
    try {
      const size = 256;
      const canvas = document.createElement('canvas');
      canvas.width = size;
      canvas.height = size;
      const context = canvas.getContext('2d');
      if (!context) return;
      context.drawImage(image, 0, 0, size, size);
      receiptLogoDataUrl = canvas.toDataURL('image/png');
    } catch {
      receiptLogoDataUrl = null;
    }
  };
  image.src = RECEIPT_LOGO_URL;
}

export interface ReceiptPdfPayload {
  receiptNumber: string;
  date: string;
  customerName: string;
  amountKwacha: string;
  amountCents: string;
  amountWords: string;
  purpose: string;
  settings: StoreSettings;
}

const belowThousand = (value: number): string => {
  const ones = ['Zero', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen'];
  const tens = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];
  if (value < 20) return ones[value];
  if (value < 100) return `${tens[Math.floor(value / 10)]}${value % 10 ? ` ${ones[value % 10]}` : ''}`;
  return `${ones[Math.floor(value / 100)]} Hundred${value % 100 ? ` ${belowThousand(value % 100)}` : ''}`;
};

export const numberToWords = (value: number): string => {
  if (!Number.isFinite(value) || value <= 0) return 'Zero';
  const scales: Array<[number, string]> = [[1_000_000_000, 'Billion'], [1_000_000, 'Million'], [1_000, 'Thousand']];
  let remaining = Math.floor(value);
  const words: string[] = [];
  for (const [unit, label] of scales) {
    if (remaining >= unit) {
      const chunk = Math.floor(remaining / unit);
      words.push(`${belowThousand(chunk)} ${label}`);
      remaining %= unit;
    }
  }
  if (remaining) words.push(belowThousand(remaining));
  return words.join(' ');
};

const formatKwachaAmount = (value: string): string => {
  const normalized = value.replace(/,/g, '');
  return normalized.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
};

export function downloadReceiptPdf(payload: ReceiptPdfPayload): void {
  // Landscape receipt-pad dimensions (~7.9" × 4.5")
  const W = 200;
  const H = 115;
  const margin = 12;
  const doc = new jsPDF({ unit: 'mm', format: [W, H], orientation: 'landscape' });
  const receiptSettings = payload.settings || {
    businessName: 'Patel Online Store',
    addressLines: [],
    phone: '',
    email: '',
  };

  // ── White background ──
  doc.setFillColor(255, 255, 255);
  doc.rect(0, 0, W, H, 'F');

  // ── Translucent diagonal watermark ──
  doc.setTextColor(232, 232, 236);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(38);
  const watermark = receiptSettings.businessName || 'Patel Online Store';
  doc.text(watermark, W / 2, H * 0.38, { align: 'center', angle: 28 });
  doc.text(watermark, W / 2, H * 0.78, { align: 'center', angle: 28 });

  // Reset text colour for foreground content
  doc.setTextColor(0, 0, 0);

  // =====================================================================
  // 1. CASH RECEIPT No. ___
  // =====================================================================
  let y = 12;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.text('CASH RECEIPT', margin, y);

  // "No." label
  doc.setFontSize(11);
  const noLabelX = margin + 52;
  doc.text('No.', noLabelX, y);

  // Receipt number — right-aligned with underline
  doc.setFontSize(13);
  doc.text(payload.receiptNumber, W - margin, y, { align: 'right' });
  doc.setDrawColor(100, 100, 100);
  doc.setLineWidth(0.3);
  doc.line(noLabelX + 12, y + 1.5, W - margin, y + 1.5);

  // =====================================================================
  // 2. Logo + Business name + Address
  // =====================================================================
  y += 6;
  const logoSize = 20;
  const logoX = margin;
  const logoY = y;
  try {
    if (receiptLogoDataUrl) doc.addImage(receiptLogoDataUrl, 'PNG', logoX, logoY, logoSize, logoSize);
    else throw new Error('Receipt logo is not ready');
  } catch {
    doc.setFillColor(31, 111, 67);
    doc.rect(logoX, logoY, logoSize, logoSize, 'F');
    doc.setTextColor(255, 255, 255);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(14);
    doc.text('P', logoX + 7, logoY + 13);
  }
  doc.setTextColor(0, 0, 0);

  // Business name beside logo (large, bold)
  const nameX = logoX + logoSize + 4;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(15);
  doc.setTextColor(0, 0, 0);
  doc.text(receiptSettings.businessName || 'Patel Online Store', nameX, logoY + 9);

  // Address line
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7);
  doc.text((Array.isArray(receiptSettings.addressLines) ? receiptSettings.addressLines : []).join(', '), nameX, logoY + 14);

  // Phone / Email line
  const contactParts = [
    receiptSettings.phone ? `Cell: ${receiptSettings.phone}` : '',
    receiptSettings.email ? `Email: ${receiptSettings.email}` : '',
  ].filter(Boolean);
  doc.text(contactParts.join(' , '), nameX, logoY + 18);

  // =====================================================================
  // Dotted-line field helper
  // =====================================================================
  const dottedField = (
    label: string,
    value: string,
    yPos: number,
    suffix?: string,
  ): number => {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(10);
    doc.setTextColor(0, 0, 0);
    doc.text(label, margin, yPos);

    const labelEnd = margin + doc.getTextWidth(label) + 8;
    let lineEnd = W - margin;

    // Fixed suffix at end of dotted line (e.g. "Kwacha")
    if (suffix) {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(10);
      const suffixW = doc.getTextWidth(suffix);
      doc.text(suffix, lineEnd - suffixW, yPos);
      lineEnd = lineEnd - suffixW - 4;
    }

    // Value text (bold)
    const valueLines = value ? doc.splitTextToSize(value, lineEnd - labelEnd - 2) : [];
    if (valueLines.length) {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(10);
      doc.text(valueLines, labelEnd, yPos, { lineHeightFactor: 1 });
    }

    // Dotted underline spanning the value area
    doc.setDrawColor(130, 130, 130);
    doc.setLineWidth(0.15);
    const underY = yPos + 3.5 + Math.max(0, valueLines.length - 1) * 4;
    let x = labelEnd;
    while (x < lineEnd) {
      doc.line(x, underY, Math.min(x + 1.5, lineEnd), underY);
      x += 3;
    }

    // If there's a suffix, also draw dots up to it
    if (suffix) {
      let sx = lineEnd + 1;
      const sfxEnd = W - margin - doc.getTextWidth(suffix) - 1;
      while (sx < sfxEnd) {
        doc.line(sx, underY, Math.min(sx + 1.5, sfxEnd), underY);
        sx += 3;
      }
    }

    return yPos + 10 + Math.max(0, valueLines.length - 1) * 4;
  };

  // =====================================================================
  // 3. Form fields
  // =====================================================================
  y = logoY + logoSize + 6;

  // Date
  y = dottedField('Date:', payload.date, y);

  // Received from
  y = dottedField('Received from:', payload.customerName, y);

  // The sum of … Kwacha
  y = dottedField('The sum of:', payload.amountWords, y, 'Kwacha');

  y += 2;

  // =====================================================================
  // 4. K Amount box (bordered rectangle with "K" divider)
  // =====================================================================
  const boxH = 12;
  const boxW = W - margin * 2;
  doc.setDrawColor(60, 60, 60);
  doc.setLineWidth(0.4);
  doc.rect(margin, y, boxW, boxH);

  // "K" label inside box left section
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.text('K', margin + 5, y + boxH / 2 + 2);

  // Vertical divider after "K"
  const kDivX = margin + 16;
  doc.line(kDivX, y, kDivX, y + boxH);

  // Numeric amount inside box
  doc.setFontSize(14);
  const amountStr = `${formatKwachaAmount(payload.amountKwacha || '0')}.${(payload.amountCents || '00').padStart(2, '0')}`;
  doc.text(amountStr, kDivX + 6, y + boxH / 2 + 2);

  y += boxH + 6;

  // =====================================================================
  // 5. Being payment for
  // =====================================================================
  y = dottedField('Being payment for:', payload.purpose, y);

  // =====================================================================
  // 6. Footer — "With Thanks"
  // =====================================================================
  doc.setFont('helvetica', 'italic');
  doc.setFontSize(10);
  doc.text('With Thanks', W - margin, H - 8, { align: 'right' });

  // =====================================================================
  // 7. Outer border
  // =====================================================================
  doc.setDrawColor(80, 80, 80);
  doc.setLineWidth(0.3);
  doc.rect(1, 1, W - 2, H - 2);

  const filename = `Receipt-${payload.receiptNumber}.pdf`;
  const dataUri = doc.output('datauristring');
  const link = document.createElement('a');
  link.href = dataUri;
  link.download = filename;
  link.rel = 'noopener';
  document.body.appendChild(link);
  link.click();
  link.remove();
}
