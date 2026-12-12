import { BadRequestException } from '@nestjs/common';
import ExcelJS from 'exceljs';
import { Readable } from 'node:stream';

export interface ParsedBulkStudentRow {
  rowNumber: number;
  enrollmentNumber: string;
  fullName: string;
  email: string;
  admissionYear: string;
  branchCode: string;
  academicYearLabel: string;
  sectionName: string;
  semesterNumber: string;
  phone: string;
  rollNumber: string;
  guardianName: string;
  guardianPhone: string;
}

const MAX_BULK_ROWS = 5000;

const HEADER_ALIASES: Record<string, keyof Omit<ParsedBulkStudentRow, 'rowNumber'>> = {
  enrollmentnumber: 'enrollmentNumber',
  enrollmentno: 'enrollmentNumber',
  full_name: 'fullName',
  fullname: 'fullName',
  name: 'fullName',
  email: 'email',
  admissionyear: 'admissionYear',
  branchcode: 'branchCode',
  branch: 'branchCode',
  academicyear: 'academicYearLabel',
  academicyearlabel: 'academicYearLabel',
  section: 'sectionName',
  sectionname: 'sectionName',
  semesternumber: 'semesterNumber',
  semester: 'semesterNumber',
  phone: 'phone',
  rollnumber: 'rollNumber',
  rollno: 'rollNumber',
  guardianname: 'guardianName',
  guardianphone: 'guardianPhone',
};

function normalizeHeader(raw: string): string {
  return raw.trim().toLowerCase().replace(/[\s_-]+/g, '');
}

function cellToString(value: ExcelJS.CellValue): string {
  if (value === null || value === undefined) {
    return '';
  }
  if (typeof value === 'object') {
    if ('text' in value && typeof value.text === 'string') {
      return value.text.trim();
    }
    if ('result' in value && value.result !== undefined && value.result !== null) {
      return String(value.result).trim();
    }
    if (value instanceof Date) {
      return value.toISOString();
    }
  }
  return String(value).trim();
}

export async function parseBulkStudentFile(
  buffer: Buffer,
  filename: string,
): Promise<ParsedBulkStudentRow[]> {
  const lowerName = filename.toLowerCase();
  const workbook = new ExcelJS.Workbook();

  let worksheet: ExcelJS.Worksheet | undefined;
  if (lowerName.endsWith('.csv')) {
    worksheet = await workbook.csv.read(Readable.from(buffer));
  } else if (lowerName.endsWith('.xlsx')) {
    await workbook.xlsx.load(buffer as unknown as ArrayBuffer);
    worksheet = workbook.worksheets[0];
  } else {
    throw new BadRequestException('Only .csv and .xlsx files are supported for bulk student import');
  }

  if (!worksheet || worksheet.rowCount < 2) {
    throw new BadRequestException('Import file must contain a header row and at least one student row');
  }

  const headerRow = worksheet.getRow(1);
  const columnMap = new Map<number, keyof Omit<ParsedBulkStudentRow, 'rowNumber'>>();

  headerRow.eachCell((cell, colNumber) => {
    const normalized = normalizeHeader(cellToString(cell.value));
    const alias = HEADER_ALIASES[normalized];
    if (alias) {
      columnMap.set(colNumber, alias);
    }
  });

  const requiredColumns: Array<keyof Omit<ParsedBulkStudentRow, 'rowNumber'>> = [
    'enrollmentNumber',
    'fullName',
    'email',
    'admissionYear',
    'branchCode',
    'academicYearLabel',
    'sectionName',
    'semesterNumber',
  ];
  const presentCols = new Set(columnMap.values());
  const missingCols = requiredColumns.filter((col) => !presentCols.has(col));
  if (missingCols.length > 0) {
    throw new BadRequestException(`Missing required header columns: ${missingCols.join(', ')}`);
  }

  const rows: ParsedBulkStudentRow[] = [];
  for (let rowIdx = 2; rowIdx <= worksheet.rowCount; rowIdx += 1) {
    const row = worksheet.getRow(rowIdx);
    const record: ParsedBulkStudentRow = {
      rowNumber: rowIdx,
      enrollmentNumber: '',
      fullName: '',
      email: '',
      admissionYear: '',
      branchCode: '',
      academicYearLabel: '',
      sectionName: '',
      semesterNumber: '',
      phone: '',
      rollNumber: '',
      guardianName: '',
      guardianPhone: '',
    };

    let hasAnyValue = false;
    for (const [colIdx, fieldName] of columnMap.entries()) {
      const cellVal = cellToString(row.getCell(colIdx).value);
      if (cellVal.length > 0) {
        hasAnyValue = true;
      }
      record[fieldName] = cellVal;
    }

    if (!hasAnyValue) {
      continue;
    }

    if (rows.length >= MAX_BULK_ROWS) {
      throw new BadRequestException(`Bulk import exceeds maximum of ${MAX_BULK_ROWS} rows per file`);
    }

    rows.push(record);
  }

  if (rows.length === 0) {
    throw new BadRequestException('No student rows found in import file');
  }

  return rows;
}
