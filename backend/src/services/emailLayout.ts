/**
 * The one branded shell every email this service sends is built from.
 *
 * Written as nested tables with inline styles on purpose: Outlook ignores
 * modern layout, and several clients strip <style> blocks, so a class-based
 * template silently loses its branding in exactly the inboxes that matter.
 */

export const BRAND = {
  name: 'Full Speed Logistics',
  tagline: 'Your vehicle, safely delivered.',
  /** The orange of the logo mark. */
  accent: '#FF5A1F',
  accentSoft: '#FF8A5C',
  /** Deep navy, the second colour in the mark. */
  navy: '#0A1628',
  surface: '#101F35',
  border: '#1F3350',
  text: '#FFFFFF',
  muted: '#93A4BC',
} as const;

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Where this API is reachable from the public internet. A mail client fetches
 * the logo over the network, so a relative path or a data URI is no use — it
 * needs a real address.
 *
 * The fallback is the origin both apps ship as their own default API base, so
 * the mark still loads when PUBLIC_URL is unset. Set PUBLIC_URL on any other
 * deployment.
 */
const DEFAULT_PUBLIC_URL = 'https://carpitalconsult.com';

export function publicBaseUrl(): string | null {
  const url = process.env.PUBLIC_URL || DEFAULT_PUBLIC_URL;
  return url ? url.replace(/\/+$/, '') : null;
}

export interface EmailRow {
  label: string;
  value: string;
}

export interface BrandEmailOptions {
  /** The grey line shown after the subject in an inbox list. */
  preheader: string;
  heading: string;
  /** Opening paragraph. Plain text; it is escaped for you. */
  intro: string;
  rows?: EmailRow[];
  /** A single figure to stand out, such as a code or an amount. */
  highlight?: { value: string; caption?: string; letterSpacing?: string };
  /** Closing paragraph, below the details. */
  note?: string;
}

/** The logo lockup: the mark when it can be loaded, the wordmark always. */
function header(): string {
  const base = publicBaseUrl();
  const mark = base
    ? `<td width="48" style="padding-right:12px;vertical-align:middle;">
         <img src="${base}/api/brand/logo.png" width="48" height="48" alt=""
              style="display:block;width:48px;height:48px;border:0;border-radius:12px;" />
       </td>`
    : '';

  // The name is live text, so the brand still reads when images are blocked
  return `
    <table role="presentation" cellpadding="0" cellspacing="0" border="0">
      <tr>
        ${mark}
        <td style="vertical-align:middle;">
          <div style="font-size:18px;font-weight:800;color:${BRAND.text};letter-spacing:-0.3px;line-height:1.2;">
            ${BRAND.name}
          </div>
          <div style="font-size:12px;font-weight:600;color:${BRAND.accent};letter-spacing:0.4px;line-height:1.4;">
            ${BRAND.tagline}
          </div>
        </td>
      </tr>
    </table>`;
}

function detailsTable(rows: EmailRow[]): string {
  if (rows.length === 0) return '';

  const cells = rows
    .map(
      ({ label, value }) => `
        <tr>
          <td style="padding:10px 0;border-bottom:1px solid ${BRAND.border};font-size:14px;color:${BRAND.muted};width:140px;vertical-align:top;">
            ${escapeHtml(label)}
          </td>
          <td style="padding:10px 0;border-bottom:1px solid ${BRAND.border};font-size:14px;color:${BRAND.text};font-weight:600;vertical-align:top;">
            ${escapeHtml(value)}
          </td>
        </tr>`
    )
    .join('');

  return `
    <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%"
           style="width:100%;border-collapse:collapse;margin:8px 0 24px;">
      ${cells}
    </table>`;
}

function highlightBlock(highlight: NonNullable<BrandEmailOptions['highlight']>): string {
  return `
    <table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:8px 0 24px;">
      <tr>
        <td style="background-color:#17283F;border:1.5px solid ${BRAND.accent};border-radius:14px;padding:18px 26px;text-align:center;">
          <div style="font-size:32px;font-weight:800;color:${BRAND.accent};letter-spacing:${highlight.letterSpacing || '1px'};line-height:1.2;">
            ${escapeHtml(highlight.value)}
          </div>
          ${
            highlight.caption
              ? `<div style="font-size:12px;color:${BRAND.muted};margin-top:6px;">${escapeHtml(highlight.caption)}</div>`
              : ''
          }
        </td>
      </tr>
    </table>`;
}

export function renderBrandEmail(options: BrandEmailOptions): string {
  const { preheader, heading, intro, rows = [], highlight, note } = options;

  return `<!DOCTYPE html PUBLIC "-//W3C//DTD XHTML 1.0 Transitional//EN" "http://www.w3.org/TR/xhtml1/DTD/xhtml1-transitional.dtd">
<html xmlns="http://www.w3.org/1999/xhtml">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <meta name="color-scheme" content="dark light" />
  <title>${escapeHtml(heading)}</title>
</head>
<body style="margin:0;padding:0;background-color:${BRAND.navy};">
  <!-- Inbox preview line, not shown in the body itself -->
  <div style="display:none;max-height:0;overflow:hidden;opacity:0;color:transparent;height:0;width:0;">
    ${escapeHtml(preheader)}
  </div>

  <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%"
         style="width:100%;background-color:${BRAND.navy};padding:32px 16px;">
    <tr>
      <td align="center">
        <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="520"
               style="width:520px;max-width:100%;background-color:${BRAND.surface};border:1px solid ${BRAND.border};border-radius:20px;overflow:hidden;">
          <!-- The brand's orange, as a rule across the top -->
          <tr>
            <td style="height:4px;background-color:${BRAND.accent};line-height:4px;font-size:0;">&nbsp;</td>
          </tr>
          <tr>
            <td style="padding:28px 32px 0 32px;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;">
              ${header()}
            </td>
          </tr>
          <tr>
            <td style="padding:24px 32px 32px 32px;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;">
              <h1 style="margin:0 0 12px;font-size:22px;line-height:1.3;font-weight:700;color:${BRAND.text};">
                ${escapeHtml(heading)}
              </h1>
              <p style="margin:0 0 20px;font-size:14px;line-height:1.65;color:${BRAND.muted};">
                ${escapeHtml(intro)}
              </p>
              ${highlight ? highlightBlock(highlight) : ''}
              ${detailsTable(rows)}
              ${
                note
                  ? `<p style="margin:0;font-size:14px;line-height:1.65;color:${BRAND.muted};">${escapeHtml(note)}</p>`
                  : ''
              }
              <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%"
                     style="width:100%;margin-top:28px;border-top:1px solid ${BRAND.border};">
                <tr>
                  <td style="padding-top:18px;font-size:12px;line-height:1.6;color:#6F8099;">
                    &copy; ${new Date().getFullYear()} ${BRAND.name}. All rights reserved.<br />
                    This is an automated message about your booking.
                  </td>
                </tr>
              </table>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}
