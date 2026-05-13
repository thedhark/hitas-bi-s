import { useEffect } from 'react';
import { resolveHospitalConfig, useDataStore } from '../../context/dataStore';
import {
    formatInvoiceCurrency,
    normalizePrintableInvoice,
    type PrintableInvoiceData
} from '../../utils/printableInvoice';
import PrintableDocument from './PrintableDocument';

interface PrintableInvoiceProps {
    invoice: PrintableInvoiceData;
    autoClose?: boolean;
}

const hexToRgba = (hex: string, alpha: number) => {
    const safeHex = hex.replace('#', '');
    const normalized = safeHex.length === 3
        ? safeHex.split('').map((ch) => ch + ch).join('')
        : safeHex.padEnd(6, '0').slice(0, 6);
    const int = Number.parseInt(normalized, 16);
    return `rgba(${(int >> 16) & 255}, ${(int >> 8) & 255}, ${int & 255}, ${alpha})`;
};

export default function PrintableInvoice({ invoice, autoClose }: PrintableInvoiceProps) {
    const { state } = useDataStore();
    const cfg = resolveHospitalConfig(state.hospitalConfig, state.currentUser);
    const normalized = normalizePrintableInvoice(invoice);

    const {
        invoiceId,
        patientName,
        uhid,
        patientPhone,
        patientSex,
        patientAge,
        date,
        doctorName,
        department,
        visitType,
        billedBy,
        settledBy,
        paymentMode,
        reference,
        lineItems,
        notes,
        status = 'settled',
        subtotal = 0,
        discountAmount = 0,
        discountPercent,
        tax = 0,
        cgst = 0,
        sgst = 0,
        grandTotal = 0,
        cgstRate = 0,
        sgstRate = 0,
        recipientAddress,
        recipientGstin,
    } = normalized;

    const brandPrimary = cfg.primaryColor || '#166534';
    const brandAccent = cfg.accentColor || '#0f172a';
    const brandSoft = hexToRgba(brandPrimary, 0.08);
    const brandBorder = hexToRgba(brandPrimary, 0.22);
    const visitDoctor = doctorName || billedBy || settledBy || 'Doctor Pending';
    const visitDepartment = department || 'General';
    const displayVisitType = visitType || 'OP';
    const displayPatientPhone = patientPhone || 'N/A';
    const displayPatientSex = patientSex === 'M' ? 'Male' : patientSex === 'F' ? 'Female' : patientSex || 'N/A';
    const displayPatientAge = patientAge !== undefined && patientAge !== null && String(patientAge).trim() ? patientAge : 'N/A';
    const formatPercent = (value: number) => (value % 1 === 0 ? value.toString() : value.toFixed(2));
    const displayCurrency = (value: number) => formatInvoiceCurrency(value).replace('INR ', 'Rs ');
    const displayTableAmount = (value: number) => formatInvoiceCurrency(value).replace('INR ', '').replace('Rs ', '');
    const itemTaxRate = (item: PrintableInvoiceData['lineItems'][number], fallbackRate: number) =>
        typeof item.gstRate === 'number'
            ? item.gstRate
            : typeof item.cgstRate === 'number' || typeof item.sgstRate === 'number'
                ? Number(item.cgstRate || 0) + Number(item.sgstRate || 0)
                : fallbackRate;
    const itemTaxAmount = (item: PrintableInvoiceData['lineItems'][number], rate: number) =>
        typeof item.taxAmount === 'number'
            ? item.taxAmount
            : Number(((item.amount * rate) / 100).toFixed(2));
    const itemCgstAmount = (item: PrintableInvoiceData['lineItems'][number], rate: number) =>
        typeof item.cgstAmount === 'number' ? item.cgstAmount : Number(((item.amount * rate) / 100).toFixed(2));
    const itemSgstAmount = (item: PrintableInvoiceData['lineItems'][number], rate: number) =>
        typeof item.sgstAmount === 'number' ? item.sgstAmount : Number(((item.amount * rate) / 100).toFixed(2));
    const totalTaxAmount = (cgst || 0) + (sgst || 0) + (!cgst && !sgst ? (tax || 0) : 0);
    const totalTaxRate = (cgstRate || 0) + (sgstRate || 0);

    useEffect(() => {
        if (autoClose) window.setTimeout(() => window.close(), 500);
    }, [autoClose]);

    return (
        <PrintableDocument
            cfg={cfg}
            title="Invoice"
            label="Tax Invoice"
            kind="invoice"
            meta={[]}
            hideTitleBlock
        >
            <section className="print-avoid-break mb-5 rounded-2xl border border-slate-200 bg-white p-5">
                <div className="grid grid-cols-3 gap-6 text-[13px]">
                    <div className="space-y-3">
                        <p className="text-sm font-black uppercase tracking-[0.16em] text-slate-500">Patient</p>
                        <p className="text-slate-700">Name: <span className="font-semibold text-slate-900">{patientName}</span></p>
                        <p className="text-slate-700">UHID: <span className="font-semibold text-slate-900">{uhid}</span></p>
                        <p className="text-slate-700">Phone: <span className="font-semibold text-slate-900">{displayPatientPhone}</span></p>
                        <p className="text-slate-700">
                            Sex: <span className="font-semibold text-slate-900">{displayPatientSex}</span>
                            <span className="mx-3 text-slate-300">|</span>
                            Age: <span className="font-semibold text-slate-900">{displayPatientAge}</span>
                        </p>
                    </div>
                    <div className="space-y-3">
                        <p className="text-sm font-black uppercase tracking-[0.16em] text-slate-500">Visit</p>
                        <p className="text-slate-700">Doctor: <span className="font-semibold text-slate-900">{visitDoctor}</span></p>
                        <p className="text-slate-700">Department: <span className="font-semibold text-slate-900">{visitDepartment}</span></p>
                        <p className="text-slate-700">Date: <span className="font-semibold text-slate-900">{date}</span></p>
                        <p className="text-slate-700">Type: <span className="font-semibold text-slate-900">{displayVisitType}</span></p>
                    </div>
                    <div className="space-y-3">
                        <p className="text-sm font-black uppercase tracking-[0.16em] text-slate-500">Invoice</p>
                        <p className="text-slate-700">No: <span className="font-semibold text-slate-900">{invoiceId}</span></p>
                        <p className="text-slate-700">Date: <span className="font-semibold text-slate-900">{date}</span></p>
                        <p className="text-slate-700">Mode: <span className="font-semibold text-slate-900">{paymentMode || 'N/A'}</span></p>
                        <p className="text-slate-700">Status: <span className="font-semibold uppercase text-slate-900">{status}</span></p>
                    </div>
                </div>
            </section>

            <section className="mb-5">
                <div className="overflow-hidden rounded-xl border border-slate-200">
                    <div className="grid grid-cols-[42px_1.5fr_74px_84px_56px_84px_72px_72px_98px] border-b border-slate-200 text-[9px] font-black tracking-[0.12em] text-white uppercase" style={{ backgroundColor: brandAccent }}>
                        <div className="px-3 py-2 text-center">#</div>
                        <div className="px-3 py-2">Description</div>
                        <div className="px-2 py-2 text-center">HSN</div>
                        <div className="px-2 py-2 text-center">Expiry</div>
                        <div className="px-2 py-2 text-center">Qty</div>
                        <div className="px-2 py-2 text-right">Rate</div>
                        <div className="px-2 py-2 text-center">CGST%</div>
                        <div className="px-2 py-2 text-center">SGST%</div>
                        <div className="px-3 py-2 text-right">Amount</div>
                    </div>

                    <div className="bg-white">
                        {lineItems.map((item, index) => {
                            const totalRate = itemTaxRate(item, (cgstRate || 0) + (sgstRate || 0));
                            const lineTax = itemTaxAmount(item, totalRate);
                            const lineTotal = item.amount + lineTax;
                            return (
                                <div
                                    key={`${item.description}-${index}`}
                                    className="grid grid-cols-[42px_1.5fr_74px_84px_56px_84px_72px_72px_98px] border-b border-slate-100 text-[11px] last:border-b-0"
                                    style={{ backgroundColor: index % 2 === 0 ? '#ffffff' : brandSoft }}
                                >
                                    <div className="px-3 py-2 text-center font-bold text-slate-500">{index + 1}</div>
                                    <div className="px-3 py-2 font-semibold text-slate-800">{item.description}</div>
                                    <div className="px-2 py-2 text-center font-medium text-slate-600">{item.hsnSac || '-'}</div>
                                    <div className="px-2 py-2 text-center font-medium text-slate-600">{item.expiryDate || '-'}</div>
                                    <div className="px-2 py-2 text-center font-bold text-slate-700">{item.qty || 1}</div>
                                    <div className="px-2 py-2 text-right font-medium text-slate-700">{displayTableAmount(item.rate ?? item.amount)}</div>
                                    <div className="px-2 py-2 text-center font-medium text-slate-700">{totalRate ? `${formatPercent(item.cgstRate ?? totalRate / 2)}%` : '-'}</div>
                                    <div className="px-2 py-2 text-center font-medium text-slate-700">{totalRate ? `${formatPercent(item.sgstRate ?? totalRate / 2)}%` : '-'}</div>
                                    <div className="px-3 py-2 text-right font-black text-slate-900">{displayTableAmount(lineTotal)}</div>
                                </div>
                            );
                        })}
                    </div>
                </div>
            </section>

            <section className="print-avoid-break grid grid-cols-[1fr_300px] gap-5">
                <div className="space-y-3">
                    {notes && (
                        <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
                            <p className="mb-1 text-[10px] font-black uppercase tracking-[0.16em] text-slate-500">Notes</p>
                            <p className="text-[11px] leading-5 text-slate-600">{notes}</p>
                        </div>
                    )}
                    <div className="rounded-xl border border-slate-200 bg-white p-4 text-[10px] text-slate-500">
                        <p>* This is a computer-generated invoice and does not require a physical signature.</p>
                        <p>* Please quote the UHID and Invoice Number for all future service requests.</p>
                    </div>
                </div>

                <div className="rounded-xl border bg-white p-4" style={{ borderColor: brandBorder }}>
                    <p className="mb-3 text-[10px] font-black uppercase tracking-[0.16em] text-slate-500">Amount</p>
                    <div className="space-y-2 text-[12px]">
                        <div className="flex justify-between">
                            <span className="font-semibold text-slate-500">Subtotal</span>
                            <span className="font-black text-slate-900">{displayCurrency(subtotal)}</span>
                        </div>
                        {discountAmount > 0 && (
                            <div className="flex justify-between text-rose-600">
                                <span className="font-semibold">Discount {discountPercent ? `(${formatPercent(discountPercent)}%)` : ''}</span>
                                <span className="font-black">- {displayCurrency(discountAmount)}</span>
                            </div>
                        )}
                        {(cgst > 0 || sgst > 0) && (
                            <>
                                <div className="flex justify-between">
                                    <span className="font-semibold text-slate-500">CGST {cgstRate > 0 ? `(${formatPercent(cgstRate)}%)` : ''}</span>
                                    <span className="font-bold">{displayCurrency(cgst)}</span>
                                </div>
                                <div className="flex justify-between">
                                    <span className="font-semibold text-slate-500">SGST {sgstRate > 0 ? `(${formatPercent(sgstRate)}%)` : ''}</span>
                                    <span className="font-bold">{displayCurrency(sgst)}</span>
                                </div>
                            </>
                        )}
                        {totalTaxAmount > 0 && !cgst && !sgst && (
                            <div className="flex justify-between">
                                <span className="font-semibold text-slate-500">
                                    GST {totalTaxRate > 0 ? `(${formatPercent(totalTaxRate)}%)` : ''}
                                </span>
                                <span className="font-bold">{displayCurrency(totalTaxAmount)}</span>
                            </div>
                        )}
                        <div className="mt-3 rounded-xl p-4 text-white" style={{ background: `linear-gradient(135deg, ${brandPrimary} 0%, ${brandAccent} 100%)` }}>
                            <p className="text-[10px] font-black uppercase tracking-[0.2em] text-white/80">Net Payable</p>
                            <p className="mt-1 text-2xl font-black">{displayCurrency(grandTotal)}</p>
                        </div>
                    </div>
                </div>
            </section>

            <footer className="mt-5 border-t border-slate-200 pt-3 text-center">
                <p className="text-[10px] font-black uppercase tracking-[0.16em] text-slate-900">Thank you for choosing {cfg.name || 'Healthcare Facility'}</p>
            </footer>
        </PrintableDocument>
    );
}
