import { existsSync } from "node:fs";
import PDFDocument from "pdfkit";
import ExcelJS from "exceljs";

import {
  calculateBalances,
  calculateMonthlySummary,
  calculateMonthlyVat
} from "./finance.calculations.js";
import { FinanceTransactionView, listFinanceRecords, listTransactionViews } from "./finance.repository.js";

export interface MonthlyReport {
  month: string;
  summary: ReturnType<typeof calculateMonthlySummary>;
  vat: ReturnType<typeof calculateMonthlyVat>;
  balances: ReturnType<typeof calculateBalances>;
  transactions: FinanceTransactionView[];
  generatedAt: string;
}

export async function buildMonthlyReportJson(month: string): Promise<MonthlyReport> {
  const records = await listFinanceRecords();
  const transactions = (await listTransactionViews()).filter((item) => item.transactionDate.startsWith(month));

  return {
    month,
    summary: calculateMonthlySummary(records, month),
    vat: calculateMonthlyVat(records, month),
    balances: calculateBalances(records),
    transactions,
    generatedAt: new Date().toISOString()
  };
}

const UNICODE_FONT_CANDIDATES = [
  process.env.FINANCE_PDF_FONT,
  "C:\\Windows\\Fonts\\arial.ttf",
  "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",
  "/usr/share/fonts/TTF/DejaVuSans.ttf",
  "/Library/Fonts/Arial Unicode.ttf"
].filter((value): value is string => Boolean(value));

function findUnicodeFont(): string | null {
  return UNICODE_FONT_CANDIDATES.find((candidate) => existsSync(candidate)) ?? null;
}

// Built-in PDF fonts cannot render Turkish letters (ğ, ş, ı, İ), so they are transliterated as a fallback.
function toAscii(value: string): string {
  return value.replace(/[ğĞşŞıİçÇöÖüÜ]/g, (char) => ({ ğ: "g", Ğ: "G", ş: "s", Ş: "S", ı: "i", İ: "I", ç: "c", Ç: "C", ö: "o", Ö: "O", ü: "u", Ü: "U" })[char] ?? char);
}

function formatMoney(value: number): string {
  return new Intl.NumberFormat("tr-TR", { style: "currency", currency: "EUR" }).format(value);
}

export async function buildMonthlyReportPdf(report: MonthlyReport): Promise<Buffer> {
  const fontPath = findUnicodeFont();
  const text = (value: string) => (fontPath ? value : toAscii(value));

  const doc = new PDFDocument({ size: "A4", margin: 40 });
  if (fontPath) {
    doc.registerFont("Body", fontPath);
  }
  const font = (bold = false) => (fontPath ? "Body" : bold ? "Helvetica-Bold" : "Helvetica");
  const chunks: Buffer[] = [];
  doc.on("data", (chunk: Buffer) => chunks.push(chunk));

  const done = new Promise<Buffer>((resolve, reject) => {
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);
  });

  doc.font(font(true)).fontSize(16).text(text(`Aylik Gelir / Gider Ozeti - ${report.month}`));
  doc.moveDown();

  doc.font(font(true)).fontSize(12).text(text("Ozet"));
  doc.font(font()).fontSize(10);
  doc.text(text(`Gelir (KDV haric): ${formatMoney(report.summary.income)}`));
  doc.text(text(`Gider (KDV haric): ${formatMoney(report.summary.expense)}`));
  doc.text(text(`Net: ${formatMoney(report.summary.net)}`));
  doc.moveDown();

  doc.font(font(true)).fontSize(12).text(text("KDV Beyannamesi Hazirlik"));
  doc.font(font()).fontSize(10);
  doc.text(text(`Tahsil edilen KDV: ${formatMoney(report.vat.collectedVat)}`));
  doc.text(text(`Odenen KDV: ${formatMoney(report.vat.paidVat)}`));
  doc.text(text(`Devlete odenecek net KDV: ${formatMoney(report.vat.netVatPayable)}`));
  doc.text(text(`Devreden KDV: ${formatMoney(report.vat.carryForwardVat)}`));
  doc.moveDown();

  doc.font(font(true)).fontSize(12).text(text("Guncel Bakiyeler"));
  doc.font(font()).fontSize(10);
  doc.text(text(`Nakit kasasi: ${formatMoney(report.balances.cash)}`));
  doc.text(text(`Banka hesabi: ${formatMoney(report.balances.bank)}`));
  doc.text(text(`Usta borcu: ${formatMoney(report.balances.workerDebt)}`));
  doc.moveDown();

  doc.font(font(true)).fontSize(12).text(text("Islemler"));
  doc.font(font()).fontSize(8);
  for (const item of report.transactions) {
    const line = [
      item.transactionDate,
      item.direction === "INCOME" ? "Gelir" : "Gider",
      `#${item.requestId}`,
      item.paymentMethod,
      item.paidBy,
      `KDV %${item.vatRate}`,
      formatMoney(item.grossAmount),
      item.archivedAt ? "(Arsiv)" : "",
      item.description ?? ""
    ].join("  |  ");
    doc.text(text(line), { lineGap: 2 });
  }

  doc.end();
  return done;
}

export async function buildMonthlyReportXlsx(report: MonthlyReport): Promise<Buffer> {
  const workbook = new ExcelJS.Workbook();
  workbook.created = new Date(report.generatedAt);

  const summarySheet = workbook.addWorksheet("Gelir-Gider Ozeti");
  summarySheet.columns = [
    { header: "Kalem", key: "label", width: 28 },
    { header: "Tutar (€)", key: "value", width: 16 }
  ];
  summarySheet.addRows([
    { label: "Ay", value: report.month },
    { label: "Gelir (KDV haric)", value: report.summary.income },
    { label: "Gider (KDV haric)", value: report.summary.expense },
    { label: "Net", value: report.summary.net }
  ]);

  const vatSheet = workbook.addWorksheet("KDV Beyannamesi");
  vatSheet.columns = [
    { header: "Kalem", key: "label", width: 32 },
    { header: "Tutar (€)", key: "value", width: 16 }
  ];
  vatSheet.addRows([
    { label: "Tahsil edilen KDV", value: report.vat.collectedVat },
    { label: "Odenen KDV", value: report.vat.paidVat },
    { label: "Devlete odenecek net KDV", value: report.vat.netVatPayable },
    { label: "Devreden KDV", value: report.vat.carryForwardVat }
  ]);

  const transactionSheet = workbook.addWorksheet("Islemler");
  transactionSheet.columns = [
    { header: "Tarih", key: "date", width: 12 },
    { header: "Yon", key: "direction", width: 10 },
    { header: "Proje", key: "requestId", width: 10 },
    { header: "Odeme Yontemi", key: "paymentMethod", width: 16 },
    { header: "Odeyen", key: "paidBy", width: 12 },
    { header: "KDV %", key: "vatRate", width: 8 },
    { header: "KDV Tutari", key: "vatAmount", width: 14 },
    { header: "Brut Tutar", key: "grossAmount", width: 14 },
    { header: "Arsiv", key: "archived", width: 10 },
    { header: "Aciklama", key: "description", width: 40 }
  ];
  for (const item of report.transactions) {
    transactionSheet.addRow({
      date: item.transactionDate,
      direction: item.direction,
      requestId: item.requestId,
      paymentMethod: item.paymentMethod,
      paidBy: item.paidBy,
      vatRate: item.vatRate,
      vatAmount: item.vatAmount,
      grossAmount: item.grossAmount,
      archived: item.archivedAt ? "Evet" : "Hayir",
      description: item.description ?? ""
    });
  }
  transactionSheet.getRow(1).font = { bold: true };

  return Buffer.from(await workbook.xlsx.writeBuffer());
}
