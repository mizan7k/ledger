import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import type {
  LeaseAgreementProjection,
  MonthlyReportProjection,
  OwnerStatementProjection,
  TenantReceiptProjection,
} from '../types';
import { formatPdfBDT, formatShortDate } from './format';

const INK: [number, number, number] = [15, 23, 42];
const MUTED: [number, number, number] = [51, 65, 85];
const WHITE: [number, number, number] = [255, 255, 255];
const BORDER: [number, number, number] = [71, 85, 105];

/**
 * Ink-saver black-and-white header: bold dark text and crisp horizontal rules
 * with zero heavy solid toner fills.
 */
function drawHeader(doc: jsPDF, title: string, subtitle: string, metaRight: string[]) {
  doc.setDrawColor(...INK);
  doc.setLineWidth(1.0);
  doc.line(14, 14, 196, 14);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(18);
  doc.setTextColor(...INK);
  doc.text(title, 14, 24.5);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10.5);
  doc.setTextColor(...MUTED);
  doc.text(subtitle, 14, 31);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(...INK);
  let y = 21;
  metaRight.forEach((line) => {
    doc.text(line, 196, y, { align: 'right' });
    y += 5;
  });

  doc.setDrawColor(...INK);
  doc.setLineWidth(0.5);
  doc.line(14, Math.max(y + 1, 36), 196, Math.max(y + 1, 36));
}

const INK_SAVER_HEAD = {
  fillColor: WHITE,
  textColor: INK,
  fontStyle: 'bold' as const,
  lineColor: INK,
  lineWidth: { top: 0.4, bottom: 0.7, left: 0.2, right: 0.2 },
};

const INK_SAVER_FOOT = {
  fillColor: WHITE,
  textColor: INK,
  fontStyle: 'bold' as const,
  lineColor: INK,
  lineWidth: { top: 0.6, bottom: 0.4, left: 0.2, right: 0.2 },
};

/**
 * Generates an official Tenant Rent Receipt PDF (ink-saver B&W).
 * Uses strictly TenantReceiptProjection — contains zero markup or owner payout data.
 */
export function generateTenantReceiptPDF(data: TenantReceiptProjection): void {
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });

  drawHeader(
    doc,
    'OFFICIAL RENT RECEIPT',
    `${data.propertyName}${data.propertyAddress ? ' — ' + data.propertyAddress : ''}${
      data.withoutMarkup ? ' (Without Markup)' : ''
    }`,
    [
      `Receipt No: ${data.receiptNumber}`,
      `Date Issued: ${formatShortDate(data.paymentDate)}`,
      `Billing Period: ${data.billingMonthLabel}`,
    ]
  );

  doc.setDrawColor(...INK);
  doc.setLineWidth(0.4);
  doc.rect(14, 42, 182, 28, 'S');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(...MUTED);
  doc.text('RECEIVED FROM', 19, 49.5);
  doc.text('UNIT / SHOP DETAILS', 110, 49.5);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.setTextColor(...INK);
  doc.text(data.tenantName || 'Valued Tenant', 19, 57);
  doc.text(`${data.unitLabel} — ${data.section}`, 110, 57);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.setTextColor(...MUTED);
  if (data.businessName) {
    doc.text(data.businessName, 19, 64);
  }
  doc.text(
    `Method: ${data.paymentMethod.toUpperCase()}  |  Due Date: ${data.dueDay}th`,
    110,
    64
  );

  const receiptBody = data.lineItems.map((item) => [item.description, formatPdfBDT(item.amount)]);
  if (data.waivedAmount && data.waivedAmount > 0) {
    receiptBody.push([
      `Waived (Special Consideration)${data.waiveReason ? ' — ' + data.waiveReason : ''}`,
      `- ${formatPdfBDT(data.waivedAmount)}`,
    ]);
  }

  autoTable(doc, {
    startY: 78,
    head: [['Description', 'Amount']],
    body: receiptBody,
    foot: [['TOTAL RECEIVED', formatPdfBDT(data.totalPaid)]],
    theme: 'grid',
    styles: {
      fontSize: 11,
      cellPadding: 4.5,
      textColor: INK,
      lineColor: BORDER,
      lineWidth: 0.25,
    },
    headStyles: { ...INK_SAVER_HEAD, fontSize: 11 },
    footStyles: { ...INK_SAVER_FOOT, fontSize: 12 },
    columnStyles: {
      0: { cellWidth: 130 },
      1: { cellWidth: 52, halign: 'right', fontStyle: 'bold' },
    },
  });

  let finalY = (doc as jsPDF & { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY || 125;

  if (
    data.balanceSummary &&
    (data.balanceSummary.remainingDue > 0 || data.balanceSummary.priorPaid > 0)
  ) {
    const bs = data.balanceSummary;
    const summaryRows: Array<[string, string]> = [
      ['Monthly Total', formatPdfBDT(bs.monthlyExpected)],
    ];
    if (bs.priorPaid > 0) {
      summaryRows.push(['Previously Paid', formatPdfBDT(bs.priorPaid)]);
    }
    summaryRows.push(['Paid This Receipt', formatPdfBDT(bs.paidNow)]);
    if (bs.waivedTotal > 0) {
      summaryRows.push(['Waived (Special Consideration)', `- ${formatPdfBDT(bs.waivedTotal)}`]);
    }

    autoTable(doc, {
      startY: finalY + 8,
      head: [['Balance Summary', 'Amount']],
      body: summaryRows,
      foot: [
        [
          bs.remainingDue > 0 ? 'REMAINING DUE BALANCE' : 'REMAINING DUE (SETTLED IN FULL)',
          formatPdfBDT(bs.remainingDue),
        ],
      ],
      theme: 'grid',
      styles: {
        fontSize: 10,
        cellPadding: 3.5,
        textColor: INK,
        lineColor: BORDER,
        lineWidth: 0.25,
      },
      headStyles: { ...INK_SAVER_HEAD, fontSize: 10 },
      footStyles: { ...INK_SAVER_FOOT, fontSize: 11 },
      columnStyles: {
        0: { cellWidth: 130 },
        1: { cellWidth: 52, halign: 'right', fontStyle: 'bold' },
      },
    });
    finalY = (doc as jsPDF & { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY || finalY + 35;
  }

  if (data.tenantNote) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.setTextColor(...INK);
    doc.text(`Note: ${data.tenantNote}`, 14, finalY + 12, { maxWidth: 182 });
  }

  const sigY = Math.max(finalY + 36, 185);
  doc.setDrawColor(...INK);
  doc.setLineWidth(0.4);
  doc.line(14, sigY, 78, sigY);
  doc.line(132, sigY, 196, sigY);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(...INK);
  doc.text('Tenant Signature', 14, sigY + 6);
  doc.text(`Authorized Signature (${data.issuerName || 'Management'})`, 196, sigY + 6, {
    align: 'right',
  });
  if (data.issuerPhone) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9.5);
    doc.text(`Contact: ${data.issuerPhone}`, 196, sigY + 11.5, { align: 'right' });
  }

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(...MUTED);
  doc.text('This is an official computer-generated rent receipt.', 105, 285, { align: 'center' });

  doc.save(`Rent-Receipt-${data.receiptNumber}.pdf`);
}

/**
 * Generates an official Owner Payout Statement PDF (ink-saver B&W, larger text).
 * Uses strictly OwnerStatementProjection — contains zero manager markup or tenant gross amounts.
 */
export function generateOwnerStatementPDF(data: OwnerStatementProjection): void {
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });

  drawHeader(
    doc,
    'OWNER PAYOUT STATEMENT',
    `${data.propertyName}${data.propertyAddress ? ' — ' + data.propertyAddress : ''}`,
    [
      `Statement No: ${data.statementNumber}`,
      `Period: ${data.periodLabel}`,
      ...(data.deductionScopeLabel ? [`Scope: ${data.deductionScopeLabel}`] : []),
      `Generated: ${formatShortDate(data.generatedDate)}`,
    ]
  );

  doc.setDrawColor(...INK);
  doc.setLineWidth(0.4);
  doc.rect(14, 46, 182, 26, 'S');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(...MUTED);
  doc.text('STATEMENT PREPARED FOR', 19, 53);
  doc.text('NET PAYOUT SUMMARY', 122, 53);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.setTextColor(...INK);
  doc.text(data.ownerName || 'Property Owner', 19, 60.5);
  doc.text(formatPdfBDT(data.netOwnerPayable), 122, 60.5);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(...MUTED);
  doc.text(
    `Prepared by: ${data.managerName}${data.managerPhone ? ' (' + data.managerPhone + ')' : ''}`,
    19,
    67
  );
  const showMarkup = Boolean(data.includeMarkup);

  doc.text(
    showMarkup
      ? `Collected: ${formatPdfBDT(data.totalTenantCollected || 0)}  |  Markup: ${formatPdfBDT(data.totalMarkup || 0)}`
      : `Rent: ${formatPdfBDT(data.grossOwnerRent)}  -  Expenses: ${formatPdfBDT(data.totalExpenses)}`,
    122,
    67
  );

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.setTextColor(...INK);
  doc.text(
    showMarkup ? 'Rent Collection Details (With Markup)' : 'Rent Disbursement Details',
    14,
    82
  );

  autoTable(doc, {
    startY: 86,
    head: showMarkup
      ? [['Unit / Shop', 'Tenant', 'Date', 'Tenant Paid', 'Owner Rent', 'Markup']]
      : [['Unit / Shop', 'Tenant', 'Month', 'Date', 'Status', 'Amount']],
    body:
      data.rows.length > 0
        ? data.rows.map((r) =>
            showMarkup
              ? [
                  r.unitLabel,
                  r.tenantName,
                  formatShortDate(r.paymentDate),
                  formatPdfBDT(r.tenantAmount ?? r.ownerAmount),
                  formatPdfBDT(r.ownerAmount),
                  formatPdfBDT(r.markupAmount ?? 0),
                ]
              : [
                  r.unitLabel,
                  r.tenantName,
                  r.billingMonth,
                  formatShortDate(r.paymentDate),
                  r.status.toUpperCase(),
                  formatPdfBDT(r.ownerAmount),
                ]
          )
        : [
            showMarkup
              ? ['No disbursements recorded for this period.', '', '', formatPdfBDT(0), formatPdfBDT(0), formatPdfBDT(0)]
              : ['No disbursements recorded for this period.', '', '', '', '', formatPdfBDT(0)],
          ],
    foot: showMarkup
      ? [
          [
            '',
            '',
            'Totals',
            formatPdfBDT(data.totalTenantCollected || 0),
            formatPdfBDT(data.grossOwnerRent),
            formatPdfBDT(data.totalMarkup || 0),
          ],
        ]
      : [['', '', '', '', 'Total Rent', formatPdfBDT(data.grossOwnerRent)]],
    theme: 'grid',
    styles: {
      fontSize: 10,
      cellPadding: 3.4,
      textColor: INK,
      lineColor: BORDER,
      lineWidth: 0.25,
    },
    headStyles: { ...INK_SAVER_HEAD, fontSize: 10 },
    footStyles: { ...INK_SAVER_FOOT, fontSize: 10.5 },
    columnStyles: showMarkup
      ? {
          0: { fontStyle: 'bold' },
          3: { halign: 'right', fontStyle: 'bold' },
          4: { halign: 'right', fontStyle: 'bold' },
          5: { halign: 'right', fontStyle: 'bold' },
        }
      : {
          0: { fontStyle: 'bold' },
          5: { halign: 'right', fontStyle: 'bold' },
        },
  });

  let nextY =
    ((doc as jsPDF & { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY || 125) + 12;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.setTextColor(...INK);
  doc.text('Deducted Property Expenses', 14, nextY);

  autoTable(doc, {
    startY: nextY + 4,
    head: [['Date', 'Category', 'Description', 'Amount']],
    body:
      data.expenses.length > 0
        ? data.expenses.map((e) => [
            formatShortDate(e.date),
            e.category,
            e.title,
            formatPdfBDT(e.amount),
          ])
        : [['—', '—', 'No expenses deducted on this statement', formatPdfBDT(0)]],
    foot: [['', '', 'Total Deducted', formatPdfBDT(data.totalExpenses)]],
    theme: 'grid',
    styles: {
      fontSize: 10,
      cellPadding: 3.4,
      textColor: INK,
      lineColor: BORDER,
      lineWidth: 0.25,
    },
    headStyles: { ...INK_SAVER_HEAD, fontSize: 10 },
    footStyles: { ...INK_SAVER_FOOT, fontSize: 10.5 },
    columnStyles: { 3: { halign: 'right', fontStyle: 'bold' } },
  });

  nextY =
    ((doc as jsPDF & { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY || 180) + 12;

  doc.setDrawColor(...INK);
  doc.setLineWidth(0.8);
  doc.rect(108, nextY, 88, 15, 'S');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11.5);
  doc.setTextColor(...INK);
  doc.text('NET OWNER PAYOUT:', 112, nextY + 9.5);
  doc.text(formatPdfBDT(data.netOwnerPayable), 192, nextY + 9.5, { align: 'right' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(...MUTED);
  doc.text(
    showMarkup
      ? 'Internal statement (includes markup).'
      : 'Confidential owner payout statement.',
    14,
    nextY + 9.5
  );

  // Pending & Due Payments section (owner-agreed rates across current and past months)
  if (data.dueItems && data.dueItems.length > 0) {
    let duesY = nextY + 26;
    if (duesY > 245) {
      doc.addPage();
      duesY = 20;
    }

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(12);
    doc.setTextColor(...INK);
    doc.text('Pending & Due Payments (Owner Share)', 14, duesY);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.8);
    doc.setTextColor(...MUTED);
    doc.text(
      'Uncollected rent at owner-agreed rates from Dec 2026 through this statement month. Excluded from Net Payable above.',
      14,
      duesY + 5
    );

    autoTable(doc, {
      startY: duesY + 8,
      head: [['Month', 'Unit / Shop', 'Tenant', 'Status', 'Owner Rent', 'Paid', 'Owner Due']],
      body: data.dueItems.map((d) => [
        d.billingMonth,
        d.unitLabel,
        d.tenantName,
        d.kind === 'partial'
          ? 'PARTIAL'
          : d.dueState === 'past_due'
            ? 'OVERDUE'
            : 'DUE',
        formatPdfBDT(d.ownerExpected),
        formatPdfBDT(d.ownerPaid),
        formatPdfBDT(d.ownerDue),
      ]),
      foot: [
        [
          '',
          '',
          '',
          '',
          '',
          'Total Owner Due',
          formatPdfBDT(data.totalOwnerDue ?? data.dueItems.reduce((s, d) => s + d.ownerDue, 0)),
        ],
      ],
      theme: 'grid',
      styles: {
        fontSize: 9.2,
        cellPadding: 3,
        textColor: INK,
        lineColor: BORDER,
        lineWidth: 0.25,
      },
      headStyles: { ...INK_SAVER_HEAD, fontSize: 9.2 },
      footStyles: { ...INK_SAVER_FOOT, fontSize: 10 },
      columnStyles: {
        1: { fontStyle: 'bold' },
        4: { halign: 'right' },
        5: { halign: 'right' },
        6: { halign: 'right', fontStyle: 'bold' },
      },
    });
  }

  doc.save(`Owner-Statement-${data.statementNumber}.pdf`);
}

/**
 * Generates an official Lease / Deed Agreement Summary PDF (ink-saver B&W).
 */
export function generateLeaseAgreementPDF(data: LeaseAgreementProjection): void {
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });

  drawHeader(
    doc,
    'TENANCY LEASE & DEED AGREEMENT',
    `${data.propertyName}${data.propertyAddress ? ' — ' + data.propertyAddress : ''}`,
    [
      `Agreement Ref: ${data.agreementNumber}`,
      `Date: ${formatShortDate(data.generatedDate)}`,
      `Type: ${data.unitType === 'commercial' ? 'Commercial Shop' : 'Residential Unit'}`,
    ]
  );

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.setTextColor(...INK);
  doc.text('1. Parties & Premises', 14, 48);

  autoTable(doc, {
    startY: 52,
    body: [
      ['Landlord / Owner', data.ownerName || 'Property Owner'],
      ['Tenant Name', data.tenantName || '—'],
      [
        'Business / Purpose',
        data.businessName || (data.unitType === 'residential' ? 'Residential Tenancy' : 'Commercial Use'),
      ],
      ['Tenant Contact', data.tenantPhone || '—'],
      ['Property & Section', `${data.propertyName} — ${data.section}`],
      ['Allocated Unit / Shop', data.unitLabel],
    ],
    theme: 'grid',
    styles: {
      fontSize: 10.5,
      cellPadding: 3.6,
      textColor: INK,
      lineColor: BORDER,
      lineWidth: 0.25,
    },
    columnStyles: {
      0: { cellWidth: 62, fontStyle: 'bold', fillColor: WHITE },
      1: { cellWidth: 120 },
    },
  });

  let y =
    ((doc as jsPDF & { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY || 100) + 10;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.setTextColor(...INK);
  doc.text('2. Financial & Deed Terms', 14, y);

  const termsRows: Array<[string, string]> = [
    ['Current Monthly Base Rent', formatPdfBDT(data.currentMonthlyRent)],
    ['Fixed Monthly Utility Collection', formatPdfBDT(data.utilityFee)],
    ['Total Monthly Payable', formatPdfBDT(data.currentMonthlyRent + data.utilityFee)],
    ['Monthly Payment Due Date', `${data.dueDay}th of every calendar month`],
    ['Leave Notice Policy', `${data.noticePeriodMonths} month(s) prior written notice`],
    [
      'Current Deed Start Date',
      data.deedStartDate ? formatShortDate(data.deedStartDate) : 'As executed',
    ],
    [
      'Current Deed Expiry Date',
      data.deedExpiryDate ? formatShortDate(data.deedExpiryDate) : 'Open / Monthly',
    ],
  ];

  if (data.proposedNewRent > 0) {
    termsRows.push(['Proposed Renewal Monthly Rent', formatPdfBDT(data.proposedNewRent)]);
  }
  if (data.advanceRequired > 0) {
    termsRows.push(['Required Advance Security Deposit', formatPdfBDT(data.advanceRequired)]);
    termsRows.push(['Advance Paid to Date', formatPdfBDT(data.advancePaid)]);
    termsRows.push(['Remaining Advance Balance Due', formatPdfBDT(data.advanceDue)]);
  }

  autoTable(doc, {
    startY: y + 4,
    body: termsRows,
    theme: 'grid',
    styles: {
      fontSize: 10.5,
      cellPadding: 3.6,
      textColor: INK,
      lineColor: BORDER,
      lineWidth: 0.25,
    },
    columnStyles: {
      0: { cellWidth: 82, fontStyle: 'bold', fillColor: WHITE },
      1: { cellWidth: 100 },
    },
  });

  y = ((doc as jsPDF & { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY || 170) + 10;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.setTextColor(...INK);
  doc.text('3. Special Schedule & Standard Covenants', 14, y);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10.5);
  doc.setTextColor(...INK);
  const clauses = [
    `• Rent is payable in full by the ${data.dueDay}th of each month without deduction.`,
    `• Either party terminating this tenancy must serve ${data.noticePeriodMonths} month(s) advance written notice.`,
    '• Tenant shall maintain the premises in good order and settle applicable prepaid utility charges promptly.',
    '• Subletting without prior written consent of the landlord is strictly prohibited.',
  ];
  if (data.scheduleNote) {
    clauses.push(`• Special Schedule Note: ${data.scheduleNote}`);
  }

  let cy = y + 7;
  clauses.forEach((clause) => {
    const wrapped = doc.splitTextToSize(clause, 180) as string[];
    doc.text(wrapped, 14, cy);
    cy += wrapped.length * 5.6 + 2;
  });

  const sigY = Math.max(cy + 20, 236);
  doc.setDrawColor(...INK);
  doc.setLineWidth(0.4);
  doc.line(14, sigY, 72, sigY);
  doc.line(138, sigY, 196, sigY);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(...INK);
  doc.text('Landlord / Authorized Representative', 14, sigY + 5.5);
  doc.text('Tenant Signature', 196, sigY + 5.5, { align: 'right' });

  doc.line(14, sigY + 24, 72, sigY + 24);
  doc.line(138, sigY + 24, 196, sigY + 24);
  doc.text('Witness 1', 14, sigY + 29.5);
  doc.text('Witness 2', 196, sigY + 29.5, { align: 'right' });

  doc.save(`Lease-Agreement-${data.agreementNumber}.pdf`);
}

/**
 * Generates an official Monthly Building Financial Report PDF (ink-saver B&W).
 */
export function generateMonthlyReportPDF(data: MonthlyReportProjection): void {
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });

  drawHeader(doc, data.reportTitle, `${data.portfolioName} — ${data.propertyScopeLabel}`, [
    `Period: ${data.periodLabel}`,
    `Generated: ${formatShortDate(data.generatedDate)}`,
    `Occupancy: ${data.occupancyRate.toFixed(1)}% (${data.occupiedUnits}/${data.totalUnits})`,
  ]);

  autoTable(doc, {
    startY: 46,
    head: [['Metric', 'Value', 'Metric', 'Value']],
    body: [
      [
        'Expected Base Rent',
        formatPdfBDT(data.totalExpectedRent),
        'Collected This Period',
        formatPdfBDT(data.totalCollected),
      ],
      [
        'Tenant Utility Collection',
        formatPdfBDT(data.totalExpectedUtility),
        'Collection Rate',
        `${data.collectionRate.toFixed(1)}%`,
      ],
      [
        'Gross Expected',
        formatPdfBDT(data.totalExpectedGross),
        'Total Expenses',
        formatPdfBDT(data.totalExpenses),
      ],
      [
        'Vacant Lost Revenue',
        formatPdfBDT(data.lostMonthlyRevenue),
        'Net Actual Income',
        formatPdfBDT(data.netIncome),
      ],
      [
        'Winter Projected Net',
        formatPdfBDT(data.winterProjectedNet),
        'Summer Projected Net',
        formatPdfBDT(data.summerProjectedNet),
      ],
    ],
    theme: 'grid',
    styles: {
      fontSize: 10,
      cellPadding: 3.5,
      textColor: INK,
      lineColor: BORDER,
      lineWidth: 0.25,
    },
    headStyles: { ...INK_SAVER_HEAD, fontSize: 10 },
    columnStyles: {
      0: { fontStyle: 'bold', fillColor: WHITE },
      1: { halign: 'right', fontStyle: 'bold' },
      2: { fontStyle: 'bold', fillColor: WHITE },
      3: { halign: 'right', fontStyle: 'bold' },
    },
  });

  let nextY =
    ((doc as jsPDF & { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY || 100) + 12;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.setTextColor(...INK);
  doc.text('Property Breakdown', 14, nextY);

  autoTable(doc, {
    startY: nextY + 4,
    head: [['Property', 'Units', 'Occ.', 'Expected', 'Collected', 'Expenses', 'Net']],
    body: data.propertyBreakdown.map((p) => [
      p.name,
      String(p.units),
      String(p.occupied),
      formatPdfBDT(p.expected),
      formatPdfBDT(p.collected),
      formatPdfBDT(p.expenses),
      formatPdfBDT(p.net),
    ]),
    theme: 'grid',
    styles: {
      fontSize: 10,
      cellPadding: 3.2,
      textColor: INK,
      lineColor: BORDER,
      lineWidth: 0.25,
    },
    headStyles: { ...INK_SAVER_HEAD, fontSize: 10 },
    columnStyles: {
      0: { fontStyle: 'bold' },
      1: { halign: 'right' },
      2: { halign: 'right' },
      3: { halign: 'right' },
      4: { halign: 'right' },
      5: { halign: 'right' },
      6: { halign: 'right', fontStyle: 'bold' },
    },
  });

  nextY =
    ((doc as jsPDF & { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY || 145) + 12;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.setTextColor(...INK);
  doc.text('Expense Breakdown', 14, nextY);

  autoTable(doc, {
    startY: nextY + 4,
    head: [['Date', 'Category', 'Title', 'Season', 'Amount']],
    body:
      data.expenseBreakdown.length > 0
        ? data.expenseBreakdown.map((e) => [
            formatShortDate(e.date),
            e.category,
            e.title,
            e.season,
            formatPdfBDT(e.amount),
          ])
        : [['—', '—', 'No expenses recorded in this period', '—', formatPdfBDT(0)]],
    foot: [['', '', '', 'Total', formatPdfBDT(data.totalExpenses)]],
    theme: 'grid',
    styles: {
      fontSize: 10,
      cellPadding: 3.2,
      textColor: INK,
      lineColor: BORDER,
      lineWidth: 0.25,
    },
    headStyles: { ...INK_SAVER_HEAD, fontSize: 10 },
    footStyles: { ...INK_SAVER_FOOT, fontSize: 10.5 },
    columnStyles: { 4: { halign: 'right', fontStyle: 'bold' } },
  });

  doc.save(`Financial-Report-${data.periodLabel.replace(/\s+/g, '-')}.pdf`);
}
