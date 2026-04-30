import { useEffect } from 'react';
import { useDataStore, type HospitalConfig } from '../../context/dataStore';
import {
    formatInvoiceCurrency,
    normalizePrintableInvoice,
    type PrintableInvoiceData
} from '../../utils/printableInvoice';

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
    const r = (int >> 16) & 255;
    const g = (int >> 8) & 255;
    const b = int & 255;

    return `rgba(${r}, ${g}, ${b}, ${alpha})`;
};

export default function PrintableInvoice({ invoice, autoClose }: PrintableInvoiceProps) {
    const { state } = useDataStore();
    const cfg = state.hospitalConfig as HospitalConfig;
    const normalized = normalizePrintableInvoice(invoice);

    const {
        invoiceId,
        patientName,
        uhid,
        date,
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

    const facilityName = cfg.name || 'Healthcare Facility';
    const facilitySubtitle = cfg.subtitle || 'Medical Center & Research Institute';
    const facilityAddress = cfg.address || 'Address not configured';
    const facilityPhone = cfg.phone || '';
    const facilityEmail = cfg.email || '';
    const facilityGstin = cfg.gstin || '';

    const brandPrimary = cfg.primaryColor || '#166534';
    const brandAccent = cfg.accentColor || '#0f172a';
    const brandSoft = hexToRgba(brandPrimary, 0.08);
    const brandBorder = hexToRgba(brandPrimary, 0.22);
    const accentSoft = hexToRgba(brandAccent, 0.06);

    const formatPercent = (value: number) => (value % 1 === 0 ? value.toString() : value.toFixed(2));
    const displayCurrency = (value: number) => formatInvoiceCurrency(value).replace('INR ', 'Rs ');

    useEffect(() => {
        if (autoClose) {
            setTimeout(() => window.close(), 500);
        }
    }, [autoClose]);

    return (
        <div
            data-orientation="portrait"
            className="print-page printable-container border border-slate-200 bg-white p-[16mm] font-sans leading-relaxed text-slate-800 shadow-lg"
        >
            <div
                className="mb-7 h-3 rounded-full"
                style={{ background: `linear-gradient(90deg, ${brandPrimary} 0%, ${brandAccent} 100%)` }}
            />

            <header className="mb-7 grid grid-cols-[1.35fr_0.95fr] gap-6 border-b border-slate-200 pb-6">
                <div className="space-y-4">
                    <div className="flex items-start gap-4">
                        <div
                            className="flex h-16 w-16 flex-shrink-0 items-center justify-center rounded-2xl text-white"
                            style={{ backgroundColor: brandPrimary }}
                        >
                            <span className="material-icons-outlined text-4xl">local_hospital</span>
                        </div>
                        <div className="min-w-0">
                            <div className="mb-2 inline-flex items-center rounded-full px-3 py-1 text-[10px] font-black tracking-[0.28em] text-white uppercase" style={{ backgroundColor: brandAccent }}>
                                Invoice
                            </div>
                            <h1 className="text-[28px] leading-none font-black tracking-tight text-slate-900 uppercase">{facilityName}</h1>
                            <p className="mt-1 text-[11px] font-bold tracking-[0.24em] text-slate-500 uppercase">{facilitySubtitle}</p>
                        </div>
                    </div>

                    <div className="grid grid-cols-2 gap-3 text-[11px]">
                        <div className="rounded-2xl border px-4 py-3" style={{ backgroundColor: brandSoft, borderColor: brandBorder }}>
                            <p className="mb-1 font-black tracking-[0.18em] text-slate-500 uppercase">Address</p>
                            <p className="leading-5 text-slate-700">{facilityAddress}</p>
                        </div>
                        <div className="rounded-2xl border px-4 py-3" style={{ backgroundColor: accentSoft, borderColor: hexToRgba(brandAccent, 0.12) }}>
                            <p className="mb-1 font-black tracking-[0.18em] text-slate-500 uppercase">Contact</p>
                            {facilityPhone && <p className="leading-5 text-slate-700">{facilityPhone}</p>}
                            {facilityEmail && <p className="leading-5 text-slate-700">{facilityEmail}</p>}
                            {facilityGstin && <p className="mt-1 font-bold text-slate-800">GSTIN: {facilityGstin}</p>}
                        </div>
                    </div>
                </div>

                <div className="rounded-[24px] border border-slate-200 bg-slate-50 p-5">
                    <div className="mb-4 flex items-center justify-between">
                        <div>
                            <p className="text-[10px] font-black tracking-[0.22em] text-slate-500 uppercase">Bill Snapshot</p>
                            <p className="mt-1 text-sm font-bold text-slate-900">Receipt-ready summary</p>
                        </div>
                        <div className="rounded-full px-3 py-1 text-[10px] font-black uppercase" style={{ backgroundColor: brandSoft, color: brandPrimary }}>
                            {status}
                        </div>
                    </div>

                    <div className="space-y-3 text-[11px]">
                        <div className="flex items-end justify-between border-b border-dashed border-slate-300 pb-2">
                            <span className="font-bold tracking-[0.16em] text-slate-500 uppercase">Invoice Number</span>
                            <span className="text-base font-black text-slate-900">{invoiceId}</span>
                        </div>
                        <div className="flex items-end justify-between border-b border-dashed border-slate-300 pb-2">
                            <span className="font-bold tracking-[0.16em] text-slate-500 uppercase">Billing Date</span>
                            <span className="font-bold text-slate-800">{date}</span>
                        </div>
                        <div className="flex items-end justify-between border-b border-dashed border-slate-300 pb-2">
                            <span className="font-bold tracking-[0.16em] text-slate-500 uppercase">Payment Mode</span>
                            <span className="font-bold text-slate-800">{paymentMode || 'N/A'}</span>
                        </div>
                        <div className="flex items-end justify-between">
                            <span className="font-bold tracking-[0.16em] text-slate-500 uppercase">Authorized By</span>
                            <span className="font-bold text-slate-800">{settledBy || billedBy || 'System Administrator'}</span>
                        </div>
                    </div>
                </div>
            </header>

            <section className="print-avoid-break mb-6 grid grid-cols-[1.15fr_0.85fr] gap-5">
                <div className="rounded-[22px] border border-slate-200 bg-white p-5">
                    <p className="mb-3 text-[10px] font-black tracking-[0.24em] text-slate-500 uppercase">Patient Information</p>
                    <div className="space-y-2">
                        <p className="text-xl font-black text-slate-900">{patientName}</p>
                        <div className="flex flex-wrap gap-x-6 gap-y-1 text-[11px]">
                            <p className="font-bold text-slate-700">UHID: <span className="text-slate-900">{uhid}</span></p>
                            {recipientGstin && <p className="font-bold text-slate-700">GSTIN: <span className="text-slate-900">{recipientGstin}</span></p>}
                        </div>
                        {recipientAddress && <p className="max-w-xl text-[11px] leading-5 text-slate-600">{recipientAddress}</p>}
                    </div>
                </div>

                <div className="rounded-[22px] border p-5" style={{ backgroundColor: brandSoft, borderColor: brandBorder }}>
                    <p className="mb-3 text-[10px] font-black tracking-[0.24em] text-slate-500 uppercase">Payment Summary</p>
                    <div className="grid grid-cols-2 gap-y-2 text-[11px]">
                        <span className="font-semibold text-slate-500">Payment Mode</span>
                        <span className="text-right font-bold text-slate-900">{paymentMode || 'N/A'}</span>
                        <span className="font-semibold text-slate-500">Status</span>
                        <span className="text-right font-black uppercase" style={{ color: status === 'settled' ? brandPrimary : '#b45309' }}>{status}</span>
                        {reference && (
                            <>
                                <span className="font-semibold text-slate-500">Transaction Ref.</span>
                                <span className="truncate text-right font-bold text-slate-900" title={reference}>{reference}</span>
                            </>
                        )}
                        <span className="font-semibold text-slate-500">Authorized By</span>
                        <span className="text-right font-bold text-slate-900">{settledBy || billedBy || 'System Administrator'}</span>
                    </div>
                </div>
            </section>

            <section className="mb-6">
                <div className="overflow-hidden rounded-[24px] border border-slate-200">
                    <div className="grid grid-cols-[50px_1.8fr_100px_70px_90px_120px] border-b border-slate-200 text-[10px] font-black tracking-[0.22em] text-white uppercase" style={{ backgroundColor: brandAccent }}>
                        <div className="px-4 py-3 text-center">#</div>
                        <div className="px-4 py-3">Description</div>
                        <div className="px-3 py-3 text-center">HSN/SAC</div>
                        <div className="px-3 py-3 text-center">Qty</div>
                        <div className="px-3 py-3 text-right">Rate</div>
                        <div className="px-4 py-3 text-right">Amount</div>
                    </div>

                    <div className="bg-white">
                        {lineItems.map((item, index) => (
                            <div
                                key={index}
                                className="grid grid-cols-[50px_1.8fr_100px_70px_90px_120px] border-b border-slate-100 text-[11px] last:border-b-0"
                                style={{ backgroundColor: index % 2 === 0 ? '#ffffff' : brandSoft }}
                            >
                                <div className="px-4 py-3 text-center font-bold text-slate-400">{index + 1}</div>
                                <div className="px-4 py-3 font-semibold text-slate-800">{item.description}</div>
                                <div className="px-3 py-3 text-center font-medium text-slate-500">{item.hsnSac || '-'}</div>
                                <div className="px-3 py-3 text-center font-bold text-slate-700">{item.qty || 1}</div>
                                <div className="px-3 py-3 text-right font-medium text-slate-700">{formatInvoiceCurrency(item.rate ?? item.amount).replace('INR ', '')}</div>
                                <div className="px-4 py-3 text-right font-black text-slate-900">{formatInvoiceCurrency(item.amount).replace('INR ', '')}</div>
                            </div>
                        ))}
                    </div>
                </div>
            </section>

            <section className="print-avoid-break grid grid-cols-[1.1fr_0.9fr] gap-5">
                <div className="space-y-4">
                    {notes && (
                        <div className="rounded-[22px] border border-slate-200 bg-slate-50 p-5">
                            <p className="mb-2 text-[10px] font-black tracking-[0.22em] text-slate-500 uppercase">Notes</p>
                            <p className="text-[11px] leading-5 text-slate-600">{notes}</p>
                        </div>
                    )}
                    <div className="rounded-[22px] border border-slate-200 bg-white p-5 text-[10px] text-slate-500">
                        <p>* This is a computer-generated invoice and does not require a physical signature.</p>
                        <p>* Please quote the UHID and Invoice Number for all future service requests.</p>
                    </div>
                </div>

                <div className="rounded-[26px] border border-slate-200 bg-white p-5">
                    <p className="mb-4 text-[10px] font-black tracking-[0.24em] text-slate-500 uppercase">Amount Summary</p>
                    <div className="space-y-3">
                        <div className="flex items-center justify-between text-[12px]">
                            <span className="font-semibold tracking-[0.16em] text-slate-500 uppercase">Gross Amount</span>
                            <span className="text-lg font-black text-slate-900">{displayCurrency(subtotal)}</span>
                        </div>

                        {discountAmount > 0 && (
                            <div className="flex items-center justify-between text-[12px]">
                                <span className="font-semibold tracking-[0.12em] text-rose-500 uppercase">
                                    Discount {discountPercent ? `(${formatPercent(discountPercent)}%)` : ''}
                                </span>
                                <span className="font-black text-rose-500">- {displayCurrency(discountAmount)}</span>
                            </div>
                        )}

                        {(cgstRate > 0 || sgstRate > 0 || (tax > 0 && !cgst && !sgst)) && (
                            <div className="rounded-2xl border px-4 py-3" style={{ backgroundColor: accentSoft, borderColor: hexToRgba(brandAccent, 0.1) }}>
                                <div className="space-y-2 text-[11px]">
                                    {cgstRate > 0 && (
                                        <div className="flex items-center justify-between text-slate-700">
                                            <span className="font-semibold">CGST @ {formatPercent(cgstRate)}%</span>
                                            <span className="font-bold">{displayCurrency(cgst)}</span>
                                        </div>
                                    )}
                                    {sgstRate > 0 && (
                                        <div className="flex items-center justify-between text-slate-700">
                                            <span className="font-semibold">SGST @ {formatPercent(sgstRate)}%</span>
                                            <span className="font-bold">{displayCurrency(sgst)}</span>
                                        </div>
                                    )}
                                    {tax > 0 && !cgst && !sgst && (
                                        <div className="flex items-center justify-between text-slate-700">
                                            <span className="font-semibold uppercase">Applicable Taxes</span>
                                            <span className="font-bold">{displayCurrency(tax)}</span>
                                        </div>
                                    )}
                                </div>
                            </div>
                        )}

                        <div className="rounded-[22px] p-5 text-white" style={{ background: `linear-gradient(135deg, ${brandPrimary} 0%, ${brandAccent} 100%)` }}>
                            <div className="flex items-end justify-between">
                                <div>
                                    <p className="text-[10px] font-black tracking-[0.28em] uppercase text-white/80">Net Payable</p>
                                    <p className="mt-1 text-[12px] text-white/80">Final payable amount</p>
                                </div>
                                <p className="text-[28px] leading-none font-black">{displayCurrency(grandTotal)}</p>
                            </div>
                        </div>
                    </div>
                </div>
            </section>

            <footer className="mt-6 border-t border-slate-200 pt-4 text-center">
                <p className="text-[11px] font-black tracking-[0.18em] text-slate-900 uppercase">Thank you for choosing {facilityName}</p>
                <p className="mt-1 text-[10px] tracking-[0.18em] text-slate-500 uppercase">Healthcare excellence powered by HITASbi - Advanced Medical Management</p>
            </footer>
        </div>
    );
}
