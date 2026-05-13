import { useState, useEffect, useRef } from 'react';
import { useDataStore, genId, skipNextBackendStateSync, type Drug, type PharmacyOrder, type UnbilledCharge } from '../context/dataStore';
import Modal from '../components/ui/Modal';
import { ButtonBusyDots } from '../components/ui/Button';
import ConfirmDialog from '../components/ui/ConfirmDialog';
import Pagination from '../components/ui/Pagination';
import EmptyState from '../components/ui/EmptyState';
import { FormField, FormInput, FormSelect, FormSection, FormRow, FormSearchSelect } from '../components/ui/form';
import { useFormValidation } from '../hooks/useFormValidation';
import { useToast } from '../components/ui/Toast';
import { usePermissions } from '../context/permissions';
import PrintablePharmacyReceipt, { type ReceiptData, type ReceiptItem } from '../components/ui/PrintablePharmacyReceipt';
import PrintablePrescription from '../components/ui/PrintablePrescription';
import { useSearchParams } from 'react-router-dom';
import { useBackendPreference } from '../hooks/useBackendPreference';
import { createDrug, createPharmacyOrder, createPurchaseOrder, createUnbilledCharge, updateDrug as updateDrugRequest, updatePharmacyOrder as updatePharmacyOrderRequest } from '../utils/api';
import { getDrugExpiryMeta, getDrugInventoryMeta } from '../utils/inventoryStatus';
import { toLocalIsoDate } from '../utils/dates';

function getStockStatus(d: Drug): { label: string; color: string } {
    const meta = getDrugInventoryMeta(d);
    if (meta.expired) return { label: 'Expired', color: 'text-red-700' };
    if (meta.outOfStock) return { label: 'Out of Stock', color: 'text-rose-700' };
    if (meta.lowStock) return { label: 'Low Stock', color: 'text-amber-700' };
    return { label: 'In Stock', color: 'text-green-600' };
}

function getExpiryStatus(expiry: string): { label: string; color: string; bg: string } {
    const meta = getDrugExpiryMeta(expiry);
    if (meta.state === 'expired') return { label: meta.label, color: 'text-red-700', bg: 'bg-red-50 border-red-200' };
    if (meta.state === 'expiring-30') return { label: meta.label, color: 'text-amber-700', bg: 'bg-amber-50 border-amber-200' };
    if (meta.state === 'expiring-90') return { label: meta.label, color: 'text-orange-700', bg: 'bg-orange-50 border-orange-200' };
    if (meta.state === 'good') return { label: meta.label, color: 'text-green-700', bg: 'bg-green-50 border-green-200' };
    return { label: meta.label, color: 'text-gray-500', bg: 'bg-gray-100 border-gray-200' };
}

const asIsoDateKey = (value?: string) => {
    if (!value) return '';
    if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return value;
    const parsed = new Date(value);
    if (!Number.isFinite(parsed.getTime())) return '';
    return `${parsed.getFullYear()}-${String(parsed.getMonth() + 1).padStart(2, '0')}-${String(parsed.getDate()).padStart(2, '0')}`;
};

const displayNumericInput = (value: number | string | null | undefined) => {
    if (value === '' || value === null || value === undefined) return '';
    const numeric = typeof value === 'number' ? value : Number(value);
    return Number.isFinite(numeric) && numeric === 0 ? '' : String(value);
};

const categories = ['All', 'Analgesic', 'Antibiotic', 'Rehydration', 'Obstetric', 'Supplement', 'Vaccine', 'Antiseptic'];
const gstSlabs = [0, 2.5, 5, 12, 18, 28];

const normalizeGstRate = (value: unknown) => {
    const numeric = Number(value);
    if (!Number.isFinite(numeric)) return 5;
    return Math.min(100, Math.max(0, numeric));
};

const normalizeTaxComponentRate = (value: unknown) => {
    const numeric = Number(value);
    if (!Number.isFinite(numeric)) return 0;
    return Math.min(100, Math.max(0, numeric));
};

const getDrugGstRate = (drug?: Pick<Drug, 'gstRate'> | null) => normalizeGstRate(drug?.gstRate ?? 5);
const splitGstRate = (gstRate: number) => Number((normalizeGstRate(gstRate) / 2).toFixed(2));
const combineGstSplit = (cgstRate: unknown, sgstRate: unknown) => Number((normalizeTaxComponentRate(cgstRate) + normalizeTaxComponentRate(sgstRate)).toFixed(2));
const getDrugTaxSplit = (drug?: Pick<Drug, 'gstRate' | 'cgstRate' | 'sgstRate'> | null) => {
    const fallbackGstRate = getDrugGstRate(drug);
    const fallbackSplit = splitGstRate(fallbackGstRate);
    const cgstRate = normalizeTaxComponentRate(drug?.cgstRate ?? fallbackSplit);
    const sgstRate = normalizeTaxComponentRate(drug?.sgstRate ?? fallbackSplit);
    return { gstRate: combineGstSplit(cgstRate, sgstRate) || fallbackGstRate, cgstRate, sgstRate };
};

const emptyDrug: Omit<Drug, 'id'> = {
    name: '', generic: '', category: '', hsnSac: '', tags: [], gstRate: 5, cgstRate: 2.5, sgstRate: 2.5, stock: 0, unit: 'tablets', reorderLevel: 20, price: 0, incomingPrice: 0, expiry: '', supplier: '', batchNo: '',
};

// â”€â”€â”€ Dispensing history data â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
const HISTORY_PER_PAGE = 10;
const INVENTORY_PER_PAGE = 10;

type PharmTab = 'dashboard' | 'inventory' | 'orders' | 'dispense' | 'procurement' | 'ledger' | 'history';
type AlertControlMode = 'snooze' | 'dismiss';
type AlertKind = 'lowStock' | 'expiry';
type AlertControlEntry = {
    mode: AlertControlMode;
    until?: string;
    expirySnapshot?: string;
    updatedAt: string;
};
type AlertControlMap = Record<string, Partial<Record<AlertKind, AlertControlEntry>>>;
const PHARMACY_ALERT_CONTROL_KEY = 'pharmacy_alert_controls_v1';

export default function PharmacyPage() {
    const { state, dispatch } = useDataStore();
    const { create: canCreate, update: canUpdate, delete: canDelete } = usePermissions('pharmacy');
    const [searchParams] = useSearchParams();
    const drugs = state.drugs;
    const patients = state.patients;
    const pharmacists = state.staff.filter(s => s.role.toLowerCase().includes('pharmacist') || s.department.toLowerCase().includes('pharmacy'));

    const [activeTab, setActiveTab] = useState<PharmTab>('dashboard');
    const [search, setSearch] = useState('');
    const [catFilter, setCatFilter] = useState('All');
    const [stockFilter, setStockFilter] = useState<'all' | 'low' | 'in'>('all');
    const [expiryFilter, setExpiryFilter] = useState<'all' | 'expired' | 'expiring-soon' | 'good'>('all');
    const [supplierFilter, setSupplierFilter] = useState('All');
    const [batchSearch, setBatchSearch] = useState('');
    const [inventoryPage, setInventoryPage] = useState(1);
    const [sortField, setSortField] = useState<keyof Drug | 'none'>('none');
    const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('asc');
    const { value: alertControls, setValue: setAlertControls } = useBackendPreference<AlertControlMap>(PHARMACY_ALERT_CONTROL_KEY, {});

    const [showForm, setShowForm] = useState(false);
    const [editingDrug, setEditingDrug] = useState<Drug | null>(null);
    const [form, setForm] = useState(emptyDrug);
    const [deleteTarget, setDeleteTarget] = useState<Drug | null>(null);
    const [isSavingDrug, setIsSavingDrug] = useState(false);
    const [isDispensingBill, setIsDispensingBill] = useState(false);
    const [isCompletingSale, setIsCompletingSale] = useState(false);
    const [fulfillingOrderId, setFulfillingOrderId] = useState<string | null>(null);

    // Dispense form state
    const [showDispense, setShowDispense] = useState(false);
    const [dispensePatient, setDispensePatient] = useState('');
    const [dispensedBy, setDispensedBy] = useState('');

    const [historyPage, setHistoryPage] = useState(1);
    const [ledgerPage, setLedgerPage] = useState(1);
    const [procurementPage, setProcurementPage] = useState(1);
    const [ordersPage, setOrdersPage] = useState(1);
    const [dispenseItems, setDispenseItems] = useState<{ drugId: string; qty: number }[]>([{ drugId: '', qty: 1 }]);

    // ———————————————————————————————————————— New POS State ————————————————————————————————————————
    const [posCart, setPosCart] = useState<ReceiptItem[]>([]);
    const [posPatientId, setPosPatientId] = useState('');
    const [posSaleType, setPosSaleType] = useState('Walk-in');
    const [posDoctor, setPosDoctor] = useState('');
    const [posPaymentMethod, setPosPaymentMethod] = useState('Cash');
    const [posDiscount, setPosDiscount] = useState(0);
    const [receiptData, setReceiptData] = useState<ReceiptData | null>(null);
    const [prescriptionPrintOrder, setPrescriptionPrintOrder] = useState<PharmacyOrder | null>(null);
    const [posSearch, setPosSearch] = useState('');
    const [viewingDrug, setViewingDrug] = useState<Drug | null>(null);
    const [showRefillForm, setShowRefillForm] = useState(false);
    const [refillForm, setRefillForm] = useState({
        drugId: '',
        quantity: 0,
        costPrice: 0,
        mrp: 0,
        batchNo: '',
        supplier: '',
        expiry: ''
    });
    const shellPanelHeight = 'calc(100vh - (var(--vanta-header-margin, 14px) * 2))';

    // Developer table controls are disabled in production UI.
    const isDevMode = false;
    const { value: columnWidths, setValue: setColumnWidths } = useBackendPreference<number[]>('tableWidths_Pharmacy', [60, 250, 180, 150, 100, 100, 120, 100, 100]);
    const { value: historyColumnWidths, setValue: setHistoryColumnWidths } = useBackendPreference<number[]>('tableWidths_Pharmacy_History_v2', [60, 120, 200, 100, 140, 200, 100, 120, 140, 100, 70]);
    const resizingRef = useRef<{ index: number; startX: number; startWidth: number; isHistory?: boolean } | null>(null);
    const deepLinkHandledRef = useRef<string>('');

    const onMouseDown = (e: React.MouseEvent, index: number, isHistory: boolean = false) => {
        if (!isDevMode) return;
        resizingRef.current = {
            index,
            startX: e.pageX,
            startWidth: isHistory ? historyColumnWidths[index] : columnWidths[index],
            isHistory
        };
        document.body.style.cursor = 'col-resize';
        document.addEventListener('mousemove', onMouseMove);
        document.addEventListener('mouseup', onMouseUp);
    };

    const onMouseMove = (e: MouseEvent) => {
        if (!resizingRef.current) return;
        const { index, startX, startWidth, isHistory } = resizingRef.current;
        const newWidth = Math.max(50, startWidth + (e.pageX - startX));

        if (isHistory) {
            setHistoryColumnWidths(prev => {
                const next = [...prev];
                next[index] = newWidth;
                return next;
            });
        } else {
            setColumnWidths(prev => {
                const next = [...prev];
                next[index] = newWidth;
                return next;
            });
        }
    };

    const onMouseUp = () => {
        resizingRef.current = null;
        document.body.style.cursor = 'default';
        document.removeEventListener('mousemove', onMouseMove);
        document.removeEventListener('mouseup', onMouseUp);
    };

    const searchTerm = search.trim().toLowerCase();
    const dispensingRecords = state.pharmacyOrders.filter(o => o.status === 'dispensed');
    const historySearchResults = dispensingRecords.filter(order => {
        if (!searchTerm) return true;
        const patient = state.patients.find(p => p.uhid === order.patientUhid);
        const doctor = state.staff.find(s => s.id === order.doctorId);
        const meds = order.items.map(item => item.name).join(' ').toLowerCase();
        return (
            order.id.toLowerCase().includes(searchTerm) ||
            order.patientUhid.toLowerCase().includes(searchTerm) ||
            (patient?.name || '').toLowerCase().includes(searchTerm) ||
            (doctor?.name || '').toLowerCase().includes(searchTerm) ||
            meds.includes(searchTerm) ||
            new Date(order.date).toLocaleDateString().toLowerCase().includes(searchTerm)
        );
    });
    const historySlice = historySearchResults.slice((historyPage - 1) * HISTORY_PER_PAGE, historyPage * HISTORY_PER_PAGE);
    const procurementRows = [...state.purchaseOrders].sort((a, b) => (a.date < b.date ? 1 : -1));
    const procurementSearchResults = procurementRows.filter(po => {
        if (!searchTerm) return true;
        return (
            po.id.toLowerCase().includes(searchTerm) ||
            po.drugName.toLowerCase().includes(searchTerm) ||
            po.supplier.toLowerCase().includes(searchTerm) ||
            po.batchNo.toLowerCase().includes(searchTerm) ||
            po.date.toLowerCase().includes(searchTerm) ||
            po.status.toLowerCase().includes(searchTerm)
        );
    });
    const procurementSlice = procurementSearchResults.slice((procurementPage - 1) * HISTORY_PER_PAGE, procurementPage * HISTORY_PER_PAGE);
    const stockLedgerRows = [
        ...state.purchaseOrders.map(po => ({
            id: `PO-${po.id}`,
            date: po.date,
            item: po.drugName,
            type: 'IN' as const,
            qty: po.quantity,
            unitAmount: po.costPrice,
            amount: po.totalCost,
            reference: po.batchNo,
            note: `Procurement from ${po.supplier}`
        })),
        ...state.pharmacyOrders
            .filter(o => o.status === 'dispensed')
            .flatMap(order =>
                order.items.map(item => ({
                    id: `RX-${order.id}-${item.drugId}`,
                    date: order.date,
                    item: item.name,
                    type: 'OUT' as const,
                    qty: item.qty || 1,
                    unitAmount: 0,
                    amount: 0,
                    reference: order.id,
                    note: `Dispensed for ${order.patientUhid}`
                }))
            )
    ].sort((a, b) => (a.date < b.date ? 1 : -1));
    const ledgerSearchResults = stockLedgerRows.filter(row => {
        if (!searchTerm) return true;
        return (
            row.date.toLowerCase().includes(searchTerm) ||
            row.item.toLowerCase().includes(searchTerm) ||
            row.type.toLowerCase().includes(searchTerm) ||
            String(row.qty).toLowerCase().includes(searchTerm) ||
            String(row.amount).toLowerCase().includes(searchTerm) ||
            row.reference.toLowerCase().includes(searchTerm) ||
            row.note.toLowerCase().includes(searchTerm)
        );
    });
    const ledgerSlice = ledgerSearchResults.slice((ledgerPage - 1) * HISTORY_PER_PAGE, ledgerPage * HISTORY_PER_PAGE);
    const pendingOrders = state.pharmacyOrders.filter(o => o.status === 'pending');
    const orderSearchResults = pendingOrders.filter(order => {
        if (!searchTerm) return true;
        const patient = state.patients.find(p => p.uhid === order.patientUhid);
        const meds = order.items.map(item => item.name).join(' ').toLowerCase();
        return (
            order.id.toLowerCase().includes(searchTerm) ||
            order.patientUhid.toLowerCase().includes(searchTerm) ||
            (patient?.name || '').toLowerCase().includes(searchTerm) ||
            meds.includes(searchTerm) ||
            String(order.totalAmount).toLowerCase().includes(searchTerm)
        );
    });
    const ordersSlice = orderSearchResults.slice((ordersPage - 1) * HISTORY_PER_PAGE, ordersPage * HISTORY_PER_PAGE);
    const selectedPosPatient = patients.find(p => p.id === posPatientId) || patients.find(p => p.uhid === posPatientId);
    const getPatientNameForOrder = (order: PharmacyOrder) =>
        state.patients.find(patient => patient.uhid === order.patientUhid)?.name
        || (order.patientUhid === 'Walk-in' ? 'Walk-in Patient' : order.patientUhid);
    const getDoctorNameForOrder = (order: PharmacyOrder) =>
        state.staff.find(member => member.id === (order.doctorStaffId || order.doctorId))?.name
        || order.doctorId
        || 'Prescribing Doctor';
    const getInvoiceIdForOrder = (order: PharmacyOrder) =>
        state.invoices.find(invoice =>
            (invoice.items || []).some(item => item.sourceType === 'pharmacy' && item.sourceId === order.id)
        )?.id || '';
    const buildReceiptDataFromOrder = (order: PharmacyOrder): ReceiptData => {
        const patient = state.patients.find(entry => entry.uhid === order.patientUhid);
        const resolvedItems: ReceiptItem[] = order.items.map((item, index) => {
            const catalogDrug = drugs.find(drug => drug.id === item.drugId);
            const qty = item.qty || 1;
            const unitPrice = catalogDrug?.price || (qty > 0 ? Number((order.totalAmount / qty).toFixed(2)) : 0);
            return {
                id: `${order.id}-${item.drugId || index}`,
                name: item.name,
                qty,
                price: unitPrice,
                amount: Number((unitPrice * qty).toFixed(2)),
                hsnSac: item.hsnSac || catalogDrug?.hsnSac || '',
                expiryDate: item.expiryDate || catalogDrug?.expiry || '',
                gstRate: item.gstRate ?? catalogDrug?.gstRate,
                cgstRate: item.cgstRate ?? catalogDrug?.cgstRate,
                sgstRate: item.sgstRate ?? catalogDrug?.sgstRate,
                taxAmount: item.taxAmount,
                cgstAmount: item.cgstAmount,
                sgstAmount: item.sgstAmount,
            };
        });
        const subtotal = Number(resolvedItems.reduce((sum, item) => sum + item.amount, 0).toFixed(2));
        const total = Number(order.totalAmount.toFixed(2));
        const tax = Math.max(0, Number((total - subtotal).toFixed(2)));

        return {
            receiptNo: order.id,
            date: new Date(order.date).toLocaleDateString('en-IN', {
                day: '2-digit',
                month: 'short',
                year: 'numeric',
                hour: '2-digit',
                minute: '2-digit'
            }),
            patientName: patient?.name || getPatientNameForOrder(order),
            patientId: patient?.uhid || order.patientUhid,
            mobileNumber: patient?.phone,
            pharmacistName: state.currentUser?.name || pharmacists[0]?.name || 'System Admin',
            items: resolvedItems,
            subtotal,
            discount: 0,
            tax,
            total
        };
    };
    const openReceiptPreview = (order: PharmacyOrder, shouldPrint = false) => {
        setReceiptData(buildReceiptDataFromOrder(order));
        if (shouldPrint) {
            setTimeout(() => window.print(), 300);
        }
    };
    const handlePharmacySearchChange = (value: string) => {
        setSearch(value);
        if (activeTab === 'inventory') setInventoryPage(1);
        else if (activeTab === 'orders') setOrdersPage(1);
        else if (activeTab === 'procurement') setProcurementPage(1);
        else if (activeTab === 'ledger') setLedgerPage(1);
        else if (activeTab === 'history') setHistoryPage(1);
    };

    useEffect(() => {
        const tab = searchParams.get('tab');
        const drugId = searchParams.get('drugId');
        const orderId = searchParams.get('orderId');
        const deepLinkKey = `${tab || ''}|${drugId || ''}|${orderId || ''}`;
        if (deepLinkKey === '||' || deepLinkHandledRef.current === deepLinkKey) return;
        deepLinkHandledRef.current = deepLinkKey;

        if (tab === 'inventory' || tab === 'orders' || tab === 'dashboard' || tab === 'procurement' || tab === 'ledger') {
            setActiveTab(tab);
        }

        if (orderId) {
            setActiveTab('orders');
            setSearch(orderId);
            setOrdersPage(1);
            return;
        }

        if (drugId) {
            const targetDrug = drugs.find((drug) => drug.id === drugId);
            setActiveTab('inventory');
            setSearch(targetDrug?.name || drugId);
            setCatFilter('All');
            setStockFilter('all');
            setExpiryFilter('all');
            setSupplierFilter('All');
            setBatchSearch('');
            setInventoryPage(1);
            if (targetDrug) setViewingDrug(targetDrug);
        }
    }, [searchParams, drugs]);

    const makeSnoozeUntil = (days: number) => {
        const until = new Date();
        until.setDate(until.getDate() + days);
        return until.toISOString();
    };

    const setAlertControl = (drug: Drug, kind: AlertKind, mode: AlertControlMode, days?: number) => {
        const control: AlertControlEntry = {
            mode,
            until: mode === 'snooze' && days ? makeSnoozeUntil(days) : undefined,
            expirySnapshot: kind === 'expiry' ? drug.expiry : undefined,
            updatedAt: new Date().toISOString(),
        };
        setAlertControls(prev => ({
            ...prev,
            [drug.id]: {
                ...(prev[drug.id] || {}),
                [kind]: control
            }
        }));
    };

    const clearAlertControl = (drugId: string, kind?: AlertKind) => {
        setAlertControls(prev => {
            const existing = prev[drugId];
            if (!existing) return prev;
            if (!kind) {
                const next = { ...prev };
                delete next[drugId];
                return next;
            }
            const updated = { ...existing };
            delete updated[kind];
            const next = { ...prev };
            if (Object.keys(updated).length === 0) delete next[drugId];
            else next[drugId] = updated;
            return next;
        });
    };

    const getAlertMeta = (drug: Drug) => {
        const nowMs = Date.now();
        const inventoryMeta = getDrugInventoryMeta(drug);
        const lowStockCondition = inventoryMeta.lowStock || inventoryMeta.outOfStock;
        const expiryCondition = inventoryMeta.expired || inventoryMeta.expiringSoon;
        const control = alertControls[drug.id];
        const lowControl = control?.lowStock;
        const expiryControl = control?.expiry;
        const lowSnoozed = !!(lowControl?.mode === 'snooze' && lowControl.until && new Date(lowControl.until).getTime() > nowMs);
        const expirySnoozed = !!(expiryControl?.mode === 'snooze' && expiryControl.until && new Date(expiryControl.until).getTime() > nowMs);
        const lowMuted = lowStockCondition && !!(lowControl?.mode === 'dismiss' || lowSnoozed);
        const expirySnapshotMatch = !expiryControl?.expirySnapshot || expiryControl.expirySnapshot === drug.expiry;
        const expiryMuted = expiryCondition && expirySnapshotMatch && !!(expiryControl?.mode === 'dismiss' || expirySnoozed);
        return {
            lowStockCondition,
            expiryCondition,
            lowMuted,
            expiryMuted,
            hasAnyControl: !!(lowControl || expiryControl)
        };
    };

    const filtered = drugs.filter(d => {
        const matchSearch = d.name.toLowerCase().includes(search.toLowerCase()) || d.generic.toLowerCase().includes(search.toLowerCase());
        const matchCat = catFilter === 'All' || d.category === catFilter;
        const matchSupplier = supplierFilter === 'All' || d.supplier === supplierFilter;
        const matchBatch = !batchSearch || d.batchNo.toLowerCase().includes(batchSearch.toLowerCase());
        
        const inventoryMeta = getDrugInventoryMeta(d);
        const alertMeta = getAlertMeta(d);
        const isLowStockVisible = alertMeta.lowStockCondition && !alertMeta.lowMuted;
        const matchStock = stockFilter === 'all' || (stockFilter === 'low' && isLowStockVisible) || (stockFilter === 'in' && inventoryMeta.healthy);

        const expStatus = getExpiryStatus(d.expiry);
        const matchExp = expiryFilter === 'all' ||
            (expiryFilter === 'expired' && expStatus.label === 'Expired' && !alertMeta.expiryMuted) ||
            (expiryFilter === 'expiring-soon' && (expStatus.label === '< 30 Days' || expStatus.label === '< 90 Days') && !alertMeta.expiryMuted) ||
            (expiryFilter === 'good' && expStatus.label === 'Good');

        return matchSearch && matchCat && matchSupplier && matchBatch && matchStock && matchExp;
    });

    // Sort and Paginate
    const displayInventory = [...filtered].sort((a, b) => {
        if (sortField === 'none') return 0;
        const aVal = a[sortField];
        const bVal = b[sortField];
        if (aVal === bVal) return 0;
        const modifier = sortOrder === 'asc' ? 1 : -1;
        if (typeof aVal === 'string' && typeof bVal === 'string') {
            return aVal.localeCompare(bVal) * modifier;
        }
        if (typeof aVal === 'number' && typeof bVal === 'number') {
            return (aVal - bVal) * modifier;
        }
        return 0;
    });

    useEffect(() => {
        setInventoryPage(1);
    }, [search, catFilter, stockFilter, expiryFilter, supplierFilter, batchSearch]);

    const openAdd = () => { setEditingDrug(null); setForm({ ...emptyDrug, batchNo: `BT-${new Date().getFullYear()}-${Math.floor(Math.random() * 900) + 100}` }); setShowForm(true); };
    const openEdit = (d: Drug) => {
        const { gstRate, cgstRate, sgstRate } = getDrugTaxSplit(d);
        setEditingDrug(d);
        setForm({ name: d.name, generic: d.generic, category: d.category, hsnSac: d.hsnSac || '', tags: d.tags || [], gstRate, cgstRate, sgstRate, stock: d.stock, unit: d.unit, reorderLevel: d.reorderLevel, price: d.price, incomingPrice: d.incomingPrice || 0, expiry: d.expiry, supplier: d.supplier, batchNo: d.batchNo });
        setShowForm(true);
    };

    const { addToast } = useToast();
    const { errors, validate, validateAll, clearError, clearAllErrors } = useFormValidation<typeof form>({
        name: { required: true, minLength: 2 },
        category: { required: true },
        batchNo: { required: true },
        supplier: { required: true },
        stock: { required: true, min: 0 },
        incomingPrice: { required: true, min: 0 },
        price: { required: true, min: 0 },
        expiry: { required: true },
    });

    const handleSave = async () => {
        if (isSavingDrug) return;
        if (!validateAll(form)) return;
        const cgstRate = normalizeTaxComponentRate(form.cgstRate);
        const sgstRate = normalizeTaxComponentRate(form.sgstRate);
        const gstRate = combineGstSplit(cgstRate, sgstRate);
        const formPayload = { ...form, gstRate, cgstRate, sgstRate };
        if (!form.unit.trim()) {
            addToast('Unit is required', 'error');
            return;
        }
        if (form.reorderLevel < 0) {
            addToast('Reorder level cannot be negative', 'error');
            return;
        }
        setIsSavingDrug(true);
        try {
            if (editingDrug) {
                const savedDrug = await updateDrugRequest(editingDrug.id, { ...editingDrug, ...formPayload } as unknown as Record<string, unknown>);
                skipNextBackendStateSync();
                dispatch({ type: 'UPDATE_DRUG', payload: savedDrug });
                addToast(`${formPayload.name} updated successfully`, 'success');
            } else {
                const savedDrug = await createDrug({ id: genId('D'), ...formPayload } as unknown as Record<string, unknown>);
                skipNextBackendStateSync();
                dispatch({ type: 'ADD_DRUG', payload: savedDrug as Drug });
                addToast(`${formPayload.name} added to inventory`, 'success');
            }
        } catch (error) {
            addToast(error instanceof Error ? error.message : 'Unable to save medicine.', 'error');
            return;
        } finally {
            setIsSavingDrug(false);
        }
        clearAllErrors();
        setShowForm(false);
    };

    const updateField = (field: string, value: any) => {
        if (field === 'gstRate') {
            const gstRate = normalizeGstRate(value);
            const splitRate = splitGstRate(gstRate);
            setForm(f => ({ ...f, gstRate, cgstRate: splitRate, sgstRate: splitRate }));
        } else if (field === 'cgstRate' || field === 'sgstRate') {
            const componentRate = normalizeTaxComponentRate(value);
            setForm(f => {
                const nextForm = { ...f, [field]: componentRate };
                return { ...nextForm, gstRate: combineGstSplit(nextForm.cgstRate, nextForm.sgstRate) };
            });
        } else {
            setForm(f => ({ ...f, [field]: value }));
        }
        clearError(field);
    };

    const openRefill = () => {
        setRefillForm({
            drugId: '',
            quantity: 0,
            costPrice: 0,
            mrp: 0,
            batchNo: `BT-${new Date().getFullYear()}-${Math.floor(Math.random() * 900) + 100}`,
            supplier: '',
            expiry: toLocalIsoDate(new Date(new Date().setFullYear(new Date().getFullYear() + 2)))
        });
        setShowRefillForm(true);
    };

    const handleRefillSubmit = async () => {
        if (!refillForm.drugId) {
            addToast('Please select a medicine', 'error');
            return;
        }
        const drug = drugs.find(d => d.id === refillForm.drugId);
        if (!drug) {
            addToast('Selected medicine not found', 'error');
            return;
        }
        if (refillForm.quantity <= 0) {
            addToast('Quantity must be greater than zero', 'error');
            return;
        }
        if (!refillForm.batchNo.trim()) {
            addToast('Batch number is required', 'error');
            return;
        }
        if (!refillForm.supplier.trim()) {
            addToast('Supplier name is required', 'error');
            return;
        }
        if (!refillForm.expiry) {
            addToast('Expiry date is required', 'error');
            return;
        }

        const po = {
            id: genId('PO'),
            drugId: drug.id,
            drugName: drug.name,
            supplier: refillForm.supplier,
            batchNo: refillForm.batchNo,
            quantity: refillForm.quantity,
            costPrice: refillForm.costPrice,
            mrp: refillForm.mrp,
            date: toLocalIsoDate(),
            status: 'Received' as const,
            receivedBy: state.currentUser?.name || 'System Admin',
            totalCost: refillForm.quantity * refillForm.costPrice
        };

        try {
            const savedPurchaseOrder = await createPurchaseOrder(po as unknown as Record<string, unknown>);
            const savedDrug = await updateDrugRequest(drug.id, {
                ...drug,
                stock: drug.stock + refillForm.quantity,
                batchNo: refillForm.batchNo,
                expiry: refillForm.expiry,
                incomingPrice: refillForm.costPrice,
                price: refillForm.mrp,
                supplier: refillForm.supplier
            });

            skipNextBackendStateSync(2);
            dispatch({ type: 'ADD_PURCHASE_ORDER', payload: savedPurchaseOrder });
            dispatch({ type: 'UPDATE_DRUG', payload: savedDrug });

            addToast(`Successfully refilled ${drug.name}. New total stock: ${savedDrug.stock}`, 'success');
            setShowRefillForm(false);
        } catch (error) {
            addToast(error instanceof Error ? error.message : 'Unable to refill stock.', 'error');
        }
    };

    const dispenseSubtotal = dispenseItems.reduce((sum, item) => {
        const drug = drugs.find(d => d.id === item.drugId);
        return sum + (drug ? drug.price * item.qty : 0);
    }, 0);
    const dispenseTaxDetails = dispenseItems.map(item => {
        const drug = drugs.find(d => d.id === item.drugId);
        const amount = drug ? Number((drug.price * item.qty).toFixed(2)) : 0;
        const { gstRate, cgstRate, sgstRate } = getDrugTaxSplit(drug);
        const cgstAmount = Number(((amount * cgstRate) / 100).toFixed(2));
        const sgstAmount = Number(((amount * sgstRate) / 100).toFixed(2));
        return { item, drug, amount, gstRate, cgstRate, sgstRate, cgstAmount, sgstAmount, taxAmount: Number((cgstAmount + sgstAmount).toFixed(2)) };
    });
    const dispenseTax = Number(dispenseTaxDetails.reduce((sum, item) => sum + item.taxAmount, 0).toFixed(2));
    const dispenseTotal = Number((dispenseSubtotal + dispenseTax).toFixed(2));

    const handleDispenseSubmit = async () => {
        if (isDispensingBill) return;
        const patientUhid = dispensePatient === 'Outpatient' ? 'Walk-in' : dispensePatient;
        const selectedPatient = state.patients.find((p) => p.uhid === patientUhid);
        if (!patientUhid.trim()) {
            addToast('Please select patient UHID / walk-in', 'error');
            return;
        }
        if (!dispensedBy.trim()) {
            addToast('Please select dispensing pharmacist', 'error');
            return;
        }

        const validItems = dispenseItems
            .filter((item) => item.drugId && item.qty > 0)
            .map((item) => {
                const drug = drugs.find((d) => d.id === item.drugId);
                return drug ? { drug, qty: item.qty } : null;
            })
            .filter((entry): entry is { drug: Drug; qty: number } => !!entry);

        if (validItems.length === 0) {
            addToast('Add at least one valid medicine with quantity', 'error');
            return;
        }

        const shortage = validItems.find(({ drug, qty }) => drug.stock < qty);
        if (shortage) {
            addToast(`Insufficient stock for ${shortage.drug.name}`, 'error');
            return;
        }

        const orderId = genId('PHR');
        setIsDispensingBill(true);
        try {
            const savedOrder = await createPharmacyOrder({
                id: orderId,
                patientId: selectedPatient?.id,
                patientUhid,
                journeyId: selectedPatient?.journeyId,
                doctorStaffId: state.currentUser?.id || undefined,
                doctorId: state.currentUser?.id || dispensedBy,
                date: toLocalIsoDate(),
                items: validItems.map(({ drug, qty }) => {
                    const amount = Number((drug.price * qty).toFixed(2));
                    const { gstRate, cgstRate, sgstRate } = getDrugTaxSplit(drug);
                    const cgstAmount = Number(((amount * cgstRate) / 100).toFixed(2));
                    const sgstAmount = Number(((amount * sgstRate) / 100).toFixed(2));
                    return {
                    drugId: drug.id,
                    name: drug.name,
                    dosage: 'As directed',
                    frequency: 'As directed',
                    duration: 'As directed',
                    instructions: '',
                    qty,
                    rate: drug.price,
                    hsnSac: drug.hsnSac || '',
                    gstRate,
                    cgstRate,
                    sgstRate,
                    taxAmount: Number((cgstAmount + sgstAmount).toFixed(2)),
                    cgstAmount,
                    sgstAmount
                    };
                }),
                status: 'dispensed',
                billingStatus: 'unbilled',
                totalAmount: dispenseTotal
            });

            const updatedDrugs = await Promise.all(validItems.map(({ drug, qty }) =>
                updateDrugRequest(drug.id, { ...drug, stock: drug.stock - qty })
            ));

            const savedCharge = await createUnbilledCharge({
                id: genId('CHG'),
                patientId: selectedPatient?.id,
                patientUhid,
                journeyId: selectedPatient?.journeyId,
                doctorId: state.currentUser?.id || undefined,
                date: toLocalIsoDate(),
                description: `Pharmacy Dispense (${orderId})`,
                amount: dispenseTotal,
                sourceType: 'pharmacy',
                sourceId: orderId,
                status: 'pending'
            } as UnbilledCharge as unknown as Record<string, unknown>);

            skipNextBackendStateSync(2 + updatedDrugs.length);
            dispatch({ type: 'ADD_PHARMACY_ORDER', payload: savedOrder });
            updatedDrugs.forEach((savedDrug) => dispatch({ type: 'UPDATE_DRUG', payload: savedDrug }));
            dispatch({ type: 'ADD_UNBILLED_CHARGE', payload: savedCharge });

            addToast('Drugs dispensed successfully', 'success');
            setShowDispense(false);
            setDispensePatient('');
            setDispensedBy('');
            setDispenseItems([{ drugId: '', qty: 1 }]);
        } catch (error) {
            addToast(error instanceof Error ? error.message : 'Unable to dispense drugs.', 'error');
        } finally {
            setIsDispensingBill(false);
        }
    };

    // ———————————————————————————————————————— POS Handlers ————————————————————————————————————————
    const handleAddToCart = (drug: Drug) => {
        if (drug.stock <= 0) {
            addToast('Out of stock!', 'error');
            return;
        }
        setPosCart(current => {
            const existing = current.find(item => item.id === drug.id);
            if (existing) {
                if (existing.qty >= drug.stock) {
                    addToast('Insufficient stock', 'error');
                    return current;
                }
                return current.map(item => item.id === drug.id ? { ...item, qty: item.qty + 1, amount: (item.qty + 1) * item.price } : item);
            }
            const { gstRate, cgstRate, sgstRate } = getDrugTaxSplit(drug);
            return [...current, { id: drug.id, name: drug.name, qty: 1, price: drug.price, amount: drug.price, hsnSac: drug.hsnSac || '', expiryDate: drug.expiry || '', gstRate, cgstRate, sgstRate }];
        });
    };

    const handleUpdatePosQty = (id: string, newQty: number) => {
        if (newQty < 1) return;
        const drug = drugs.find(d => d.id === id);
        if (!drug || newQty > drug.stock) {
            addToast('Insufficient stock', 'error');
            return;
        }
        setPosCart(current => current.map(item => item.id === id ? { ...item, qty: newQty, amount: newQty * item.price } : item));
    };

    const handleRemoveFromCart = (id: string) => {
        setPosCart(current => current.filter(item => item.id !== id));
    };

    const posSubtotal = Number(posCart.reduce((sum, item) => sum + item.amount, 0).toFixed(2));
    const posTaxableAmount = Math.max(0, Number((posSubtotal - posDiscount).toFixed(2)));
    const posTaxDetails = posCart.map(item => {
        const lineShare = posSubtotal > 0 ? item.amount / posSubtotal : 0;
        const taxableAmount = Number((posTaxableAmount * lineShare).toFixed(2));
        const gstRate = normalizeGstRate(item.gstRate ?? getDrugGstRate(drugs.find(d => d.id === item.id)));
        const cgstRate = normalizeTaxComponentRate(item.cgstRate ?? splitGstRate(gstRate));
        const sgstRate = normalizeTaxComponentRate(item.sgstRate ?? splitGstRate(gstRate));
        const cgstAmount = Number(((taxableAmount * cgstRate) / 100).toFixed(2));
        const sgstAmount = Number(((taxableAmount * sgstRate) / 100).toFixed(2));
        return { ...item, taxableAmount, gstRate, cgstRate, sgstRate, cgstAmount, sgstAmount, taxAmount: Number((cgstAmount + sgstAmount).toFixed(2)) };
    });
    const posCgst = Number(posTaxDetails.reduce((sum, item) => sum + Number(item.cgstAmount || 0), 0).toFixed(2));
    const posSgst = Number(posTaxDetails.reduce((sum, item) => sum + Number(item.sgstAmount || 0), 0).toFixed(2));
    const posTax = Number((posCgst + posSgst).toFixed(2));
    const posGrandTotal = Math.max(0, Number((posTaxableAmount + posTax).toFixed(2)));

    const handlePosPatientSelect = (patientId: string) => {
        setPosPatientId(patientId);
        const patient = patients.find(p => p.id === patientId);
        if (patient) {
            setPosSaleType('Patient');
            if (patient.doctor) setPosDoctor(patient.doctor);
        } else {
            setPosSaleType('Walk-in');
            setPosDoctor('');
        }
    };

    const handleCompleteSale = async () => {
        if (isCompletingSale) return;
        if (posCart.length === 0) return;
        const patient = patients.find(p => p.id === posPatientId) || patients.find(p => p.uhid === posPatientId);

        const rData: ReceiptData = {
            receiptNo: `REC-${new Date().getTime().toString().slice(-6)}`,
            date: new Date().toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }),
            patientName: patient ? patient.name : 'Walk-in / Cash',
            patientId: patient ? patient.uhid : undefined,
            pharmacistName: state.currentUser?.name || pharmacists[0]?.name || 'System Admin',
            items: posTaxDetails,
            subtotal: posSubtotal,
            discount: posDiscount,
            tax: posTax,
            cgstRate: posTaxableAmount > 0 ? Number(((posCgst / posTaxableAmount) * 100).toFixed(2)) : 0,
            sgstRate: posTaxableAmount > 0 ? Number(((posSgst / posTaxableAmount) * 100).toFixed(2)) : 0,
            total: posGrandTotal
        };

        setIsCompletingSale(true);
        try {
            const savedOrder = await createPharmacyOrder({
                id: rData.receiptNo,
                patientId: patient?.id,
                patientUhid: patient?.uhid || 'WALK-IN',
                journeyId: patient?.journeyId,
                doctorId: state.currentUser?.id || posDoctor || 'POS',
                date: new Date().toISOString(),
                items: posTaxDetails.map(item => ({
                    drugId: item.id,
                    name: item.name,
                    dosage: 'POS sale',
                    frequency: 'NA',
                    duration: 'NA',
                    instructions: `${posSaleType} • ${posPaymentMethod}`,
                    qty: item.qty,
                    rate: item.price,
                    hsnSac: item.hsnSac || String(drugs.find(d => d.id === item.id)?.hsnSac || ''),
                    expiryDate: String(drugs.find(d => d.id === item.id)?.expiry || ''),
                    gstRate: item.gstRate,
                    cgstRate: item.cgstRate,
                    sgstRate: item.sgstRate,
                    taxAmount: item.taxAmount,
                    cgstAmount: item.cgstAmount,
                    sgstAmount: item.sgstAmount
                })),
                status: 'dispensed',
                billingStatus: posPatientId ? 'unbilled' : 'paid',
                totalAmount: posGrandTotal
            });

            const updatedDrugs = await Promise.all(posCart.map(async (item) => {
                const drug = drugs.find(d => d.id === item.id);
                if (!drug) return null;
                return updateDrugRequest(drug.id, { ...drug, stock: drug.stock - item.qty });
            }));

            let savedCharge: UnbilledCharge | null = null;
            if (posPatientId) {
                savedCharge = await createUnbilledCharge({
                    id: `UC-${Date.now()}`,
                    patientId: patient?.id,
                    patientUhid: patient?.uhid || posPatientId,
                    journeyId: patient?.journeyId,
                    doctorId: state.currentUser?.id || undefined,
                    date: toLocalIsoDate(),
                    description: `Pharmacy POS: ${posCart.map(i => i.name).join(', ')}`,
                    amount: posGrandTotal,
                    sourceType: 'pharmacy',
                    sourceId: rData.receiptNo,
                    status: 'pending'
                } as UnbilledCharge as unknown as Record<string, unknown>);
            }

            skipNextBackendStateSync(1 + updatedDrugs.filter(Boolean).length + (savedCharge ? 1 : 0));
            dispatch({ type: 'ADD_PHARMACY_ORDER', payload: savedOrder });
            updatedDrugs.filter(Boolean).forEach((savedDrug) => dispatch({ type: 'UPDATE_DRUG', payload: savedDrug as Drug }));
            if (savedCharge) {
                dispatch({ type: 'ADD_UNBILLED_CHARGE', payload: savedCharge });
            }

            setReceiptData(rData);
            setPosCart([]);
            setPosPatientId('');
            setPosSaleType('Walk-in');
            setPosDoctor('');
            setPosPaymentMethod('Cash');
            setPosDiscount(0);
            setPosSearch('');
            addToast('Sale Completed! Printing Receipt...', 'success');
            setTimeout(() => window.print(), 400);
        } catch (error) {
            addToast(error instanceof Error ? error.message : 'Unable to complete sale.', 'error');
        } finally {
            setIsCompletingSale(false);
        }
    };

    const posFilteredDrugs = drugs.filter(d => d.name.toLowerCase().includes(posSearch.toLowerCase()) || d.generic.toLowerCase().includes(posSearch.toLowerCase()));

    const todayIso = toLocalIsoDate();
    const todayOrders = state.pharmacyOrders.filter(o => asIsoDateKey(o.date) === todayIso);
    const todayPending = todayOrders.filter(o => o.status === 'pending').length;
    const todayDispensed = todayOrders.filter(o => o.status === 'dispensed').length;
    const todayPurchaseOrders = state.purchaseOrders.filter(p => asIsoDateKey(p.date) === todayIso);
    const todayProcurement = todayPurchaseOrders.length;
    const todayProcurementAmount = todayPurchaseOrders.reduce((sum, purchase) => sum + Number(purchase.totalCost || 0), 0);
    const urgentPriorityCount = todayOrders.filter(o => (o.items?.length || 0) >= 4 && o.status === 'pending').length;
    const readyToDispenseCount = todayOrders.filter(o => o.status === 'pending' && o.items.every(i => {
        const drug = drugs.find(d => d.id === i.drugId);
        return !!drug && drug.stock >= (i.qty || 1);
    })).length;
    const queueCount = todayPending;
    const avgWaitMinutes = Math.max(0, Math.round((queueCount * 12) / Math.max(1, todayOrders.length || 1)));
    const pendingBillingCount = state.pharmacyOrders.filter(o =>
        asIsoDateKey(o.date) === todayIso && o.status === 'dispensed' && o.billingStatus !== 'billed'
    ).length;
    const inventoryTotal = drugs.length;
    const lowStockCount = drugs.filter(d => {
        const meta = getAlertMeta(d);
        return meta.lowStockCondition && !meta.lowMuted;
    }).length;
    const expiringSoonCount = drugs.filter(d => {
        const inventoryMeta = getDrugInventoryMeta(d);
        const meta = getAlertMeta(d);
        return (inventoryMeta.expired || inventoryMeta.expiringSoon) && !meta.expiryMuted;
    }).length;
    const goodStockCount = drugs.filter(d => getDrugInventoryMeta(d).healthy).length;
    const outOfStockCount = drugs.filter(d => getDrugInventoryMeta(d).outOfStock).length;
    const walkInSalesCount = todayOrders.filter(o => !o.patientUhid || String(o.patientUhid).trim() === '').length;
    const criticalPendingCount = queueCount;
    const openPharmacyCharges = state.unbilledCharges.filter(c => c.sourceType === 'pharmacy' && c.status === 'pending');
    const unbilledCompletedCount = openPharmacyCharges.length;
    const openPharmacyChargeAmount = openPharmacyCharges.reduce((sum, charge) => sum + Number(charge.amount || 0), 0);
    const visitsTodayCount = todayOrders.length;

    return (
        <div className={`h-full flex flex-col ${activeTab === 'dispense' ? 'pb-0' : 'pb-24'}`}>
            <Modal open={showRefillForm} onClose={() => setShowRefillForm(false)} title="Refill Stock Entry" size="lg"
                footer={<><button onClick={() => setShowRefillForm(false)} className="px-5 py-2.5 rounded-lg border border-border-light text-sm font-medium text-text-muted hover:bg-gray-50 transition-colors">Cancel</button><button onClick={handleRefillSubmit} className="px-5 py-2.5 rounded-lg bg-primary text-white text-sm font-semibold hover:bg-primary-dark flex items-center gap-2 transition-colors"><span className="material-icons-outlined text-lg">add_task</span>Add Stock</button></>}>
                <FormSection title="Medicine Selection">
                    <FormField label="Select Medicine" required>
                        <FormSearchSelect
                            value={refillForm.drugId}
                            onSelectValue={(val) => setRefillForm(prev => ({ ...prev, drugId: val }))}
                            placeholder="Select medicine to refill..."
                            options={drugs.map(d => ({ value: d.id, label: `${d.name} (${d.generic})` }))}
                            icon="medication"
                        />
                    </FormField>
                </FormSection>
                <FormSection title="Batch & Procurement Details" className="mt-6">
                    <FormRow cols={2}>
                        <FormField label="Batch Number" required>
                            <FormInput value={refillForm.batchNo} onChange={e => setRefillForm(p => ({ ...p, batchNo: e.target.value }))} placeholder="BT-2024-XXX" />
                        </FormField>
                        <FormField label="Supplier Name" required>
                            <FormInput value={refillForm.supplier} onChange={e => setRefillForm(p => ({ ...p, supplier: e.target.value }))} placeholder="Supplier / Vendor" />
                        </FormField>
                    </FormRow>
                    <FormRow cols={2}>
                        <FormField label="Refill Quantity" required>
                            <FormInput type="number" value={displayNumericInput(refillForm.quantity)} onChange={e => setRefillForm(p => ({ ...p, quantity: e.target.value === '' ? 0 : parseInt(e.target.value) || 0 }))} />
                        </FormField>
                        <FormField label="Expiry Date" required>
                            <FormInput type="date" value={refillForm.expiry} onChange={e => setRefillForm(p => ({ ...p, expiry: e.target.value }))} />
                        </FormField>
                    </FormRow>
                    <FormRow cols={2}>
                        <FormField label="Cost Price (Unit)" required>
                            <FormInput type="number" value={displayNumericInput(refillForm.costPrice)} onChange={e => setRefillForm(p => ({ ...p, costPrice: e.target.value === '' ? 0 : parseFloat(e.target.value) || 0 }))} />
                        </FormField>
                        <FormField label="New Price / MRP" required>
                            <FormInput type="number" value={displayNumericInput(refillForm.mrp)} onChange={e => setRefillForm(p => ({ ...p, mrp: e.target.value === '' ? 0 : parseFloat(e.target.value) || 0 }))} />
                        </FormField>
                    </FormRow>
                    {refillForm.quantity > 0 && refillForm.costPrice > 0 && (
                        <div className="mt-4 p-3 bg-blue-50 rounded-lg border border-blue-100 flex items-center justify-between">
                            <span className="text-sm font-medium text-blue-700 font-bold uppercase tracking-wider">Estimated Total Cost</span>
                            <span className="text-xl font-black text-blue-700">₹ {(Number(refillForm.quantity || 0) * Number(refillForm.costPrice || 0)).toLocaleString()}</span>
                        </div>
                    )}
                </FormSection>
            </Modal>
            <PrintablePharmacyReceipt data={receiptData} />
            {prescriptionPrintOrder && (
                <div className="fixed inset-0 bg-white z-[2100] overflow-auto">
                    <PrintablePrescription
                        prescriptionId={prescriptionPrintOrder.id}
                        patientName={getPatientNameForOrder(prescriptionPrintOrder)}
                        patientUhid={prescriptionPrintOrder.patientUhid}
                        date={prescriptionPrintOrder.date}
                        doctorName={getDoctorNameForOrder(prescriptionPrintOrder)}
                        items={prescriptionPrintOrder.items}
                        notes={prescriptionPrintOrder.status === 'dispensed' ? 'Marked as dispensed in pharmacy.' : 'Pending pharmacy fulfillment.'}
                    />
                    <div className="fixed top-4 right-4 print:hidden flex gap-2">
                        <button onClick={() => window.print()} className="px-4 py-2 bg-primary text-white rounded-lg shadow-lg flex items-center gap-2 font-medium hover:bg-primary-dark transition-colors">
                            <span className="material-icons-outlined">print</span> Print
                        </button>
                        <button onClick={() => setPrescriptionPrintOrder(null)} className="px-4 py-2 bg-white text-gray-700 border border-gray-300 rounded-lg shadow-lg flex items-center gap-2 font-medium hover:bg-gray-50 transition-colors">
                            <span className="material-icons-outlined">close</span> Close
                        </button>
                    </div>
                </div>
            )}
            <div className="space-y-4 w-full print:hidden">
                <section>
                {/* Tabs */}
                <div className="flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
                    <div className="overflow-x-auto no-scrollbar xl:flex-1">
                        <div className="ui-segmented-control min-w-max">
                            {([
                                { key: 'dashboard' as PharmTab, label: 'Insights', icon: 'insights' },
                                { key: 'inventory' as PharmTab, label: 'Inventory', icon: 'inventory_2' },
                                { key: 'orders' as PharmTab, label: 'RXQ', icon: 'pending_actions' },
                                { key: 'procurement' as PharmTab, label: 'Procurement Batches', icon: 'inventory' },
                                { key: 'ledger' as PharmTab, label: 'Stock Ledger', icon: 'account_balance' },
                            ]).map(t => (
                                <button
                                    key={t.key}
                                    onClick={() => setActiveTab(t.key)}
                                    data-active={activeTab === t.key}
                                    className="ui-segmented-button group"
                                >
                                    <span className="material-icons-outlined text-[18px] transition-colors">{t.icon}</span>
                                    {t.label}
                                </button>
                            ))}
                        </div>
                    </div>
                    {canCreate && <div className="flex justify-start xl:justify-end xl:pl-4">
                        <button
                            onClick={openAdd}
                            type="button"
                            aria-label="Add Medicine"
                            title="Add Medicine"
                            className="ui-btn ui-btn-accent h-10 px-4 whitespace-nowrap"
                        >
                            <span className="material-icons-outlined text-lg">add_circle</span>
                            <span className="text-sm font-semibold">Add Medicine</span>
                        </button>
                    </div>}
                </div>

                {activeTab === 'dashboard' && (
                    <div className="mt-4 h-[826px]">
                        <div className="h-full overflow-y-auto">
                            <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-stretch">
                                <article className="xl:col-span-6 rounded-xl border border-slate-200 bg-white p-4 shadow-[0_12px_30px_-28px_rgba(15,23,42,0.65)] h-[332px] flex flex-col">
                                    <div className="flex items-start justify-between gap-4">
                                        <div>
                                            <div className="flex items-end gap-3">
                                                <h2 className="text-4xl font-black leading-none text-slate-900">{visitsTodayCount}</h2>
                                                <p className="text-sm font-bold uppercase tracking-wide text-slate-500 pb-1">Orders Today</p>
                                            </div>
                                            <div className="mt-2 flex flex-wrap items-center gap-1.5">
                                                <span className="rounded-full bg-blue-50 px-3 py-1 text-xs font-black uppercase tracking-wide text-blue-700">Prescription Workflow</span>
                                                <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-black uppercase tracking-wide text-slate-700">{urgentPriorityCount} priority orders</span>
                                            </div>
                                        </div>
                                        <div className="h-10 w-10 rounded-xl bg-slate-100 flex items-center justify-center text-blue-600">
                                            <span className="material-icons-outlined">local_pharmacy</span>
                                        </div>
                                    </div>
                                    <div className="mt-2 grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm border-y border-slate-100 py-2">
                                        <div className="space-y-1.5">
                                            <div className="flex items-center justify-between"><span className="text-slate-600">Today Pending</span><strong className="text-slate-900 text-xl">{todayPending}</strong></div>
                                            <div className="flex items-center justify-between"><span className="text-slate-600">Ready Dispense</span><strong className="text-slate-900 text-xl">{readyToDispenseCount}</strong></div>
                                        </div>
                                        <div className="space-y-1.5">
                                            <div className="flex items-center justify-between"><span className="text-slate-600">Urgent Priority</span><strong className="text-red-600 text-xl">{urgentPriorityCount}</strong></div>
                                            <div className="flex items-center justify-between"><span className="text-slate-600">Procurement Today</span><strong className="text-slate-900 text-xl">{todayProcurement}</strong></div>
                                        </div>
                                    </div>
                                    <div className="mt-1.5 grid grid-cols-2 lg:grid-cols-4 gap-1.5">
                                        <div className="rounded-lg border border-slate-100 bg-slate-50 px-3 py-1.5 min-h-[66px] flex flex-col justify-between"><p className="text-[10px] font-bold uppercase tracking-wide text-slate-500">Ready Dispense</p><p className="text-base font-black text-slate-800">{readyToDispenseCount}</p></div>
                                        <div className="rounded-lg border border-slate-100 bg-slate-50 px-3 py-1.5 min-h-[66px] flex flex-col justify-between"><p className="text-[10px] font-bold uppercase tracking-wide text-slate-500">Dispensed</p><p className="text-base font-black text-slate-800">{todayDispensed}</p></div>
                                        <div className="rounded-lg border border-slate-100 bg-slate-50 px-3 py-1.5 min-h-[66px] flex flex-col justify-between"><p className="text-[10px] font-bold uppercase tracking-wide text-slate-500">Queue</p><p className="text-base font-black text-slate-800">{queueCount}</p></div>
                                        <div className="rounded-lg border border-slate-100 bg-slate-50 px-3 py-1.5 min-h-[66px] flex flex-col justify-between"><p className="text-[10px] font-bold uppercase tracking-wide text-slate-500">Average Wait Time</p><p className="text-base font-black text-slate-800">{avgWaitMinutes}m</p></div>
                                    </div>
                                    <div className="mt-2 border-t border-slate-100 pt-3 text-xs">
                                        <div className="flex items-center justify-between">
                                            <p className="font-bold text-slate-700">Pending billing after dispense</p>
                                            <p className="font-black text-slate-900">{pendingBillingCount}</p>
                                        </div>
                                        <div className="mt-1 flex items-center justify-between">
                                            <p className="font-semibold text-slate-500">Open pharmacy charges</p>
                                            <p className="font-semibold text-slate-700">{openPharmacyCharges.length}</p>
                                        </div>
                                    </div>
                                </article>

                                <article className="xl:col-span-6 rounded-xl border border-slate-200 bg-white p-4 shadow-[0_12px_30px_-28px_rgba(15,23,42,0.65)] h-[332px] flex flex-col">
                                    <div className="flex items-start justify-between gap-4">
                                        <div>
                                            <div className="flex items-end gap-3">
                                                <h2 className="text-4xl font-black leading-none text-slate-900">{openPharmacyCharges.length}</h2>
                                                <p className="text-sm font-bold uppercase tracking-wide text-slate-500 pb-1">Open Pharmacy Charges</p>
                                            </div>
                                            <div className="mt-2 flex flex-wrap items-center gap-1.5">
                                                <span className="rounded-full bg-orange-50 px-3 py-1 text-xs font-black uppercase tracking-wide text-orange-600">{pendingBillingCount} awaiting billing</span>
                                                <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-black uppercase tracking-wide text-slate-700">{todayProcurement} purchase orders today</span>
                                            </div>
                                        </div>
                                        <div className="h-10 w-10 rounded-xl bg-slate-100 flex items-center justify-center text-rose-500"><span className="material-icons-outlined">assignment_turned_in</span></div>
                                    </div>
                                    <div className="mt-1.5 space-y-1 text-sm border-y border-slate-100 py-2">
                                        <div className="flex items-center justify-between"><span className="text-slate-600">RX Queue</span><strong className="text-slate-900 text-2xl leading-none">{queueCount}</strong></div>
                                        <div className="flex items-center justify-between"><span className="text-slate-600">Dispensed</span><strong className="text-slate-900 text-2xl leading-none">{todayDispensed}</strong></div>
                                        <div className="flex items-center justify-between"><span className="text-slate-600">Procurement</span><strong className="text-slate-900 text-2xl leading-none">{todayProcurement}</strong></div>
                                        <div className="flex items-center justify-between"><span className="text-slate-600">Pending Billing</span><strong className="text-slate-900 text-2xl leading-none">{pendingBillingCount}</strong></div>
                                    </div>
                                    <div className="mt-2 border-t border-slate-100 pt-3 text-xs">
                                        <div className="flex items-center justify-between">
                                            <p className="font-bold text-slate-700">Outstanding pharmacy amount</p>
                                            <p className="font-black text-slate-900">₹{openPharmacyChargeAmount.toLocaleString('en-IN')}</p>
                                        </div>
                                        <div className="mt-1 flex items-center justify-between">
                                            <p className="font-semibold text-slate-500">Procurement spend today</p>
                                            <p className="font-semibold text-slate-700">₹{todayProcurementAmount.toLocaleString('en-IN')}</p>
                                        </div>
                                    </div>
                                </article>

                                <div className="xl:col-span-12 grid grid-cols-1 lg:grid-cols-3 gap-5">
                                    <article className="rounded-xl border border-slate-200 bg-white p-4 h-full flex flex-col">
                                        <div className="flex items-center justify-between"><h4 className="text-4xl font-black text-slate-900 leading-none">{inventoryTotal}</h4><span className="material-icons-outlined text-blue-500">inventory_2</span></div>
                                        <p className="mt-1 text-2xl font-black text-slate-800">Inventory</p>
                                        <div className="mt-3 inline-flex rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-black uppercase tracking-wide text-emerald-700">{lowStockCount} Priority Refill</div>
                                        <div className="mt-3 space-y-2 text-sm flex-1">
                                            <div className="flex items-center justify-between"><span className="text-slate-600">Low Stock</span><strong className="text-slate-900 text-xl">{lowStockCount}</strong></div>
                                            <div className="flex items-center justify-between"><span className="text-slate-600">Out of Stock</span><strong className="text-slate-900 text-xl">{outOfStockCount}</strong></div>
                                            <div className="flex items-center justify-between"><span className="text-slate-600">Expiring Soon</span><strong className="text-slate-900 text-xl">{expiringSoonCount}</strong></div>
                                            <div className="flex items-center justify-between"><span className="text-slate-600">In Stock</span><strong className="text-slate-900 text-xl">{goodStockCount}</strong></div>
                                        </div>
                                    </article>
                                    <article className="rounded-xl border border-slate-200 bg-white p-4 h-full flex flex-col">
                                        <div className="flex items-center justify-between"><h4 className="text-4xl font-black text-slate-900 leading-none">{visitsTodayCount}</h4><span className="material-icons-outlined text-blue-500">event_available</span></div>
                                        <p className="mt-1 text-2xl font-black text-slate-800">Orders</p>
                                        <div className="mt-3 inline-flex rounded-full bg-blue-50 px-2.5 py-0.5 text-[11px] font-black uppercase tracking-wide text-blue-700">{visitsTodayCount} Visits Today</div>
                                        <div className="mt-3 space-y-2 text-sm flex-1">
                                            <div className="flex items-center justify-between"><span className="text-slate-600">RX Queue</span><strong className="text-slate-900 text-xl">{queueCount}</strong></div>
                                            <div className="flex items-center justify-between"><span className="text-slate-600">Dispensed</span><strong className="text-slate-900 text-xl">{todayDispensed}</strong></div>
                                            <div className="flex items-center justify-between"><span className="text-slate-600">Walk-in Sales</span><strong className="text-slate-900 text-xl">{walkInSalesCount}</strong></div>
                                            <div className="flex items-center justify-between"><span className="text-slate-600">Procurement Today</span><strong className="text-slate-900 text-xl">{todayProcurement}</strong></div>
                                        </div>
                                    </article>
                                    <article className="rounded-xl border border-slate-200 bg-white p-4 h-full flex flex-col">
                                        <div className="flex items-center justify-between"><h4 className="text-4xl font-black text-slate-900 leading-none">{openPharmacyCharges.length}</h4><span className="material-icons-outlined text-blue-500">payments</span></div>
                                        <p className="mt-1 text-2xl font-black text-slate-800">Billing & Procurement</p>
                                        <div className="mt-3 inline-flex rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-black uppercase tracking-wide text-slate-700">₹{openPharmacyChargeAmount.toLocaleString('en-IN')} open</div>
                                        <div className="mt-3 space-y-2 text-sm flex-1">
                                            <div className="flex items-center justify-between"><span className="text-slate-600">Ready Dispense</span><strong className="text-slate-900 text-xl">{readyToDispenseCount}</strong></div>
                                            <div className="flex items-center justify-between"><span className="text-slate-600">Pending Billing</span><strong className="text-slate-900 text-xl">{pendingBillingCount}</strong></div>
                                            <div className="flex items-center justify-between"><span className="text-slate-600">Critical Pending</span><strong className="text-slate-900 text-xl">{criticalPendingCount}</strong></div>
                                            <div className="flex items-center justify-between"><span className="text-slate-600">Unbilled Completed</span><strong className="text-slate-900 text-xl">{unbilledCompletedCount}</strong></div>
                                        </div>
                                    </article>
                                </div>
                            </div>
                        </div>
                    </div>
                )}

                {/* ———————————————————————————————————————— TAB: Inventory ———————————————————————————————————————— */}
                {activeTab === 'inventory' && (
                    <div className="bg-surface-light rounded-xl shadow-sm border border-border-light overflow-hidden flex flex-col mt-4">
                        {/* Main Header */}
                        <div className="h-[64px] px-5 border-b border-border-light flex justify-between items-center">
                            <h3 className="font-bold text-text-main text-lg flex items-center gap-2">
                                <span className="material-icons-outlined text-primary">inventory_2</span>
                                Drug Inventory
                                <span className="text-xs bg-blue-50 text-blue-700 font-medium px-2.5 py-1 rounded-full ml-2">{filtered.length} found</span>
                            </h3>
                            <div className="relative group w-[250px] md:w-[280px]">
                                <span className="material-icons-outlined absolute left-3.5 top-1/2 -translate-y-1/2 text-[20px] text-text-muted group-hover:text-primary group-focus-within:text-primary transition-colors">search</span>
                                <input
                                    type="text"
                                    value={search}
                                    onChange={(e) => handlePharmacySearchChange(e.target.value)}
                                    placeholder="Search medicine..."
                                    className="h-10 w-full pl-11 pr-10 bg-white border border-border-light rounded-xl text-sm text-text-main focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary transition-all duration-200"
                                />
                                {search && (
                                    <button
                                        type="button"
                                        aria-label="Clear search"
                                        onClick={() => handlePharmacySearchChange('')}
                                        className="absolute right-2 top-1/2 -translate-y-1/2 h-7 w-7 rounded-md text-text-muted hover:text-primary hover:bg-primary/10 transition-colors"
                                    >
                                        <span className="material-icons-outlined text-[16px] leading-none">close</span>
                                    </button>
                                )}
                            </div>
                        </div>

                        {/* Filter Toolbar */}
                        <div className="px-5 py-3 bg-slate-50 border-b border-border-light flex flex-wrap gap-4 items-end">
                            <div className="w-[140px]">
                                <label className="text-[10px] font-black uppercase tracking-wider text-slate-400 block mb-1">Category</label>
                                <FormSelect 
                                    value={catFilter} 
                                    onChange={(e) => setCatFilter(e.target.value)}
                                    options={categories.map(cat => ({ value: cat, label: cat }))}
                                />
                            </div>

                            <div className="w-[140px]">
                                <label className="text-[10px] font-black uppercase tracking-wider text-slate-400 block mb-1">Stock Status</label>
                                <FormSelect 
                                    value={stockFilter} 
                                    onChange={(e) => setStockFilter(e.target.value as any)}
                                    options={[
                                        { value: 'all', label: 'All Stock' },
                                        { value: 'low', label: 'Low Stock' },
                                        { value: 'in', label: 'Available' }
                                    ]}
                                />
                            </div>

                            <div className="w-[140px]">
                                <label className="text-[10px] font-black uppercase tracking-wider text-slate-400 block mb-1">Expiry</label>
                                <FormSelect 
                                    value={expiryFilter} 
                                    onChange={(e) => setExpiryFilter(e.target.value as any)}
                                    options={[
                                        { value: 'all', label: 'Any Expiry' },
                                        { value: 'expired', label: 'Expired' },
                                        { value: 'expiring-soon', label: 'Expiring Soon' },
                                        { value: 'good', label: 'Life > 90 Days' }
                                    ]}
                                />
                            </div>

                            <div className="w-[160px]">
                                <label className="text-[10px] font-black uppercase tracking-wider text-slate-400 block mb-1">Manufacturer</label>
                                <FormSelect 
                                    value={supplierFilter} 
                                    onChange={(e) => setSupplierFilter(e.target.value)}
                                    options={[
                                        { value: 'All', label: 'All Suppliers' },
                                        ...Array.from(new Set(drugs.map(d => d.supplier)))
                                            .filter(Boolean)
                                            .sort()
                                            .map(s => ({ value: s, label: s }))
                                    ]}
                                />
                            </div>

                            <div className="flex-1 min-w-[150px]">
                                <label className="text-[10px] font-black uppercase tracking-wider text-slate-400 block mb-1">Batch Number</label>
                                <FormInput
                                    value={batchSearch}
                                    onChange={(e) => setBatchSearch(e.target.value)}
                                    placeholder="Search batch..."
                                    icon="tag"
                                />
                            </div>

                            <div className="pb-0.5">
                                <button
                                    onClick={() => {
                                        setSearch('');
                                        setCatFilter('All');
                                        setStockFilter('all');
                                        setExpiryFilter('all');
                                        setSupplierFilter('All');
                                        setBatchSearch('');
                                    }}
                                    className="h-10 px-3 flex items-center gap-1.5 text-xs font-bold text-slate-500 hover:text-primary hover:bg-white rounded-xl transition-colors border border-border-light bg-white shadow-sm"
                                >
                                    <span className="material-icons-outlined text-[18px]">filter_alt_off</span>
                                    Reset
                                </button>
                            </div>
                        </div>

                        {/* Drug Table */}
                        <div className="overflow-x-auto overflow-y-hidden h-[698px] flex flex-col">
                            <table className="table-unified w-full text-left text-sm  min-w-[1000px]">
                                <thead className="bg-slate-50 text-[11px] font-black uppercase tracking-[0.16em] text-slate-400 h-[48px]">
                                    <tr>
                                        {[
                                            { label: 'S.No.', align: 'center', sort: 'none' },
                                            { label: 'Medicine', align: 'left', sort: 'name' },
                                            { label: 'Manufac', align: 'left', sort: 'supplier' },
                                            { label: 'Category', align: 'center', sort: 'category' },
                                            { label: 'Stock', align: 'center', sort: 'stock' },
                                            { label: 'Price', align: 'right', sort: 'price' },
                                            { label: 'Expiry', align: 'center', sort: 'expiry' },
                                            { label: 'Status', align: 'center', sort: 'none' },
                                            { label: 'Action', align: 'center', sort: 'none' }
                                        ].map((col, i) => (
                                            <th
                                                key={i}
                                                style={{ width: columnWidths[i] }}
                                                className={`px-5 py-3 text-${col.align} ${col.sort !== 'none' ? 'cursor-pointer hover:text-primary transition-colors' : ''}`}
                                                onMouseDown={(e) => onMouseDown(e, i)}
                                                onClick={() => {
                                                    if (col.sort === 'none') return;
                                                    if (sortField === col.sort) {
                                                        setSortOrder(sortOrder === 'asc' ? 'desc' : 'asc');
                                                    } else {
                                                        setSortField(col.sort as any);
                                                        setSortOrder('asc');
                                                    }
                                                }}
                                            >
                                                <div className={`flex items-center gap-1 ${col.align === 'center' ? 'justify-center' : col.align === 'right' ? 'justify-end' : ''}`}>
                                                    {col.label}
                                                    {col.sort !== 'none' && (
                                                        <span className="material-icons-outlined text-[14px]">
                                                            {sortField === col.sort ? (sortOrder === 'asc' ? 'arrow_upward' : 'arrow_downward') : 'unfold_more'}
                                                        </span>
                                                    )}
                                                </div>
                                            </th>
                                        ))}
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-border-light">
                                    {displayInventory.map((d, idx) => {
                                        const status = getStockStatus(d);
                                        const alertMeta = getAlertMeta(d);
                                        const stockPercent = Math.min(100, (d.stock / (d.reorderLevel * 3)) * 100);
                                        return (
                                            <tr key={d.id} className="h-[64px] hover:bg-gray-50 transition-colors group/row">
                                                <td className="px-5 py-2 text-text-muted font-medium truncate text-center">{(inventoryPage - 1) * INVENTORY_PER_PAGE + idx + 1}</td>
                                                <td className="px-5 py-2 truncate cursor-pointer" onClick={() => setViewingDrug(d)}>
                                                    <p className="font-bold text-text-main text-left truncate leading-tight group-hover/row:text-primary transition-colors">{d.name}</p>
                                                    <p className="text-[10px] text-text-muted text-left uppercase tracking-wider truncate mt-0.5">{d.generic}</p>
                                                </td>
                                                <td className="px-5 py-2 truncate">
                                                    <p className="text-sm font-bold text-text-main text-left truncate leading-tight">{d.supplier}</p>
                                                    <p className="text-[10px] text-gray-500 text-left truncate mt-0.5"><span className="font-medium text-gray-400 uppercase tracking-tighter">Batch:</span> {d.batchNo}</p>
                                                </td>
                                                <td className="px-5 py-2 text-center truncate"><span className="px-2.5 py-1 rounded-full text-[10px] font-bold uppercase tracking-wider bg-blue-50 text-blue-700 border border-blue-200">{d.category}</span></td>
                                                <td className="px-5 py-2 text-center truncate">
                                                    <p className="font-bold text-sm truncate leading-tight">{d.stock} <span className="text-text-muted font-medium text-xs">{d.unit}</span></p>
                                                    <div className="w-20 h-1.5 bg-gray-200 rounded-full mx-auto mt-1 overflow-hidden">
                                                        <div className={`h-full rounded-full ${stockPercent < 33 ? 'bg-amber-500' : 'bg-green-500'}`} style={{ width: `${stockPercent}%` }}></div>
                                                    </div>
                                                </td>
                                                <td className="px-5 py-2 text-right font-black text-primary text-sm truncate">{d.price}</td>
                                                <td className="px-5 py-2 text-center truncate">
                                                    {d.expiry ? (
                                                        <div className="flex flex-col items-center justify-center">
                                                            <span className="text-text-main text-sm font-medium leading-tight">{d.expiry}</span>
                                                            <span className={`px-2 py-0.5 mt-0.5 rounded text-[9px] font-bold border ${getExpiryStatus(d.expiry).bg} ${getExpiryStatus(d.expiry).color}`}>
                                                                {getExpiryStatus(d.expiry).label}
                                                            </span>
                                                            {alertMeta.expiryMuted && (
                                                                <span className="mt-0.5 text-[9px] font-bold uppercase tracking-wide text-slate-500">Muted</span>
                                                            )}
                                                        </div>
                                                    ) : (
                                                        <span className="text-text-muted text-sm">N/A</span>
                                                    )}
                                                </td>
                                                <td className="px-5 py-2 text-center truncate">
                                                    <span className={`font-semibold text-xs ${status.color}`}>
                                                        {status.label}
                                                        {alertMeta.lowMuted && status.label === 'Low Stock' ? ' (Muted)' : ''}
                                                    </span>
                                                </td>
                                                <td className="px-5 py-2 text-center overflow-visible">
                                                    <div className="relative inline-block">
                                                        <button onClick={() => { }} className="text-gray-400 hover:text-gray-700 p-1.5 rounded-lg hover:bg-gray-100 transition-colors peer">
                                                            <span className="material-icons-outlined text-[20px]">more_vert</span>
                                                        </button>
                                                        <div className="hidden peer-focus:block hover:block absolute right-0 top-full mt-1 z-50 bg-white rounded-lg shadow-xl border border-border-light py-1 min-w-[180px]">
                                                            <button onClick={() => setViewingDrug(d)} className="w-full flex items-center gap-2.5 px-4 py-2 text-[13px] text-gray-700 hover:bg-gray-50 transition-colors">
                                                                <span className="material-icons-outlined text-[16px] text-gray-400">visibility</span>View Details
                                                            </button>
                                                            {canUpdate && (
                                                                <button onClick={() => openEdit(d)} className="w-full flex items-center gap-2.5 px-4 py-2 text-[13px] text-gray-700 hover:bg-gray-50 transition-colors">
                                                                    <span className="material-icons-outlined text-[16px] text-blue-500">edit</span>Edit Medicine
                                                                </button>
                                                            )}
                                                            {alertMeta.lowStockCondition && !alertMeta.lowMuted && (
                                                                <>
                                                                    <button onClick={() => { setAlertControl(d, 'lowStock', 'snooze', 7); addToast(`Low-stock alert snoozed for ${d.name} (7 days)`, 'success'); }} className="w-full flex items-center gap-2.5 px-4 py-2 text-[13px] text-amber-700 hover:bg-amber-50 transition-colors">
                                                                        <span className="material-icons-outlined text-[16px]">schedule</span>Snooze Low Stock (7d)
                                                                    </button>
                                                                    <button onClick={() => { setAlertControl(d, 'lowStock', 'dismiss'); addToast(`Low-stock alert dismissed for ${d.name}`, 'success'); }} className="w-full flex items-center gap-2.5 px-4 py-2 text-[13px] text-slate-700 hover:bg-slate-50 transition-colors">
                                                                        <span className="material-icons-outlined text-[16px]">visibility_off</span>Dismiss Low Stock
                                                                    </button>
                                                                </>
                                                            )}
                                                            {alertMeta.expiryCondition && !alertMeta.expiryMuted && (
                                                                <>
                                                                    <button onClick={() => { setAlertControl(d, 'expiry', 'snooze', 14); addToast(`Expiry alert snoozed for ${d.name} (14 days)`, 'success'); }} className="w-full flex items-center gap-2.5 px-4 py-2 text-[13px] text-amber-700 hover:bg-amber-50 transition-colors">
                                                                        <span className="material-icons-outlined text-[16px]">event_busy</span>Snooze Expiry (14d)
                                                                    </button>
                                                                    <button onClick={() => { setAlertControl(d, 'expiry', 'dismiss'); addToast(`Expiry alert dismissed for ${d.name}`, 'success'); }} className="w-full flex items-center gap-2.5 px-4 py-2 text-[13px] text-slate-700 hover:bg-slate-50 transition-colors">
                                                                        <span className="material-icons-outlined text-[16px]">done</span>Dismiss Expiry Alert
                                                                    </button>
                                                                </>
                                                            )}
                                                            {alertMeta.hasAnyControl && (
                                                                <button onClick={() => { clearAlertControl(d.id); addToast(`Alerts restored for ${d.name}`, 'success'); }} className="w-full flex items-center gap-2.5 px-4 py-2 text-[13px] text-primary hover:bg-primary/10 transition-colors">
                                                                    <span className="material-icons-outlined text-[16px]">notifications_active</span>Restore Alerts
                                                                </button>
                                                            )}
                                                            {canDelete && (
                                                                <>
                                                                    <div className="border-t border-gray-100 my-1" />
                                                                    <button onClick={() => setDeleteTarget(d)} className="w-full flex items-center gap-2.5 px-4 py-2 text-[13px] text-red-600 hover:bg-red-50 transition-colors">
                                                                        <span className="material-icons-outlined text-[16px]">delete</span>Delete Medicine
                                                                    </button>
                                                                </>
                                                            )}
                                                        </div>
                                                    </div>
                                                </td>
                                            </tr>
                                        );
                                    })}
                                    {displayInventory.length > 0 && displayInventory.length <= 9 && <tr className="flex-1 border-0 border-transparent"></tr>}
                                    {filtered.length === 0 && (
                                        <tr>
                                            <td colSpan={9} className="h-[420px] px-6 py-8 text-center align-middle">
                                                <EmptyState
                                                    variant="table"
                                                    icon="inventory_2"
                                                    title="No Drugs Found"
                                                    description="No medicines match your search or filter criteria."
                                                    actionLabel="Clear Filters"
                                                    onAction={() => { setSearch(''); setCatFilter('All'); setStockFilter('all'); setExpiryFilter('all'); }}
                                                />
                                            </td>
                                        </tr>
                                    )}
                                </tbody>
                            </table>
                        </div>
                        <div className="h-[64px] flex items-center shrink-0">
                            <Pagination page={inventoryPage} total={filtered.length} perPage={INVENTORY_PER_PAGE} onChange={setInventoryPage} />
                        </div>
                    </div>
                )}

                {/* â•â•â• TAB: Rx Queue (Pending Orders) â•â•â• */}
                {activeTab === 'orders' && (
                    <div className="bg-surface-light rounded-xl shadow-sm border border-border-light overflow-hidden flex flex-col mt-4">
                        <div className="h-[64px] px-5 border-b border-border-light flex justify-between items-center bg-gray-50/50">
                            <h3 className="font-bold text-text-main text-lg flex items-center gap-2">
                                <span className="material-icons-outlined text-primary">pending_actions</span>
                                Pending Prescriptions Queue
                                <span className="text-xs bg-amber-50 text-amber-700 font-black px-3 py-1 rounded-full border border-amber-200 ml-2">
                                    {orderSearchResults.length} found
                                </span>
                            </h3>
                            <div className="relative group w-[250px] md:w-[280px]">
                                <span className="material-icons-outlined absolute left-3.5 top-1/2 -translate-y-1/2 text-[20px] text-text-muted group-hover:text-primary group-focus-within:text-primary transition-colors">search</span>
                                <input
                                    type="text"
                                    value={search}
                                    onChange={(e) => handlePharmacySearchChange(e.target.value)}
                                    placeholder="Search records..."
                                    className="h-10 w-full pl-11 pr-10 bg-white border border-border-light rounded-xl text-sm text-text-main focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary transition-all duration-200"
                                />
                                {search && (
                                    <button
                                        type="button"
                                        aria-label="Clear search"
                                        onClick={() => handlePharmacySearchChange('')}
                                        className="absolute right-2 top-1/2 -translate-y-1/2 h-7 w-7 rounded-md text-text-muted hover:text-primary hover:bg-primary/10 transition-colors"
                                    >
                                        <span className="material-icons-outlined text-[16px] leading-none">close</span>
                                    </button>
                                )}
                            </div>
                        </div>
                        <div className="overflow-x-auto overflow-y-hidden h-[698px] flex flex-col">
                            <table className="table-unified w-full text-left text-sm  min-w-[900px]">
                                <thead className="bg-slate-50 text-[11px] font-black uppercase tracking-[0.16em] text-slate-400 h-[48px]">
                                    <tr>
                                        <th className="px-5 py-3 w-[6%] text-center">S.No.</th>
                                        <th className="px-5 py-3 w-[120px]">Order ID</th>
                                        <th className="px-5 py-3 w-[120px]">Invoice</th>
                                        <th className="px-5 py-3 w-[200px]">Patient</th>
                                        <th className="px-5 py-3">Prescribed Meds</th>
                                        <th className="px-5 py-3 w-[120px] text-right">Estimate</th>
                                        <th className="px-5 py-3 w-[150px] text-center">Action</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-border-light">
                                    {ordersSlice.length === 0 ? (
                                            <tr>
                                                <td colSpan={7} className="h-[600px] text-center align-middle text-text-muted italic bg-white">No pending prescriptions in the queue.</td>
                                            </tr>
                                        ) : (
                                        ordersSlice.map((order, idx) => {
                                            const patient = state.patients.find(p => p.uhid === order.patientUhid);
                                            const invoiceId = getInvoiceIdForOrder(order);
                                            return (
                                                <tr key={order.id} className="h-[64px] hover:bg-slate-50 transition-all">
                                                    <td className="px-5 py-3 text-center text-text-muted font-medium">{(ordersPage - 1) * HISTORY_PER_PAGE + idx + 1}</td>
                                                    <td className="px-5 py-3 font-mono font-bold text-xs">{order.id}</td>
                                                    <td className="px-5 py-3 font-mono font-bold text-xs text-text-main">{invoiceId || 'Pending'}</td>
                                                    <td className="px-5 py-3">
                                                        <p className="font-black text-slate-800">{patient?.name || 'Unknown'}</p>
                                                        <p className="text-[10px] text-slate-400 font-bold tracking-wider">{order.patientUhid}</p>
                                                    </td>
                                                    <td className="px-5 py-3">
                                                        <div className="flex flex-wrap gap-1.5">
                                                            {order.items.map((item, i) => (
                                                                <span key={i} className="bg-blue-50 text-blue-700 border border-blue-100 px-2 py-0.5 rounded-lg text-[10px] font-black uppercase tracking-tighter">
                                                                    {item.name} ({item.dosage})
                                                                </span>
                                                            ))}
                                                        </div>
                                                    </td>
                                                    <td className="px-5 py-3 text-right font-black text-slate-800">
                                                        ₹ {order.totalAmount.toFixed(2)}
                                                    </td>
                                                    <td className="px-5 py-3 text-center">
                                                        <button
                                                            onClick={async () => {
                                                                if (fulfillingOrderId) return;
                                                                const shortage = order.items.find(item => {
                                                                    const drug = state.drugs.find(d => d.id === item.drugId);
                                                                    return drug && drug.stock < (item.qty || 1);
                                                                });
                                                                if (shortage) {
                                                                    addToast(`Insufficient stock for ${shortage.name}`, 'error');
                                                                    return;
                                                                }
                                                                setFulfillingOrderId(order.id);
                                                                try {
                                                                    const savedOrder = await updatePharmacyOrderRequest(order.id, { ...order, status: 'dispensed' });
                                                                    const updatedDrugs = await Promise.all(order.items.map(async (item) => {
                                                                        const drug = state.drugs.find(d => d.id === item.drugId);
                                                                        if (!drug) return null;
                                                                        return updateDrugRequest(drug.id, { ...drug, stock: drug.stock - (item.qty || 1) });
                                                                    }));
                                                                    const linkedPatient = state.patients.find(p => p.uhid === order.patientUhid);
                                                                    const savedCharge = await createUnbilledCharge({
                                                                        id: `UC-${Date.now()}`,
                                                                        patientId: linkedPatient?.id,
                                                                        patientUhid: order.patientUhid,
                                                                        journeyId: linkedPatient?.journeyId || order.journeyId,
                                                                        doctorId: order.doctorStaffId || order.doctorId || undefined,
                                                                        date: toLocalIsoDate(),
                                                                        description: `Rx Dispense: ${order.items.map(i => i.name).join(', ')}`,
                                                                        amount: order.totalAmount,
                                                                        sourceType: 'pharmacy',
                                                                        sourceId: order.id,
                                                                        status: 'pending'
                                                                    } as UnbilledCharge as unknown as Record<string, unknown>);
                                                                    skipNextBackendStateSync(2 + updatedDrugs.filter(Boolean).length);
                                                                    dispatch({ type: 'UPDATE_PHARMACY_ORDER', payload: savedOrder });
                                                                    updatedDrugs.filter(Boolean).forEach((savedDrug) => dispatch({ type: 'UPDATE_DRUG', payload: savedDrug as Drug }));
                                                                    dispatch({ type: 'ADD_UNBILLED_CHARGE', payload: savedCharge });
                                                                    addToast(`Prescription ${order.id} dispensed successfully.`, 'success');
                                                                } catch (error) {
                                                                    addToast(error instanceof Error ? error.message : 'Unable to dispense prescription.', 'error');
                                                                } finally {
                                                                    setFulfillingOrderId(null);
                                                                }
                                                            }}
                                                            disabled={!!fulfillingOrderId}
                                                            aria-busy={fulfillingOrderId === order.id || undefined}
                                                            className={`inline-flex items-center justify-center gap-1.5 bg-primary text-white text-[10px] font-black px-4 py-2 rounded-xl hover:bg-primary-dark transition-all shadow-lg shadow-primary/20 uppercase tracking-widest disabled:opacity-70 disabled:cursor-not-allowed ${fulfillingOrderId === order.id ? 'btn-busy' : ''}`}
                                                        >
                                                            {fulfillingOrderId === order.id ? 'Dispensing' : 'Dispense Meds'}
                                                            {fulfillingOrderId === order.id && <ButtonBusyDots />}
                                                        </button>
                                                        <button
                                                            onClick={() => setPrescriptionPrintOrder(order)}
                                                            className="ml-2 border border-slate-200 bg-white text-slate-700 text-[10px] font-black px-4 py-2 rounded-xl hover:bg-slate-50 transition-all uppercase tracking-widest"
                                                        >
                                                            Print Rx
                                                        </button>
                                                    </td>
                                                </tr>
                                            );
                                        })
                                    )}
                                </tbody>
                            </table>
                        </div>
                        <Pagination page={ordersPage} total={orderSearchResults.length} perPage={HISTORY_PER_PAGE} onChange={setOrdersPage} />
                    </div>
                )}

                {/* â•â•â• TAB: Dispense & Bill (POS) â•â•â• */}
                {activeTab === 'dispense' && (
                    <div
                        className="grid grid-cols-1 lg:[grid-template-columns:minmax(0,1fr)_minmax(0,1fr)] min-h-0 mt-4"
                        style={{
                            gap: 'var(--vanta-header-margin, 14px)',
                            height: shellPanelHeight,
                            minHeight: shellPanelHeight,
                            maxHeight: shellPanelHeight
                        }}
                    >
                        <div className="bg-surface-light border border-border-light rounded-xl flex flex-col h-full min-h-0 min-w-0 overflow-hidden">
                            <div className="px-5 py-4 border-b border-border-light bg-white shrink-0">
                                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                                    <h3 className="font-black text-text-main text-xl">Add Medicines</h3>
                                    <div className="relative w-full sm:w-[320px]">
                                        <span className="material-icons-outlined absolute left-3 top-1/2 -translate-y-1/2 text-[20px] text-text-muted">search</span>
                                        <input
                                            type="text"
                                            value={posSearch}
                                            onChange={e => setPosSearch(e.target.value)}
                                            placeholder="Search medicine..."
                                            className="h-11 w-full rounded-xl border border-border-light bg-white pl-11 pr-3 text-sm text-text-main focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary"
                                        />
                                    </div>
                                </div>
                            </div>

                            <div className="flex-1 overflow-y-auto p-4 bg-gray-50/30">
                                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                                    {posFilteredDrugs.length === 0 ? (
                                        <div className="col-span-full py-12 text-center text-text-muted">No medicines found based on search.</div>
                                    ) : (
                                        posFilteredDrugs.map(drug => {
                                            const inStock = drug.stock > 0;
                                            return (
                                                <button key={drug.id} onClick={() => handleAddToCart(drug)} disabled={!inStock} className={`flex flex-col text-left p-3 rounded-xl border transition-all ${inStock ? 'bg-surface-light border-border-light hover:border-primary/50 hover:shadow-md' : 'bg-gray-100 border-gray-200 opacity-60 cursor-not-allowed'} relative group overflow-hidden`}>
                                                    <p className="font-bold text-text-main text-sm truncate w-full" title={drug.name}>{drug.name}</p>
                                                    <p className="text-[10px] text-text-muted truncate mb-2">{drug.generic} â€¢ {drug.batchNo}</p>
                                                    <div className="mt-auto flex items-end justify-between w-full">
                                                        <div>
                                                            <p className="text-primary font-black text-sm">{drug.price}</p>
                                                            <p className={`text-[10px] font-bold ${inStock ? 'text-green-600' : 'text-red-500'}`}>{inStock ? `${drug.stock} in stock` : 'Out of Stock'}</p>
                                                        </div>
                                                        {inStock && <div className="h-6 w-6 rounded-full bg-primary/10 text-primary flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity"><span className="material-icons-outlined text-[14px]">add</span></div>}
                                                    </div>
                                                </button>
                                            )
                                        })
                                    )}
                                </div>
                            </div>
                        </div>

                        <div className="bg-surface-light border border-border-light rounded-xl flex flex-col h-full min-h-0 min-w-0 overflow-hidden">
                            <div className="px-5 py-4 border-b border-border-light bg-white shrink-0 flex items-center justify-between">
                                <h3 className="font-black text-text-main text-xl flex items-center gap-2">
                                    <span className="material-icons-outlined text-primary">receipt_long</span>
                                    Current Bill
                                </h3>
                                <span className="text-xs bg-primary text-white font-bold px-2 py-0.5 rounded-full">{posCart.length} Items</span>
                            </div>

                            <div className="p-4 border-b border-border-light bg-gray-50/40 shrink-0 space-y-3">
                                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                                    <FormSearchSelect
                                        value={posPatientId}
                                        onSelectValue={handlePosPatientSelect}
                                        placeholder="Search & Link Patient"
                                        options={patients.map(p => ({ value: p.id, label: `${p.name} (${p.uhid})` }))}
                                        icon="person_search"
                                    />
                                    <FormSelect
                                        value={posSaleType}
                                        onChange={e => setPosSaleType(e.target.value)}
                                        options={[
                                            { value: 'Patient', label: 'Patient' },
                                            { value: 'Walk-in', label: 'Walk-in' }
                                        ]}
                                    />
                                    <FormInput value={posDoctor} onChange={e => setPosDoctor(e.target.value)} placeholder="Prescribing Doctor" />
                                    <FormSelect
                                        value={posPaymentMethod}
                                        onChange={e => setPosPaymentMethod(e.target.value)}
                                        options={[
                                            { value: 'Cash', label: 'Cash' },
                                            { value: 'UPI', label: 'UPI' },
                                            { value: 'Card', label: 'Card / Digital' },
                                            { value: 'Bank Transfer', label: 'Bank Transfer' },
                                            { value: 'Cheque', label: 'Cheque' },
                                            { value: 'Other', label: 'Other' }
                                        ]}
                                    />
                                </div>
                                {selectedPosPatient && (
                                    <div className="grid grid-cols-2 gap-2 text-[11px] text-text-muted bg-gray-50 rounded-lg border border-border-light px-3 py-2">
                                        <p className="truncate"><span className="font-bold text-text-main">Patient:</span> {selectedPosPatient.name}</p>
                                        <p className="truncate text-right"><span className="font-bold text-text-main">Phone:</span> {selectedPosPatient.phone || 'N/A'}</p>
                                    </div>
                                )}
                            </div>

                            <div className="flex-1 overflow-y-auto p-4 space-y-3">
                                {posCart.length === 0 ? (
                                    <div className="h-full flex flex-col items-center justify-center text-text-muted text-center p-6 empty-cart border-0">
                                        <span className="material-icons-outlined text-4xl mb-2 text-gray-300">shopping_cart</span>
                                        <p className="text-sm font-medium">Cart is empty</p>
                                        <p className="text-xs">Add medicines from the inventory to create a bill.</p>
                                    </div>
                                ) : (
                                    posCart.map(item => (
                                        <div key={item.id} className="flex flex-col gap-2 p-3 bg-gray-50 border border-gray-100 rounded-lg">
                                            <div className="flex justify-between items-start">
                                                <span className="font-bold text-sm text-text-main flex-1 pr-2 leading-tight">{item.name}</span>
                                                <button onClick={() => handleRemoveFromCart(item.id)} className="text-gray-400 hover:text-red-500"><span className="material-icons-outlined text-[16px]">close</span></button>
                                            </div>
                                            <div className="flex items-center justify-between mt-1">
                                                <div className="flex items-center bg-white border border-gray-200 rounded text-sm w-[90px]">
                                                    <button onClick={() => handleUpdatePosQty(item.id, item.qty - 1)} className="px-2 py-1 text-gray-500 hover:bg-gray-100 rounded-l">-</button>
                                                    <input type="number" value={item.qty} onChange={e => handleUpdatePosQty(item.id, parseInt(e.target.value) || 1)} className="w-full text-center focus:outline-none font-medium p-0 border-none h-auto bg-transparent" />
                                                    <button onClick={() => handleUpdatePosQty(item.id, item.qty + 1)} className="px-2 py-1 text-gray-500 hover:bg-gray-100 rounded-r">+</button>
                                                </div>
                                                <div className="text-right">
                                                    <p className="font-black text-text-main text-sm">{item.amount.toFixed(2)}</p>
                                                    <p className="text-[10px] text-text-muted">{item.price}/ea</p>
                                                    <p className="text-[10px] font-bold text-blue-600">
                                                        GST {Number(item.gstRate ?? 5).toFixed(2)}% (CGST {Number(item.cgstRate ?? Number(item.gstRate ?? 5) / 2).toFixed(2)}% + SGST {Number(item.sgstRate ?? Number(item.gstRate ?? 5) / 2).toFixed(2)}%)
                                                    </p>
                                                </div>
                                            </div>
                                        </div>
                                    ))
                                )}
                            </div>

                            <div className="border-t border-border-light bg-gray-50 p-4 shrink-0 space-y-2">
                                <div className="flex justify-between text-sm text-text-muted">
                                    <span>Subtotal</span>
                                    <span className="font-medium text-text-main">{posSubtotal.toFixed(2)}</span>
                                </div>
                                <div className="flex justify-between items-center text-sm text-text-muted">
                                    <span>Discount</span>
                                    <input type="number" value={displayNumericInput(posDiscount)} onChange={e => setPosDiscount(e.target.value === '' ? 0 : parseFloat(e.target.value) || 0)} className="w-20 text-right px-2 py-1 border border-border-light rounded bg-surface-light text-text-main focus:ring-1 focus:ring-primary focus:outline-none" placeholder="" />
                                </div>
                                <div className="border-t border-border-light pt-3 mt-1 flex justify-between items-center">
                                    <span className="font-bold text-text-main text-lg">Total</span>
                                    <span className="font-black text-primary text-lg">{posGrandTotal.toFixed(2)}</span>
                                </div>

                                <button onClick={handleCompleteSale} disabled={posCart.length === 0 || isCompletingSale} aria-busy={isCompletingSale || undefined} className={`w-full mt-3 py-3 rounded-xl font-bold text-white flex justify-center items-center gap-2 transition-all shadow-md disabled:opacity-70 ${isCompletingSale ? 'btn-busy bg-primary shadow-primary/20' : posCart.length > 0 ? 'bg-primary hover:bg-primary-dark shadow-primary/20' : 'bg-gray-300 shadow-none cursor-not-allowed'}`}>
                                    {!isCompletingSale && <span className="material-icons-outlined">print</span>}
                                    {isCompletingSale ? 'Completing & printing bill' : 'Complete & Print Bill'}
                                    {isCompletingSale && <ButtonBusyDots />}
                                </button>
                            </div>
                        </div>
                    </div>
                )}

                {/* --- TAB: Procurement Batches --- */}
                {activeTab === 'procurement' && (
                    <div className="bg-surface-light rounded-xl shadow-sm border border-border-light overflow-hidden flex flex-col mt-4">
                        <div className="h-[64px] px-5 border-b border-border-light flex items-center justify-between">
                            <h3 className="font-bold text-text-main text-lg flex items-center gap-2">
                                <span className="material-icons-outlined text-primary">inventory</span>
                                Procurement Batches
                                <span className="text-xs bg-blue-50 text-blue-700 font-bold px-3 py-1 rounded-full border border-blue-200 ml-2">
                                    {procurementSearchResults.length} found
                                </span>
                            </h3>
                            <div className="flex items-center gap-3">
                                <div className="relative group w-[250px] md:w-[280px]">
                                    <span className="material-icons-outlined absolute left-3.5 top-1/2 -translate-y-1/2 text-[20px] text-text-muted group-hover:text-primary group-focus-within:text-primary transition-colors">search</span>
                                    <input
                                        type="text"
                                        value={search}
                                        onChange={(e) => handlePharmacySearchChange(e.target.value)}
                                        placeholder="Search records..."
                                        className="h-10 w-full pl-11 pr-10 bg-white border border-border-light rounded-xl text-sm text-text-main focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary transition-all duration-200"
                                    />
                                    {search && (
                                        <button
                                            type="button"
                                            aria-label="Clear search"
                                            onClick={() => handlePharmacySearchChange('')}
                                            className="absolute right-2 top-1/2 -translate-y-1/2 h-7 w-7 rounded-md text-text-muted hover:text-primary hover:bg-primary/10 transition-colors"
                                        >
                                            <span className="material-icons-outlined text-[16px] leading-none">close</span>
                                        </button>
                                    )}
                                </div>
                                <button
                                    onClick={openRefill}
                                    type="button"
                                    aria-label="Refill Stock"
                                    title="Refill Stock"
                                    className="h-10 px-4 bg-primary hover:bg-primary-dark text-white rounded-xl inline-flex items-center justify-center gap-2 transition-all shadow-md shadow-primary/20 whitespace-nowrap"
                                >
                                    <span className="material-icons-outlined text-[18px]">add_circle</span>
                                    <span className="text-sm font-semibold">Refill Stock</span>
                                </button>
                            </div>
                        </div>
                        <div className="overflow-x-auto overflow-y-hidden h-[698px] flex flex-col">
                            <table className="table-unified w-full text-sm min-w-[920px]">
                                <thead className="bg-slate-50 text-[11px] font-black uppercase tracking-[0.16em] text-slate-400 h-[48px]">
                                    <tr>
                                        <th className="px-4 py-3 text-center w-[6%]">S.No.</th>
                                        <th className="px-4 py-3 text-left">PO ID</th>
                                        <th className="px-4 py-3 text-left">Drug</th>
                                        <th className="px-4 py-3 text-left">Supplier</th>
                                        <th className="px-4 py-3 text-left">Batch</th>
                                        <th className="px-4 py-3 text-right">Qty</th>
                                        <th className="px-4 py-3 text-right">Cost</th>
                                        <th className="px-4 py-3 text-left">Date</th>
                                        <th className="px-4 py-3 text-center">Status</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-border-light">
                                    {procurementSlice.map((po, idx) => (
                                        <tr key={po.id} className="h-[64px] hover:bg-gray-50">
                                            <td className="px-4 py-3 text-center text-text-muted font-medium">{(procurementPage - 1) * HISTORY_PER_PAGE + idx + 1}</td>
                                            <td className="px-4 py-3 font-mono text-xs font-bold">{po.id}</td>
                                            <td className="px-4 py-3 font-semibold">{po.drugName}</td>
                                            <td className="px-4 py-3">{po.supplier}</td>
                                            <td className="px-4 py-3">{po.batchNo}</td>
                                            <td className="px-4 py-3 text-right font-bold">{po.quantity}</td>
                                            <td className="px-4 py-3 text-right font-bold">₹{po.totalCost.toFixed(2)}</td>
                                            <td className="px-4 py-3">{po.date}</td>
                                            <td className="px-4 py-3 text-center">
                                                <span className={`px-2 py-1 rounded text-[10px] font-bold border ${po.status === 'Received' ? 'bg-green-50 text-green-700 border-green-200' : 'bg-amber-50 text-amber-700 border-amber-200'}`}>
                                                    {po.status}
                                                </span>
                                            </td>
                                        </tr>
                                    ))}
                                    {procurementSlice.length === 0 && (
                                        <tr>
                                            <td colSpan={9} className="h-[420px] px-6 py-8 text-center align-middle">
                                                <EmptyState variant="table" icon="inventory" title="No Batches Yet" description="Procurement batches will appear here once purchase orders are created." />
                                            </td>
                                        </tr>
                                    )}
                                </tbody>
                            </table>
                        </div>
                        <Pagination page={procurementPage} total={procurementSearchResults.length} perPage={HISTORY_PER_PAGE} onChange={setProcurementPage} />
                    </div>
                )}

                {/* â•â•â• TAB: Stock Ledger â•â•â• */}
                {activeTab === 'ledger' && (
                    <div className="bg-surface-light rounded-xl shadow-sm border border-border-light overflow-hidden flex flex-col mt-4">
                        <div className="h-[64px] px-5 border-b border-border-light flex items-center justify-between">
                            <h3 className="font-bold text-text-main text-lg flex items-center gap-2">
                                <span className="material-icons-outlined text-primary">account_balance</span>
                                Stock Ledger
                                <span className="text-xs bg-slate-100 text-slate-700 font-bold px-3 py-1 rounded-full border border-border-light ml-2">
                                    {ledgerSearchResults.length} found
                                </span>
                            </h3>
                            <div className="relative group w-[250px] md:w-[280px]">
                                <span className="material-icons-outlined absolute left-3.5 top-1/2 -translate-y-1/2 text-[20px] text-text-muted group-hover:text-primary group-focus-within:text-primary transition-colors">search</span>
                                <input
                                    type="text"
                                    value={search}
                                    onChange={(e) => handlePharmacySearchChange(e.target.value)}
                                    placeholder="Search records..."
                                    className="h-10 w-full pl-11 pr-10 bg-white border border-border-light rounded-xl text-sm text-text-main focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary transition-all duration-200"
                                />
                                {search && (
                                    <button
                                        type="button"
                                        aria-label="Clear search"
                                        onClick={() => handlePharmacySearchChange('')}
                                        className="absolute right-2 top-1/2 -translate-y-1/2 h-7 w-7 rounded-md text-text-muted hover:text-primary hover:bg-primary/10 transition-colors"
                                    >
                                        <span className="material-icons-outlined text-[16px] leading-none">close</span>
                                    </button>
                                )}
                            </div>
                        </div>
                        <div className="overflow-x-auto overflow-y-hidden h-[698px] flex flex-col">
                            <table className="table-unified w-full text-sm min-w-[980px]">
                                <thead className="bg-slate-50 text-[11px] font-black uppercase tracking-[0.16em] text-slate-400 h-[48px]">
                                    <tr>
                                        <th className="px-4 py-3 text-center w-[6%]">S.No.</th>
                                        <th className="px-4 py-3 text-left">Date</th>
                                        <th className="px-4 py-3 text-left">Item</th>
                                        <th className="px-4 py-3 text-center">Flow</th>
                                        <th className="px-4 py-3 text-right">Qty</th>
                                        <th className="px-4 py-3 text-right">Amount</th>
                                        <th className="px-4 py-3 text-left">Reference</th>
                                        <th className="px-4 py-3 text-left">Notes</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-border-light">
                                    {ledgerSlice.map((row, idx) => (
                                        <tr key={row.id} className="h-[64px] hover:bg-gray-50">
                                            <td className="px-4 py-3 text-center text-text-muted font-medium">{(ledgerPage - 1) * HISTORY_PER_PAGE + idx + 1}</td>
                                            <td className="px-4 py-3">{row.date}</td>
                                            <td className="px-4 py-3 font-semibold">{row.item}</td>
                                            <td className="px-4 py-3 text-center">
                                                <span className={`px-2 py-1 rounded text-[10px] font-bold border ${row.type === 'IN' ? 'bg-green-50 text-green-700 border-green-200' : 'bg-rose-50 text-rose-700 border-rose-200'}`}>
                                                    {row.type}
                                                </span>
                                            </td>
                                            <td className="px-4 py-3 text-right font-bold">{row.qty}</td>
                                            <td className="px-4 py-3 text-right font-bold">₹{Number(row.amount || 0).toFixed(2)}</td>
                                            <td className="px-4 py-3 font-mono text-xs">{row.reference}</td>
                                            <td className="px-4 py-3 text-xs text-text-muted">{row.note}</td>
                                        </tr>
                                    ))}
                                    {ledgerSlice.length === 0 && (
                                        <tr>
                                            <td colSpan={8} className="h-[420px] px-6 py-8 text-center align-middle">
                                                <EmptyState variant="table" icon="account_balance" title="No Ledger Entries" description="Stock movement entries will show here." />
                                            </td>
                                        </tr>
                                    )}
                                </tbody>
                            </table>
                        </div>
                        <Pagination page={ledgerPage} total={ledgerSearchResults.length} perPage={HISTORY_PER_PAGE} onChange={setLedgerPage} />
                    </div>
                )}

                {/* â•â•â• TAB: Dispensing History â•â•â• */}
                {activeTab === 'history' && (
                    <div className="bg-surface-light rounded-xl shadow-sm border border-border-light overflow-hidden flex flex-col mt-4">
                        <div className="h-[64px] px-5 border-b border-border-light flex justify-between items-center">
                            <h3 className="font-bold text-text-main text-lg flex items-center gap-2">
                                <span className="material-icons-outlined text-primary">history</span>
                                Dispensing History
                                <span className="text-xs bg-blue-50 text-blue-700 font-medium px-2.5 py-1 rounded-full flex items-center ml-2">{historySearchResults.length} found</span>
                            </h3>
                            <div className="relative group w-[250px] md:w-[280px]">
                                <span className="material-icons-outlined absolute left-3.5 top-1/2 -translate-y-1/2 text-[20px] text-text-muted group-hover:text-primary group-focus-within:text-primary transition-colors">search</span>
                                <input
                                    type="text"
                                    value={search}
                                    onChange={(e) => handlePharmacySearchChange(e.target.value)}
                                    placeholder="Search records..."
                                    className="h-10 w-full pl-11 pr-10 bg-white border border-border-light rounded-xl text-sm text-text-main focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary transition-all duration-200"
                                />
                                {search && (
                                    <button
                                        type="button"
                                        aria-label="Clear search"
                                        onClick={() => handlePharmacySearchChange('')}
                                        className="absolute right-2 top-1/2 -translate-y-1/2 h-7 w-7 rounded-md text-text-muted hover:text-primary hover:bg-primary/10 transition-colors"
                                    >
                                        <span className="material-icons-outlined text-[16px] leading-none">close</span>
                                    </button>
                                )}
                            </div>
                        </div>
                        <div className="overflow-x-auto overflow-y-hidden h-[698px] flex flex-col">
                            <table className="table-unified w-full text-left text-sm  min-w-[1000px]">
                                <thead className="bg-slate-50 text-[11px] font-black uppercase tracking-[0.16em] text-slate-400 h-[48px]">
                                    <tr>
                                        {[
                                            { label: 'S.No.', align: 'center' },
                                            { label: 'Transaction ID', align: 'left' },
                                            { label: 'Patient', align: 'left' },
                                            { label: 'Sale Type', align: 'left' },
                                            { label: 'Prescribed By', align: 'left' },
                                            { label: 'Drugs Dispensed', align: 'left' },
                                            { label: 'Amount', align: 'right' },
                                            { label: 'Date', align: 'left' },
                                            { label: 'Dispensed By', align: 'left' },
                                            { label: 'Status', align: 'center' },
                                            { label: 'Action', align: 'center' }
                                        ].map((col, i) => (
                                            <th
                                                key={i}
                                                style={{ width: historyColumnWidths[i] }}
                                                className={`px-5 py-3 text-${col.align} `}
                                                onMouseDown={(e) => onMouseDown(e, i, true)}
                                            >
                                                {col.label}
                                                
                                            </th>
                                        ))}
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-border-light">
                                    {historySlice.map((order, index) => {
                                        const patient = state.patients.find(p => p.uhid === order.patientUhid);
                                        const doctor = state.staff.find(s => s.id === order.doctorId);
                                        return (
                                            <tr key={order.id} className="h-[64px] hover:bg-gray-50 transition-colors">
                                                <td  className="px-5 py-2 text-center text-text-muted font-medium truncate">
                                                    {(historyPage - 1) * HISTORY_PER_PAGE + index + 1}
                                                </td>
                                                <td  className="px-5 py-2 font-bold text-text-main truncate">{order.id}</td>
                                                <td  className="px-5 py-2 truncate">
                                                    <p className="text-sm font-bold text-primary truncate">{patient?.name || 'Walk-in'}</p>
                                                    <p className="text-[10px] font-medium text-text-muted uppercase tracking-wider truncate">{order.patientUhid}</p>
                                                </td>
                                                <td  className="px-5 py-2 text-sm text-text-muted truncate">Dispensed</td>
                                                <td  className="px-5 py-2 text-sm text-text-muted truncate">{doctor?.name || 'Staff'}</td>
                                                <td  className="px-5 py-2 truncate">
                                                    <p className="text-xs text-text-main font-medium leading-relaxed max-w-[300px] truncate" title={order.items.map(item => item.name).join(', ')}>
                                                        {order.items.map(item => item.name).join(', ')}
                                                    </p>
                                                </td>
                                                <td  className="px-5 py-2 text-right font-black text-text-main truncate">₹ {order.totalAmount.toFixed(2)}</td>
                                                <td  className="px-5 py-2 text-text-muted text-xs font-medium truncate">{new Date(order.date).toLocaleDateString()}</td>
                                                <td  className="px-5 py-2 text-[11px] text-text-muted font-semibold max-w-[120px] truncate">System</td>
                                                <td  className="px-5 py-2 text-center truncate">
                                                    <span className={`px-2 py-1 rounded text-[10px] font-bold uppercase tracking-wider border bg-green-50 text-green-700 border-green-200`}>
                                                        Dispensed
                                                    </span>
                                                </td>
                                                <td  className="px-5 py-2 text-center overflow-visible">
                                                    <div className="relative inline-block">
                                                        <button onClick={() => { }} className="text-gray-400 hover:text-gray-700 p-1.5 rounded-lg hover:bg-gray-100 transition-colors peer">
                                                            <span className="material-icons-outlined text-[20px]">more_vert</span>
                                                        </button>
                                                        <div className="hidden peer-focus:block hover:block absolute right-0 top-full mt-1 z-50 bg-white rounded-lg shadow-xl border border-border-light py-1 min-w-[180px]">
                                                            <button
                                                                onClick={() => openReceiptPreview(order)}
                                                                className="w-full flex items-center gap-2.5 px-4 py-2 text-[13px] text-gray-700 hover:bg-gray-50 transition-colors"
                                                            >
                                                                <span className="material-icons-outlined text-[16px] text-gray-400">receipt_long</span>View Receipt
                                                            </button>
                                                            <button
                                                                onClick={() => openReceiptPreview(order, true)}
                                                                className="w-full flex items-center gap-2.5 px-4 py-2 text-[13px] text-gray-700 hover:bg-gray-50 transition-colors"
                                                            >
                                                                <span className="material-icons-outlined text-[16px] text-gray-400">print</span>Print Receipt
                                                            </button>
                                                        </div>
                                                    </div>
                                                </td>
                                            </tr>
                                        );
                                    })}
                                    {historySlice.length > 0 && historySlice.length < 10 && (
                                        <tr className="flex-1 border-0 border-transparent"></tr>
                                    )}
                                    {historySlice.length === 0 && (
                                        <tr>
                                            <td colSpan={11} className="h-[420px] px-6 py-8 text-center align-middle">
                                                <EmptyState
                                                    variant="table"
                                                    icon="history"
                                                    title="No Dispensing Records"
                                                    description="There are no past dispensing records available."
                                                />
                                            </td>
                                        </tr>
                                    )}
                                </tbody>
                            </table>
                        </div>
                        <Pagination page={historyPage} total={historySearchResults.length} perPage={HISTORY_PER_PAGE} onChange={setHistoryPage} />
                    </div>
                )}
                </section>
            </div>

            <Modal open={showForm} onClose={() => { if (isSavingDrug) return; clearAllErrors(); setShowForm(false); }} title={editingDrug ? 'Edit Drug' : 'Add New Drug'} size="lg"
                footer={<><button disabled={isSavingDrug} onClick={() => { clearAllErrors(); setShowForm(false); }} className="px-5 py-2.5 rounded-lg border border-border-light text-sm font-medium text-text-muted hover:bg-gray-50 transition-colors disabled:opacity-50 disabled:cursor-not-allowed">Cancel</button><button onClick={handleSave} disabled={isSavingDrug} aria-busy={isSavingDrug || undefined} className={`px-5 py-2.5 rounded-lg bg-primary text-white text-sm font-semibold hover:bg-primary-dark flex items-center gap-2 transition-colors disabled:opacity-70 disabled:cursor-not-allowed ${isSavingDrug ? 'btn-busy' : ''}`}>{!isSavingDrug && <span className="material-icons-outlined text-lg">{editingDrug ? 'save' : 'add'}</span>}{isSavingDrug ? (editingDrug ? 'Updating drug' : 'Adding drug') : (editingDrug ? 'Update Drug' : 'Add Drug')}{isSavingDrug && <ButtonBusyDots />}</button></>}>
                <div className="space-y-6">
                    <FormSection title="Drug Information" icon="medication">
                        <FormRow cols={3}>
                            <FormField label="Drug Name" required error={errors.name}>
                                <FormInput value={form.name} onChange={e => updateField('name', e.target.value)} onBlur={() => validate('name', form.name)} error={!!errors.name} />
                            </FormField>
                            <FormField label="Generic Name">
                                <FormInput value={form.generic} onChange={e => updateField('generic', e.target.value)} />
                            </FormField>
                            <FormField label="Category">
                                <FormSelect value={form.category} onChange={e => updateField('category', e.target.value)} placeholder="Select" options={categories.filter(c => c !== 'All').map(c => ({ value: c, label: c }))} />
                            </FormField>
                            <FormField label="HSN / SAC">
                                <FormInput value={form.hsnSac || ''} onChange={e => updateField('hsnSac', e.target.value)} placeholder="e.g. 3004" />
                            </FormField>
                            <FormField label="GST Slab">
                                <FormSelect
                                    value={String(form.gstRate ?? 5)}
                                    onChange={e => updateField('gstRate', e.target.value)}
                                    options={Array.from(new Set([...gstSlabs, Number(form.gstRate || 0)]))
                                        .sort((a, b) => a - b)
                                        .map(rate => ({ value: String(rate), label: `${rate}% GST` }))}
                                />
                            </FormField>
                            <FormField label="Batch Number">
                                <FormInput value={form.batchNo} onChange={e => updateField('batchNo', e.target.value)} placeholder="e.g. BT-2023-123" />
                            </FormField>
                        </FormRow>
                        <FormRow cols={3} className="mt-4">
                            <FormField label="CGST (%)">
                                <FormInput
                                    type="number"
                                    min={0}
                                    max={100}
                                    step="0.01"
                                    value={displayNumericInput(form.cgstRate)}
                                    onChange={e => updateField('cgstRate', e.target.value === '' ? 0 : e.target.value)}
                                    placeholder="e.g. 2.5"
                                />
                            </FormField>
                            <FormField label="SGST (%)">
                                <FormInput
                                    type="number"
                                    min={0}
                                    max={100}
                                    step="0.01"
                                    value={displayNumericInput(form.sgstRate)}
                                    onChange={e => updateField('sgstRate', e.target.value === '' ? 0 : e.target.value)}
                                    placeholder="e.g. 2.5"
                                />
                            </FormField>
                            <FormField label="Tags">
                                <FormInput
                                    value={(form.tags || []).join(', ')}
                                    onChange={e => updateField('tags', e.target.value.split(',').map(tag => tag.trim()).filter(Boolean))}
                                    placeholder="e.g. gst-5, otc, cold-chain"
                                />
                            </FormField>
                        </FormRow>
                    </FormSection>

                    <FormSection title="Stock & Pricing" icon="inventory">
                        <FormRow cols={3}>
                            <FormField label="Stock" required error={errors.stock}>
                                <FormInput type="number" value={displayNumericInput(form.stock)} onChange={e => updateField('stock', e.target.value === '' ? 0 : parseInt(e.target.value) || 0)} onBlur={() => validate('stock', form.stock)} error={!!errors.stock} />
                            </FormField>
                            <FormField label="Unit">
                                <FormInput value={form.unit} onChange={e => updateField('unit', e.target.value)} />
                            </FormField>
                            <FormField label="Reorder Level">
                                <FormInput type="number" value={displayNumericInput(form.reorderLevel)} onChange={e => updateField('reorderLevel', e.target.value === '' ? 0 : parseInt(e.target.value) || 0)} />
                            </FormField>
                        </FormRow>
                        <FormRow cols={4} className="mt-4">
                            <FormField label="Coming Rate (₹)" required>
                                <FormInput type="number" value={displayNumericInput(form.incomingPrice)} onChange={e => updateField('incomingPrice', e.target.value === '' ? 0 : parseFloat(e.target.value) || 0)} icon="currency_rupee" />
                            </FormField>
                            <FormField label="Going Rate (₹)" required error={errors.price}>
                                <FormInput type="number" value={displayNumericInput(form.price)} onChange={e => updateField('price', e.target.value === '' ? 0 : parseFloat(e.target.value) || 0)} onBlur={() => validate('price', form.price)} icon="currency_rupee" error={!!errors.price} />
                            </FormField>
                            <FormField label="Expiry Date">
                                <FormInput type="date" value={form.expiry} onChange={e => updateField('expiry', e.target.value)} />
                            </FormField>
                            <FormField label="Supplier">
                                <FormInput value={form.supplier} onChange={e => updateField('supplier', e.target.value)} icon="local_shipping" />
                            </FormField>
                        </FormRow>
                    </FormSection>
                </div>
            </Modal>

            <Modal open={showDispense} onClose={() => { if (!isDispensingBill) setShowDispense(false); }} title="Dispense Drugs" size="lg"
                footer={<><button disabled={isDispensingBill} onClick={() => setShowDispense(false)} className="px-5 py-2.5 rounded-lg border border-border-light text-sm font-medium text-text-muted hover:bg-gray-50 transition-colors disabled:opacity-50 disabled:cursor-not-allowed">Cancel</button><button onClick={handleDispenseSubmit} disabled={isDispensingBill} aria-busy={isDispensingBill || undefined} className={`px-5 py-2.5 rounded-lg bg-primary text-white text-sm font-semibold hover:bg-primary-dark flex items-center gap-2 transition-colors disabled:opacity-70 disabled:cursor-not-allowed ${isDispensingBill ? 'btn-busy' : ''}`}>{!isDispensingBill && <span className="material-icons-outlined text-lg">receipt</span>}{isDispensingBill ? 'Generating bill' : `Generate Bill - Rs ${dispenseTotal}`}{isDispensingBill && <ButtonBusyDots />}</button></>}>
                <div className="space-y-4">
                    <FormField label="Patient Name / UHID" required>
                        <FormSearchSelect
                            value={dispensePatient}
                            onSelectValue={setDispensePatient}
                            placeholder="Select patient (or Outpatient)"
                            options={[{ value: 'Outpatient', label: 'Walk-in / Outpatient' }, ...patients.map(p => ({ value: p.uhid, label: `${p.name} (${p.uhid})` }))]}
                            icon="person_search"
                        />
                    </FormField>
                    <div>
                        <label className="block text-xs font-semibold text-text-muted mb-2">Drugs</label>
                        {dispenseItems.map((item, idx) => (
                            <div key={idx} className="flex gap-2 mb-2">
                                <FormSelect value={item.drugId} onChange={e => {
                                    const items = [...dispenseItems];
                                    items[idx].drugId = e.target.value;
                                    setDispenseItems(items);
                                }} placeholder="Select drug..." options={drugs.map(d => ({ value: d.id, label: `${d.name} â€” ₹${d.price}/${d.unit} (Stock: ${d.stock})` }))} />
                                <FormInput type="number" min={1} value={item.qty} onChange={e => {
                                    const items = [...dispenseItems];
                                    items[idx].qty = parseInt(e.target.value) || 1;
                                    setDispenseItems(items);
                                }} className="!w-20 text-center" />
                                <button onClick={() => setDispenseItems(items => items.filter((_, i) => i !== idx))} className="p-2 rounded-lg hover:bg-red-50 text-text-muted hover:text-red-600">
                                    <span className="material-icons-outlined text-base">close</span>
                                </button>
                            </div>
                        ))}
                        <button onClick={() => setDispenseItems(items => [...items, { drugId: '', qty: 1 }])} className="text-primary text-xs font-medium flex items-center gap-1 mt-1 hover:underline">
                            <span className="material-icons-outlined text-sm">add</span>Add another drug
                        </button>
                    </div>
                    <div className="flex items-center justify-between p-3 bg-green-50 rounded-lg border border-green-200">
                        <span className="text-sm font-medium text-green-700">Total Amount</span>
                        <span className="text-xl font-bold text-green-700">₹ {dispenseTotal}</span>
                    </div>
                    <FormField label="Dispensed By" required>
                        <FormSelect value={dispensedBy} onChange={(e) => setDispensedBy(e.target.value)} placeholder="Select pharmacist..." options={[...pharmacists.map(p => ({ value: p.name, label: p.name })), ...(pharmacists.length === 0 ? [{ value: 'Pharmacist Ravi', label: 'Pharmacist Ravi' }] : [])]} />
                    </FormField>
                </div>
            </Modal>


            <Modal open={!!viewingDrug} onClose={() => setViewingDrug(null)} title="Medicine Details" size="lg">
                {viewingDrug && (
                    <div className="space-y-6">
                        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 bg-primary/5 p-4 rounded-xl border border-primary/10">
                            <div className="flex items-center gap-4">
                                <div className="h-16 w-16 rounded-2xl bg-primary text-white flex items-center justify-center text-3xl shadow-lg shadow-primary/20">
                                    <span className="material-icons-outlined text-4xl">medication</span>
                                </div>
                                <div>
                                    <h3 className="font-black text-text-main text-2xl leading-tight">{viewingDrug.name}</h3>
                                    <p className="text-sm text-text-muted font-bold uppercase tracking-widest mt-1">{viewingDrug.generic}</p>
                                </div>
                            </div>
                            <div className="text-right">
                                <span className={`px-3 py-1 rounded-full text-xs font-black uppercase tracking-widest ${getStockStatus(viewingDrug).color} bg-white shadow-sm border border-border-light`}>
                                    {getStockStatus(viewingDrug).label}
                                </span>
                                <p className="text-2xl font-black text-primary mt-2">₹{viewingDrug.price}</p>
                                <p className="text-[10px] text-text-muted font-bold uppercase tracking-widest italic">Unit Price</p>
                            </div>
                        </div>

                        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                            <div className="space-y-4">
                                <h4 className="font-black text-xs text-text-muted uppercase tracking-widest flex items-center gap-2">
                                    <span className="material-icons-outlined text-sm text-primary">inventory_2</span>
                                    Inventory Summary
                                </h4>
                                <div className="grid grid-cols-2 gap-3">
                                    <div className="p-3 bg-gray-50 rounded-xl border border-border-light">
                                        <p className="text-[10px] text-text-muted font-bold uppercase tracking-widest mb-1">Current Stock</p>
                                        <p className="text-lg font-black text-text-main">{viewingDrug.stock} <span className="text-xs font-medium text-text-muted">{viewingDrug.unit}</span></p>
                                    </div>
                                    <div className="p-3 bg-gray-50 rounded-xl border border-border-light">
                                        <p className="text-[10px] text-text-muted font-bold uppercase tracking-widest mb-1">Reorder Level</p>
                                        <p className="text-lg font-black text-text-main">{viewingDrug.reorderLevel} <span className="text-xs font-medium text-text-muted">{viewingDrug.unit}</span></p>
                                    </div>
                                    <div className="p-3 bg-gray-50 rounded-xl border border-border-light">
                                        <p className="text-[10px] text-text-muted font-bold uppercase tracking-widest mb-1">Batch Number</p>
                                        <p className="text-sm font-black text-text-main uppercase">{viewingDrug.batchNo}</p>
                                    </div>
                                    <div className="p-3 bg-gray-50 rounded-xl border border-border-light">
                                        <p className="text-[10px] text-text-muted font-bold uppercase tracking-widest mb-1">Category</p>
                                        <p className="text-sm font-black text-text-main uppercase">{viewingDrug.category}</p>
                                    </div>
                                    <div className="p-3 bg-gray-50 rounded-xl border border-border-light">
                                        <p className="text-[10px] text-text-muted font-bold uppercase tracking-widest mb-1">HSN / SAC</p>
                                        <p className="text-sm font-black text-text-main uppercase">{viewingDrug.hsnSac || 'Not Set'}</p>
                                    </div>
                                    <div className="p-3 bg-gray-50 rounded-xl border border-border-light">
                                        <p className="text-[10px] text-text-muted font-bold uppercase tracking-widest mb-1">GST Split</p>
                                        {(() => {
                                            const { gstRate, cgstRate, sgstRate } = getDrugTaxSplit(viewingDrug);
                                            return (
                                                <p className="text-sm font-black text-text-main">{gstRate.toFixed(2)}% <span className="text-[10px] font-bold text-text-muted">CGST {cgstRate.toFixed(2)}% + SGST {sgstRate.toFixed(2)}%</span></p>
                                            );
                                        })()}
                                    </div>
                                </div>
                            </div>

                            <div className="space-y-4">
                                <h4 className="font-black text-xs text-text-muted uppercase tracking-widest flex items-center gap-2">
                                    <span className="material-icons-outlined text-sm text-primary">analytics</span>
                                    Commercials & Compliance
                                </h4>
                                <div className="grid grid-cols-2 gap-3">
                                    <div className="p-3 bg-gray-50 rounded-xl border border-border-light">
                                        <p className="text-[10px] text-text-muted font-bold uppercase tracking-widest mb-1">Incoming Rate</p>
                                        <p className="text-lg font-black text-text-main">â‚¹{viewingDrug.incomingPrice || 0}</p>
                                    </div>
                                    <div className="p-3 bg-gray-50 rounded-xl border border-border-light">
                                        <p className="text-[10px] text-text-muted font-bold uppercase tracking-widest mb-1">Profit Margin</p>
                                        <p className="text-lg font-black text-green-600">â‚¹{viewingDrug.price - (viewingDrug.incomingPrice || 0)}</p>
                                    </div>
                                    <div className="p-3 bg-gray-50 rounded-xl border border-border-light col-span-2">
                                        <p className="text-[10px] text-text-muted font-bold uppercase tracking-widest mb-1">Expiry Status</p>
                                        <div className="flex items-center justify-between">
                                            <p className="text-sm font-black text-text-main">{viewingDrug.expiry || 'N/A'}</p>
                                            <span className={`px-2 py-0.5 rounded text-[10px] font-black uppercase tracking-tighter border ${getExpiryStatus(viewingDrug.expiry).bg} ${getExpiryStatus(viewingDrug.expiry).color}`}>
                                                {getExpiryStatus(viewingDrug.expiry).label}
                                            </span>
                                        </div>
                                    </div>
                                    <div className="p-3 bg-gray-50 rounded-xl border border-border-light col-span-2">
                                        <p className="text-[10px] text-text-muted font-bold uppercase tracking-widest mb-1">Tags</p>
                                        <p className="text-sm font-black text-text-main">{(viewingDrug.tags || []).length ? viewingDrug.tags?.join(', ') : 'No tags added'}</p>
                                    </div>
                                </div>
                            </div>
                        </div>

                        <div className="p-4 bg-gray-50 rounded-xl border border-border-light space-y-2">
                            <h4 className="font-black text-[10px] text-text-muted uppercase tracking-widest flex items-center gap-2">
                                <span className="material-icons-outlined text-sm text-primary">local_shipping</span>
                                Primary Supplier
                            </h4>
                            <div className="flex items-center gap-3">
                                <div className="h-10 w-10 rounded-lg bg-white border border-border-light flex items-center justify-center text-primary shadow-sm font-black italic">
                                    {viewingDrug.supplier?.slice(0, 1) || 'S'}
                                </div>
                                <p className="font-bold text-text-main">{viewingDrug.supplier || 'Not Specified'}</p>
                            </div>
                        </div>

                        <div className="flex justify-end gap-2 pt-2">
                            {canUpdate && <button onClick={() => { setViewingDrug(null); openEdit(viewingDrug); }} className="px-6 py-2.5 rounded-xl bg-primary text-white text-sm font-black hover:bg-primary-dark transition-all flex items-center gap-2 shadow-lg shadow-primary/20">
                                <span className="material-icons-outlined text-lg">edit</span>
                                Edit Details
                            </button>}
                            <button onClick={() => setViewingDrug(null)} className="px-6 py-2.5 rounded-xl border border-border-light text-sm font-bold text-text-muted hover:bg-gray-50 transition-all">
                                Close
                            </button>
                        </div>
                    </div>
                )}
            </Modal>

            <ConfirmDialog open={!!deleteTarget} onClose={() => setDeleteTarget(null)} onConfirm={() => { if (deleteTarget) dispatch({ type: 'DELETE_DRUG', payload: deleteTarget.id }); }} title="Delete Drug" message={`Remove ${deleteTarget?.name} from inventory?`} confirmLabel="Delete" />
        </div>
    );
}







