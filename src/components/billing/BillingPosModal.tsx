import { useDeferredValue, useEffect, useMemo, useState } from 'react';
import { useDataStore, type TariffItem, type UnbilledCharge, genId, genInvoiceId, skipNextBackendStateSync } from '../../context/dataStore';
import { createInvoice, createUnbilledCharge, saveTariffItem, settleUnbilledCharges, updateDrug } from '../../utils/api';
import Modal from '../ui/Modal';
import { ButtonBusyDots } from '../ui/Button';
import PrintPreviewFrame from '../ui/PrintPreviewFrame';
import { FormInput, FormSelect, FormSearchSelect } from '../ui/form';
import PrintableInvoice from '../ui/PrintableInvoice';
import { useToast } from '../ui/Toast';
import { usePrintPreviewHmrVersion } from '../../hooks/usePrintPreviewHmrVersion';
import { createPrintableInvoiceFromRecord, type PrintableInvoiceData } from '../../utils/printableInvoice';
import { resolveServiceLabels } from '../../utils/serviceLabels';

interface CartItem {
    id: string;
    name: string;
    qty: number;
    price: number;
    amount: number;
    type: 'drug' | 'service';
    originalItem: any;
}

interface BillingPosModalProps {
    open?: boolean;
    onClose?: () => void;
    activeTab?: string;
    inline?: boolean;
}

interface QuickTariffForm {
    name: string;
    category: TariffItem['category'];
    department: string;
    code: string;
    amount: string;
    taxSlab: NonNullable<TariffItem['taxSlab']>;
    notes: string;
}

type BillingCategoryFilter = 'all' | 'pharmacy' | 'lab' | 'consultation' | 'other';

const getInitialBillingCategory = (activeTab: string): BillingCategoryFilter => (
    activeTab === 'labs' ? 'lab' : activeTab === 'pharmacy' ? 'pharmacy' : 'all'
);

const displayNumericInput = (value: number | string | null | undefined) => {
    if (value === '' || value === null || value === undefined) return '';
    const numeric = typeof value === 'number' ? value : Number(value);
    return Number.isFinite(numeric) && numeric === 0 ? '' : String(value);
};

const GST_SLABS: NonNullable<TariffItem['taxSlab']>[] = ['0', '5', '12', '18', '28'];

const getGstSplitFromSlab = (taxSlab: NonNullable<TariffItem['taxSlab']>) => {
    const gstRate = Number(taxSlab);
    const splitRate = Number((gstRate / 2).toFixed(2));
    return { gstRate, cgstRate: splitRate, sgstRate: splitRate };
};

const formatPercent = (value: number) => value.toFixed(2).replace(/\.?0+$/, '');

const getTaxSlabLabel = (taxSlab: NonNullable<TariffItem['taxSlab']>) => {
    const { gstRate, cgstRate, sgstRate } = getGstSplitFromSlab(taxSlab);
    return `${formatPercent(gstRate)}% (CGST ${formatPercent(cgstRate)}% + SGST ${formatPercent(sgstRate)}%)`;
};

export default function BillingPosModal({ open = true, onClose, activeTab = 'pharmacy', inline = false }: BillingPosModalProps) {
    const { state, dispatch } = useDataStore();
    const { addToast } = useToast();
    const { patients, drugs, tariffMaster, departments, currentUser } = state;

    // POS State
    const [cart, setCart] = useState<CartItem[]>([]);
    const [search, setSearch] = useState('');
    const [patientId, setPatientId] = useState('');
    const [saleType, setSaleType] = useState('Walk-in');
    const [billingCategory, setBillingCategory] = useState<BillingCategoryFilter>(getInitialBillingCategory(activeTab));
    const [mobileNumber, setMobileNumber] = useState('');
    const [paymentMethod, setPaymentMethod] = useState('Cash');
    const [printData, setPrintData] = useState<PrintableInvoiceData | null>(null);
    const [showQuickTariffModal, setShowQuickTariffModal] = useState(false);
    const [isFinalizingBill, setIsFinalizingBill] = useState(false);
    const [isCreatingTariff, setIsCreatingTariff] = useState(false);
    const [quickTariffForm, setQuickTariffForm] = useState<QuickTariffForm>({
        name: '',
        category: 'other',
        department: 'General',
        code: '',
        amount: '',
        taxSlab: '0',
        notes: ''
    });
    
    // Discount input
    const [discountRateInput, setDiscountRateInput] = useState<number | string>('');
    const printPreviewHmrVersion = usePrintPreviewHmrVersion();
    const shellPanelHeight = 'calc(100vh - (var(--vanta-header-margin, 14px) * 2))';
    const brandPrimary = state.hospitalConfig?.primaryColor || '#2563eb';
    const gradientStart = state.hospitalConfig?.gradientStartColor || brandPrimary;
    const gradientEnd = state.hospitalConfig?.gradientEndColor || state.hospitalConfig?.accentColor || '#06b6d4';
    const headerGradient = `linear-gradient(90deg, ${gradientStart} 0%, ${gradientEnd} 100%)`;
    const serviceLabels = resolveServiceLabels(state.hospitalConfig);
    const deferredSearch = useDeferredValue(search);

    const getDefaultTariffCategory = (category: BillingCategoryFilter): TariffItem['category'] => {
        if (category === 'lab' || category === 'consultation' || category === 'other') return category;
        return 'other';
    };

    const getDefaultTariffDepartment = (category: TariffItem['category']) => {
        const byCategory = {
            lab: serviceLabels.labs,
            consultation: serviceLabels.consultation,
            surgery: 'General Surgery',
            room: 'Ward',
            other: 'Front Office'
        } satisfies Record<TariffItem['category'], string>;
        const preferred = byCategory[category];
        return departments.find(dept => dept.name.toLowerCase() === preferred.toLowerCase())?.name
            || preferred;
    };

    const openQuickTariffModal = () => {
        const defaultCategory = getDefaultTariffCategory(billingCategory);
        setQuickTariffForm({
            name: search.trim(),
            category: defaultCategory,
            department: getDefaultTariffDepartment(defaultCategory),
            code: '',
            amount: '',
            taxSlab: '0',
            notes: search.trim() ? `Created from POS search: ${search.trim()}` : ''
        });
        setShowQuickTariffModal(true);
    };

    const computeTariffRate = (item: any) => {
        const profileRate = Number(item.priceCash ?? item.basePrice ?? 0);
        const markupMultiplier = 1 + (Number(item.markupPercent || 0) / 100);
        const discountMultiplier = 1 - (Number(item.discountPercent || 0) / 100);
        return Number(Math.max(0, profileRate * markupMultiplier * discountMultiplier).toFixed(2));
    };

    const clampPercent = (value: unknown) => {
        const numeric = Number(value);
        return Number.isFinite(numeric) ? Math.min(100, Math.max(0, numeric)) : 0;
    };

    const getItemGstRate = (item: CartItem) => {
        if (item.type === 'drug') {
            return clampPercent(item.originalItem?.gstRate ?? 5);
        }
        return clampPercent(item.originalItem?.taxSlab ?? item.originalItem?.taxPercent ?? 0);
    };

    const getItemTaxSplit = (item: CartItem) => {
        const gstRate = getItemGstRate(item);
        const fallbackSplit = Number((gstRate / 2).toFixed(2));
        const cgstRate = clampPercent(item.originalItem?.cgstRate ?? fallbackSplit);
        const sgstRate = clampPercent(item.originalItem?.sgstRate ?? fallbackSplit);
        return { gstRate, cgstRate, sgstRate };
    };

    const isLabService = (item: any) => {
        const billingLink = String(item.billingLink || '').toLowerCase();
        const category = String(item.category || '').toLowerCase();
        const department = String(item.department || '').toLowerCase();
        const code = String(item.code || '').toLowerCase();
        return billingLink === 'lab'
            || category === 'lab'
            || department.includes('lab')
            || department.includes('diagnostic')
            || department.includes('radiology')
            || code.startsWith('lab-');
    };

    const isConsultationService = (item: any) => {
        const billingLink = String(item.billingLink || '').toLowerCase();
        const category = String(item.category || '').toLowerCase();
        const department = String(item.department || '').toLowerCase();
        const code = String(item.code || '').toLowerCase();
        return billingLink === 'consultation'
            || category === 'consultation'
            || department.includes('consult')
            || code.startsWith('cons-');
    };

    const getItemSourceType = (item: any): UnbilledCharge['sourceType'] => {
        if (!item) return 'other';
        if (item.posType === 'drug') return 'pharmacy';

        const billingLink = String(item.billingLink || '').toLowerCase();
        if (billingLink === 'lab' || billingLink === 'consultation' || billingLink === 'room' || billingLink === 'surgery' || billingLink === 'other') {
            return billingLink;
        }

        if (isLabService(item)) return 'lab';
        if (isConsultationService(item)) return 'consultation';

        const category = String(item.category || '').toLowerCase();
        if (category === 'room' || category === 'surgery' || category === 'other') {
            return category as UnbilledCharge['sourceType'];
        }

        return 'other';
    };

    const matchesBillingCategory = (item: any) => {
        if (billingCategory === 'all') return true;
        const sourceType = getItemSourceType(item);
        if (billingCategory === 'other') {
            return sourceType !== 'pharmacy' && sourceType !== 'lab' && sourceType !== 'consultation';
        }
        return sourceType === billingCategory;
    };

    useEffect(() => {
        setBillingCategory(getInitialBillingCategory(activeTab));
    }, [activeTab]);

    // Derived Data
    const searchResults = useMemo(() => {
        const lowerSearch = deferredSearch.toLowerCase();

        const drugResults = drugs
            .filter(d => d.name.toLowerCase().includes(lowerSearch) || d.generic.toLowerCase().includes(lowerSearch))
            .map(d => ({ ...d, posType: 'drug' as const }));

        const serviceResults = (tariffMaster || [])
            .filter(t => t.status === 'active')
            .filter(t =>
                t.name.toLowerCase().includes(lowerSearch)
                || (t.code || '').toLowerCase().includes(lowerSearch)
                || (t.department || '').toLowerCase().includes(lowerSearch)
            )
            .map(t => ({
                ...t,
                category: t.department || t.category,
                price: computeTariffRate(t),
                posType: 'service' as const
            }));

        const allResults = !lowerSearch
            ? [...drugs.map(d => ({ ...d, posType: 'drug' as const })), ...serviceResults]
            : [...drugResults, ...serviceResults];

        return allResults.filter(matchesBillingCategory);
    }, [deferredSearch, drugs, tariffMaster, billingCategory]);

    const addToCart = (item: any, type: 'drug' | 'service') => {
        setCart(current => {
            const existing = current.find(i => i.id === item.id);
            if (existing) {
                return current.map(i => i.id === item.id ? { ...i, qty: i.qty + 1, amount: Number(((i.qty + 1) * i.price).toFixed(2)) } : i);
            }
            return [...current, {
                id: item.id,
                name: item.name,
                qty: 1,
                price: item.price,
                amount: item.price,
                type,
                originalItem: item
            }];
        });
    };

    const updateQty = (id: string, newQty: number) => {
        if (newQty < 1) return;
        setCart(current => current.map(item => item.id === id ? { ...item, qty: newQty, amount: Number((newQty * item.price).toFixed(2)) } : item));
    };

    const removeFromCart = (id: string) => {
        setCart(current => current.filter(item => item.id !== id));
    };

    const handleQuickTariffCreate = async () => {
        if (isCreatingTariff) return;
        const name = quickTariffForm.name.trim();
        const department = quickTariffForm.department.trim();
        const amount = Number(quickTariffForm.amount);

        if (!name) {
            addToast('Tariff name is required', 'error');
            return;
        }

        if (!department) {
            addToast('Department is required', 'error');
            return;
        }

        if (!Number.isFinite(amount) || amount <= 0) {
            addToast('Enter a valid tariff amount', 'error');
            return;
        }

        const duplicate = (tariffMaster || []).find(item => item.name.trim().toLowerCase() === name.toLowerCase());
        if (duplicate) {
            addToast(`Tariff "${duplicate.name}" already exists`, 'error');
            return;
        }

        const taxSplit = getGstSplitFromSlab(quickTariffForm.taxSlab);
        const payload: TariffItem = {
            id: '',
            name,
            category: quickTariffForm.category,
            type: 'fixed',
            billingLink: quickTariffForm.category,
            serviceScope: 'All',
            chargeUnit: 'per_service',
            resourceScope: 'department',
            basePrice: amount,
            taxPercent: taxSplit.gstRate,
            status: 'active',
            department,
            code: quickTariffForm.code.trim(),
            priceCash: amount,
            packagePrice: 0,
            discountPercent: 0,
            markupPercent: 0,
            taxSlab: quickTariffForm.taxSlab,
            cgstRate: taxSplit.cgstRate,
            sgstRate: taxSplit.sgstRate,
            genderScope: 'All',
            notes: quickTariffForm.notes.trim()
        };

        let savedPayload = payload;
        setIsCreatingTariff(true);
        try {
            savedPayload = await saveTariffItem(payload as unknown as Record<string, unknown>) as TariffItem;
        } catch (error) {
            addToast(error instanceof Error ? error.message : 'Unable to create tariff.', 'error');
            return;
        } finally {
            setIsCreatingTariff(false);
        }

        dispatch({ type: 'ADD_TARIFF_ITEM', payload: savedPayload });
        if (currentUser) {
            dispatch({
                type: 'ADD_AUDIT_LOG',
                payload: {
                    id: genId('LOG'),
                    timestamp: new Date().toISOString(),
                    userId: currentUser.id,
                    userName: currentUser.name,
                    action: 'ADD_TARIFF',
                    module: 'Billing',
                    details: `Added tariff "${savedPayload.name}" from POS billing`,
                    severity: 'info'
                }
            });
        }

        const createdItem = {
            ...savedPayload,
            category: savedPayload.department || savedPayload.category,
            price: computeTariffRate(savedPayload),
            posType: 'service' as const
        };

        addToCart(createdItem, 'service');
        setSearch(savedPayload.name);
        setShowQuickTariffModal(false);
        addToast(`Tariff "${savedPayload.name}" created and added to bill`, 'success');
    };

    // Computations
    const subtotal = cart.reduce((sum, item) => sum + item.amount, 0);
    
    const safeDiscountPercent = Math.min(100, Math.max(0, Number(discountRateInput) || 0));
    const discountAmount = Number(((subtotal * safeDiscountPercent) / 100).toFixed(2));

    const taxableAmount = Math.max(0, subtotal - discountAmount);
    const discountRatio = subtotal > 0 ? discountAmount / subtotal : 0;
    const cartTaxDetails = cart.map(item => {
        const { gstRate, cgstRate, sgstRate } = getItemTaxSplit(item);
        const itemTaxableAmount = Number(Math.max(0, item.amount * (1 - discountRatio)).toFixed(2));
        const cgstAmount = Number(((itemTaxableAmount * cgstRate) / 100).toFixed(2));
        const sgstAmount = Number(((itemTaxableAmount * sgstRate) / 100).toFixed(2));
        return {
            item,
            itemTaxableAmount,
            gstRate,
            cgstRate,
            sgstRate,
            cgstAmount,
            sgstAmount,
            taxAmount: Number((cgstAmount + sgstAmount).toFixed(2))
        };
    });
    const cgst = Number(cartTaxDetails.reduce((sum, item) => sum + item.cgstAmount, 0).toFixed(2));
    const sgst = Number(cartTaxDetails.reduce((sum, item) => sum + item.sgstAmount, 0).toFixed(2));
    const grandTotal = Math.max(0, Number((taxableAmount + cgst + sgst).toFixed(2)));
    const usePatientLedger = false;

    const handlePatientSelect = (val: string) => {
        setPatientId(val);
        const p = patients.find(patient => patient.id === val || patient.uhid === val);
        if (p) {
            setSaleType(p.status === 'admitted' || p.status === 'critical' ? 'Inpatient' : 'Outpatient');
            setMobileNumber(p.phone || '');
        } else {
            setSaleType('Walk-in');
            setMobileNumber('');
        }
    };

    const handleComplete = async () => {
        if (isFinalizingBill) return;
        if (cart.length === 0) {
            addToast('Cart is empty', 'error');
            return;
        }

        const normalizedMobile = mobileNumber.replace(/\D/g, '');
        if (normalizedMobile.length < 10) {
            addToast('Please collect a valid mobile number before completing bill', 'error');
            return;
        }
        const patient = patients.find(p => p.id === patientId || p.uhid === patientId);
        const reservedInvoiceRecords = [
            ...state.invoices,
            ...state.unbilledCharges
                .map(charge => String(charge.sourceId || '').trim().toUpperCase())
                .filter(sourceId => /^INV\d+$/.test(sourceId))
                .map(id => ({ id } as any))
        ];
        const invoiceId = genInvoiceId(reservedInvoiceRecords, state.hospitalConfig?.hospitalCode || 'SR');
        const sourceId = invoiceId;
        const createdChargeIds: string[] = [];
        const shouldAutoSettle = !usePatientLedger;
        const today = new Date().toISOString().split('T')[0];
        const stockShortage = cart
            .filter(item => item.type === 'drug')
            .find(item => {
                const drug = drugs.find(d => d.id === item.id);
                return drug && drug.stock < item.qty;
            });
        if (stockShortage) {
            addToast(`Not enough stock for ${stockShortage.name}`, 'error');
            return;
        }

        const summarySourceType: UnbilledCharge['sourceType'] = billingCategory === 'all'
            ? Array.from(new Set(cart.map(item => getItemSourceType(item.originalItem)))).length === 1
                ? getItemSourceType(cart[0]?.originalItem)
                : 'other'
            : billingCategory;
        const summaryDescription = cart.length === 1
            ? `Billing POS: ${cart[0].name}`
            : `Billing POS: ${cart[0].name} +${cart.length - 1} more`;
        const chargesToCreate: UnbilledCharge[] = [{
            id: genId('CHG'),
            patientId: patient?.id,
            patientUhid: patient?.uhid || 'Walk-in',
            journeyId: patient?.journeyId,
            date: today,
            description: `${summaryDescription} | Mobile: ${normalizedMobile}`,
            amount: Number(grandTotal.toFixed(2)),
            sourceType: summarySourceType,
            sourceId,
            status: shouldAutoSettle ? 'settled' : 'pending'
        }];

        const printLineItems: PrintableInvoiceData['lineItems'] = [
            ...cartTaxDetails.map(({ item, gstRate, cgstRate, sgstRate, cgstAmount, sgstAmount, taxAmount }) => ({
                description: item.name,
                qty: item.qty,
                rate: Number(item.price.toFixed(2)),
                amount: Number(item.amount.toFixed(2)),
                hsnSac: item.type === 'drug' ? String(item.originalItem?.hsnSac || '').trim() || undefined : undefined,
                expiryDate: item.type === 'drug' ? String(item.originalItem?.expiry || item.originalItem?.expiryDate || '').trim() || undefined : undefined,
                gstRate,
                cgstRate,
                sgstRate,
                taxAmount,
                cgstAmount,
                sgstAmount,
            })),
            ...(discountAmount > 0
                ? [{
                    description: `Discount (${safeDiscountPercent.toFixed(2)}%)`,
                    qty: 1,
                    rate: Number((-discountAmount).toFixed(2)),
                    amount: Number((-discountAmount).toFixed(2)),
                }]
                : []),
        ];

        setIsFinalizingBill(true);
        try {
            const savedDrugs = await Promise.all(cart.filter(i => i.type === 'drug').map(async item => {
                const drug = drugs.find(d => d.id === item.id);
                if (!drug) return null;
                return updateDrug(drug.id, { ...drug, stock: Math.max(0, drug.stock - item.qty) });
            }));

            const savedCharges = await Promise.all(chargesToCreate.map(charge => createUnbilledCharge(charge as unknown as Record<string, unknown>)));
            createdChargeIds.push(...savedCharges.map((charge: UnbilledCharge) => charge.id));
            skipNextBackendStateSync(shouldAutoSettle ? 3 : 2);
            savedDrugs.filter(Boolean).forEach((drug: any) => dispatch({ type: 'UPDATE_DRUG', payload: drug }));
            savedCharges.forEach((charge: UnbilledCharge) => dispatch({ type: 'ADD_UNBILLED_CHARGE', payload: charge }));

            if (shouldAutoSettle) {
                const savedInvoice = await createInvoice({
                    id: invoiceId,
                    patientUhid: patient?.uhid || 'Walk-in',
                    journeyId: patient?.journeyId,
                    date: today,
                    items: cartTaxDetails.map(({ item, gstRate, cgstRate, sgstRate, taxAmount, cgstAmount, sgstAmount }, idx) => ({
                        id: `${invoiceId}-ITM-${idx + 1}`,
                        description: item.name,
                        qty: item.qty,
                        rate: Number(item.price.toFixed(2)),
                        amount: Number(item.amount.toFixed(2)),
                        hsnSac: item.type === 'drug' ? String(item.originalItem?.hsnSac || '').trim() || undefined : undefined,
                        expiryDate: item.type === 'drug' ? String(item.originalItem?.expiry || item.originalItem?.expiryDate || '').trim() || undefined : undefined,
                        gstRate,
                        cgstRate,
                        sgstRate,
                        taxAmount,
                        cgstAmount,
                        sgstAmount,
                        sourceId,
                        sourceType: getItemSourceType(item.originalItem),
                    })),
                    subtotal,
                    discount: discountAmount,
                    tax: Number((cgst + sgst).toFixed(2)),
                    total: grandTotal,
                    status: 'settled',
                    paymentMethod,
                    billedBy: state.currentUser?.name || 'System Admin',
                });
                if (createdChargeIds.length > 0) {
                    await settleUnbilledCharges(createdChargeIds);
                }
                dispatch({ type: 'ADD_INVOICE', payload: savedInvoice as any });
                dispatch({ type: 'SETTLE_UNBILLED_CHARGES', payload: createdChargeIds });
                setPrintData(createPrintableInvoiceFromRecord(savedInvoice, {
                    patientName: savedInvoice.patientName || patient?.name || 'Walk-in Patient',
                    uhid: patient?.uhid || 'Walk-in',
                    patientPhone: patient?.phone || mobileNumber || '',
                    patientSex: patient?.gender || '',
                    patientAge: patient?.age,
                    doctorName: patient?.doctor || state.currentUser?.name || 'System Admin',
                    department: billingCategory === 'consultation'
                        ? 'General'
                        : String(cart[0]?.originalItem?.department || cart[0]?.originalItem?.category || 'General'),
                    visitType: patient?.status === 'admitted' ? 'IP' : 'OP',
                    paymentMode: paymentMethod,
                    lineItems: printLineItems,
                    discountAmount,
                    discountPercent: safeDiscountPercent,
                    taxableAmount,
                    tax: Number((cgst + sgst).toFixed(2)),
                    cgst,
                    sgst,
                    grandTotal
                }));
                addToast(`Payment received. Invoice ${invoiceId} finalized.`, 'success');
            }
        } catch (error) {
            addToast(error instanceof Error ? error.message : 'Unable to save bill.', 'error');
            return;
        } finally {
            setIsFinalizingBill(false);
        }

        // Reset and close
        setCart([]);
        setPatientId('');
        setMobileNumber('');
        setPaymentMethod('Cash');
        setBillingCategory(getInitialBillingCategory(activeTab));
        setDiscountRateInput('');
        if (onClose) onClose();
    };

    if (printData) {
        return (
            <PrintPreviewFrame
                key={`pos-invoice-preview-${printPreviewHmrVersion}`}
                title="Invoice Preview"
                onClose={() => {
                    setPrintData(null);
                    if (onClose) onClose();
                }}
                onDownloadPdf={() => window.print()}
            >
                <PrintableInvoice
                    invoice={printData}
                    autoClose={false}
                />
            </PrintPreviewFrame>
        );
    }

    const content = (
        <div
            className={`grid grid-cols-1 lg:grid-cols-2 gap-4 ${inline ? '' : '-m-5 p-5'}`}
            style={{ height: shellPanelHeight, minHeight: shellPanelHeight, maxHeight: shellPanelHeight }}
        >
            <div className="bg-white border border-slate-200 rounded-xl flex flex-col min-h-0 overflow-hidden">
                <div
                    className="h-[72px] px-5 border-b shrink-0 flex items-center"
                    style={{ background: headerGradient, borderBottomColor: brandPrimary }}
                >
                    <h3 className="text-xl font-black text-white">Services &amp; Pharmacies</h3>
                </div>
                <div className="p-4 border-b border-slate-200 bg-slate-50/40 shrink-0">
                    <div className="relative w-full">
                        <span className="material-icons-outlined absolute left-3 top-1/2 -translate-y-1/2 text-slate-400">search</span>
                        <input
                            type="text"
                            value={search}
                            onChange={e => setSearch(e.target.value)}
                            placeholder="Search medicines, services, doctor tests..."
                            className="h-11 w-full rounded-xl border border-slate-200 bg-white pl-11 pr-3 text-sm text-slate-700 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-400"
                        />
                    </div>
                </div>
                <div
                    className="flex-1 overflow-y-auto hide-scrollbar p-4 bg-slate-50/30"
                    style={{ scrollbarWidth: 'none', msOverflowStyle: 'none' }}
                >
                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                        {searchResults.length === 0 ? (
                            <div className="col-span-full py-16">
                                <div className="mx-auto flex max-w-md flex-col items-center rounded-3xl border border-dashed border-slate-300 bg-white px-6 py-10 text-center shadow-sm">
                                    <span className="material-icons-outlined text-5xl text-slate-300">playlist_add</span>
                                    <h4 className="mt-4 text-xl font-black text-slate-800">No bill item found</h4>
                                    <p className="mt-2 text-sm text-slate-500">
                                        Create a simple tariff here, add it to this bill instantly, and keep tariff master in sync.
                                    </p>
                                    <button
                                        type="button"
                                        onClick={openQuickTariffModal}
                                        className="mt-5 inline-flex items-center gap-2 rounded-xl bg-primary px-4 py-2.5 text-sm font-bold text-white transition-colors hover:bg-primary-dark"
                                    >
                                        <span className="material-icons-outlined text-[18px]">add_circle</span>
                                        {search.trim() ? `Create "${search.trim()}" tariff` : 'Create Tariff'}
                                    </button>
                                </div>
                            </div>
                        ) : (
                            searchResults.map(item => (
                                <button
                                    key={item.id}
                                    onClick={() => addToCart(item, item.posType)}
                                    className="group relative flex min-h-[164px] flex-col overflow-hidden rounded-2xl border border-slate-200/90 bg-gradient-to-b from-white to-slate-50 text-left transition-all duration-200 hover:-translate-y-0.5 hover:border-slate-300 hover:shadow-[0_14px_28px_-18px_rgba(15,23,42,0.35)]"
                                >
                                    <div className="flex flex-1 flex-col p-4">
                                        <div className="flex items-start justify-between gap-2">
                                            <div className="flex min-w-0 flex-1 items-start gap-2">
                                                <span className={`inline-flex h-7 w-7 items-center justify-center rounded-lg ${item.posType === 'drug' ? 'bg-emerald-100 text-emerald-700' : 'bg-blue-100 text-blue-700'}`}>
                                                    <span className="material-icons-outlined text-[15px]">{item.posType === 'drug' ? 'medication' : 'biotech'}</span>
                                                </span>
                                                <p className="min-w-0 font-black text-[18px] tracking-[-0.01em] leading-tight text-slate-800 line-clamp-2 break-words">{item.name}</p>
                                            </div>
                                        </div>
                                        <p className="mt-2 text-[13px] text-slate-500 truncate">{(item as any).generic || item.category || 'General Service'}</p>
                                        <div className="mt-auto flex items-end justify-between rounded-xl border border-slate-100 bg-white/90 px-3 py-2.5">
                                            <p className="font-black text-[26px] tracking-[-0.02em] leading-none text-slate-900">{item.price}</p>
                                            {item.posType === 'drug' ? <p className="text-[12px] font-black text-slate-500">{item.stock} left</p> : <p className="text-[12px] font-black text-blue-600">Service</p>}
                                        </div>
                                    </div>
                                </button>
                            ))
                        )}
                    </div>
                </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl flex flex-col min-h-0 overflow-hidden">
                <div
                    className="h-[72px] px-5 border-b shrink-0 flex items-center justify-between"
                    style={{ background: headerGradient, borderBottomColor: brandPrimary }}
                >
                    <h3 className="text-xl font-black text-white">Current Bill</h3>
                    <span className="text-xs bg-white/15 text-white border border-white/35 font-bold px-2 py-0.5 rounded-full">{cart.length} Items</span>
                </div>
                <div className="p-4 border-b border-slate-200 bg-slate-50/40 shrink-0">
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                        <FormSearchSelect
                            value={patientId}
                            onSelectValue={handlePatientSelect}
                            placeholder="Search & Link Patient Profile"
                            options={patients.map(p => ({ value: p.uhid, label: `${p.name} (${p.uhid})` }))}
                            icon="person_search"
                        />
                        <FormSelect
                            value={billingCategory}
                            onChange={e => setBillingCategory(e.target.value as BillingCategoryFilter)}
                            options={[
                                { value: 'all', label: 'All' },
                                { value: 'pharmacy', label: serviceLabels.pharmacy },
                                { value: 'lab', label: serviceLabels.labs },
                                { value: 'consultation', label: serviceLabels.consultation },
                                { value: 'other', label: 'Others' },
                            ]}
                        />
                    </div>
                    <div className="mt-3 grid grid-cols-1 md:grid-cols-3 gap-3">
                        <FormSelect
                            value={saleType}
                            onChange={e => setSaleType(e.target.value)}
                            options={[
                                { value: 'Inpatient', label: 'Inpatient' },
                                { value: 'Outpatient', label: 'Outpatient' },
                                { value: 'Walk-in', label: 'Walk-in' },
                            ]}
                        />
                        <FormInput
                            value={mobileNumber}
                            onChange={e => setMobileNumber(e.target.value)}
                            placeholder="Mobile No. (Required)"
                            type="tel"
                        />
                        <FormSelect
                            value={paymentMethod}
                            onChange={e => setPaymentMethod(e.target.value)}
                            options={[
                                { value: 'Cash', label: 'Cash' },
                                { value: 'UPI', label: 'UPI' },
                                { value: 'Card', label: 'Card' },
                                { value: 'Bank', label: 'Bank' },
                                { value: 'Cheque', label: 'Cheque' }
                            ]}
                        />
                    </div>
                </div>
                <div className="flex-1 overflow-y-auto p-4 space-y-3">
                    {cart.length === 0 ? (
                        <div className="h-full flex flex-col items-center justify-center text-slate-500 text-center">
                            <span className="material-icons-outlined text-4xl mb-2 text-slate-300">shopping_cart</span>
                            <p className="text-sm font-medium">Cart is empty</p>
                        </div>
                    ) : (
                        cart.map(item => (
                            <div key={item.id} className="p-3 rounded-xl border border-slate-200 bg-slate-50">
                                <div className="flex justify-between items-start">
                                    <div className="pr-2">
                                        <p className="font-bold text-sm text-slate-800">{item.name}</p>
                                        <p className="text-[10px] text-slate-500 uppercase font-bold">{item.type}</p>
                                    </div>
                                    <button onClick={() => removeFromCart(item.id)} className="text-slate-400 hover:text-red-500">
                                        <span className="material-icons-outlined text-[16px]">close</span>
                                    </button>
                                </div>
                                <div className="mt-2 flex items-center justify-between">
                                    <div className="flex items-center bg-white border border-slate-200 rounded text-sm w-[92px]">
                                        <button onClick={() => updateQty(item.id, item.qty - 1)} className="px-2 py-1 text-slate-600">-</button>
                                        <span className="w-full text-center font-bold">{item.qty}</span>
                                        <button onClick={() => updateQty(item.id, item.qty + 1)} className="px-2 py-1 text-slate-600">+</button>
                                    </div>
                                    <div className="text-right">
                                        <p className="font-black text-sm text-slate-800">{item.amount.toFixed(2)}</p>
                                        <p className="text-[10px] text-slate-500">{item.price}/unit</p>
                                        {(() => {
                                            const split = getItemTaxSplit(item);
                                            return split.gstRate > 0 ? (
                                                <p className="text-[10px] font-bold text-blue-600">
                                                    GST {formatPercent(split.gstRate)}% (CGST {formatPercent(split.cgstRate)}% + SGST {formatPercent(split.sgstRate)}%)
                                                </p>
                                            ) : null;
                                        })()}
                                    </div>
                                </div>
                            </div>
                        ))
                    )}
                </div>
                <div className="border-t border-slate-200 bg-slate-50 p-4 shrink-0 space-y-2">
                    <div className="flex justify-between text-sm text-slate-600"><span>Subtotal</span><span className="font-bold text-slate-800">{subtotal.toFixed(2)}</span></div>
                    <div className="flex justify-between items-center text-sm text-slate-600">
                        <span>Discount (%)</span>
                        <div className="flex items-center gap-3">
                            <input
                                type="number"
                                min={0}
                                max={100}
                                step={0.01}
                                value={displayNumericInput(discountRateInput)}
                                onChange={e => setDiscountRateInput(e.target.value)}
                                className="w-24 h-8 px-2 border border-slate-200 rounded bg-white text-right"
                                placeholder=""
                            />
                            <span className="font-bold text-slate-800 min-w-[88px] text-right">-{discountAmount.toFixed(2)}</span>
                        </div>
                    </div>
                    <div className="pt-2 border-t border-slate-200 flex items-end justify-between">
                        <span className="font-bold text-slate-700">Grand Total</span>
                        <span className="font-black text-2xl text-blue-700">{grandTotal.toFixed(2)}</span>
                    </div>
                    <button
                        onClick={handleComplete}
                        disabled={cart.length === 0 || isFinalizingBill}
                        aria-busy={isFinalizingBill || undefined}
                        className={`w-full h-12 rounded-xl font-bold text-white flex items-center justify-center gap-2 ${isFinalizingBill ? 'btn-busy bg-primary' : cart.length > 0 ? 'bg-primary hover:bg-primary-dark' : 'bg-slate-300 cursor-not-allowed'}`}
                    >
                        {!isFinalizingBill && <span className="material-icons-outlined text-[18px]">shopping_basket</span>}
                        {isFinalizingBill ? 'Finalizing & printing' : 'Finalize & Print'}
                        {isFinalizingBill && <ButtonBusyDots />}
                    </button>
                </div>
            </div>
        </div>
    );

    const quickTariffModal = (
        <Modal
            open={showQuickTariffModal}
            onClose={() => setShowQuickTariffModal(false)}
            title="Create Tariff From Billing"
            size="md"
            footer={(
                <>
                    <button
                        type="button"
                        onClick={() => setShowQuickTariffModal(false)}
                        className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-600 transition-colors hover:bg-slate-50"
                    >
                        Cancel
                    </button>
                    <button
                        type="button"
                        onClick={handleQuickTariffCreate}
                        disabled={isCreatingTariff}
                        aria-busy={isCreatingTariff || undefined}
                        className={`inline-flex items-center justify-center gap-2 rounded-xl bg-primary px-4 py-2 text-sm font-bold text-white transition-colors hover:bg-primary-dark disabled:opacity-70 ${isCreatingTariff ? 'btn-busy' : ''}`}
                    >
                        {isCreatingTariff ? 'Creating tariff' : 'Create Tariff & Add'}
                        {isCreatingTariff && <ButtonBusyDots />}
                    </button>
                </>
            )}
        >
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                <div>
                    <label className="mb-1 block text-sm font-semibold text-slate-700">Tariff Name</label>
                    <FormInput
                        value={quickTariffForm.name}
                        onChange={e => setQuickTariffForm(current => ({ ...current, name: e.target.value }))}
                        placeholder="Enter tariff name"
                    />
                </div>
                <div>
                    <label className="mb-1 block text-sm font-semibold text-slate-700">Amount</label>
                    <FormInput
                        type="number"
                        min={0}
                        step="0.01"
                        value={quickTariffForm.amount}
                        onChange={e => setQuickTariffForm(current => ({ ...current, amount: e.target.value }))}
                        placeholder="0.00"
                    />
                </div>
                <div>
                    <label className="mb-1 block text-sm font-semibold text-slate-700">Category</label>
                    <FormSelect
                        value={quickTariffForm.category}
                        onChange={e => {
                            const nextCategory = e.target.value as TariffItem['category'];
                            setQuickTariffForm(current => ({
                                ...current,
                                category: nextCategory,
                                department: current.department.trim() ? current.department : getDefaultTariffDepartment(nextCategory)
                            }));
                        }}
                        options={[
                            { value: 'lab', label: serviceLabels.labs },
                            { value: 'consultation', label: serviceLabels.consultation },
                            { value: 'surgery', label: 'Surgery' },
                            { value: 'room', label: 'Room' },
                            { value: 'other', label: 'Other Service' },
                        ]}
                    />
                </div>
                <div>
                    <label className="mb-1 block text-sm font-semibold text-slate-700">Department</label>
                    <FormInput
                        value={quickTariffForm.department}
                        onChange={e => setQuickTariffForm(current => ({ ...current, department: e.target.value }))}
                        placeholder="General"
                    />
                </div>
                <div>
                    <label className="mb-1 block text-sm font-semibold text-slate-700">Code</label>
                    <FormInput
                        value={quickTariffForm.code}
                        onChange={e => setQuickTariffForm(current => ({ ...current, code: e.target.value }))}
                        placeholder="Optional code"
                    />
                </div>
                <div>
                    <label className="mb-1 block text-sm font-semibold text-slate-700">Tax Slab</label>
                    <FormSelect
                        value={quickTariffForm.taxSlab}
                        onChange={e => setQuickTariffForm(current => ({ ...current, taxSlab: e.target.value as NonNullable<TariffItem['taxSlab']> }))}
                        options={GST_SLABS.map(value => ({ value, label: getTaxSlabLabel(value) }))}
                    />
                    <p className="mt-1 text-xs font-medium text-slate-500">
                        This tariff will store CGST and SGST separately for billing and print.
                    </p>
                </div>
            </div>
            <div className="mt-4">
                <label className="mb-1 block text-sm font-semibold text-slate-700">Notes</label>
                <textarea
                    value={quickTariffForm.notes}
                    onChange={e => setQuickTariffForm(current => ({ ...current, notes: e.target.value }))}
                    rows={3}
                    placeholder="Optional notes for tariff master"
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700 outline-none transition focus:border-blue-400 focus:ring-2 focus:ring-blue-500/20"
                />
            </div>
        </Modal>
    );

    if (inline) {
        return (
            <>
                {content}
                {quickTariffModal}
            </>
        );
    }

    return (
        <Modal open={open} onClose={onClose!} title="Advanced POS Terminal" size="full">
            <>
                {content}
                {quickTariffModal}
            </>
        </Modal>
    );
}

