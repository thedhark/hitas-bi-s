import { useEffect, useMemo, useState, type MouseEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import BillingPosModal from '../components/billing/BillingPosModal';
import EmptyState from '../components/ui/EmptyState';
import Modal from '../components/ui/Modal';
import ConfirmDialog from '../components/ui/ConfirmDialog';
import Pagination from '../components/ui/Pagination';
import PrintPreviewFrame from '../components/ui/PrintPreviewFrame';
import PrintableInvoice from '../components/ui/PrintableInvoice';
import { ButtonBusyDots } from '../components/ui/Button';
import { useDataStore, genInvoiceId, skipNextBackendStateSync, type Invoice, type InvoiceItem, type Patient, type UnbilledCharge } from '../context/dataStore';
import { usePermissions } from '../context/permissions';
import { useToast } from '../components/ui/Toast';
import { usePrintPreviewHmrVersion } from '../hooks/usePrintPreviewHmrVersion';
import { createPrintableInvoiceFromRecord, formatInvoiceCurrency, type PrintableInvoiceData } from '../utils/printableInvoice';
import { createInvoice as createInvoiceRequest, deleteInvoice as deleteInvoiceRequest, deleteUnbilledCharge as deleteUnbilledChargeRequest, settleUnbilledCharges, updateInvoice as updateInvoiceRequest } from '../utils/api';
import { sanitizeDownloadName } from '../utils/downloads';
import { getBillingTabLabel, getServiceTypeLabel } from '../utils/serviceLabels';

const PER_PAGE = 10;
const billingTabs = ['unbilled', 'lab', 'consultation', 'pharmacy', 'all'] as const;
type BillingTab = (typeof billingTabs)[number];

const sourceTypeBadge: Record<InvoiceItem['sourceType'], string> = {
    pharmacy: 'bg-emerald-100 text-emerald-700',
    lab: 'bg-sky-100 text-sky-700',
    consultation: 'bg-blue-100 text-blue-700',
    room: 'bg-amber-100 text-amber-700',
    surgery: 'bg-purple-100 text-purple-700',
    other: 'bg-slate-100 text-slate-600'
};

const paymentMethodOptions = ['Cash', 'UPI', 'Card', 'Bank', 'Cheque'] as const;

const getSourceTypeBadge = (sourceType: InvoiceItem['sourceType']) => sourceTypeBadge[sourceType] || sourceTypeBadge.other;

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

type BillingRow = {
    kind: 'invoice' | 'charge';
    id: string;
    patientUhid: string;
    date: string;
    doctorLabel: string;
    patientType: string;
    category: InvoiceItem['sourceType'];
    amount: number;
    paymentLabel: string;
    searchStatus: string;
    invoice?: Invoice;
    charge?: UnbilledCharge;
};

export default function BillingPage() {
    const { state, dispatch } = useDataStore();
    const navigate = useNavigate();
    const { addToast } = useToast();
    const { create: canCreateInvoices, update: canUpdateInvoices, delete: canDeleteInvoices } = usePermissions('billing');
    const [search, setSearch] = useState('');
    const [page, setPage] = useState(1);
    const [activeTab, setActiveTab] = useState<BillingTab>('all');
    const [printInvoice, setPrintInvoice] = useState<PrintableInvoiceData | null>(null);
    const [editingInvoice, setEditingInvoice] = useState<Invoice | null>(null);
    const [deleteTarget, setDeleteTarget] = useState<Invoice | null>(null);
    const [billingChargeTarget, setBillingChargeTarget] = useState<UnbilledCharge | null>(null);
    const [deleteChargeTarget, setDeleteChargeTarget] = useState<UnbilledCharge | null>(null);
    const [invoiceDraft, setInvoiceDraft] = useState<Invoice | null>(null);
    const [chargeBillingDraft, setChargeBillingDraft] = useState({
        date: new Date().toISOString().split('T')[0],
        paymentMethod: 'Cash',
        billedBy: '',
        description: '',
        amount: '',
    });
    const [isSavingInvoice, setIsSavingInvoice] = useState(false);
    const [isDeletingInvoice, setIsDeletingInvoice] = useState(false);
    const [isBillingCharge, setIsBillingCharge] = useState(false);
    const [isDeletingCharge, setIsDeletingCharge] = useState(false);
    const [actionMenuOpen, setActionMenuOpen] = useState<string | null>(null);
    const [actionMenuPosition, setActionMenuPosition] = useState({ top: 0, left: 0, openUp: false });
    const printPreviewHmrVersion = usePrintPreviewHmrVersion();
    const getSourceTypeLabel = (sourceType: InvoiceItem['sourceType']) => getServiceTypeLabel(sourceType, state.hospitalConfig);
    const getTabLabel = (tab: BillingTab) => getBillingTabLabel(tab, state.hospitalConfig);

    const patientByUhid = useMemo(() => {
        const map = new Map<string, Patient>();
        (state.patients || []).forEach(patient => map.set(patient.uhid, patient));
        return map;
    }, [state.patients]);

    const billingRows = useMemo(() => {
        const term = search.trim().toLowerCase();

        const invoiceRows: BillingRow[] = [...(state.invoices || [])].map((invoice) => {
            const patient = patientByUhid.get(invoice.patientUhid);
            const category = getInvoiceCategory(invoice);
            return {
                kind: 'invoice',
                id: invoice.id,
                patientUhid: invoice.patientUhid,
                date: invoice.date || '',
                doctorLabel: patient?.doctor || invoice.billedBy || '-',
                patientType: getPatientType(patient),
                category,
                amount: invoice.total,
                paymentLabel: invoice.paymentMethod || '-',
                searchStatus: invoice.status || 'paid',
                invoice,
            };
        });

        const chargeRows: BillingRow[] = [...(state.unbilledCharges || [])]
            .filter((charge) => charge.status !== 'settled')
            .map((charge) => {
                const patient = patientByUhid.get(charge.patientUhid);
                const normalizedStatus = charge.status === 'transferred' ? 'Transferred' : 'Pending';
                return {
                    kind: 'charge',
                    id: charge.id,
                    patientUhid: charge.patientUhid,
                    date: charge.date || '',
                    doctorLabel: patient?.doctor || charge.department || '-',
                    patientType: getPatientType(patient),
                    category: charge.sourceType || 'other',
                    amount: charge.amount,
                    paymentLabel: normalizedStatus,
                    searchStatus: normalizedStatus,
                    charge,
                };
            });

        return [...invoiceRows, ...chargeRows]
            .sort((a, b) => {
                const dateDiff = new Date(b.date || '').getTime() - new Date(a.date || '').getTime();
                return dateDiff || String(b.id).localeCompare(String(a.id), undefined, { numeric: true });
            })
            .filter((row) => {
                const patient = patientByUhid.get(row.patientUhid);
                const haystack = [
                    row.id,
                    row.patientUhid,
                    patient?.name,
                    row.doctorLabel,
                    row.patientType,
                    getServiceTypeLabel(row.category, state.hospitalConfig),
                    row.paymentLabel,
                    row.searchStatus,
                    row.charge?.description,
                ].join(' ').toLowerCase();

                return !term || haystack.includes(term);
            });
    }, [patientByUhid, search, state.hospitalConfig, state.invoices, state.unbilledCharges]);

    const filteredRows = useMemo(() => {
        if (activeTab === 'unbilled') {
            return billingRows.filter((row) => row.kind === 'charge' && row.charge && row.charge.status !== 'settled');
        }
        if (activeTab === 'all') return billingRows;
        return billingRows.filter((row) => row.category === activeTab);
    }, [activeTab, billingRows]);

    const displayRows = filteredRows.slice((page - 1) * PER_PAGE, page * PER_PAGE);
    const isUnbilledView = activeTab === 'unbilled';

    useEffect(() => {
        setPage(1);
        setActionMenuOpen(null);
    }, [activeTab, search]);

    useEffect(() => {
        setInvoiceDraft(editingInvoice ? { ...editingInvoice } : null);
    }, [editingInvoice]);

    useEffect(() => {
        if (!billingChargeTarget) return;
        setChargeBillingDraft({
            date: new Date().toISOString().split('T')[0],
            paymentMethod: 'Cash',
            billedBy: state.currentUser?.name || 'System Admin',
            description: billingChargeTarget.description || '',
            amount: String(Number(billingChargeTarget.amount || 0).toFixed(2)),
        });
    }, [billingChargeTarget?.id]);

    const openPrintableInvoice = (invoice: Invoice) => {
        const patient = patientByUhid.get(invoice.patientUhid);
        const firstItem = invoice.items?.[0];
        const printableSource = invoice as Invoice & { patientName?: string; patient?: string };
        setPrintInvoice(createPrintableInvoiceFromRecord(invoice, {
            patientName: printableSource.patientName || patient?.name || printableSource.patient || (invoice.patientUhid === 'Walk-in' ? 'Walk-in Patient' : 'Unknown Patient'),
            uhid: invoice.patientUhid || 'N/A',
            patientPhone: patient?.phone || '',
            patientSex: patient?.gender || '',
            patientAge: patient?.age,
            doctorName: patient?.doctor || invoice.billedBy || '',
            department: firstItem?.sourceType === 'consultation'
                ? 'General'
                : firstItem?.sourceType
                    ? firstItem.sourceType.charAt(0).toUpperCase() + firstItem.sourceType.slice(1)
                    : 'General',
            visitType: patient?.status === 'admitted' ? 'IP' : 'OP',
            paymentMode: invoice.paymentMethod,
        }));
    };
    const handleDownloadInvoice = (invoice: Invoice) => {
        openPrintableInvoice(invoice);
    };

    const toggleActionMenu = (event: MouseEvent<HTMLButtonElement>, rowKey: string, openUp: boolean) => {
        event.stopPropagation();
        if (actionMenuOpen === rowKey) {
            setActionMenuOpen(null);
            return;
        }

        const rect = event.currentTarget.getBoundingClientRect();
        const menuWidth = 220;
        const viewportPadding = 8;
        const left = Math.min(
            Math.max(viewportPadding, rect.right - menuWidth),
            window.innerWidth - menuWidth - viewportPadding
        );

        setActionMenuPosition({
            top: openUp ? rect.top : rect.bottom,
            left,
            openUp,
        });
        setActionMenuOpen(rowKey);
    };

    const closeActionMenu = () => {
        setActionMenuOpen(null);
    };

    const handleViewBillingRecord = (row: BillingRow, patient?: Patient) => {
        if (row.kind === 'invoice' && row.invoice) {
            openPrintableInvoice(row.invoice);
            closeActionMenu();
            return;
        }

        if (patient) {
            closeActionMenu();
            navigate(`/patients/${patient.uhid}`);
        }
    };

    const reopenLinkedChargesLocally = (invoice: Invoice, reopenedChargeIds: string[]) => {
        const reopenedIds = new Set(reopenedChargeIds.filter(Boolean));
        if (reopenedIds.size > 0) {
            reopenedIds.forEach((chargeId) => {
                dispatch({ type: 'UPDATE_UNBILLED_CHARGE', payload: { id: chargeId, status: 'pending' } });
            });
            return;
        }

        const sourceIds = new Set((invoice.items || []).map(item => String(item.sourceId || '').trim()).filter(Boolean));
        (state.unbilledCharges || []).forEach((charge) => {
            if (sourceIds.has(String(charge.sourceId || '').trim())) {
                dispatch({ type: 'UPDATE_UNBILLED_CHARGE', payload: { id: charge.id, status: 'pending' } });
            }
        });
    };

    const handleSaveInvoice = async () => {
        if (!editingInvoice || !invoiceDraft || isSavingInvoice) return;
        setIsSavingInvoice(true);
        try {
            const savedInvoice = await updateInvoiceRequest(editingInvoice.id, invoiceDraft as unknown as Record<string, unknown>);
            skipNextBackendStateSync();
            dispatch({ type: 'UPDATE_INVOICE', payload: savedInvoice });
            setEditingInvoice(null);
            addToast(`Invoice ${savedInvoice.id} updated.`, 'success');
        } catch (error) {
            addToast(error instanceof Error ? error.message : 'Unable to update invoice.', 'error');
        } finally {
            setIsSavingInvoice(false);
        }
    };

    const handleDeleteInvoice = async () => {
        if (!deleteTarget || isDeletingInvoice) return;
        setIsDeletingInvoice(true);
        try {
            const result = await deleteInvoiceRequest(deleteTarget.id);
            skipNextBackendStateSync();
            dispatch({ type: 'DELETE_INVOICE', payload: deleteTarget.id });
            reopenLinkedChargesLocally(deleteTarget, result.reopenedChargeIds);
            addToast(`Invoice ${deleteTarget.id} deleted.`, 'success');
            setDeleteTarget(null);
        } catch (error) {
            addToast(error instanceof Error ? error.message : 'Unable to delete invoice.', 'error');
        } finally {
            setIsDeletingInvoice(false);
        }
    };

    const handleBillCharge = async () => {
        if (!billingChargeTarget || isBillingCharge) return;
        const billingAmount = Number(chargeBillingDraft.amount);
        if (!Number.isFinite(billingAmount) || billingAmount <= 0) {
            addToast('Only positive-value unbilled charges can be billed.', 'error');
            return;
        }

        setIsBillingCharge(true);
        try {
            const reservedInvoiceRecords = [
                ...state.invoices,
                ...state.unbilledCharges
                    .map(charge => String(charge.sourceId || '').trim().toUpperCase())
                    .filter(sourceId => /^INV\d+$/.test(sourceId))
                    .map(id => ({ id } as Invoice))
            ];
            const invoiceId = genInvoiceId(reservedInvoiceRecords, state.hospitalConfig?.hospitalCode || 'SR');
            const linkedPharmacyOrder = billingChargeTarget.sourceType === 'pharmacy'
                ? (state.pharmacyOrders || []).find((order) => order.id === billingChargeTarget.sourceId)
                : null;
            const linkedPharmacyLineAmounts = linkedPharmacyOrder
                ? (() => {
                    const baseAmounts = linkedPharmacyOrder.items.map((item) => {
                        const linkedDrug = state.drugs.find((drug) => drug.id === item.drugId);
                        const qty = Number(item.qty || 1);
                        const rate = Number(item.rate || linkedDrug?.price || 0);
                        return Number((qty * rate).toFixed(2));
                    });
                    const baseSubtotal = baseAmounts.reduce((sum, amount) => sum + amount, 0);
                    if (baseAmounts.length === 0) return [];
                    if (baseSubtotal <= 0) {
                        return baseAmounts.map((_, idx) => idx === baseAmounts.length - 1 ? Number(billingAmount.toFixed(2)) : 0);
                    }
                    let allocated = 0;
                    return baseAmounts.map((amount, idx) => {
                        if (idx === baseAmounts.length - 1) return Number((billingAmount - allocated).toFixed(2));
                        const lineAmount = Number(((amount / baseSubtotal) * billingAmount).toFixed(2));
                        allocated += lineAmount;
                        return lineAmount;
                    });
                })()
                : [];
            const invoiceItems: InvoiceItem[] = linkedPharmacyOrder
                ? linkedPharmacyOrder.items.map((item, idx) => {
                    const linkedDrug = state.drugs.find((drug) => drug.id === item.drugId);
                    const qty = Number(item.qty || 1);
                    const amount = linkedPharmacyLineAmounts[idx] ?? 0;
                    const rate = qty > 0 ? Number((amount / qty).toFixed(2)) : amount;
                    const gstRate = item.gstRate ?? linkedDrug?.gstRate;
                    const cgstRate = item.cgstRate ?? linkedDrug?.cgstRate;
                    const sgstRate = item.sgstRate ?? linkedDrug?.sgstRate;
                    const cgstAmount = cgstRate !== undefined ? Number(((amount * Number(cgstRate || 0)) / 100).toFixed(2)) : undefined;
                    const sgstAmount = sgstRate !== undefined ? Number(((amount * Number(sgstRate || 0)) / 100).toFixed(2)) : undefined;
                    const taxAmount = gstRate !== undefined
                        ? Number(((amount * Number(gstRate || 0)) / 100).toFixed(2))
                        : cgstAmount !== undefined || sgstAmount !== undefined
                            ? Number((Number(cgstAmount || 0) + Number(sgstAmount || 0)).toFixed(2))
                            : undefined;
                    return {
                        id: `${invoiceId}-ITM-${idx + 1}`,
                        description: item.name,
                        qty,
                        rate,
                        amount,
                        hsnSac: item.hsnSac || linkedDrug?.hsnSac,
                        expiryDate: linkedDrug?.expiry,
                        gstRate,
                        cgstRate,
                        sgstRate,
                        taxAmount,
                        cgstAmount,
                        sgstAmount,
                        sourceId: billingChargeTarget.sourceId,
                        sourceType: billingChargeTarget.sourceType,
                    };
                })
                : [{
                    id: `${invoiceId}-ITM-1`,
                    description: chargeBillingDraft.description || billingChargeTarget.description,
                    qty: 1,
                    rate: Number(billingAmount.toFixed(2)),
                    amount: Number(billingAmount.toFixed(2)),
                    sourceId: billingChargeTarget.sourceId,
                    sourceType: billingChargeTarget.sourceType,
                }];
            const subtotal = Number(invoiceItems.reduce((sum, item) => sum + Number(item.amount || 0), 0).toFixed(2));
            const tax = Number(invoiceItems.reduce((sum, item) => {
                const splitTax = item.cgstAmount !== undefined || item.sgstAmount !== undefined
                    ? Number(item.cgstAmount || 0) + Number(item.sgstAmount || 0)
                    : undefined;
                const explicitTax = item.taxAmount ?? splitTax;
                if (explicitTax !== undefined && Number.isFinite(Number(explicitTax))) return sum + Number(explicitTax);
                const gstRate = Number(item.gstRate || 0);
                return sum + ((Number(item.amount || 0) * gstRate) / 100);
            }, 0).toFixed(2));
            const savedInvoice = await createInvoiceRequest({
                id: invoiceId,
                patientUhid: billingChargeTarget.patientUhid,
                journeyId: billingChargeTarget.journeyId,
                date: chargeBillingDraft.date || new Date().toISOString().split('T')[0],
                items: invoiceItems,
                subtotal,
                tax,
                discount: 0,
                total: Number((subtotal + tax).toFixed(2)),
                status: 'settled',
                paymentMethod: chargeBillingDraft.paymentMethod,
                billedBy: chargeBillingDraft.billedBy || state.currentUser?.name || 'System Admin',
            });

            await settleUnbilledCharges([billingChargeTarget.id]);
            skipNextBackendStateSync(2);
            dispatch({ type: 'ADD_INVOICE', payload: savedInvoice });
            dispatch({ type: 'SETTLE_UNBILLED_CHARGES', payload: [billingChargeTarget.id] });
            setBillingChargeTarget(null);
            addToast(`Invoice ${invoiceId} created for ${billingChargeTarget.patientUhid}.`, 'success');
        } catch (error) {
            addToast(error instanceof Error ? error.message : 'Unable to bill this charge.', 'error');
        } finally {
            setIsBillingCharge(false);
        }
    };

    const handleDeleteCharge = async () => {
        if (!deleteChargeTarget || isDeletingCharge) return;
        setIsDeletingCharge(true);
        try {
            await deleteUnbilledChargeRequest(deleteChargeTarget.id);
            skipNextBackendStateSync();
            dispatch({ type: 'REMOVE_UNBILLED_CHARGE', payload: { id: deleteChargeTarget.id } });
            addToast(`Unbilled charge ${deleteChargeTarget.id} removed.`, 'success');
            setDeleteChargeTarget(null);
        } catch (error) {
            addToast(error instanceof Error ? error.message : 'Unable to delete unbilled charge.', 'error');
        } finally {
            setIsDeletingCharge(false);
        }
    };

    return (
        <>
            <div className="w-full flex-1 h-full min-h-0">
                <div className="h-full min-h-0">
                    <BillingPosModal inline={true} />
                </div>

                <section className="mt-4">
                    <div className="overflow-x-auto no-scrollbar">
                        <div className="ui-segmented-control min-w-max">
                            {billingTabs.map((tab) => (
                                <button
                                    key={tab}
                                    type="button"
                                    onClick={() => setActiveTab(tab)}
                                    data-active={activeTab === tab}
                                    className="ui-segmented-button group"
                                >
                                    <span>{getTabLabel(tab)}</span>
                                </button>
                            ))}
                        </div>
                    </div>
                </section>

                <section className="mt-4 bg-surface-light rounded-xl shadow-sm border border-border-light overflow-hidden">
                    <div className="bg-white overflow-hidden flex flex-col">
                        <div className="h-[64px] px-5 border-b border-border-light flex items-center justify-between gap-4">
                            <h3 className="font-bold text-text-main text-lg flex items-center gap-2">
                                <span className="material-icons-outlined text-primary">{isUnbilledView ? 'pending_actions' : 'receipt_long'}</span>
                                {isUnbilledView ? 'Unbilled Register' : 'Billing Register'}
                                <span className="text-xs bg-blue-50 text-blue-700 font-medium px-2.5 py-1 rounded-full ml-2 whitespace-nowrap">{filteredRows.length} found</span>
                            </h3>
                            <div className="relative group w-[250px] md:w-[320px]">
                                <span className="material-icons-outlined absolute left-3.5 top-1/2 -translate-y-1/2 text-[20px] text-text-muted group-hover:text-primary group-focus-within:text-primary transition-colors">search</span>
                                <input
                                    type="text"
                                    placeholder={isUnbilledView ? 'Search charge, patient, UHID...' : 'Search invoice, charge, patient, UHID...'}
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
                            <table className={`w-full text-left text-sm table-fixed ${isUnbilledView ? 'min-w-[1400px]' : 'min-w-[1240px]'}`}>
                                <thead className="bg-gray-50 text-text-muted uppercase text-xs font-semibold tracking-wider h-[48px]">
                                    <tr>
                                        {(isUnbilledView
                                            ? [
                                                { label: 'S.No.', align: 'center', width: 'w-[84px]' },
                                                { label: 'Charge ID', align: 'left', width: 'w-[150px]' },
                                                { label: 'Source Ref', align: 'left', width: 'w-[150px]' },
                                                { label: 'UHID', align: 'left', width: 'w-[140px]' },
                                                { label: 'Patient Name', align: 'left', width: 'w-[200px]' },
                                                { label: 'Department / Doctor', align: 'left', width: 'w-[180px]' },
                                                { label: 'OP / IP', align: 'center', width: 'w-[120px]' },
                                                { label: 'Bill Type', align: 'center', width: 'w-[150px]' },
                                                { label: 'Status', align: 'center', width: 'w-[120px]' },
                                                { label: 'Amount', align: 'right', width: 'w-[130px]' },
                                                { label: 'Action', align: 'center', width: 'w-[176px]' }
                                            ]
                                            : [
                                                { label: 'S.No.', align: 'center', width: 'w-[84px]' },
                                                { label: 'Invoice ID', align: 'left', width: 'w-[150px]' },
                                                { label: 'UHID', align: 'left', width: 'w-[140px]' },
                                                { label: 'Patient Name', align: 'left', width: 'w-[190px]' },
                                                { label: 'Doctor Info', align: 'left', width: 'w-[180px]' },
                                                { label: 'OP / IP', align: 'center', width: 'w-[120px]' },
                                                { label: 'Bill Type', align: 'center', width: 'w-[150px]' },
                                                { label: 'Payment', align: 'center', width: 'w-[120px]' },
                                                { label: 'Amount', align: 'right', width: 'w-[130px]' },
                                                { label: 'Action', align: 'center', width: 'w-[120px]' }
                                            ]).map((col) => (
                                            <th
                                                key={col.label}
                                                className={`px-5 py-3 relative group/th select-none ${col.width} ${col.align === 'center' ? 'text-center' : col.align === 'right' ? 'text-right' : 'text-left'}`}
                                            >
                                                {col.label}
                                            </th>
                                        ))}
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-border-light">
                                    {displayRows.map((row, i) => {
                                        const patient = patientByUhid.get(row.patientUhid);
                                        const rowKey = `${row.kind}-${row.id}`;
                                        const itemLabel = row.kind === 'invoice' ? row.id : row.charge?.sourceId || row.id;
                                        const patientName = patient?.name || (row.patientUhid === 'Walk-in' ? 'Walk-in Patient' : 'Unknown Patient');
                                        const subline = row.kind === 'invoice' ? row.date || '-' : row.charge?.description || row.date || '-';
                                        const chargeStatusClass = row.paymentLabel === 'Pending'
                                            ? 'bg-amber-100 text-amber-700'
                                            : row.paymentLabel === 'Transferred'
                                                ? 'bg-sky-100 text-sky-700'
                                                : 'bg-emerald-100 text-emerald-700';

                                        return (
                                            <tr key={rowKey} className="h-[64px] hover:bg-gray-50 transition-colors group/row">
                                                <td className="px-5 py-3 text-text-muted font-medium truncate text-center">{(page - 1) * PER_PAGE + i + 1}</td>
                                                <td className="px-5 py-3 font-bold text-primary truncate font-mono tracking-tighter">{isUnbilledView ? row.id : itemLabel}</td>
                                                {isUnbilledView && (
                                                    <td className="px-5 py-3 font-bold text-text-main truncate font-mono tracking-tighter">{row.charge?.sourceId || '-'}</td>
                                                )}
                                                <td className="px-5 py-3 font-bold text-text-main truncate font-mono tracking-tighter">{row.patientUhid || '-'}</td>
                                                <td className="px-5 py-3 truncate">
                                                    <div className="flex min-w-0 flex-col">
                                                        <p className="font-bold text-text-main truncate text-[13px] leading-tight mb-0.5">{patientName}</p>
                                                        <p className="text-[10px] text-text-muted font-bold uppercase tracking-tight truncate">{subline}</p>
                                                    </div>
                                                </td>
                                                <td className="px-5 py-3 text-text-muted truncate">{row.doctorLabel}</td>
                                                <td className="px-5 py-3 text-center">
                                                    <span className={`inline-block px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider ${row.patientType === 'Inpatient' ? 'bg-blue-100 text-blue-700' : row.patientType === 'Outpatient' ? 'bg-green-100 text-green-700' : 'bg-gray-100 text-gray-600'}`}>{row.patientType}</span>
                                                </td>
                                                <td className="px-5 py-3 text-center">
                                                    <span className={`inline-block px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider ${getSourceTypeBadge(row.category)}`}>
                                                        {getSourceTypeLabel(row.category)}
                                                    </span>
                                                </td>
                                                <td className="px-5 py-3 text-center text-text-muted font-semibold truncate">
                                                    {isUnbilledView ? (
                                                        <span className={`inline-block px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider ${chargeStatusClass}`}>
                                                            {row.paymentLabel}
                                                        </span>
                                                    ) : row.paymentLabel}
                                                </td>
                                                <td className="px-5 py-3 text-right font-black text-text-main truncate">{formatInvoiceCurrency(row.amount).replace('INR ', 'Rs ')}</td>
                                                <td className="px-5 py-3 text-center">
                                                    <div className="relative inline-block text-left">
                                                        <button
                                                            type="button"
                                                            title="More actions"
                                                            aria-label={`Open actions for ${row.id}`}
                                                            aria-haspopup="menu"
                                                            aria-expanded={actionMenuOpen === rowKey}
                                                            onClick={(event) => toggleActionMenu(event, rowKey, i >= Math.max(displayRows.length - 3, 0))}
                                                            className="h-8 w-8 inline-flex items-center justify-center rounded-lg text-gray-400 hover:text-gray-700 hover:bg-gray-100 transition-colors"
                                                        >
                                                            <span className="material-icons-outlined text-[20px]">more_vert</span>
                                                        </button>

                                                        {actionMenuOpen === rowKey && (
                                                            <>
                                                                <div className="fixed inset-0 z-[6000]" onClick={(event) => { event.stopPropagation(); closeActionMenu(); }} />
                                                                <div
                                                                    role="menu"
                                                                    className="fixed z-[6100] min-w-[220px] overflow-hidden rounded-lg border border-border-light bg-white py-1 text-left shadow-xl"
                                                                    style={{
                                                                        left: `${actionMenuPosition.left}px`,
                                                                        top: `${actionMenuPosition.top}px`,
                                                                        transform: actionMenuPosition.openUp ? 'translateY(calc(-100% - 6px))' : 'translateY(6px)'
                                                                    }}
                                                                >
                                                                    {row.kind === 'invoice' && row.invoice && (
                                                                        <>
                                                                            <button
                                                                                type="button"
                                                                                role="menuitem"
                                                                                onClick={(event) => { event.stopPropagation(); handleDownloadInvoice(row.invoice as Invoice); closeActionMenu(); }}
                                                                                className="w-full flex items-center gap-2.5 px-4 py-2 text-[13px] text-gray-700 hover:bg-gray-50 transition-colors"
                                                                            >
                                                                                <span className="material-icons-outlined text-[16px] text-emerald-600">download</span>
                                                                                Download invoice
                                                                            </button>
                                                                            <button
                                                                                type="button"
                                                                                role="menuitem"
                                                                                onClick={(event) => { event.stopPropagation(); openPrintableInvoice(row.invoice as Invoice); closeActionMenu(); }}
                                                                                className="w-full flex items-center gap-2.5 px-4 py-2 text-[13px] text-gray-700 hover:bg-gray-50 transition-colors"
                                                                            >
                                                                                <span className="material-icons-outlined text-[16px] text-primary">print</span>
                                                                                Print invoice
                                                                            </button>
                                                                        </>
                                                                    )}
                                                                    <button
                                                                        type="button"
                                                                        role="menuitem"
                                                                        disabled={row.kind === 'invoice' ? !row.invoice : !patient}
                                                                        onClick={(event) => { event.stopPropagation(); handleViewBillingRecord(row, patient); }}
                                                                        className="w-full flex items-center gap-2.5 px-4 py-2 text-[13px] text-gray-700 hover:bg-gray-50 transition-colors disabled:cursor-not-allowed disabled:opacity-40"
                                                                    >
                                                                        <span className="material-icons-outlined text-[16px] text-gray-400">visibility</span>
                                                                        {row.kind === 'invoice' ? 'View invoice' : 'View patient'}
                                                                    </button>
                                                                    {isUnbilledView && row.kind === 'charge' && row.charge && canCreateInvoices && (
                                                                        <button
                                                                            type="button"
                                                                            role="menuitem"
                                                                            disabled={isBillingCharge || isDeletingCharge}
                                                                            onClick={(event) => { event.stopPropagation(); setBillingChargeTarget(row.charge || null); closeActionMenu(); }}
                                                                            className="w-full flex items-center gap-2.5 px-4 py-2 text-[13px] text-emerald-700 hover:bg-emerald-50 transition-colors disabled:cursor-not-allowed disabled:opacity-40"
                                                                        >
                                                                            <span className="material-icons-outlined text-[16px] text-emerald-600">payments</span>
                                                                            Bill this charge
                                                                        </button>
                                                                    )}
                                                                    {row.kind === 'invoice' && row.invoice && canUpdateInvoices && (
                                                                        <button
                                                                            type="button"
                                                                            role="menuitem"
                                                                            disabled={isSavingInvoice || isDeletingInvoice}
                                                                            onClick={(event) => { event.stopPropagation(); setEditingInvoice(row.invoice || null); closeActionMenu(); }}
                                                                            className="w-full flex items-center gap-2.5 px-4 py-2 text-[13px] text-gray-700 hover:bg-amber-50 transition-colors disabled:cursor-not-allowed disabled:opacity-40"
                                                                        >
                                                                            <span className="material-icons-outlined text-[16px] text-amber-600">edit</span>
                                                                            Edit invoice
                                                                        </button>
                                                                    )}
                                                                    {isUnbilledView && row.kind === 'charge' && row.charge && canDeleteInvoices && (
                                                                        <button
                                                                            type="button"
                                                                            role="menuitem"
                                                                            disabled={isBillingCharge || isDeletingCharge}
                                                                            onClick={(event) => { event.stopPropagation(); setDeleteChargeTarget(row.charge || null); closeActionMenu(); }}
                                                                            className="w-full flex items-center gap-2.5 px-4 py-2 text-[13px] text-red-600 hover:bg-red-50 transition-colors disabled:cursor-not-allowed disabled:opacity-40"
                                                                        >
                                                                            <span className="material-icons-outlined text-[16px] text-red-500">delete</span>
                                                                            Delete charge
                                                                        </button>
                                                                    )}
                                                                    {row.kind === 'invoice' && row.invoice && canDeleteInvoices && (
                                                                        <button
                                                                            type="button"
                                                                            role="menuitem"
                                                                            disabled={isSavingInvoice || isDeletingInvoice}
                                                                            onClick={(event) => { event.stopPropagation(); setDeleteTarget(row.invoice || null); closeActionMenu(); }}
                                                                            className="w-full flex items-center gap-2.5 px-4 py-2 text-[13px] text-red-600 hover:bg-red-50 transition-colors disabled:cursor-not-allowed disabled:opacity-40"
                                                                        >
                                                                            <span className="material-icons-outlined text-[16px] text-red-500">delete</span>
                                                                            Delete invoice
                                                                        </button>
                                                                    )}
                                                                </div>
                                                            </>
                                                        )}
                                                    </div>
                                                </td>
                                            </tr>
                                        );
                                    })}
                                    {displayRows.length > 0 && displayRows.length < PER_PAGE && (
                                        <tr className="flex-1 border-0 border-transparent"></tr>
                                    )}
                                    {displayRows.length === 0 && (
                                        <tr>
                                            <td colSpan={isUnbilledView ? 11 : 10} className="h-[420px] px-6 py-8 text-center align-middle">
                                                <EmptyState
                                                    variant="table"
                                                    icon={isUnbilledView ? 'pending_actions' : 'receipt_long'}
                                                    title={isUnbilledView ? 'No Unbilled Charges Found' : 'No Billing Records Found'}
                                                    description={isUnbilledView
                                                        ? 'There are no pending or transferred charges available for this search filter.'
                                                        : `There are no ${getTabLabel(activeTab).toLowerCase()} billing records available for this search filter.`}
                                                />
                                            </td>
                                        </tr>
                                    )}
                                </tbody>
                            </table>
                        </div>
                        <Pagination page={page} total={filteredRows.length} perPage={PER_PAGE} onChange={setPage} />
                    </div>
                </section>
            </div>

            {printInvoice && (
                <PrintPreviewFrame
                    key={`invoice-preview-${printPreviewHmrVersion}`}
                    title="Invoice Preview"
                    onClose={() => setPrintInvoice(null)}
                    downloadFileName={`${sanitizeDownloadName(`${printInvoice.invoiceId || printInvoice.uhid || 'invoice'}_${printInvoice.patientName || 'patient'}`)}.html`}
                    onDownloadPdf={() => window.print()}
                >
                    <PrintableInvoice invoice={printInvoice} />
                </PrintPreviewFrame>
            )}

            <Modal
                open={!!editingInvoice && !!invoiceDraft}
                onClose={() => setEditingInvoice(null)}
                title={editingInvoice ? `Edit Invoice ${editingInvoice.id}` : 'Edit Invoice'}
                size="md"
                footer={(
                    <>
                        <button type="button" disabled={isSavingInvoice} onClick={() => setEditingInvoice(null)} className="px-4 py-2 rounded-lg border border-border-light text-sm font-medium text-text-muted hover:bg-gray-50 transition-colors disabled:opacity-50 disabled:cursor-not-allowed">Cancel</button>
                        <button type="button" disabled={isSavingInvoice} aria-busy={isSavingInvoice || undefined} onClick={() => void handleSaveInvoice()} className={`inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg bg-primary text-white text-sm font-semibold hover:bg-primary-dark transition-colors disabled:opacity-70 disabled:cursor-not-allowed ${isSavingInvoice ? 'btn-busy' : ''}`}>{isSavingInvoice ? 'Saving changes' : 'Save Changes'}{isSavingInvoice && <ButtonBusyDots />}</button>
                    </>
                )}
            >
                {invoiceDraft && (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        <div className="md:col-span-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
                            Edits update invoice metadata only. Linked billing items stay attached to this invoice unless you delete it.
                        </div>
                        <label className="block">
                            <span className="text-xs font-bold uppercase tracking-wider text-text-muted">Invoice ID</span>
                            <input value={invoiceDraft.id} readOnly className="mt-1 h-10 w-full rounded-lg border border-border-light bg-gray-50 px-3 text-sm text-text-main" />
                        </label>
                        <label className="block">
                            <span className="text-xs font-bold uppercase tracking-wider text-text-muted">UHID</span>
                            <input value={invoiceDraft.patientUhid} readOnly className="mt-1 h-10 w-full rounded-lg border border-border-light bg-gray-50 px-3 text-sm text-text-main" />
                        </label>
                        <label className="block">
                            <span className="text-xs font-bold uppercase tracking-wider text-text-muted">Date</span>
                            <input type="date" value={invoiceDraft.date || ''} onChange={(e) => setInvoiceDraft((current) => current ? { ...current, date: e.target.value } : current)} className="mt-1 h-10 w-full rounded-lg border border-border-light px-3 text-sm text-text-main" />
                        </label>
                        <label className="block">
                            <span className="text-xs font-bold uppercase tracking-wider text-text-muted">Status</span>
                            <select value={invoiceDraft.status} onChange={(e) => setInvoiceDraft((current) => current ? { ...current, status: e.target.value as Invoice['status'] } : current)} className="mt-1 h-10 w-full rounded-lg border border-border-light px-3 text-sm text-text-main bg-white">
                                <option value="draft">Draft</option>
                                <option value="pending">Pending</option>
                                <option value="settled">Settled</option>
                            </select>
                        </label>
                        <label className="block">
                            <span className="text-xs font-bold uppercase tracking-wider text-text-muted">Payment Method</span>
                            <input value={invoiceDraft.paymentMethod || ''} onChange={(e) => setInvoiceDraft((current) => current ? { ...current, paymentMethod: e.target.value } : current)} className="mt-1 h-10 w-full rounded-lg border border-border-light px-3 text-sm text-text-main" />
                        </label>
                        <label className="block">
                            <span className="text-xs font-bold uppercase tracking-wider text-text-muted">Billed By</span>
                            <input value={invoiceDraft.billedBy || ''} onChange={(e) => setInvoiceDraft((current) => current ? { ...current, billedBy: e.target.value } : current)} className="mt-1 h-10 w-full rounded-lg border border-border-light px-3 text-sm text-text-main" />
                        </label>
                        <label className="block">
                            <span className="text-xs font-bold uppercase tracking-wider text-text-muted">Subtotal</span>
                            <input type="number" min="0" step="0.01" value={invoiceDraft.subtotal} onChange={(e) => setInvoiceDraft((current) => current ? { ...current, subtotal: Number(e.target.value || 0) } : current)} className="mt-1 h-10 w-full rounded-lg border border-border-light px-3 text-sm text-text-main" />
                        </label>
                        <label className="block">
                            <span className="text-xs font-bold uppercase tracking-wider text-text-muted">Tax</span>
                            <input type="number" min="0" step="0.01" value={invoiceDraft.tax} onChange={(e) => setInvoiceDraft((current) => current ? { ...current, tax: Number(e.target.value || 0) } : current)} className="mt-1 h-10 w-full rounded-lg border border-border-light px-3 text-sm text-text-main" />
                        </label>
                        <label className="block">
                            <span className="text-xs font-bold uppercase tracking-wider text-text-muted">Discount</span>
                            <input type="number" min="0" step="0.01" value={invoiceDraft.discount} onChange={(e) => setInvoiceDraft((current) => current ? { ...current, discount: Number(e.target.value || 0) } : current)} className="mt-1 h-10 w-full rounded-lg border border-border-light px-3 text-sm text-text-main" />
                        </label>
                        <label className="block">
                            <span className="text-xs font-bold uppercase tracking-wider text-text-muted">Total</span>
                            <input type="number" min="0" step="0.01" value={invoiceDraft.total} onChange={(e) => setInvoiceDraft((current) => current ? { ...current, total: Number(e.target.value || 0) } : current)} className="mt-1 h-10 w-full rounded-lg border border-border-light px-3 text-sm text-text-main" />
                        </label>
                        <div className="md:col-span-2">
                            <p className="text-xs font-bold uppercase tracking-wider text-text-muted">Invoice Items</p>
                            <div className="mt-2 rounded-xl border border-border-light overflow-hidden">
                                {(invoiceDraft.items || []).map((item) => (
                                    <div key={item.id} className="grid grid-cols-[1fr_auto] gap-3 px-4 py-3 border-b last:border-b-0 border-border-light bg-white">
                                        <div>
                                            <p className="text-sm font-semibold text-text-main">{item.description}</p>
                                            <p className="text-[11px] text-text-muted uppercase tracking-wider">{getSourceTypeLabel(item.sourceType)} {item.qty ? `| Qty ${item.qty}` : ''}</p>
                                        </div>
                                        <div className="text-sm font-bold text-text-main self-center">{formatInvoiceCurrency(item.amount).replace('INR ', 'Rs ')}</div>
                                    </div>
                                ))}
                            </div>
                        </div>
                    </div>
                )}
            </Modal>

            <Modal
                open={!!billingChargeTarget}
                onClose={() => setBillingChargeTarget(null)}
                title={billingChargeTarget ? `Bill Charge ${billingChargeTarget.id}` : 'Bill Charge'}
                size="md"
                footer={(
                    <>
                        <button type="button" disabled={isBillingCharge} onClick={() => setBillingChargeTarget(null)} className="px-4 py-2 rounded-lg border border-border-light text-sm font-medium text-text-muted hover:bg-gray-50 transition-colors disabled:opacity-50 disabled:cursor-not-allowed">Cancel</button>
                        <button type="button" disabled={isBillingCharge} aria-busy={isBillingCharge || undefined} onClick={() => void handleBillCharge()} className={`inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg bg-primary text-white text-sm font-semibold hover:bg-primary-dark transition-colors disabled:opacity-70 disabled:cursor-not-allowed ${isBillingCharge ? 'btn-busy' : ''}`}>{isBillingCharge ? 'Creating invoice' : 'Create Invoice'}{isBillingCharge && <ButtonBusyDots />}</button>
                    </>
                )}
            >
                {billingChargeTarget && (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        <div className="md:col-span-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900">
                            This action converts the selected unbilled charge into a settled invoice and removes it from the pending queue.
                        </div>
                        <label className="block">
                            <span className="text-xs font-bold uppercase tracking-wider text-text-muted">Charge ID</span>
                            <input value={billingChargeTarget.id} readOnly className="mt-1 h-10 w-full rounded-lg border border-border-light bg-gray-50 px-3 text-sm text-text-main" />
                        </label>
                        <label className="block">
                            <span className="text-xs font-bold uppercase tracking-wider text-text-muted">Source Ref</span>
                            <input value={billingChargeTarget.sourceId || '-'} readOnly className="mt-1 h-10 w-full rounded-lg border border-border-light bg-gray-50 px-3 text-sm text-text-main" />
                        </label>
                        <label className="block">
                            <span className="text-xs font-bold uppercase tracking-wider text-text-muted">UHID</span>
                            <input value={billingChargeTarget.patientUhid} readOnly className="mt-1 h-10 w-full rounded-lg border border-border-light bg-gray-50 px-3 text-sm text-text-main" />
                        </label>
                        <label className="block">
                            <span className="text-xs font-bold uppercase tracking-wider text-text-muted">Bill Type</span>
                            <input value={getSourceTypeLabel(billingChargeTarget.sourceType)} readOnly className="mt-1 h-10 w-full rounded-lg border border-border-light bg-gray-50 px-3 text-sm text-text-main" />
                        </label>
                        <label className="block md:col-span-2">
                            <span className="text-xs font-bold uppercase tracking-wider text-text-muted">Description</span>
                            <textarea value={chargeBillingDraft.description} onChange={(e) => setChargeBillingDraft((current) => ({ ...current, description: e.target.value }))} className="mt-1 min-h-[88px] w-full rounded-lg border border-border-light px-3 py-2 text-sm text-text-main resize-none" />
                        </label>
                        <label className="block">
                            <span className="text-xs font-bold uppercase tracking-wider text-text-muted">Invoice Date</span>
                            <input type="date" value={chargeBillingDraft.date} onChange={(e) => setChargeBillingDraft((current) => ({ ...current, date: e.target.value }))} className="mt-1 h-10 w-full rounded-lg border border-border-light px-3 text-sm text-text-main" />
                        </label>
                        <label className="block">
                            <span className="text-xs font-bold uppercase tracking-wider text-text-muted">Payment Method</span>
                            <select value={chargeBillingDraft.paymentMethod} onChange={(e) => setChargeBillingDraft((current) => ({ ...current, paymentMethod: e.target.value }))} className="mt-1 h-10 w-full rounded-lg border border-border-light px-3 text-sm text-text-main bg-white">
                                {paymentMethodOptions.map((option) => (
                                    <option key={option} value={option}>{option}</option>
                                ))}
                            </select>
                        </label>
                        <label className="block">
                            <span className="text-xs font-bold uppercase tracking-wider text-text-muted">Billed By</span>
                            <input value={chargeBillingDraft.billedBy} onChange={(e) => setChargeBillingDraft((current) => ({ ...current, billedBy: e.target.value }))} className="mt-1 h-10 w-full rounded-lg border border-border-light px-3 text-sm text-text-main" />
                        </label>
                        <label className="block">
                            <span className="text-xs font-bold uppercase tracking-wider text-text-muted">Amount</span>
                            <input
                                type="number"
                                min="0"
                                step="0.01"
                                value={chargeBillingDraft.amount}
                                onChange={(e) => setChargeBillingDraft((current) => ({ ...current, amount: e.target.value }))}
                                className="mt-1 h-10 w-full rounded-lg border border-border-light px-3 text-sm font-bold text-text-main"
                            />
                        </label>
                    </div>
                )}
            </Modal>

            <ConfirmDialog
                open={!!deleteTarget}
                onClose={() => setDeleteTarget(null)}
                onConfirm={() => { void handleDeleteInvoice(); }}
                title="Delete Invoice"
                message={`Delete invoice ${deleteTarget?.id}? Linked charges will be reopened for billing.`}
                confirmLabel="Delete Invoice"
                confirmLoadingLabel="Deleting invoice"
                confirmDisabled={isDeletingInvoice}
            />

            <ConfirmDialog
                open={!!deleteChargeTarget}
                onClose={() => setDeleteChargeTarget(null)}
                onConfirm={() => { void handleDeleteCharge(); }}
                title="Delete Unbilled Charge"
                message={`Delete unbilled charge ${deleteChargeTarget?.id}? This removes it from the pending billing queue.`}
                confirmLabel="Delete Charge"
                confirmLoadingLabel="Deleting charge"
                confirmDisabled={isDeletingCharge}
            />
        </>
    );
}
