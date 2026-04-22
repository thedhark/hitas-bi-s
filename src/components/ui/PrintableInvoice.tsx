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

/**
 * Premium Indian Standard Healthcare Invoice
 * Features:
 * - Professional Hospital Letterhead styling
 * - Indian GST Compliance (CGST/SGST/GSTIN)
 * - Clear Patient UHID & ID
 * - Amount in Words (Visual fallback)
 * - Modern, clean typography and spacing
 */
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
        taxableAmount = 0,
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
    // Utility for percentage display
    const formatPercent = (v: number) => v % 1 === 0 ? v.toString() : v.toFixed(2);

    useEffect(() => {
        // Only trigger print if explicitly desired or when rendered in target scenarios
        // window.print(); // Removed from auto-trigger to allow previewing in modal first
        if (autoClose) {
            setTimeout(() => window.close(), 500);
        }
    }, [autoClose]);

    return (
        <div className="printable-container bg-white p-[0.75in] font-sans text-slate-800 leading-relaxed shadow-lg print:shadow-none mx-auto max-w-[8.5in] border border-slate-100 print:border-none min-h-[11in] flex flex-col">
            
            {/* 1. PROFESSIONAL LETTERHEAD HEADER */}
            <header className="flex justify-between items-start border-b-2 border-slate-900 pb-6 mb-8">
                <div className="flex gap-5 items-center">
                    <div className="w-16 h-16 bg-slate-900 rounded-xl flex items-center justify-center flex-shrink-0">
                        <span className="material-icons-outlined text-white text-4xl">local_hospital</span>
                    </div>
                    <div>
                        <h1 className="text-2xl font-black text-slate-900 tracking-tight uppercase leading-none mb-1">{facilityName}</h1>
                        <p className="text-[11px] font-bold text-slate-500 uppercase tracking-widest border-b border-slate-100 pb-1 mb-2 inline-block">
                            {facilitySubtitle}
                        </p>
                        <div className="space-y-0.5">
                            <p className="text-[10px] text-slate-600 max-w-sm">{facilityAddress}</p>
                            <p className="text-[10px] text-slate-600 font-medium">
                                {facilityPhone && <span>Phone: {facilityPhone}</span>}
                                {facilityEmail && <span className="ml-3">Email: {facilityEmail}</span>}
                            </p>
                            {facilityGstin && <p className="text-[10px] font-bold text-slate-800 mt-1 uppercase">GSTIN: {facilityGstin}</p>}
                        </div>
                    </div>
                </div>
                <div className="text-right">
                    <div className="inline-block bg-slate-900 text-white px-4 py-1.5 text-xs font-black uppercase tracking-[0.2em] mb-3">
                        TAX INVOICE
                    </div>
                    <div className="space-y-1">
                        <p className="text-[10px] text-slate-400 font-bold uppercase tracking-wider">Invoice Number</p>
                        <p className="text-sm font-black text-slate-900">{invoiceId}</p>
                        <p className="text-[10px] text-slate-400 font-bold uppercase tracking-wider mt-2">Billing Date</p>
                        <p className="text-xs font-bold text-slate-700">{date}</p>
                    </div>
                </div>
            </header>

            {/* 2. PATIENT & BILLING CONTEXT */}
            <section className="grid grid-cols-2 gap-12 mb-10">
                <div>
                    <h5 className="text-[10px] font-black text-slate-400 uppercase tracking-[0.15em] mb-4 border-l-2 border-slate-900 pl-2">Patient Information</h5>
                    <div className="space-y-1.5">
                        <p className="text-base font-black text-slate-900">{patientName}</p>
                        <p className="text-xs font-bold text-slate-600">UHID: <span className="text-slate-900">{uhid}</span></p>
                        {recipientAddress && <p className="text-xs text-slate-500 mt-2 italic leading-snug">{recipientAddress}</p>}
                        {recipientGstin && <p className="text-[10px] font-black text-slate-800 mt-2">PATIENT GSTIN: {recipientGstin}</p>}
                    </div>
                </div>
                <div className="bg-slate-50 p-4 rounded-xl border border-slate-100">
                    <h5 className="text-[10px] font-black text-slate-400 uppercase tracking-[0.15em] mb-3">Payment Summary</h5>
                    <div className="grid grid-cols-2 gap-y-2 text-[11px]">
                        <span className="text-slate-500 font-medium tracking-tight">Payment Mode</span>
                        <span className="text-slate-900 font-bold text-right">{paymentMode || 'N/A'}</span>
                        <span className="text-slate-500 font-medium tracking-tight">Status</span>
                        <span className={`text-right font-black uppercase ${status === 'settled' ? 'text-emerald-600' : 'text-amber-600'}`}>{status}</span>
                        {reference && (
                            <>
                                <span className="text-slate-500 font-medium tracking-tight">Transaction Ref.</span>
                                <span className="text-slate-900 font-bold text-right truncate overflow-hidden" title={reference}>{reference}</span>
                            </>
                        )}
                        <span className="text-slate-500 font-medium tracking-tight">Authorized By</span>
                        <span className="text-slate-900 font-bold text-right">{settledBy || billedBy || 'System Administrator'}</span>
                    </div>
                </div>
            </section>

            {/* 3. ITEMIZATION TABLE */}
            <div className="flex-grow">
                <table className="w-full text-xs mb-8 border-collapse border border-slate-100 rounded-lg overflow-hidden">
                    <thead>
                        <tr className="bg-slate-900 text-white text-[10px] font-black uppercase tracking-widest text-left">
                            <th className="px-4 py-3.5 w-12 text-center border-r border-slate-700">#</th>
                            <th className="px-4 py-3.5 pl-6">Description</th>
                            <th className="px-4 py-3.5 w-24 text-center border-x border-slate-700">HSN/SAC</th>
                            <th className="px-4 py-3.5 w-16 text-center border-r border-slate-700">Qty</th>
                            <th className="px-4 py-3.5 w-24 text-right border-r border-slate-700">Rate</th>
                            <th className="px-4 py-3.5 w-32 text-right bg-slate-800">Amount (INR)</th>
                        </tr>
                    </thead>
                    <tbody className="border-b border-slate-200">
                        {lineItems.map((item, i) => (
                            <tr key={i} className={`${i % 2 === 0 ? 'bg-white' : 'bg-slate-50/50'} border-b border-slate-100`}>
                                <td className="px-4 py-3 text-slate-400 text-center font-bold">{i + 1}</td>
                                <td className="px-4 py-3 font-semibold text-slate-800 pl-6">{item.description}</td>
                                <td className="px-4 py-3 text-slate-500 text-center font-medium italic">{item.hsnSac || '-'}</td>
                                <td className="px-4 py-3 text-center text-slate-600 font-bold">{item.qty || 1}</td>
                                <td className="px-4 py-3 text-right text-slate-600 font-medium">{formatInvoiceCurrency(item.rate ?? item.amount).replace('INR ', '')}</td>
                                <td className="px-4 py-3 text-right font-black text-slate-900 bg-slate-50/30">{formatInvoiceCurrency(item.amount).replace('INR ', '')}</td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            </div>

            {/* 4. TOTALS & TAX BREAKDOWN */}
            <div className="mt-8 flex justify-between items-start gap-12">
                <div className="flex-1">
                    {notes && (
                        <div className="bg-slate-50 border border-slate-200 rounded-xl p-4">
                            <h6 className="text-[10px] font-black text-slate-400 uppercase tracking-widest mb-1">Notes & Terms</h6>
                            <p className="text-[11px] text-slate-600 leading-normal">{notes}</p>
                        </div>
                    )}
                    <div className="mt-6 text-[10px] text-slate-400 italic">
                        <p>* This is a computer-generated tax invoice and does not require a physical signature.</p>
                        <p>* Please quote the UHID and Invoice Number for all future service requests.</p>
                    </div>
                </div>

                <div className="w-80 pt-4 border-t-2 border-slate-900">
                    <div className="space-y-2.5">
                        <div className="flex justify-between text-xs text-slate-500 font-medium">
                            <span className="uppercase tracking-wide">Gross Amount</span>
                            <span className="text-slate-900 font-bold">{formatInvoiceCurrency(subtotal).replace('INR ', '₹')}</span>
                        </div>
                        {discountAmount > 0 && (
                            <div className="flex justify-between text-xs text-rose-500 font-bold">
                                <span className="uppercase tracking-wide">Institutional Discount {discountPercent ? `(${formatPercent(discountPercent)}%)` : ''}</span>
                                <span>- {formatInvoiceCurrency(discountAmount).replace('INR ', '₹')}</span>
                            </div>
                        )}
                        <div className="flex justify-between text-xs text-slate-800 font-black border-y border-slate-100 py-2.5 my-2">
                            <span className="uppercase tracking-widest">Taxable Value</span>
                            <span>{formatInvoiceCurrency(taxableAmount).replace('INR ', '₹')}</span>
                        </div>

                        {/* GST Breakdown (Indian Standard) */}
                        <div className="space-y-1.5 opacity-80">
                            {cgstRate > 0 && (
                                <div className="flex justify-between text-[11px] text-slate-600">
                                    <span className="italic font-medium">CGST @ {formatPercent(cgstRate)}%</span>
                                    <span className="font-bold">{formatInvoiceCurrency(cgst).replace('INR ', '₹')}</span>
                                </div>
                            )}
                            {sgstRate > 0 && (
                                <div className="flex justify-between text-[11px] text-slate-600">
                                    <span className="italic font-medium">SGST @ {formatPercent(sgstRate)}%</span>
                                    <span className="font-bold">{formatInvoiceCurrency(sgst).replace('INR ', '₹')}</span>
                                </div>
                            )}
                            {tax > 0 && !cgst && !sgst && (
                                <div className="flex justify-between text-[11px] text-slate-600">
                                    <span className="italic font-medium uppercase tracking-tighter">Applicable Taxes</span>
                                    <span className="font-bold">{formatInvoiceCurrency(tax).replace('INR ', '₹')}</span>
                                </div>
                            )}
                        </div>

                        <div className="mt-4 bg-slate-900 rounded-lg p-4 flex justify-between items-center text-white">
                            <span className="text-[11px] font-black uppercase tracking-[0.2em]">Net Payable</span>
                            <span className="text-xl font-black">{formatInvoiceCurrency(grandTotal).replace('INR ', '₹')}</span>
                        </div>
                    </div>
                </div>
            </div>

            {/* 5. FOOTER BRANDING */}
            <footer className="mt-auto pt-10 text-center border-t border-slate-100">
                <p className="text-xs font-black text-slate-900 tracking-wide uppercase">Thank you for choosing {facilityName}</p>
                <p className="text-[10px] text-slate-400 mt-1 uppercase tracking-widest">Healthcare excellence powered by HITASbi • Advanced Medical Management</p>
            </footer>

            {/* STYLES FOR PRINTING */}
            <style>{`
                @media print {
                    body { margin: 0; padding: 0; }
                    .printable-container {
                        width: 100%;
                        height: 100%;
                        margin: 0;
                        padding: 0.5in;
                        border: none !important;
                        box-shadow: none !important;
                    }
                }
            `}</style>
        </div>
    );
}
