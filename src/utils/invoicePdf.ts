import { resolveHospitalConfig, type AdminUser, type HospitalConfig } from '../context/dataStore';
import { downloadBlobContent, sanitizeDownloadName } from './downloads';
import { formatInvoiceCurrency, normalizePrintableInvoice, type PrintableInvoiceData } from './printableInvoice';

interface InvoicePdfOptions {
    invoice: PrintableInvoiceData;
    hospitalConfig?: Partial<HospitalConfig> | null;
    currentUser?: Partial<AdminUser> | null;
    fileName?: string;
}

const PAGE_WIDTH = 595.28;
const PAGE_HEIGHT = 841.89;
const MARGIN = 42;
const CONTENT_WIDTH = PAGE_WIDTH - MARGIN * 2;
const BOTTOM_MARGIN = 54;

const cleanPdfText = (value: unknown) =>
    String(value ?? '')
        .replace(/[^\x09\x0A\x0D\x20-\x7E]/g, '?')
        .replace(/\s+/g, ' ')
        .trim();

const escapePdfText = (value: unknown) =>
    cleanPdfText(value).replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');

const wrapText = (value: unknown, maxWidth: number, size: number) => {
    const normalized = cleanPdfText(value);
    if (!normalized) return ['-'];
    const maxChars = Math.max(8, Math.floor(maxWidth / (size * 0.52)));
    const lines: string[] = [];
    const words = normalized.split(/\s+/).filter(Boolean);
    let line = '';

    for (const word of words) {
        if (word.length > maxChars) {
            if (line) {
                lines.push(line);
                line = '';
            }
            for (let i = 0; i < word.length; i += maxChars) {
                lines.push(word.slice(i, i + maxChars));
            }
            continue;
        }

        const next = line ? `${line} ${word}` : word;
        if (next.length > maxChars) {
            if (line) lines.push(line);
            line = word;
        } else {
            line = next;
        }
    }

    if (line) lines.push(line);
    return lines.length ? lines : ['-'];
};

class SimplePdf {
    private pages: string[] = [];
    private commands: string[] = [];
    private y = PAGE_HEIGHT - MARGIN;

    private command(value: string) {
        this.commands.push(value);
    }

    private finishPage() {
        if (this.commands.length) this.pages.push(this.commands.join('\n'));
        this.commands = [];
        this.y = PAGE_HEIGHT - MARGIN;
    }

    ensureSpace(height: number) {
        if (this.y - height < BOTTOM_MARGIN) this.finishPage();
    }

    line(x1: number, y1: number, x2: number, y2: number, width = 0.7) {
        this.command(`${width} w ${x1.toFixed(2)} ${y1.toFixed(2)} m ${x2.toFixed(2)} ${y2.toFixed(2)} l S`);
    }

    text(value: unknown, x: number, y: number, size = 10, bold = false) {
        this.command(`BT /${bold ? 'F2' : 'F1'} ${size} Tf 1 0 0 1 ${x.toFixed(2)} ${y.toFixed(2)} Tm (${escapePdfText(value)}) Tj ET`);
    }

    block(value: unknown, x: number, width: number, size = 10, bold = false, lineHeight = size + 4) {
        const lines = wrapText(value, width, size);
        this.ensureSpace(lines.length * lineHeight + 4);
        for (const line of lines) {
            this.text(line, x, this.y, size, bold);
            this.y -= lineHeight;
        }
    }

    section(title: string) {
        this.ensureSpace(32);
        this.y -= 8;
        this.text(title.toUpperCase(), MARGIN, this.y, 11, true);
        this.y -= 8;
        this.line(MARGIN, this.y, PAGE_WIDTH - MARGIN, this.y, 0.8);
        this.y -= 18;
    }

    pair(label: string, value: unknown, x: number, width: number, size = 9) {
        this.text(label.toUpperCase(), x, this.y, 7, true);
        this.block(value || '-', x, width, size, false, size + 3);
    }

    move(amount: number) {
        this.y -= amount;
    }

    currentY() {
        return this.y;
    }

    setY(value: number) {
        this.y = value;
    }

    build() {
        this.finishPage();
        const encoder = new TextEncoder();
        const objects: string[] = [];
        const pageObjectIds: number[] = [];
        const contentObjectIds: number[] = [];

        objects[1] = '<< /Type /Catalog /Pages 2 0 R >>';
        objects[3] = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>';
        objects[4] = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>';

        let nextId = 5;
        for (const page of this.pages) {
            const contentId = nextId++;
            const pageId = nextId++;
            const length = encoder.encode(page).length;
            objects[contentId] = `<< /Length ${length} >>\nstream\n${page}\nendstream`;
            objects[pageId] = `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PAGE_WIDTH} ${PAGE_HEIGHT}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${contentId} 0 R >>`;
            contentObjectIds.push(contentId);
            pageObjectIds.push(pageId);
        }

        objects[2] = `<< /Type /Pages /Kids [${pageObjectIds.map(id => `${id} 0 R`).join(' ')}] /Count ${pageObjectIds.length} >>`;

        const orderedIds = [1, 2, 3, 4, ...contentObjectIds.flatMap((contentId, index) => [contentId, pageObjectIds[index]])];
        let pdf = '%PDF-1.4\n';
        const offsets = new Map<number, number>();
        for (const id of orderedIds) {
            offsets.set(id, encoder.encode(pdf).length);
            pdf += `${id} 0 obj\n${objects[id]}\nendobj\n`;
        }

        const startXref = encoder.encode(pdf).length;
        const maxId = Math.max(...orderedIds);
        pdf += `xref\n0 ${maxId + 1}\n0000000000 65535 f \n`;
        for (let id = 1; id <= maxId; id += 1) {
            pdf += `${String(offsets.get(id) || 0).padStart(10, '0')} 00000 n \n`;
        }
        pdf += `trailer\n<< /Size ${maxId + 1} /Root 1 0 R >>\nstartxref\n${startXref}\n%%EOF`;
        return pdf;
    }
}

const money = (value?: number) => formatInvoiceCurrency(Number(value || 0)).replace('INR ', 'Rs ');

export const buildInvoicePdfFileName = (invoice: PrintableInvoiceData) =>
    sanitizeDownloadName(`${invoice.invoiceId || 'invoice'}_${invoice.uhid || 'patient'}.pdf`);

export const downloadInvoicePdf = ({ invoice, hospitalConfig, currentUser, fileName }: InvoicePdfOptions) => {
    const normalized = normalizePrintableInvoice(invoice);
    const cfg = resolveHospitalConfig(hospitalConfig, currentUser);
    const pdf = new SimplePdf();
    const displayPatientPhone = normalized.patientPhone || 'N/A';
    const displayPatientSex = normalized.patientSex === 'M'
        ? 'Male'
        : normalized.patientSex === 'F'
            ? 'Female'
            : normalized.patientSex || 'N/A';
    const displayPatientAge = normalized.patientAge !== undefined && normalized.patientAge !== null && String(normalized.patientAge).trim()
        ? String(normalized.patientAge)
        : 'N/A';
    const visitDoctor = normalized.doctorName || normalized.billedBy || normalized.settledBy || 'Doctor Pending';
    const visitDepartment = normalized.department || 'General';
    const visitType = normalized.visitType || 'OP';
    const paymentMode = normalized.paymentMode || 'N/A';
    const status = normalized.status || 'settled';

    pdf.text(cfg.name || 'Healthcare Facility', MARGIN, pdf.currentY(), 18, true);
    pdf.move(17);
    pdf.block(cfg.subtitle || 'Medical Center & Research Institute', MARGIN, 310, 9, true, 12);
    pdf.block(cfg.address || 'Address not configured', MARGIN, 310, 8, false, 11);
    if (cfg.phone || cfg.email) pdf.block([cfg.phone, cfg.email].filter(Boolean).join(' | '), MARGIN, 310, 8, false, 11);
    if (cfg.gstin) pdf.block(`GSTIN: ${cfg.gstin}`, MARGIN, 310, 8, true, 11);
    pdf.line(MARGIN, pdf.currentY(), PAGE_WIDTH - MARGIN, pdf.currentY(), 1.1);
    pdf.move(18);

    pdf.section('Patient');
    const patientRowY = pdf.currentY();
    pdf.pair('Name', normalized.patientName, MARGIN, 150);
    pdf.setY(patientRowY);
    pdf.pair('Phone', displayPatientPhone, 190, 105);
    pdf.setY(patientRowY);
    pdf.pair('Sex', displayPatientSex, 320, 60);
    pdf.setY(patientRowY);
    pdf.pair('Age', displayPatientAge, 400, 45);
    pdf.setY(patientRowY);
    pdf.pair('UHID', normalized.uhid, 462, 92);
    pdf.setY(patientRowY - 38);

    pdf.section('Visit');
    const visitRowY = pdf.currentY();
    pdf.pair('Doctor', visitDoctor, MARGIN, 180);
    pdf.setY(visitRowY);
    pdf.pair('Department', visitDepartment, 240, 120);
    pdf.setY(visitRowY);
    pdf.pair('Date', normalized.date, 392, 70);
    pdf.setY(visitRowY);
    pdf.pair('Type', visitType, 485, 70);
    pdf.setY(visitRowY - 38);

    pdf.section('Invoice');
    const invoiceRowY = pdf.currentY();
    pdf.pair('No', normalized.invoiceId, MARGIN, 140);
    pdf.setY(invoiceRowY);
    pdf.pair('Date', normalized.date, 190, 95);
    pdf.setY(invoiceRowY);
    pdf.pair('Mode', paymentMode, 315, 90);
    pdf.setY(invoiceRowY);
    pdf.pair('Status', status, 430, 120);
    pdf.setY(invoiceRowY - 38);
    if (normalized.recipientAddress || normalized.recipientGstin || normalized.reference) {
        const detailY = pdf.currentY();
        pdf.pair('Address', normalized.recipientAddress || '-', MARGIN, 230);
        pdf.setY(detailY);
        pdf.pair('Recipient GSTIN', normalized.recipientGstin || '-', 300, 105);
        pdf.setY(detailY);
        pdf.pair('Reference', normalized.reference || '-', 430, 108);
        pdf.setY(detailY - 40);
    }

    pdf.section('Line Items');
    const columns = [
        { label: '#', x: MARGIN, width: 20 },
        { label: 'Description', x: 64, width: 158 },
        { label: 'HSN/SAC', x: 226, width: 48 },
        { label: 'Expiry', x: 282, width: 58 },
        { label: 'Qty', x: 352, width: 30 },
        { label: 'Rate', x: 394, width: 48 },
        { label: 'CGST%', x: 450, width: 48 },
        { label: 'SGST%', x: 502, width: 48 },
        { label: 'Amount', x: 546, width: 34 },
    ];
    for (const column of columns) pdf.text(column.label, column.x, pdf.currentY(), 8, true);
    pdf.line(MARGIN, pdf.currentY() - 5, PAGE_WIDTH - MARGIN, pdf.currentY() - 5, 0.6);
    pdf.move(19);

    normalized.lineItems.forEach((item, index) => {
        const descriptionLines = wrapText(item.description, columns[1].width, 8);
        const rowHeight = Math.max(22, descriptionLines.length * 10 + 8);
        pdf.ensureSpace(rowHeight);
        const y = pdf.currentY();
        const combinedRate = typeof item.gstRate === 'number'
            ? Number(item.gstRate)
            : Number(item.cgstRate || 0) + Number(item.sgstRate || 0);
        const cgstRate = typeof item.cgstRate === 'number' ? Number(item.cgstRate) : combinedRate / 2;
        const sgstRate = typeof item.sgstRate === 'number' ? Number(item.sgstRate) : combinedRate / 2;
        pdf.text(index + 1, columns[0].x, y, 8);
        descriptionLines.forEach((line, lineIndex) => pdf.text(line, columns[1].x, y - lineIndex * 10, 8));
        pdf.text(item.hsnSac || '-', columns[2].x, y, 8);
        pdf.text(item.expiryDate || '-', columns[3].x, y, 8);
        pdf.text(item.qty || 1, columns[4].x, y, 8);
        pdf.text(money(item.rate), columns[5].x, y, 8);
        pdf.text(cgstRate ? `${cgstRate.toFixed(2)}%` : '-', columns[6].x, y, 8);
        pdf.text(sgstRate ? `${sgstRate.toFixed(2)}%` : '-', columns[7].x, y, 8);
        pdf.text(money(item.amount), columns[8].x, y, 8, true);
        pdf.setY(y - rowHeight);
        pdf.line(MARGIN, pdf.currentY() + 4, PAGE_WIDTH - MARGIN, pdf.currentY() + 4, 0.3);
    });

    pdf.section('Amount Summary');
    const summaryX = 330;
    const valueX = 470;
    const summaryRows: Array<[string, string, boolean]> = [
        ['Gross Amount', money(normalized.subtotal), false],
        ['Discount', normalized.discountAmount ? `- ${money(normalized.discountAmount)}` : money(0), false],
        ['CGST', money(normalized.cgst), false],
        ['SGST', money(normalized.sgst), false],
        ['Tax', !normalized.cgst && !normalized.sgst ? money(normalized.tax) : money(0), false],
        ['Net Payable', money(normalized.grandTotal), true],
    ];
    for (const [label, value, bold] of summaryRows) {
        pdf.ensureSpace(18);
        pdf.text(label, summaryX, pdf.currentY(), bold ? 11 : 9, bold);
        pdf.text(value, valueX, pdf.currentY(), bold ? 12 : 9, true);
        pdf.move(bold ? 20 : 16);
    }

    if (normalized.notes) {
        pdf.section('Notes');
        pdf.block(normalized.notes, MARGIN, CONTENT_WIDTH, 9, false, 13);
    }

    pdf.move(12);
    pdf.block('This is a computer-generated invoice and does not require a physical signature.', MARGIN, CONTENT_WIDTH, 8, false, 11);
    pdf.block(`Thank you for choosing ${cfg.name || 'Healthcare Facility'}.`, MARGIN, CONTENT_WIDTH, 8, true, 11);

    downloadBlobContent(pdf.build(), 'application/pdf', fileName || buildInvoicePdfFileName(normalized));
};
