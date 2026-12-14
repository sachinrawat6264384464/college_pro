import ExcelJS from 'exceljs';
import {
  buildCsvBuffer,
  buildPdfBuffer,
  buildXlsxBuffer,
  sanitizeCsvCell,
} from './report-export.util';

describe('report-export.util', () => {
  const columns = [
    { key: 'code', label: 'Code', width: 14 },
    { key: 'name', label: 'Name', width: 24 },
    { key: 'total', label: 'Total', width: 10 },
  ] as const;

  it('neutralizes CSV/Excel formula injection payloads and escapes quotes cleanly', () => {
    expect(sanitizeCsvCell('=CMD("calc")')).toBe(`"'=CMD(""calc"")"`);
    expect(sanitizeCsvCell('+1+2')).toBe("'+1+2");
    expect(sanitizeCsvCell('-SUM(A1:A2)')).toBe("'-SUM(A1:A2)");
    expect(sanitizeCsvCell('@evil')).toBe("'@evil");

    const csv = buildCsvBuffer(columns, [
      { code: 'CSE', name: '=HYPERLINK("http://evil")', total: 42 },
      { code: 'ECE', name: 'Electronics, Dept', total: 17 },
    ]).toString('utf8');

    expect(csv.startsWith('\uFEFFCode,Name,Total')).toBe(true);
    expect(csv).toContain(`"'=HYPERLINK(""http://evil"")"`);
    expect(csv).toContain('"Electronics, Dept"');
  });

  it('builds a readable binary XLSX workbook via ExcelJS', async () => {
    const buffer = await buildXlsxBuffer(
      'Department Summary',
      'Generated 2026-12-14',
      columns,
      [{ code: 'CSE', name: '=evil()', total: 12 }],
    );

    expect(buffer.subarray(0, 2).toString('utf8')).toBe('PK');

    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buffer as unknown as ArrayBuffer);
    const sheet = wb.worksheets[0];
    expect(sheet).toBeDefined();
    expect(sheet!.getCell(1, 1).value).toBe('Department Summary');
    expect(sheet!.getCell(4, 1).value).toBe('Code');
    expect(sheet!.getCell(5, 2).value).toBe("'=evil()");
    expect(sheet!.getCell(5, 3).value).toBe('12');
  });

  it('builds a valid multi-page PDF-1.4 document with sanitized text', () => {
    const rows = Array.from({ length: 30 }, (_, idx) => ({
      code: `C${idx + 1}`,
      name: `Student (${idx + 1})`,
      total: idx + 1,
    }));

    const pdfBuffer = buildPdfBuffer('Test PDF Report', 'Institution Scope', columns, rows);
    const raw = pdfBuffer.toString('utf8');

    expect(pdfBuffer.subarray(0, 8).toString('utf8')).toBe('%PDF-1.4');
    expect(raw).toContain('/Type /Catalog');
    expect(raw).toContain('/Count 2');
    expect(raw).toContain('Page 1 of 2');
    expect(raw).toContain('Page 2 of 2');
    expect(raw).toContain('Student \\(1\\)');
    expect(raw).toContain('%%EOF');
  });
});
