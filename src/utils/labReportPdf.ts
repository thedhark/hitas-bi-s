import { resolveHospitalConfig, type AdminUser, type HospitalConfig, type LabOrder, type Patient } from '../context/dataStore';
import { downloadBlobContent, sanitizeDownloadName } from './downloads';
import { toLocalIsoDate } from './dates';
import { getReportTemplateSections, type LabReportTemplateSection } from './labReportTemplateContent';
import { resolveServiceLabels } from './serviceLabels';

type LabReportRow = {
    id?: string;
    parameter?: string;
    value?: string;
    unit?: string;
    referenceRange?: string;
    flag?: string;
    notes?: string;
};

type StructuredLabReport = {
    rows?: LabReportRow[];
    interpretation?: string;
    notes?: string;
    enteredAt?: string;
    enteredBy?: string;
    templateName?: string;
    templateSections?: LabReportTemplateSection[];
};

interface LabReportPdfOptions {
    order: LabOrder;
    patient?: Patient | null;
    doctorName?: string;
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

const formatDateTime = (value?: string) => {
    if (!value) return '-';
    const parsed = new Date(value);
    if (!Number.isFinite(parsed.getTime())) return value;
    return parsed.toLocaleString();
};

const formatDate = (value?: string) => {
    if (!value) return '-';
    const parsed = new Date(value);
    if (!Number.isFinite(parsed.getTime())) return value;
    return parsed.toLocaleDateString();
};

const parseStructuredReport = (raw?: string): StructuredLabReport | null => {
    if (!raw) return null;
    try {
        const parsed = JSON.parse(raw) as StructuredLabReport;
        const rows = Array.isArray(parsed.rows)
            ? parsed.rows.filter(row =>
                String(row.parameter || row.value || row.unit || row.referenceRange || row.flag || row.notes || '').trim()
            )
            : [];
        const templateSections = Array.isArray(parsed.templateSections) ? parsed.templateSections : [];
        return rows.length || templateSections.length || parsed.interpretation || parsed.notes ? { ...parsed, rows, templateSections } : null;
    } catch {
        return null;
    }
};

const wrapText = (value: unknown, maxWidth: number, size: number) => {
    const normalized = cleanPdfText(value);
    if (!normalized) return ['-'];
    const maxChars = Math.max(8, Math.floor(maxWidth / (size * 0.52)));
    const lines: string[] = [];

    for (const rawPart of normalized.split(/\n+/)) {
        const words = rawPart.split(/\s+/).filter(Boolean);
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
    }

    return lines.length ? lines : ['-'];
};

const renderTemplateSections = (pdf: SimplePdf, sections: LabReportTemplateSection[]) => {
    if (!sections.length) return;
    for (const section of sections) {
        pdf.block(section.label || 'Template Section', MARGIN, CONTENT_WIDTH, 8, true, 11);
        if (section.type === 'table' && section.table) {
            const columns = section.table.columns.length ? section.table.columns : ['Value'];
            const rows = section.table.rows.length ? section.table.rows : [['-']];
            pdf.block(columns.join(' | '), MARGIN + 10, CONTENT_WIDTH - 10, 8, true, 11);
            for (const row of rows) {
                const normalizedRow = columns.map((_, index) => row[index] || '-');
                pdf.block(normalizedRow.join(' | '), MARGIN + 10, CONTENT_WIDTH - 10, 8, false, 11);
            }
        } else {
            pdf.block(section.value || '-', MARGIN + 10, CONTENT_WIDTH - 10, 8, false, 11);
        }
        pdf.move(4);
    }
};

class SimplePdf {
    private pages: string[] = [];
    private commands: string[] = [];
    private y = PAGE_HEIGHT - MARGIN;

    private command(value: string) {
        this.commands.push(value);
    }

    private finishPage() {
        if (this.commands.length) {
            this.pages.push(this.commands.join('\n'));
        }
        this.commands = [];
        this.y = PAGE_HEIGHT - MARGIN;
    }

    private ensureSpace(height: number) {
        if (this.y - height < BOTTOM_MARGIN) {
            this.finishPage();
        }
    }

    line(x1: number, y1: number, x2: number, y2: number, width = 0.7) {
        this.command(`${width} w ${x1.toFixed(2)} ${y1.toFixed(2)} m ${x2.toFixed(2)} ${y2.toFixed(2)} l S`);
    }

    text(value: unknown, x: number, y: number, size = 10, bold = false) {
        const font = bold ? 'F2' : 'F1';
        this.command(`BT /${font} ${size} Tf 1 0 0 1 ${x.toFixed(2)} ${y.toFixed(2)} Tm (${escapePdfText(value)}) Tj ET`);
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
        this.ensureSpace(34);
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
        pdf += `xref\n0 ${maxId + 1}\n`;
        pdf += '0000000000 65535 f \n';
        for (let id = 1; id <= maxId; id += 1) {
            pdf += `${String(offsets.get(id) || 0).padStart(10, '0')} 00000 n \n`;
        }
        pdf += `trailer\n<< /Size ${maxId + 1} /Root 1 0 R >>\nstartxref\n${startXref}\n%%EOF`;
        return pdf;
    }
}

export const buildLabReportFileName = (order: LabOrder, patient?: Patient | null, extension = 'pdf') =>
    sanitizeDownloadName(`${patient?.uhid || order.patientUhid || 'patient'}_${order.testName || 'lab-report'}_${order.date || toLocalIsoDate()}.${extension}`);

export const downloadLabReportPdf = ({
    order,
    patient,
    doctorName,
    hospitalConfig,
    currentUser,
    fileName
}: LabReportPdfOptions) => {
    const pdf = new SimplePdf();
    const cfg = resolveHospitalConfig(hospitalConfig, currentUser);
    const serviceLabels = resolveServiceLabels(cfg);
    const structured = parseStructuredReport(order.resultStructuredData);
    const rows = structured?.rows || [];
    const templateSections = getReportTemplateSections(order.resultStructuredData, order.templateSnapshot);
    const reportNo = order.orderNo || order.id;
    const verifiedAt = order.resultVerifiedAt || order.resultStructuredEnteredAt || order.resultEnteredAt;
    const verifier = order.resultVerifiedBy || order.resultStructuredEnteredBy || '-';
    const patientSex = patient?.gender === 'F' ? 'Female' : patient?.gender === 'M' ? 'Male' : patient?.gender || '-';
    const patientAge = patient?.age !== undefined && patient?.age !== null ? String(patient.age) : '-';
    const contactLine = [cfg.phone, cfg.email, cfg.gstin ? `GSTIN: ${cfg.gstin}` : '']
        .map(value => String(value || '').trim())
        .filter(Boolean)
        .join(' | ');

    pdf.text(cfg.name || 'Healthcare Facility', MARGIN, pdf.currentY(), 18, true);
    pdf.move(17);
    pdf.block(cfg.subtitle || 'Medical Center & Research Institute', MARGIN, 310, 9, true, 12);
    pdf.block(cfg.address || 'Address not configured', MARGIN, 310, 8, false, 11);
    if (contactLine) pdf.block(contactLine, MARGIN, 330, 8, false, 11);
    pdf.text('DIAGNOSTICS REPORT', 410, PAGE_HEIGHT - MARGIN, 15, true);
    pdf.text(`Report: ${reportNo}`, 440, PAGE_HEIGHT - MARGIN - 20, 9, true);
    pdf.text(`Accession: ${order.accessionNo || '-'}`, 440, PAGE_HEIGHT - MARGIN - 34, 9);
    pdf.setY(Math.min(pdf.currentY(), PAGE_HEIGHT - MARGIN - 72));
    pdf.line(MARGIN, pdf.currentY(), PAGE_WIDTH - MARGIN, pdf.currentY(), 1.1);

    pdf.section('Patient Information');
    const firstRowY = pdf.currentY();
    pdf.pair('Patient', patient?.name || 'Unknown Patient', MARGIN, 145);
    pdf.setY(firstRowY);
    pdf.pair('UHID', order.patientUhid, 210, 92);
    pdf.setY(firstRowY);
    pdf.pair('Sex / Age', `${patientSex} / ${patientAge}`, 330, 92);
    pdf.setY(firstRowY);
    pdf.pair('Phone', patient?.phone || '-', 450, 88);
    pdf.setY(firstRowY - 38);

    pdf.section('Visit & Diagnostics');
    const orderY = pdf.currentY();
    pdf.pair('Doctor', doctorName || order.doctorId || '-', MARGIN, 170);
    pdf.setY(orderY);
    pdf.pair('Department', order.category || 'Diagnostics', 235, 110);
    pdf.setY(orderY);
    pdf.pair('Visit Type', patient?.status === 'admitted' || patient?.ward || patient?.bed ? 'IP' : 'OP', 370, 168);
    pdf.setY(orderY - 38);
    const orderY2 = pdf.currentY();
    pdf.pair('Test', order.testName, MARGIN, 170);
    pdf.setY(orderY2);
    pdf.pair('Report Date', formatDate(order.date), 235, 135);
    pdf.setY(orderY2);
    pdf.pair('Status', order.status === 'completed' || order.status === 'delivered' ? 'Final' : order.status.replace('-', ' '), 395, 143);
    pdf.setY(orderY2 - 42);

    const hasResultContent = rows.length > 0 || Boolean(order.result || order.resultDetails || structured?.interpretation);

    if (hasResultContent) {
        pdf.section('Result');
        pdf.block(order.templateName || structured?.templateName || serviceLabels.labTemplate, MARGIN, CONTENT_WIDTH, 9, true, 12);
        pdf.move(5);
    }

    if (rows.length > 0) {
        const columns = [
            { label: 'Parameter', x: MARGIN, width: 128 },
            { label: 'Result', x: 178, width: 70 },
            { label: 'Unit', x: 260, width: 56 },
            { label: 'Reference', x: 328, width: 84 },
            { label: 'Flag', x: 425, width: 48 },
            { label: 'Notes', x: 486, width: 66 },
        ];
        const headerY = pdf.currentY();
        for (const column of columns) pdf.text(column.label, column.x, headerY, 8, true);
        pdf.line(MARGIN, headerY - 5, PAGE_WIDTH - MARGIN, headerY - 5, 0.6);
        pdf.setY(headerY - 19);

        for (const row of rows) {
            const rowLines = Math.max(
                wrapText(row.parameter || '-', columns[0].width, 8).length,
                wrapText(row.notes || '-', columns[5].width, 8).length,
                1
            );
            const rowHeight = rowLines * 10 + 9;
            if (pdf.currentY() - rowHeight < BOTTOM_MARGIN) {
                pdf.setY(BOTTOM_MARGIN - 1);
                pdf.section('Result Continued');
                for (const column of columns) pdf.text(column.label, column.x, pdf.currentY(), 8, true);
                pdf.line(MARGIN, pdf.currentY() - 5, PAGE_WIDTH - MARGIN, pdf.currentY() - 5, 0.6);
                pdf.move(19);
            }
            const y = pdf.currentY();
            const values = [row.parameter, row.value, row.unit, row.referenceRange, row.flag, row.notes];
            values.forEach((value, index) => {
                const column = columns[index];
                wrapText(value || '-', column.width, 8).slice(0, rowLines).forEach((line, lineIndex) => {
                    pdf.text(line, column.x, y - lineIndex * 10, 8, index === 1);
                });
            });
            pdf.setY(y - rowHeight);
            pdf.line(MARGIN, pdf.currentY() + 4, PAGE_WIDTH - MARGIN, pdf.currentY() + 4, 0.3);
        }
    } else if (order.result || order.resultDetails) {
        if (order.result) {
            pdf.block(order.result, MARGIN, CONTENT_WIDTH, 11, true, 15);
        }
        if (order.resultDetails) {
            pdf.move(5);
            pdf.block(order.resultDetails, MARGIN, CONTENT_WIDTH, 9, false, 13);
        }
    }

    if (structured?.interpretation) {
        pdf.section('Interpretation / Remarks');
        pdf.block(structured.interpretation, MARGIN, CONTENT_WIDTH, 9, false, 13);
    }

    renderTemplateSections(pdf, templateSections);

    downloadBlobContent(pdf.build(), 'application/pdf', fileName || buildLabReportFileName(order, patient, 'pdf'));
};
