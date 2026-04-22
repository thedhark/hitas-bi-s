import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import BillingFinanceWrapper from '../components/layout/BillingFinanceWrapper';
import BillingPosModal from '../components/billing/BillingPosModal';
import EmptyState from '../components/ui/EmptyState';
import Modal from '../components/ui/Modal';
import Pagination from '../components/ui/Pagination';
import PrintableInvoice from '../components/ui/PrintableInvoice';
import { useDataStore, type Invoice, type InvoiceItem, type Patient } from '../context/dataStore';
import { createPrintableInvoiceFromRecord, formatInvoiceCurrency, type PrintableInvoiceData } from '../utils/printableInvoice';

const PER_PAGE = 10;

const sourceTypeLabels: Record<InvoiceItem['sourceType'], string> = {
    pharmacy: 'Pharmacy',
    lab: 'Labs',
    consultation: 'Consultation',
    room: 'Room',
    surgery: 'Surgery',
    other: 'Other'
};

const sourceTypeBadge: Record<InvoiceItem['sourceType'], string> = {
    pharmacy: 'bg-emerald-100 text-emerald-700',
    lab: 'bg-sky-100 text-sky-700',
    consultation: 'bg-blue-100 text-blue-700',
    room: 'bg-amber-100 text-amber-700',
    surgery: 'bg-purple-100 text-purple-700',
    other: 'bg-slate-100 text-slate-600'
};

const getPatientType = (patient?: Patient) => {
    if (!patient) return 'Walk-in';
    return patient.status === 'admitted' || patient.status === 'critical' || patient.status === 'ot'
        ? 'Inpatient'
        : 'Outpatient';
};

const getInvoiceCategory = (invoice: Invoice): InvoiceItem['sourceType'] => {
    const types = Array.from(new Set((invoice.items || []).map(item => item.sourceType || 'other')));
    return types.length === 1 ? types[0] : 'other';
};

export default function BillingPage() {
    const { state } = useDataStore();
    const navigate = useNavigate();
    const [search, setSearch] = useState('');
    const [page, setPage] = useState(1);
    const [printInvoice, setPrintInvoice] = useState<PrintableInvoiceData | null>(null);

    const patientByUhid = useMemo(() => {
        const map = new Map<string, Patient>();
        state.patients.forEach(patient => map.set(patient.uhid, patient));
        return map;
    }, [state.patients]);

    const invoiceRows = useMemo(() => {
        const term = search.trim().toLowerCase();

        return [...state.invoices]
            .sort((a, b) => {
                const dateDiff = new Date(b.date || '').getTime() - new Date(a.date || '').getTime();
                return dateDiff || String(b.id).localeCompare(String(a.id), undefined, { numeric: true });
            })
            .filter(invoice => {
                const patient = patientByUhid.get(invoice.patientUhid);
                const category = getInvoiceCategory(invoice);
                const haystack = [
                    invoice.id,
                    invoice.patientUhid,
                    patient?.name,
                    patient?.doctor,
                    getPatientType(patient),
                    sourceTypeLabels[category],
                    invoice.paymentMethod,
                    invoice.status,
                    invoice.billedBy
                ].join(' ').toLowerCase();

                return !term || haystack.includes(term);
            });
    }, [patientByUhid, search, state.invoices]);

    const displayInvoices = invoiceRows.slice((page - 1) * PER_PAGE, page * PER_PAGE);

    useEffect(() => {
        setPage(1);
    }, [search]);

    const openPrintableInvoice = (invoice: Invoice) => {
        const patient = patientByUhid.get(invoice.patientUhid);
        setPrintInvoice(createPrintableInvoiceFromRecord(invoice, {
            patientName: patient?.name || (invoice.patientUhid === 'Walk-in' ? 'Walk-in Patient' : 'Unknown Patient'),
            uhid: invoice.patientUhid || 'N/A',
            paymentMode: invoice.paymentMethod,
        }));
    };

    return (
        <BillingFinanceWrapper>
            <div className="w-full flex-1 h-full mt-4 min-h-0">
                <div className="h-full min-h-0">
                    <BillingPosModal inline={true} />
                </div>

                <section className="mt-4 bg-surface-light rounded-xl shadow-sm border border-border-light overflow-hidden">
                    <div className="bg-white overflow-hidden flex flex-col">
                        <div className="h-[64px] px-5 border-b border-border-light flex items-center justify-between gap-4">
                            <h3 className="font-bold text-text-main text-lg flex items-center gap-2">
                                <span className="material-icons-outlined text-primary">receipt_long</span>
                                All Bills
                                <span className="text-xs bg-blue-50 text-blue-700 font-medium px-2.5 py-1 rounded-full ml-2 whitespace-nowrap">{invoiceRows.length} found</span>
                            </h3>
                            <div className="relative group w-[250px] md:w-[320px]">
                                <span className="material-icons-outlined absolute left-3.5 top-1/2 -translate-y-1/2 text-[20px] text-text-muted group-hover:text-primary group-focus-within:text-primary transition-colors">search</span>
                                <input
                                    type="text"
                                    placeholder="Search invoice, patient, UHID..."
                                    className="h-10 w-full pl-11 pr-10 bg-white border border-border-light rounded-xl text-sm text-text-main focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary transition-all duration-200"
                                    value={search}
                                    onChange={(e) => setSearch(e.target.value)}
                                />
                                {search && (
                                    <button
                                        type="button"
                                        aria-label="Clear search"
                                        onClick={() => setSearch('')}
                                        className="absolute right-2 top-1/2 -translate-y-1/2 h-7 w-7 rounded-md text-text-muted hover:text-primary hover:bg-primary/10 transition-colors"
                                    >
                                        <span className="material-icons-outlined text-[16px] leading-none">close</span>
                                    </button>
                                )}
                            </div>
                        </div>

                        <div className="overflow-x-auto overflow-y-hidden h-[698px] flex flex-col">
                            <table className="w-full text-left text-sm table-fixed min-w-[1240px]">
                                <thead className="bg-gray-50 text-text-muted uppercase text-xs font-semibold tracking-wider h-[48px]">
                                    <tr>
                                        {[
                                            { label: 'S.No.', align: 'center', width: 'w-[84px]' },
                                            { label: 'Invoice ID', align: 'left', width: 'w-[150px]' },
                                            { label: 'UHID', align: 'left', width: 'w-[140px]' },
                                            { label: 'Patient Name', align: 'left', width: 'w-[190px]' },
                                            { label: 'Doctor Info', align: 'left', width: 'w-[180px]' },
                                            { label: 'OP / IP', align: 'center', width: 'w-[120px]' },
                                            { label: 'Pharmacy / Labs', align: 'center', width: 'w-[150px]' },
                                            { label: 'Payment', align: 'center', width: 'w-[120px]' },
                                            { label: 'Amount', align: 'right', width: 'w-[130px]' },
                                            { label: 'Action', align: 'center', width: 'w-[120px]' }
                                        ].map((col) => (
                                            <th
                                                key={col.label}
                                                className={`px-5 py-3 text-${col.align} relative group/th select-none ${col.width}`}
                                            >
                                                {col.label}
                                            </th>
                                        ))}
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-border-light">
                                    {displayInvoices.map((invoice, i) => {
                                        const patient = patientByUhid.get(invoice.patientUhid);
                                        const category = getInvoiceCategory(invoice);
                                        const patientType = getPatientType(patient);

                                        return (
                                            <tr key={invoice.id} className="h-[64px] hover:bg-gray-50 transition-colors group/row">
                                                <td className="px-5 py-3 text-text-muted font-medium truncate text-center">{(page - 1) * PER_PAGE + i + 1}</td>
                                                <td className="px-5 py-3 font-bold text-primary truncate font-mono tracking-tighter">{invoice.id}</td>
                                                <td className="px-5 py-3 font-bold text-text-main truncate font-mono tracking-tighter">{invoice.patientUhid || '-'}</td>
                                                <td className="px-5 py-3 truncate">
                                                    <div className="flex min-w-0 flex-col">
                                                        <p className="font-bold text-text-main truncate text-[13px] leading-tight mb-0.5">{patient?.name || (invoice.patientUhid === 'Walk-in' ? 'Walk-in Patient' : 'Unknown Patient')}</p>
                                                        <p className="text-[10px] text-text-muted font-bold uppercase tracking-tight truncate">{invoice.date || '-'}</p>
                                                    </div>
                                                </td>
                                                <td className="px-5 py-3 text-text-muted truncate">{patient?.doctor || invoice.billedBy || '-'}</td>
                                                <td className="px-5 py-3 text-center">
                                                    <span className={`inline-block px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider ${patientType === 'Inpatient' ? 'bg-blue-100 text-blue-700' : patientType === 'Outpatient' ? 'bg-green-100 text-green-700' : 'bg-gray-100 text-gray-600'}`}>{patientType}</span>
                                                </td>
                                                <td className="px-5 py-3 text-center">
                                                    <span className={`inline-block px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider ${sourceTypeBadge[category]}`}>
                                                        {sourceTypeLabels[category]}
                                                    </span>
                                                </td>
                                                <td className="px-5 py-3 text-center text-text-muted font-semibold truncate">{invoice.paymentMethod || '-'}</td>
                                                <td className="px-5 py-3 text-right font-black text-text-main truncate">{formatInvoiceCurrency(invoice.total).replace('INR ', 'Rs ')}</td>
                                                <td className="px-5 py-3 text-center">
                                                    <div className="inline-flex items-center justify-center gap-1">
                                                        <button
                                                            type="button"
                                                            title="Print invoice"
                                                            aria-label={`Print invoice ${invoice.id}`}
                                                            onClick={() => openPrintableInvoice(invoice)}
                                                            className="h-8 w-8 inline-flex items-center justify-center rounded-lg text-gray-400 hover:text-primary hover:bg-primary/10 transition-colors"
                                                        >
                                                            <span className="material-icons-outlined text-[18px]">print</span>
                                                        </button>
                                                        <button
                                                            type="button"
                                                            title="View patient"
                                                            aria-label={`View patient for invoice ${invoice.id}`}
                                                            disabled={!patient}
                                                            onClick={() => patient && navigate(`/patients/${patient.uhid}`)}
                                                            className="h-8 w-8 inline-flex items-center justify-center rounded-lg text-gray-400 hover:text-gray-700 hover:bg-gray-100 transition-colors disabled:opacity-30 disabled:cursor-not-allowed"
                                                        >
                                                            <span className="material-icons-outlined text-[18px]">visibility</span>
                                                        </button>
                                                    </div>
                                                </td>
                                            </tr>
                                        );
                                    })}
                                    {displayInvoices.length > 0 && displayInvoices.length < PER_PAGE && (
                                        <tr className="flex-1 border-0 border-transparent"></tr>
                                    )}
                                    {displayInvoices.length === 0 && (
                                        <tr>
                                            <td colSpan={10} className="h-[420px] px-6 py-8 text-center align-middle">
                                                <EmptyState
                                                    variant="table"
                                                    icon="receipt_long"
                                                    title="No Bills Found"
                                                    description="There is no invoice data available for this search filter."
                                                />
                                            </td>
                                        </tr>
                                    )}
                                </tbody>
                            </table>
                        </div>
                        <Pagination page={page} total={invoiceRows.length} perPage={PER_PAGE} onChange={setPage} />
                    </div>
                </section>
            </div>

            <Modal
                open={!!printInvoice}
                onClose={() => setPrintInvoice(null)}
                title="Invoice Preview"
                size="lg"
                footer={(
                    <>
                        <button
                            type="button"
                            onClick={() => setPrintInvoice(null)}
                            className="px-4 py-2 rounded-lg border border-border-light text-sm font-medium text-text-muted hover:bg-gray-50"
                        >
                            Close
                        </button>
                        <button
                            type="button"
                            onClick={() => window.print()}
                            className="px-5 py-2 rounded-lg bg-primary text-white text-sm font-semibold hover:bg-primary-dark flex items-center gap-1.5"
                        >
                            <span className="material-icons-outlined text-lg">print</span>
                            Print
                        </button>
                    </>
                )}
            >
                {printInvoice && <PrintableInvoice invoice={printInvoice} />}
            </Modal>
        </BillingFinanceWrapper>
    );
}
