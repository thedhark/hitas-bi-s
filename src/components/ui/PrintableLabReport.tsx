import { useEffect } from 'react';
import { resolveHospitalConfig, useDataStore, type LabOrder, type Patient } from '../../context/dataStore';
import { getReportTemplateSections, type LabReportTemplateSection } from '../../utils/labReportTemplateContent';
import { resolveServiceLabels } from '../../utils/serviceLabels';
import PrintableDocument from './PrintableDocument';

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

interface PrintableLabReportProps {
    order: LabOrder;
    patient?: Patient | null;
    doctorName?: string;
    autoPrint?: boolean;
}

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

const splitListItems = (value?: string) =>
    String(value || '')
        .split(/\n/)
        .map(item => item.replace(/^[\u2022\-]\s?/, '').trim())
        .filter(Boolean);

const TemplateSectionBlock = ({ section }: { section: LabReportTemplateSection }) => {
    const label = section.label || 'Template Section';
    if (section.type === 'table' && section.table) {
        return (
            <div className="print-avoid-break rounded-lg border border-slate-200 bg-white p-3">
                <h3 className="mb-2 text-[10px] font-black uppercase tracking-[0.14em] text-slate-500">{label}</h3>
                <table className="print-table w-full text-[10px]">
                    {section.table.columns.length > 0 && (
                        <thead>
                            <tr className="bg-slate-100 text-slate-700 uppercase tracking-wide">
                                {section.table.columns.map((column, index) => (
                                    <th key={`${label}-h-${index}`} className="px-2 py-1.5 text-left">{column || '-'}</th>
                                ))}
                            </tr>
                        </thead>
                    )}
                    <tbody>
                        {(section.table.rows.length ? section.table.rows : [[]]).map((row, rowIndex) => (
                            <tr key={`${label}-r-${rowIndex}`} className="border-b border-slate-100 last:border-0">
                                {(section.table?.columns.length
                                    ? section.table.columns.map((_, cellIndex) => row[cellIndex] || '-')
                                    : (row.length ? row : ['-'])
                                ).map((cell, cellIndex) => (
                                    <td key={`${label}-c-${rowIndex}-${cellIndex}`} className="px-2 py-1.5 text-slate-700">{cell}</td>
                                ))}
                            </tr>
                        ))}
                    </tbody>
                </table>
            </div>
        );
    }
    if (section.type === 'list') {
        const items = splitListItems(section.value);
        return (
            <div className="print-avoid-break rounded-lg border border-slate-200 bg-white p-3">
                <h3 className="mb-2 text-[10px] font-black uppercase tracking-[0.14em] text-slate-500">{label}</h3>
                <ul className="ml-4 list-disc text-xs text-slate-700">
                    {items.length ? items.map((item, index) => <li key={`${label}-${index}`}>{item}</li>) : <li>-</li>}
                </ul>
            </div>
        );
    }
    return (
        <div className="print-avoid-break rounded-lg border border-slate-200 bg-white p-3">
            <h3 className="mb-1 text-[10px] font-black uppercase tracking-[0.14em] text-slate-500">{label}</h3>
            <p className="whitespace-pre-wrap text-xs text-slate-700">{section.value || '-'}</p>
        </div>
    );
};

export default function PrintableLabReport({ order, patient, doctorName, autoPrint = false }: PrintableLabReportProps) {
    const { state } = useDataStore();
    const cfg = resolveHospitalConfig(state.hospitalConfig, state.currentUser);
    const serviceLabels = resolveServiceLabels(cfg);
    const structured = parseStructuredReport(order.resultStructuredData);
    const rows = structured?.rows || [];
    const templateSections = getReportTemplateSections(order.resultStructuredData, order.templateSnapshot);
    const patientName = patient?.name || 'Unknown Patient';
    const patientSex = patient?.gender === 'F' ? 'Female' : patient?.gender === 'M' ? 'Male' : patient?.gender || '-';
    const patientAge = patient?.age !== undefined && patient?.age !== null ? String(patient.age) : '-';
    const patientPhone = patient?.phone || '-';
    const reportNo = order.orderNo || order.id;
    const accessionNo = order.accessionNo || '-';
    const verifiedAt = order.resultVerifiedAt || order.resultStructuredEnteredAt || order.resultEnteredAt;
    const verifier = order.resultVerifiedBy || order.resultStructuredEnteredBy || '-';
    const visitType = patient?.status === 'admitted' || patient?.ward || patient?.bed ? 'IP' : 'OP';
    const reportStatus = order.status === 'completed' || order.status === 'delivered' ? 'Final' : order.status.replace('-', ' ');
    const reportTitle = order.category ? 'Diagnostics Report' : serviceLabels.labReport;
    const hasResultContent = rows.length > 0 || Boolean(order.result || order.resultDetails || structured?.interpretation);

    useEffect(() => {
        if (!autoPrint) return;
        const timer = window.setTimeout(() => window.print(), 150);
        return () => window.clearTimeout(timer);
    }, [autoPrint]);

    return (
        <PrintableDocument
            cfg={cfg}
            title={serviceLabels.labReport}
            label={serviceLabels.labReport}
            kind="lab"
            meta={[]}
            hideTitleBlock
        >

            <section className="print-avoid-break mb-5 rounded-2xl border border-slate-200 bg-white p-5">
                <div className="grid grid-cols-3 gap-6 text-[13px]">
                    <div className="space-y-3">
                        <p className="text-sm font-black uppercase tracking-[0.16em] text-slate-500">Patient</p>
                        <p className="text-slate-700">Name: <span className="font-semibold text-slate-900">{patientName}</span></p>
                        <p className="text-slate-700">UHID: <span className="font-semibold text-slate-900">{order.patientUhid || '-'}</span></p>
                        <p className="text-slate-700">Phone: <span className="font-semibold text-slate-900">{patientPhone}</span></p>
                        <p className="text-slate-700">
                            Sex: <span className="font-semibold text-slate-900">{patientSex}</span>
                            <span className="mx-3 text-slate-300">|</span>
                            Age: <span className="font-semibold text-slate-900">{patientAge}</span>
                        </p>
                    </div>
                    <div className="space-y-3">
                        <p className="text-sm font-black uppercase tracking-[0.16em] text-slate-500">Visit</p>
                        <p className="text-slate-700">Doctor: <span className="font-semibold text-slate-900">{doctorName || order.doctorId || '-'}</span></p>
                        <p className="text-slate-700">Department: <span className="font-semibold text-slate-900">{order.category || 'Diagnostics'}</span></p>
                        <p className="text-slate-700">Date: <span className="font-semibold text-slate-900">{formatDate(order.date)}</span></p>
                        <p className="text-slate-700">Type: <span className="font-semibold text-slate-900">{visitType}</span></p>
                    </div>
                    <div className="space-y-3">
                        <p className="text-sm font-black uppercase tracking-[0.16em] text-slate-500">{reportTitle}</p>
                        <p className="text-slate-700">Report No: <span className="font-semibold text-slate-900">{reportNo}</span></p>
                        <p className="text-slate-700">Accession: <span className="font-semibold text-slate-900">{accessionNo}</span></p>
                        <p className="text-slate-700">Test: <span className="font-semibold text-slate-900">{order.testName}</span></p>
                        <p className="text-slate-700">Status: <span className="font-semibold uppercase text-slate-900">{reportStatus}</span></p>
                    </div>
                </div>
            </section>

            {hasResultContent && (
                <section className="mb-6">
                    <div className="flex items-end justify-between border-b border-slate-200 pb-2 mb-3">
                        <div>
                            <h2 className="text-sm font-black text-slate-900 uppercase tracking-wide">Result</h2>
                            <p className="text-[11px] text-slate-500">{order.templateName || structured?.templateName || serviceLabels.labTemplate}</p>
                        </div>
                        <div className="text-right text-[10px] text-slate-500">
                            <p>Verified: {formatDateTime(verifiedAt)}</p>
                            <p>By: {verifier}</p>
                        </div>
                    </div>

                    {rows.length > 0 ? (
                        <table className="print-table w-full text-[11px]">
                            <thead>
                                <tr className="bg-slate-900 text-white uppercase tracking-widest">
                                    <th className="px-3 py-2 text-left w-[28%]">Parameter</th>
                                    <th className="px-3 py-2 text-left w-[15%]">Result</th>
                                    <th className="px-3 py-2 text-left w-[12%]">Unit</th>
                                    <th className="px-3 py-2 text-left w-[18%]">Reference Range</th>
                                    <th className="px-3 py-2 text-left w-[12%]">Flag</th>
                                    <th className="px-3 py-2 text-left">Notes</th>
                                </tr>
                            </thead>
                            <tbody>
                                {rows.map((row, index) => (
                                    <tr key={row.id || `${row.parameter}-${index}`} className="border-b border-slate-100 even:bg-slate-50/60">
                                        <td className="px-3 py-2 font-semibold text-slate-900">{row.parameter || '-'}</td>
                                        <td className="px-3 py-2 font-black text-slate-900">{row.value || '-'}</td>
                                        <td className="px-3 py-2 text-slate-700">{row.unit || '-'}</td>
                                        <td className="px-3 py-2 text-slate-700">{row.referenceRange || '-'}</td>
                                        <td className="px-3 py-2 font-bold uppercase text-slate-800">{row.flag || '-'}</td>
                                        <td className="px-3 py-2 text-slate-700">{row.notes || '-'}</td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    ) : (order.result || order.resultDetails) ? (
                        <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
                            {order.result && <p className="text-sm font-black text-slate-900">{order.result}</p>}
                            {order.resultDetails && <pre className="mt-3 whitespace-pre-wrap text-xs font-sans text-slate-700">{order.resultDetails}</pre>}
                        </div>
                    ) : null}

                    {structured?.interpretation && rows.length > 0 && (
                        <div className="print-avoid-break mt-4 rounded-xl border border-slate-200 bg-slate-50 p-4">
                            <h3 className="text-[10px] font-black text-slate-400 uppercase tracking-[0.15em] mb-2">Interpretation / Remarks</h3>
                            <p className="whitespace-pre-wrap text-xs text-slate-700">{structured.interpretation}</p>
                        </div>
                    )}
                </section>
            )}

            {templateSections.length > 0 && (
                <section className="print-avoid-break mb-6">
                    <div className="grid grid-cols-1 gap-2">
                        {templateSections.map((section, index) => (
                            <TemplateSectionBlock key={section.id || `${section.label}-${index}`} section={section} />
                        ))}
                    </div>
                </section>
            )}

        </PrintableDocument>
    );
}
