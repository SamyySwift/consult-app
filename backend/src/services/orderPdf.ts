import PDFDocument from 'pdfkit';
import fs from 'fs';
import path from 'path';
import { BRAND } from './emailLayout';
import { OrderDocument } from './orderDocument';

/**
 * Renders an order as a branded PDF, from the same [OrderDocument] the
 * client's email is built from. Drawn with pdfkit rather than by printing a
 * web page: no headless browser to install on the server, and the file is
 * identical however it was requested.
 */

const LOGO_PATH = path.join(process.cwd(), 'assets', 'brand', 'logo.png');

const INK = '#0A1628';
const MUTED = '#5B6B82';
const RULE = '#DDE3EC';
const PAGE_MARGIN = 48;

export function renderOrderPdf(doc: OrderDocument): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const pdf = new PDFDocument({
      size: 'A4',
      margin: PAGE_MARGIN,
      info: {
        Title: `${BRAND.name} order ${doc.reference}`,
        Author: BRAND.name,
        Subject: `Vehicle transport order ${doc.reference}`,
      },
    });

    const chunks: Buffer[] = [];
    pdf.on('data', (c: Buffer) => chunks.push(c));
    pdf.on('end', () => resolve(Buffer.concat(chunks)));
    pdf.on('error', reject);

    const left = PAGE_MARGIN;
    const right = pdf.page.width - PAGE_MARGIN;
    const width = right - left;

    // ── Header: the brand's orange rule, the mark, and the wordmark ────────
    pdf.rect(0, 0, pdf.page.width, 6).fill(BRAND.accent);

    let y = 46;
    if (fs.existsSync(LOGO_PATH)) {
      pdf.image(LOGO_PATH, left, y, { width: 46, height: 46 });
    }
    const textX = fs.existsSync(LOGO_PATH) ? left + 60 : left;

    pdf.fillColor(INK).font('Helvetica-Bold').fontSize(17).text(BRAND.name, textX, y + 4);
    pdf.fillColor(BRAND.accent).font('Helvetica-Bold').fontSize(9).text(BRAND.tagline, textX, y + 25);

    // Reference and date sit opposite the mark
    pdf.fillColor(MUTED).font('Helvetica').fontSize(9)
      .text('ORDER', left, y + 2, { width, align: 'right' });
    pdf.fillColor(INK).font('Helvetica-Bold').fontSize(13)
      .text(doc.reference, left, y + 14, { width, align: 'right' });
    pdf.fillColor(MUTED).font('Helvetica').fontSize(9)
      .text(
        doc.createdAt.toLocaleDateString('en-NG', { day: 'numeric', month: 'long', year: 'numeric' }),
        left,
        y + 32,
        { width, align: 'right' }
      );

    y += 70;
    pdf.moveTo(left, y).lineTo(right, y).lineWidth(1).strokeColor(RULE).stroke();
    y += 22;

    pdf.fillColor(MUTED).font('Helvetica').fontSize(9).text('PREPARED FOR', left, y);
    pdf.fillColor(INK).font('Helvetica-Bold').fontSize(14).text(doc.clientName, left, y + 13);
    y += 44;

    // ── Sections ──────────────────────────────────────────────────────────
    const LABEL_W = 150;
    for (const section of doc.sections) {
      // Keep a heading with at least its first row rather than orphaning it
      if (y > pdf.page.height - PAGE_MARGIN - 80) {
        pdf.addPage();
        y = PAGE_MARGIN;
      }

      pdf.fillColor(BRAND.accent).font('Helvetica-Bold').fontSize(9)
        .text(section.title.toUpperCase(), left, y, { characterSpacing: 0.6 });
      y += 16;

      for (const row of section.rows) {
        if (y > pdf.page.height - PAGE_MARGIN - 40) {
          pdf.addPage();
          y = PAGE_MARGIN;
        }

        const valueWidth = width - LABEL_W;
        const valueHeight = pdf.font('Helvetica-Bold').fontSize(10).heightOfString(row.value, {
          width: valueWidth,
        });

        pdf.fillColor(MUTED).font('Helvetica').fontSize(10).text(row.label, left, y, { width: LABEL_W - 10 });
        pdf.fillColor(INK).font('Helvetica-Bold').fontSize(10)
          .text(row.value, left + LABEL_W, y, { width: valueWidth });

        y += Math.max(valueHeight, 13) + 7;
        pdf.moveTo(left, y - 4).lineTo(right, y - 4).lineWidth(0.5).strokeColor(RULE).stroke();
      }

      y += 14;
    }

    // ── Total ─────────────────────────────────────────────────────────────
    if (y > pdf.page.height - PAGE_MARGIN - 110) {
      pdf.addPage();
      y = PAGE_MARGIN;
    }

    pdf.roundedRect(left, y, width, 58, 10).fill(doc.paid ? '#F1F7F2' : '#FFF6F1');
    pdf.fillColor(MUTED).font('Helvetica').fontSize(9)
      .text(doc.paid ? 'TOTAL PAID' : 'TOTAL PAYABLE', left + 16, y + 14);
    pdf.fillColor(INK).font('Helvetica-Bold').fontSize(20)
      .text(doc.total, left + 16, y + 27);
    pdf.fillColor(doc.paid ? '#1B7F3B' : BRAND.accent).font('Helvetica-Bold').fontSize(10)
      .text(doc.paid ? 'PAID' : 'UNPAID', left, y + 24, { width: width - 16, align: 'right' });

    y += 74;
    pdf.fillColor(MUTED).font('Helvetica').fontSize(9)
      .text(doc.paymentNote, left, y, { width });

    // ── Footer, pinned to the bottom of the last page ─────────────────────
    const footerY = pdf.page.height - PAGE_MARGIN - 24;
    if (y < footerY - 10) {
      pdf.moveTo(left, footerY).lineTo(right, footerY).lineWidth(0.5).strokeColor(RULE).stroke();
      pdf.fillColor(MUTED).font('Helvetica').fontSize(8).text(
        `${BRAND.name} · ${BRAND.tagline} · Order ${doc.reference}`,
        left,
        footerY + 8,
        { width, align: 'center' }
      );
    }

    pdf.end();
  });
}
