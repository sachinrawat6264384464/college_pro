import ExcelJS from 'exceljs';

export interface ReportColumn {
  key: string;
  label: string;
  width?: number;
}

const FORMULA_INJECTION_PREFIX = /^[=+\-@\t\r]/;

export function formatReportValue(value: unknown): string {
  if (value === null || value === undefined) {
    return '';
  }
  if (value instanceof Date) {
    return value.toISOString();
  }
  if (typeof value === 'boolean') {
    return value ? 'Yes' : 'No';
  }
  if (typeof value === 'object') {
    return JSON.stringify(value);
  }
  return String(value);
}

/**
 * Prevents spreadsheet formula injection (CSV/Excel) and applies RFC-4180 quoting.
 */
export function sanitizeSpreadsheetText(value: unknown): string {
  const raw = formatReportValue(value);
  if (raw.length > 0 && FORMULA_INJECTION_PREFIX.test(raw)) {
    return `'${raw}`;
  }
  return raw;
}

export function sanitizeCsvCell(value: unknown): string {
  const safe = sanitizeSpreadsheetText(value);
  if (/[",\n\r]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

export function buildCsvBuffer(
  columns: readonly ReportColumn[],
  rows: ReadonlyArray<Record<string, unknown>>,
): Buffer {
  const lines: string[] = [];
  lines.push(columns.map((col) => sanitizeCsvCell(col.label)).join(','));
  for (const row of rows) {
    lines.push(columns.map((col) => sanitizeCsvCell(row[col.key])).join(','));
  }
  // UTF-8 BOM ensures Excel opens UTF-8 institutional names cleanly
  return Buffer.from(`\uFEFF${lines.join('\r\n')}`, 'utf8');
}

export async function buildXlsxBuffer(
  title: string,
  subtitle: string,
  columns: readonly ReportColumn[],
  rows: ReadonlyArray<Record<string, unknown>>,
): Promise<Buffer> {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'College Management System';
  workbook.created = new Date();

  const sheet = workbook.addWorksheet(title.slice(0, 31) || 'Report', {
    views: [{ state: 'frozen', ySplit: 4 }],
  });

  const colCount = Math.max(1, columns.length);
  sheet.addRow([title]);
  sheet.mergeCells(1, 1, 1, colCount);
  const titleCell = sheet.getCell(1, 1);
  titleCell.font = { bold: true, size: 14, color: { argb: 'FF111214' } };

  sheet.addRow([subtitle]);
  sheet.mergeCells(2, 1, 2, colCount);
  const subtitleCell = sheet.getCell(2, 1);
  subtitleCell.font = { italic: true, size: 10, color: { argb: 'FF4B5563' } };

  sheet.addRow([]);

  const headerRow = sheet.addRow(columns.map((col) => col.label));
  headerRow.eachCell((cell) => {
    cell.font = { bold: true, size: 10, color: { argb: 'FFFFFFFF' } };
    cell.fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: 'FF16171A' },
    };
    cell.alignment = { vertical: 'middle', horizontal: 'left' };
  });

  for (const row of rows) {
    sheet.addRow(columns.map((col) => sanitizeSpreadsheetText(row[col.key])));
  }

  columns.forEach((col, index) => {
    const column = sheet.getColumn(index + 1);
    const maxDataLen = rows.reduce((max, row) => {
      const len = formatReportValue(row[col.key]).length;
      return Math.max(max, len);
    }, col.label.length);
    column.width = Math.min(48, Math.max(col.width ?? 14, maxDataLen + 4));
  });

  const raw = await workbook.xlsx.writeBuffer();
  return Buffer.from(raw);
}

function toPdfAscii(input: string): string {
  return input
    .replace(/[^\x20-\x7E]/g, ' ')
    .replace(/\\/g, '\\\\')
    .replace(/\(/g, '\\(')
    .replace(/\)/g, '\\)');
}

function truncateCell(text: string, maxChars: number): string {
  if (text.length <= maxChars) return text;
  return maxChars <= 3 ? text.slice(0, maxChars) : `${text.slice(0, maxChars - 2)}..`;
}

/**
 * Generates a clean multi-page landscape PDF-1.4 tabular report using core Type1 Helvetica fonts
 * so exports remain fast, deterministic, and free of external browser/native binaries.
 */
export function buildPdfBuffer(
  title: string,
  subtitle: string,
  columns: readonly ReportColumn[],
  rows: ReadonlyArray<Record<string, unknown>>,
): Buffer {
  const pageWidth = 792; // US Letter Landscape width (pt)
  const pageHeight = 612;
  const marginX = 34;
  const usableWidth = pageWidth - marginX * 2;
  const totalDefinedWidth = columns.reduce((sum, c) => sum + (c.width ?? 14), 0) || 1;
  const colPositions: Array<{ x: number; maxChars: number; label: string; key: string }> = [];

  let cursorX = marginX;
  for (const col of columns) {
    const ratio = (col.width ?? 14) / totalDefinedWidth;
    const colPt = usableWidth * ratio;
    colPositions.push({
      x: cursorX,
      maxChars: Math.max(6, Math.floor(colPt / 4.4) - 1),
      label: col.label,
      key: col.key,
    });
    cursorX += colPt;
  }

  const rowsPerPage = 26;
  const chunks: Array<ReadonlyArray<Record<string, unknown>>> = [];
  for (let i = 0; i < rows.length; i += rowsPerPage) {
    chunks.push(rows.slice(i, i + rowsPerPage));
  }
  if (chunks.length === 0) {
    chunks.push([]);
  }

  const contentStreams: string[] = chunks.map((pageRows, pageIdx) => {
    const ops: string[] = [];
    // Dark slate header bar
    ops.push('0.086 0.090 0.102 rg');
    ops.push(`${marginX} ${pageHeight - 58} ${usableWidth} 28 re f`);
    ops.push('BT /F2 12 Tf 0.718 1 0 rg');
    ops.push(`1 0 0 1 ${marginX + 10} ${pageHeight - 48} Tm (${toPdfAscii(title)}) Tj ET`);

    ops.push('BT /F1 8.5 Tf 0.32 0.35 0.40 rg');
    ops.push(`1 0 0 1 ${marginX} ${pageHeight - 74} Tm (${toPdfAscii(subtitle)}) Tj ET`);

    // Table header
    const headerY = pageHeight - 98;
    ops.push('0.94 0.95 0.97 rg');
    ops.push(`${marginX} ${headerY - 4} ${usableWidth} 16 re f`);
    for (const col of colPositions) {
      ops.push('BT /F2 7.5 Tf 0.08 0.09 0.11 rg');
      ops.push(
        `1 0 0 1 ${col.x.toFixed(1)} ${headerY} Tm (${toPdfAscii(truncateCell(col.label, col.maxChars))}) Tj ET`,
      );
    }

    if (pageRows.length === 0) {
      ops.push('BT /F1 9 Tf 0.40 0.44 0.50 rg');
      ops.push(`1 0 0 1 ${marginX} ${headerY - 26} Tm (No records matched the selected filters.) Tj ET`);
    } else {
      pageRows.forEach((row, idx) => {
        const y = headerY - 19 - idx * 17;
        if (idx % 2 === 1) {
          ops.push('0.98 0.985 0.992 rg');
          ops.push(`${marginX} ${y - 4} ${usableWidth} 15 re f`);
        }
        for (const col of colPositions) {
          const text = truncateCell(formatReportValue(row[col.key]), col.maxChars);
          ops.push('BT /F1 7.2 Tf 0.12 0.14 0.17 rg');
          ops.push(`1 0 0 1 ${col.x.toFixed(1)} ${y} Tm (${toPdfAscii(text)}) Tj ET`);
        }
      });
    }

    // Footer
    ops.push('BT /F1 8 Tf 0.45 0.48 0.54 rg');
    ops.push(
      `1 0 0 1 ${marginX} 24 Tm (College Management System  |  Page ${pageIdx + 1} of ${chunks.length}) Tj ET`,
    );
    return ops.join('\n');
  });

  // Assemble PDF objects:
  // 1: Catalog, 2: Pages, 3: Font Helvetica (/F1), 4: Font Helvetica-Bold (/F2),
  // 5..: [PageObj, ContentObj] pairs
  const objects: string[] = [];
  objects.push('1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n');

  const pageRefs: string[] = [];
  const pageObjects: string[] = [];
  let nextId = 5;

  for (const stream of contentStreams) {
    const pageId = nextId++;
    const contentId = nextId++;
    pageRefs.push(`${pageId} 0 R`);
    pageObjects.push(
      `${pageId} 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pageWidth} ${pageHeight}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${contentId} 0 R >>\nendobj\n`,
    );
    const streamBytes = Buffer.byteLength(stream, 'utf8');
    pageObjects.push(
      `${contentId} 0 obj\n<< /Length ${streamBytes} >>\nstream\n${stream}\nendstream\nendobj\n`,
    );
  }

  objects.push(`2 0 obj\n<< /Type /Pages /Kids [${pageRefs.join(' ')}] /Count ${pageRefs.length} >>\nendobj\n`);
  objects.push('3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n');
  objects.push('4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>\nendobj\n');
  objects.push(...pageObjects);

  let pdf = '%PDF-1.4\n';
  const offsets: number[] = [0];
  for (const obj of objects) {
    offsets.push(Buffer.byteLength(pdf, 'utf8'));
    pdf += obj;
  }

  const xrefOffset = Buffer.byteLength(pdf, 'utf8');
  pdf += `xref\n0 ${objects.length + 1}\n`;
  pdf += '0000000000 65535 f \n';
  for (let i = 1; i < offsets.length; i += 1) {
    pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;

  return Buffer.from(pdf, 'utf8');
}
