import { useEffect } from 'react';
import { useDataStore, type HospitalConfig, type LabOrder, type Patient } from '../../context/dataStore';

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
        return rows.length || parsed.interpretation || parsed.notes ? { ...parsed, rows } : null;
    } catch {
        return null;
    }
};

const splitTemplateSnapshot = (snapshot?: string) =>
    String(snapshot || '')
        .split(/\n\s*\n/)
        .map(section => section.trim())
        .filter(Boolean);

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

export default function PrintableLabReport({ order, patient, doctorName, autoPrint = false }: PrintableLabReportProps) {
    const { state } = useDataStore();
    const cfg = state.hospitalConfig as HospitalConfig;
    const structured = parseStructuredReport(order.resultStructuredData);
    const rows = structured?.rows || [];
    const templateSnapshot = splitTemplateSnapshot(order.templateSnapshot);
    const facilityName = cfg.name || 'Healthcare Facility';
    const facilitySubtitle = cfg.subtitle || 'Medical Center & Research Institute';
    const facilityAddress = cfg.address || 'Address not configured';
    const facilityPhone = cfg.phone || '';
    const facilityEmail = cfg.email || '';
    const patientName = patient?.name || 'Unknown Patient';
    const patientMeta = [patient?.age ? `${patient.age}y` : '', patient?.gender || ''].filter(Boolean).join(' / ') || '-';
    const reportNo = order.orderNo || order.id;
    const accessionNo = order.accessionNo || '-';
    const verifiedAt = order.resultVerifiedAt || order.resultStructuredEnteredAt || order.resultEnteredAt;
    const verifier = order.resultVerifiedBy || order.resultStructuredEnteredBy || '-';

    useEffect(() => {
        if (!autoPrint) return;
        const timer = window.setTimeout(() => window.print(), 150);
        return () => window.clearTimeout(timer);
    }, [autoPrint]);

    return (
        <div className="printable-lab-report bg-white p-[0.65in] font-sans text-slate-800 leading-relaxed shadow-lg print:shadow-none mx-auto max-w-[8.5in] border border-slate-100 print:border-none min-h-[11in]">
            <header className="flex justify-between items-start border-b-2 border-slate-900 pb-5 mb-6">
                <div className="flex gap-4 items-start">
                    <div className="w-14 h-14 bg-slate-900 rounded-xl flex items-center justify-center shrink-0">
                        <span className="material-icons-outlined text-white text-3xl">science</span>
                    </div>
                    <div>
                        <h1 className="text-2xl font-black text-slate-900 uppercase leading-none">{facilityName}</h1>
                        <p className="mt-1 text-[11px] font-bold text-slate-500 uppercase tracking-widest">{facilitySubtitle}</p>
                        <p className="mt-2 text-[10px] text-slate-600 max-w-md">{facilityAddress}</p>
                        <p className="text-[10px] text-slate-600 font-medium">
                            {facilityPhone && <span>Phone: {facilityPhone}</span>}
                            {facilityEmail && <span className="ml-3">Email: {facilityEmail}</span>}
                        </p>
                    </div>
                </div>
                <div className="text-right">
                    <div className="inline-block bg-slate-900 text-white px-4 py-1.5 text-xs font-black uppercase tracking-[0.2em]">
                        Lab Report
                    </div>
                    <p className="mt-3 text-[10px] text-slate-400 font-bold uppercase tracking-wider">Report Number</p>
                    <p className="text-sm font-black text-slate-900">{reportNo}</p>
                    <p className="mt-2 text-[10px] text-slate-400 font-bold uppercase tracking-wider">Accession</p>
                    <p className="text-xs font-bold text-slate-700">{accessionNo}</p>
                </div>
            </header>

            <section className="grid grid-cols-2 gap-4 mb-6 text-xs">
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
                    <h2 className="text-[10px] font-black text-slate-400 uppercase tracking-[0.15em] mb-3">Patient Information</h2>
                    <p className="text-base font-black text-slate-900">{patientName}</p>
                    <p className="mt-1 font-bold text-slate-700">UHID: {order.patientUhid}</p>
                    <p className="mt-1 text-slate-600">Age / Gender: {patientMeta}</p>
                    {patient?.phone && <p className="mt-1 text-slate-600">Phone: {patient.phone}</p>}
                </div>
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
                    <h2 className="text-[10px] font-black text-slate-400 uppercase tracking-[0.15em] mb-3">Order Information</h2>
                    <div className="grid grid-cols-2 gap-y-1.5">
                        <span className="text-slate-500">Test</span>
                        <span className="font-bold text-slate-900 text-right">{order.testName}</span>
                        <span className="text-slate-500">Category</span>
                        <span className="font-bold text-slate-900 text-right">{order.category}</span>
                        <span className="text-slate-500">Doctor</span>
                        <span className="font-bold text-slate-900 text-right">{doctorName || order.doctorId || '-'}</span>
                        <span className="text-slate-500">Ordered</span>
                        <span className="font-bold text-slate-900 text-right">{formatDate(order.date)} {order.orderedAt || ''}</span>
                    </div>
                </div>
            </section>

            <section className="mb-6">
                <div className="flex items-end justify-between border-b border-slate-200 pb-2 mb-3">
                    <div>
                        <h2 className="text-sm font-black text-slate-900 uppercase tracking-wide">Result</h2>
                        <p className="text-[11px] text-slate-500">{order.templateName || structured?.templateName || 'Lab result template'}</p>
                    </div>
                    <div className="text-right text-[10px] text-slate-500">
                        <p>Verified: {formatDateTime(verifiedAt)}</p>
                        <p>By: {verifier}</p>
                    </div>
                </div>

                {rows.length > 0 ? (
                    <table className="w-full border-collapse text-[11px]">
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
                ) : (
                    <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
                        <p className="text-sm font-black text-slate-900">{order.result || 'Result published'}</p>
                        {order.resultDetails && <pre className="mt-3 whitespace-pre-wrap text-xs font-sans text-slate-700">{order.resultDetails}</pre>}
                    </div>
                )}

                {structured?.interpretation && rows.length > 0 && (
                    <div className="mt-4 rounded-xl border border-slate-200 bg-slate-50 p-4">
                        <h3 className="text-[10px] font-black text-slate-400 uppercase tracking-[0.15em] mb-2">Interpretation / Remarks</h3>
                        <p className="whitespace-pre-wrap text-xs text-slate-700">{structured.interpretation}</p>
                    </div>
                )}
            </section>

            {templateSnapshot.length > 0 && (
                <section className="mb-6">
                    <h2 className="text-[10px] font-black text-slate-400 uppercase tracking-[0.15em] mb-2">Template Snapshot Used</h2>
                    <div className="grid grid-cols-1 gap-2">
                        {templateSnapshot.map((section, index) => (
                            <pre key={index} className="whitespace-pre-wrap rounded-lg border border-slate-200 bg-white px-3 py-2 text-[10px] font-sans text-slate-600">{section}</pre>
                        ))}
                    </div>
                </section>
            )}

            <footer className="mt-8 pt-5 border-t border-slate-200 grid grid-cols-3 gap-6 text-xs">
                <div>
                    <p className="text-[10px] font-black uppercase tracking-widest text-slate-400">Collected</p>
                    <p className="mt-1 font-bold text-slate-800">{order.sampleCollectedBy || '-'}</p>
                    <p className="text-slate-500">{formatDateTime(order.sampleCollectedAt)}</p>
                </div>
                <div>
                    <p className="text-[10px] font-black uppercase tracking-widest text-slate-400">Verified</p>
                    <p className="mt-1 font-bold text-slate-800">{verifier}</p>
                    <p className="text-slate-500">{formatDateTime(verifiedAt)}</p>
                </div>
                <div className="text-right">
                    <p className="text-[10px] font-black uppercase tracking-widest text-slate-400">Delivered</p>
                    <p className="mt-1 font-bold text-slate-800">{order.deliveredBy || '-'}</p>
                    <p className="text-slate-500">{formatDateTime(order.deliveredAt)}</p>
                </div>
                <div className="col-span-3 text-center text-[10px] text-slate-400">
                    This is a computer-generated lab report. Printed on: {new Date().toLocaleString()}
                </div>
            </footer>

            <style>{`
                @media print {
                    body { margin: 0; padding: 0; background: white; }
                    .printable-lab-report {
                        width: 100%;
                        min-height: 100vh;
                        margin: 0;
                        padding: 0.45in;
                        border: none !important;
                        box-shadow: none !important;
                    }
                }
            `}</style>
        </div>
    );
}
