
import { useEffect, useMemo, useState } from 'react';
import { useDataStore, genId, type TariffItem, type Ward } from '../../context/dataStore';
import Modal from '../ui/Modal';
import ConfirmDialog from '../ui/ConfirmDialog';
import Pagination from '../ui/Pagination';
import EmptyState from '../ui/EmptyState';
import { FormField, FormInput, FormRow, FormSelect } from '../ui/form';
import { useToast } from '../ui/Toast';
import { deleteTariffItem, saveTariffItem } from '../../utils/api';

const CATEGORY_OPTIONS: Array<{ value: TariffItem['category']; label: string }> = [
    { value: 'consultation', label: 'Consultation' },
    { value: 'room', label: 'Room / Bed' },
    { value: 'lab', label: 'Lab / Diagnostics' },
    { value: 'surgery', label: 'Surgery / Procedure' },
    { value: 'other', label: 'Other Services' }
];

const BILLING_LINK_OPTIONS: Array<{ value: NonNullable<TariffItem['billingLink']>; label: string }> = [
    { value: 'consultation', label: 'Consultation Billing' },
    { value: 'room', label: 'Room Billing' },
    { value: 'lab', label: 'Lab Billing' },
    { value: 'surgery', label: 'Surgery Billing' },
    { value: 'pharmacy', label: 'Pharmacy Billing' },
    { value: 'other', label: 'Other Billing' }
];

const CHARGE_UNIT_OPTIONS: Array<{ value: NonNullable<TariffItem['chargeUnit']>; label: string }> = [
    { value: 'per_service', label: 'Per Service' },
    { value: 'per_day', label: 'Per Day' },
    { value: 'per_hour', label: 'Per Hour' },
    { value: 'per_km', label: 'Per KM (Ambulance)' },
    { value: 'package', label: 'Package' }
];

const SERVICE_SCOPE_OPTIONS: Array<{ value: NonNullable<TariffItem['serviceScope']>; label: string }> = [
    { value: 'All', label: 'All' },
    { value: 'IPD', label: 'IPD' },
    { value: 'OPD', label: 'OPD' },
    { value: 'Emergency', label: 'Emergency' }
];

const RESOURCE_SCOPE_OPTIONS: Array<{ value: NonNullable<TariffItem['resourceScope']>; label: string }> = [
    { value: 'global', label: 'Global Service' },
    { value: 'department', label: 'Department Level' },
    { value: 'ward', label: 'Ward Level' },
    { value: 'bed', label: 'Specific Bed' }
];

const GENDER_SCOPE_OPTIONS: Array<{ value: NonNullable<TariffItem['genderScope']>; label: string }> = [
    { value: 'All', label: 'All' },
    { value: 'Male', label: 'Male' },
    { value: 'Female', label: 'Female' },
    { value: 'Pediatric', label: 'Pediatric' },
    { value: 'Neonate', label: 'Neonate' }
];

const TAX_SLAB_OPTIONS: Array<{ value: NonNullable<TariffItem['taxSlab']>; label: string }> = [
    { value: '0', label: '0%' },
    { value: '5', label: '5%' },
    { value: '12', label: '12%' },
    { value: '18', label: '18%' },
    { value: '28', label: '28%' }
];

const categoryDefaults: Record<TariffItem['category'], Pick<TariffItem, 'billingLink' | 'chargeUnit' | 'serviceScope' | 'resourceScope'>> = {
    consultation: { billingLink: 'consultation', chargeUnit: 'per_service', serviceScope: 'OPD', resourceScope: 'department' },
    room: { billingLink: 'room', chargeUnit: 'per_day', serviceScope: 'IPD', resourceScope: 'ward' },
    lab: { billingLink: 'lab', chargeUnit: 'per_service', serviceScope: 'All', resourceScope: 'department' },
    surgery: { billingLink: 'surgery', chargeUnit: 'package', serviceScope: 'IPD', resourceScope: 'department' },
    other: { billingLink: 'other', chargeUnit: 'per_service', serviceScope: 'All', resourceScope: 'global' }
};

const defaultFormState: Partial<TariffItem> = {
    category: 'consultation',
    type: 'fixed',
    status: 'active',
    billingLink: 'consultation',
    serviceScope: 'OPD',
    chargeUnit: 'per_service',
    resourceScope: 'department',
    taxPercent: 0,
    taxSlab: '0',
    basePrice: 0,
    priceCash: 0,
    packagePrice: 0,
    discountPercent: 0,
    markupPercent: 0,
    genderScope: 'All'
};

type TariffSuggestion = {
    name: string;
    code: string;
    department?: string;
    billingLink?: NonNullable<TariffItem['billingLink']>;
    chargeUnit?: NonNullable<TariffItem['chargeUnit']>;
    serviceScope?: NonNullable<TariffItem['serviceScope']>;
    resourceScope?: NonNullable<TariffItem['resourceScope']>;
    notes?: string;
};

const TARIFF_SUGGESTIONS: Record<TariffItem['category'], TariffSuggestion[]> = {
    consultation: [
        { name: 'Initial Consultation', code: 'CONS-INITIAL', department: 'General Medicine', billingLink: 'consultation', chargeUnit: 'per_service', serviceScope: 'OPD', resourceScope: 'department' },
        { name: 'Follow-up Consultation', code: 'CONS-FOLLOWUP', department: 'General Medicine', billingLink: 'consultation', chargeUnit: 'per_service', serviceScope: 'OPD', resourceScope: 'department' },
        { name: 'Emergency Consultation', code: 'CONS-ER', department: 'Emergency', billingLink: 'consultation', chargeUnit: 'per_service', serviceScope: 'Emergency', resourceScope: 'department' },
        { name: 'Specialist Consultation', code: 'CONS-SPECIALIST', department: 'Speciality Clinic', billingLink: 'consultation', chargeUnit: 'per_service', serviceScope: 'OPD', resourceScope: 'department' },
        { name: 'Teleconsultation', code: 'CONS-TELE', department: 'Telemedicine', billingLink: 'consultation', chargeUnit: 'per_service', serviceScope: 'OPD', resourceScope: 'global' },
        { name: 'Procedure Review Visit', code: 'CONS-REVIEW', department: 'Surgery', billingLink: 'consultation', chargeUnit: 'per_service', serviceScope: 'OPD', resourceScope: 'department' },
        { name: 'Senior Consultant Visit', code: 'CONS-SR', department: 'General Medicine', billingLink: 'consultation', chargeUnit: 'per_service', serviceScope: 'OPD', resourceScope: 'department' },
        { name: 'Dietician Consultation', code: 'CONS-DIET', department: 'Nutrition', billingLink: 'consultation', chargeUnit: 'per_service', serviceScope: 'OPD', resourceScope: 'department' },
        { name: 'Physiotherapy Assessment', code: 'CONS-PHYSIO', department: 'Physiotherapy', billingLink: 'consultation', chargeUnit: 'per_service', serviceScope: 'OPD', resourceScope: 'department' },
        { name: 'Prenatal Consultation', code: 'CONS-ANTENATAL', department: 'Obstetrics', billingLink: 'consultation', chargeUnit: 'per_service', serviceScope: 'OPD', resourceScope: 'department' }
    ],
    room: [
        { name: 'General Ward Bed', code: 'ROOM-GEN-WARD', department: 'General Ward', billingLink: 'room', chargeUnit: 'per_day', serviceScope: 'IPD', resourceScope: 'ward', notes: 'Ideal for shared IPD beds billed daily.' },
        { name: 'Semi Private Room', code: 'ROOM-SEMI', department: 'Semi Private Ward', billingLink: 'room', chargeUnit: 'per_day', serviceScope: 'IPD', resourceScope: 'ward' },
        { name: 'Private Room', code: 'ROOM-PRIVATE', department: 'Private Ward', billingLink: 'room', chargeUnit: 'per_day', serviceScope: 'IPD', resourceScope: 'ward' },
        { name: 'Deluxe Room', code: 'ROOM-DELUXE', department: 'Deluxe Ward', billingLink: 'room', chargeUnit: 'per_day', serviceScope: 'IPD', resourceScope: 'ward' },
        { name: 'ICU Bed Charges', code: 'ROOM-ICU', department: 'ICU', billingLink: 'room', chargeUnit: 'per_day', serviceScope: 'IPD', resourceScope: 'bed' },
        { name: 'NICU Bed Charges', code: 'ROOM-NICU', department: 'NICU', billingLink: 'room', chargeUnit: 'per_day', serviceScope: 'IPD', resourceScope: 'bed' },
        { name: 'PICU Bed Charges', code: 'ROOM-PICU', department: 'PICU', billingLink: 'room', chargeUnit: 'per_day', serviceScope: 'IPD', resourceScope: 'bed' },
        { name: 'Labour Room Charges', code: 'ROOM-LABOUR', department: 'Labour Ward', billingLink: 'room', chargeUnit: 'per_day', serviceScope: 'IPD', resourceScope: 'ward' },
        { name: 'Post-Op Recovery Bed', code: 'ROOM-RECOVERY', department: 'Recovery', billingLink: 'room', chargeUnit: 'per_day', serviceScope: 'IPD', resourceScope: 'bed' },
        { name: 'Day Care Bed', code: 'ROOM-DAYCARE', department: 'Day Care', billingLink: 'room', chargeUnit: 'per_day', serviceScope: 'IPD', resourceScope: 'ward' }
    ],
    lab: [
        { name: 'Complete Blood Count (CBC)', code: 'LAB-CBC', department: 'Laboratory', billingLink: 'lab', chargeUnit: 'per_service', serviceScope: 'All', resourceScope: 'department' },
        { name: 'Liver Function Test (LFT)', code: 'LAB-LFT', department: 'Biochemistry', billingLink: 'lab', chargeUnit: 'per_service', serviceScope: 'All', resourceScope: 'department' },
        { name: 'Kidney Function Test (KFT)', code: 'LAB-KFT', department: 'Biochemistry', billingLink: 'lab', chargeUnit: 'per_service', serviceScope: 'All', resourceScope: 'department' },
        { name: 'Thyroid Profile', code: 'LAB-THYROID', department: 'Laboratory', billingLink: 'lab', chargeUnit: 'per_service', serviceScope: 'All', resourceScope: 'department' },
        { name: 'Ultrasound Scan', code: 'LAB-USG', department: 'Radiology', billingLink: 'lab', chargeUnit: 'per_service', serviceScope: 'All', resourceScope: 'department' },
        { name: 'X-Ray Imaging', code: 'LAB-XRAY', department: 'Radiology', billingLink: 'lab', chargeUnit: 'per_service', serviceScope: 'All', resourceScope: 'department' },
        { name: 'Blood Sugar Fasting', code: 'LAB-BSF', department: 'Laboratory', billingLink: 'lab', chargeUnit: 'per_service', serviceScope: 'All', resourceScope: 'department' },
        { name: 'HbA1c Test', code: 'LAB-HBA1C', department: 'Laboratory', billingLink: 'lab', chargeUnit: 'per_service', serviceScope: 'All', resourceScope: 'department' },
        { name: 'Urine Routine Test', code: 'LAB-URINE', department: 'Laboratory', billingLink: 'lab', chargeUnit: 'per_service', serviceScope: 'All', resourceScope: 'department' },
        { name: 'ECG Test', code: 'LAB-ECG', department: 'Cardiology Diagnostics', billingLink: 'lab', chargeUnit: 'per_service', serviceScope: 'All', resourceScope: 'department' }
    ],
    surgery: [
        { name: 'Minor OT Procedure', code: 'SURG-MINOR-OT', department: 'Operation Theatre', billingLink: 'surgery', chargeUnit: 'package', serviceScope: 'IPD', resourceScope: 'department' },
        { name: 'Major Surgery Package', code: 'SURG-MAJOR', department: 'Operation Theatre', billingLink: 'surgery', chargeUnit: 'package', serviceScope: 'IPD', resourceScope: 'department' },
        { name: 'Normal Delivery Package', code: 'SURG-ND', department: 'Obstetrics', billingLink: 'surgery', chargeUnit: 'package', serviceScope: 'IPD', resourceScope: 'department' },
        { name: 'Caesarean Section Package', code: 'SURG-CS', department: 'Obstetrics', billingLink: 'surgery', chargeUnit: 'package', serviceScope: 'IPD', resourceScope: 'department' },
        { name: 'Laparoscopic Procedure', code: 'SURG-LAP', department: 'Surgery', billingLink: 'surgery', chargeUnit: 'package', serviceScope: 'IPD', resourceScope: 'department' },
        { name: 'Anesthesia Support Charges', code: 'SURG-ANESTH', department: 'Operation Theatre', billingLink: 'surgery', chargeUnit: 'per_service', serviceScope: 'IPD', resourceScope: 'department' },
        { name: 'Dressing In OT', code: 'SURG-DRESS-OT', department: 'Operation Theatre', billingLink: 'surgery', chargeUnit: 'per_service', serviceScope: 'IPD', resourceScope: 'department' },
        { name: 'Endoscopy Procedure', code: 'SURG-ENDO', department: 'Gastroenterology', billingLink: 'surgery', chargeUnit: 'package', serviceScope: 'IPD', resourceScope: 'department' },
        { name: 'Cath Lab Procedure', code: 'SURG-CATH', department: 'Cardiology', billingLink: 'surgery', chargeUnit: 'package', serviceScope: 'IPD', resourceScope: 'department' },
        { name: 'Day Surgery Package', code: 'SURG-DAYCARE', department: 'Surgery', billingLink: 'surgery', chargeUnit: 'package', serviceScope: 'IPD', resourceScope: 'department' }
    ],
    other: [
        { name: 'Registration Charges', code: 'OTH-REG', department: 'Front Office', billingLink: 'other', chargeUnit: 'per_service', serviceScope: 'All', resourceScope: 'global' },
        { name: 'Nursing Charges', code: 'OTH-NURSING', department: 'Nursing', billingLink: 'other', chargeUnit: 'per_day', serviceScope: 'IPD', resourceScope: 'department' },
        { name: 'Dressing Charges', code: 'OTH-DRESSING', department: 'Procedure Room', billingLink: 'other', chargeUnit: 'per_service', serviceScope: 'All', resourceScope: 'department' },
        { name: 'Injection Administration', code: 'OTH-INJECTION', department: 'Nursing', billingLink: 'other', chargeUnit: 'per_service', serviceScope: 'All', resourceScope: 'department' },
        { name: 'Ambulance Charges', code: 'OTH-AMB', department: 'Transport', billingLink: 'other', chargeUnit: 'per_km', serviceScope: 'Emergency', resourceScope: 'global' },
        { name: 'Medical Record File Charges', code: 'OTH-FILE', department: 'Medical Records', billingLink: 'other', chargeUnit: 'per_service', serviceScope: 'All', resourceScope: 'global' },
        { name: 'Biomedical Waste Charges', code: 'OTH-BMW', department: 'Housekeeping', billingLink: 'other', chargeUnit: 'per_service', serviceScope: 'All', resourceScope: 'global' },
        { name: 'Monitor Usage Charges', code: 'OTH-MONITOR', department: 'Nursing', billingLink: 'other', chargeUnit: 'per_day', serviceScope: 'IPD', resourceScope: 'department' },
        { name: 'Oxygen Support Charges', code: 'OTH-OXYGEN', department: 'Respiratory Care', billingLink: 'other', chargeUnit: 'per_hour', serviceScope: 'IPD', resourceScope: 'department' },
        { name: 'Wheelchair Transport', code: 'OTH-WHEEL', department: 'Transport', billingLink: 'other', chargeUnit: 'per_service', serviceScope: 'All', resourceScope: 'global' }
    ]
};

const getWardById = (wards: Ward[], id?: string) => wards.find(ward => ward.id === id);

export default function TariffMasterPanel() {
    const { state, dispatch } = useDataStore();
    const { tariffMaster, departments, wards, currentUser, hospitalConfig } = state;
    const { addToast } = useToast();

    const [search, setSearch] = useState('');
    const [categoryFilter, setCategoryFilter] = useState<'all' | TariffItem['category']>('all');
    const [statusFilter, setStatusFilter] = useState<'all' | TariffItem['status']>('all');
    const [page, setPage] = useState(1);
    const [showForm, setShowForm] = useState(false);
    const [editing, setEditing] = useState<TariffItem | null>(null);
    const [pendingDelete, setPendingDelete] = useState<TariffItem | null>(null);
    const [form, setForm] = useState<Partial<TariffItem>>(defaultFormState);
    const [showServiceSuggestions, setShowServiceSuggestions] = useState(false);

    useEffect(() => {
        (tariffMaster || []).forEach(item => {
            if (item.category !== 'room' || !item.linkedWardId) return;

            const ward = getWardById(wards, item.linkedWardId);
            if (!ward) return;

            let next: TariffItem | null = null;

            if (item.linkedWardName !== ward.name) {
                next = { ...(next || item), linkedWardName: ward.name };
            }

            if ((item.resourceScope === 'ward' || item.resourceScope === 'bed') && item.department !== ward.name) {
                next = { ...(next || item), department: ward.name };
            }

            if (item.resourceScope === 'bed' && item.linkedBedId) {
                const bed = ward.beds.find(b => b.id === item.linkedBedId);
                if (bed && item.linkedBedNumber !== bed.number) {
                    next = { ...(next || item), linkedBedNumber: bed.number };
                }
                if (!bed && (item.linkedBedId || item.linkedBedNumber)) {
                    next = { ...(next || item), linkedBedId: undefined, linkedBedNumber: undefined };
                }
            }

            if (next) {
                dispatch({ type: 'UPDATE_TARIFF_ITEM', payload: next });
            }
        });
    }, [tariffMaster, wards, dispatch]);

    const selectedWard = useMemo(
        () => getWardById(wards, form.linkedWardId),
        [wards, form.linkedWardId]
    );

    const wardOptions = useMemo(
        () => wards.map(ward => ({ value: ward.id, label: `${ward.name} (${ward.floor})` })),
        [wards]
    );

    const bedOptions = useMemo(
        () => (selectedWard?.beds || []).map(bed => ({ value: bed.id, label: `Bed ${bed.number}` })),
        [selectedWard]
    );
    const effectiveRate = (item: TariffItem) => {
        const profileRate = Number(item.priceCash ?? item.basePrice ?? 0);
        const markupMultiplier = 1 + (Number(item.markupPercent || 0) / 100);
        const discountMultiplier = 1 - (Number(item.discountPercent || 0) / 100);
        return Number(Math.max(0, profileRate * markupMultiplier * discountMultiplier).toFixed(2));
    };

    const getSyncState = (item: TariffItem) => {
        if (item.category !== 'room') {
            return { label: 'N/A', className: 'bg-slate-100 text-slate-600' };
        }
        if (item.resourceScope === 'global') {
            return { label: 'Global', className: 'bg-slate-100 text-slate-600' };
        }
        if ((item.resourceScope === 'ward' || item.resourceScope === 'bed') && !item.linkedWardId) {
            return { label: 'Missing Ward', className: 'bg-amber-100 text-amber-700' };
        }

        const ward = getWardById(wards, item.linkedWardId);
        if (!ward) {
            return { label: 'Ward Removed', className: 'bg-red-100 text-red-700' };
        }

        if (item.resourceScope === 'bed') {
            if (!item.linkedBedId) {
                return { label: 'Missing Bed', className: 'bg-amber-100 text-amber-700' };
            }
            const bed = ward.beds.find(b => b.id === item.linkedBedId);
            if (!bed) {
                return { label: 'Bed Removed', className: 'bg-red-100 text-red-700' };
            }
        }

        return { label: 'Synced', className: 'bg-emerald-100 text-emerald-700' };
    };

    const filtered = useMemo(() => {
        const term = search.trim().toLowerCase();
        return (tariffMaster || []).filter(item => {
            const matchesSearch = !term
                || item.name.toLowerCase().includes(term)
                || (item.code || '').toLowerCase().includes(term)
                || (item.department || '').toLowerCase().includes(term)
                || (item.billingLink || '').toLowerCase().includes(term)
                || (item.linkedWardName || '').toLowerCase().includes(term)
                || (item.linkedBedNumber || '').toLowerCase().includes(term);
            const matchesCategory = categoryFilter === 'all' || item.category === categoryFilter;
            const matchesStatus = statusFilter === 'all' || item.status === statusFilter;
            return matchesSearch && matchesCategory && matchesStatus;
        }).sort((a, b) => a.name.localeCompare(b.name));
    }, [tariffMaster, search, categoryFilter, statusFilter]);

    const PER_PAGE = 10;
    const pageSlice = useMemo(
        () => filtered.slice((page - 1) * PER_PAGE, page * PER_PAGE),
        [filtered, page]
    );

    const stats = useMemo(() => {
        const list = tariffMaster || [];
        const active = list.filter(t => t.status === 'active').length;
        const syncedRoomTariffs = list.filter(t => t.category === 'room' && getSyncState(t).label === 'Synced').length;
        return {
            total: list.length,
            active,
            inactive: list.length - active,
            syncedRoomTariffs,
            avgBase: list.length ? list.reduce((sum, t) => sum + Number(t.basePrice || 0), 0) / list.length : 0
        };
    }, [tariffMaster, wards]);

    const openAdd = () => {
        setEditing(null);
        setForm(defaultFormState);
        setShowServiceSuggestions(false);
        setShowForm(true);
    };

    const openEdit = (item: TariffItem) => {
        setEditing(item);
        setForm(item);
        setShowServiceSuggestions(false);
        setShowForm(true);
    };

    const applyCategoryDefaults = (category: TariffItem['category']) => {
        const defaults = categoryDefaults[category];
        setForm(prev => ({
            ...prev,
            category,
            billingLink: defaults.billingLink,
            chargeUnit: defaults.chargeUnit,
            serviceScope: defaults.serviceScope,
            resourceScope: defaults.resourceScope,
            linkedWardId: defaults.resourceScope === 'ward' || defaults.resourceScope === 'bed' ? prev.linkedWardId : undefined,
            linkedWardName: defaults.resourceScope === 'ward' || defaults.resourceScope === 'bed' ? prev.linkedWardName : undefined,
            linkedBedId: defaults.resourceScope === 'bed' ? prev.linkedBedId : undefined,
            linkedBedNumber: defaults.resourceScope === 'bed' ? prev.linkedBedNumber : undefined
        }));
    };

    const suggestionItems = useMemo(() => {
        const category = (form.category || 'consultation') as TariffItem['category'];
        const term = String(form.name || '').trim().toLowerCase();
        const baseSuggestions = TARIFF_SUGGESTIONS[category] || [];
        if (!term) return baseSuggestions;
        const matched = baseSuggestions.filter(item =>
            item.name.toLowerCase().includes(term) ||
            item.code.toLowerCase().includes(term) ||
            String(item.department || '').toLowerCase().includes(term)
        );
        return matched.length > 0 ? matched : baseSuggestions;
    }, [form.category, form.name]);

    const applySuggestion = (suggestion: TariffSuggestion) => {
        setForm(prev => ({
            ...prev,
            name: suggestion.name,
            code: suggestion.code,
            department: suggestion.department ?? prev.department,
            billingLink: suggestion.billingLink ?? prev.billingLink,
            chargeUnit: suggestion.chargeUnit ?? prev.chargeUnit,
            serviceScope: suggestion.serviceScope ?? prev.serviceScope,
            resourceScope: suggestion.resourceScope ?? prev.resourceScope,
            notes: suggestion.notes ?? prev.notes,
        }));
        setShowServiceSuggestions(false);
        addToast(`Suggestion applied: ${suggestion.name}`, 'success');
    };

    const save = async () => {
        const name = (form.name || '').trim();
        const basePrice = Number(form.basePrice || 0);
        const taxPercent = Number(form.taxPercent || 0);
        const cashRate = Number(form.priceCash ?? basePrice);
        const packagePrice = Number(form.packagePrice || 0);
        const resourceScope = (form.resourceScope || 'global') as NonNullable<TariffItem['resourceScope']>;
        const category = (form.category || 'other') as TariffItem['category'];

        if (!name) {
            addToast('Tariff name is required', 'error');
            return;
        }
        if (!Number.isFinite(basePrice) || basePrice < 0) {
            addToast('Base rate must be 0 or greater', 'error');
            return;
        }
        if (!Number.isFinite(taxPercent) || taxPercent < 0 || taxPercent > 100) {
            addToast('Tax percent must be between 0 and 100', 'error');
            return;
        }
        if (cashRate < 0 || packagePrice < 0 || Number(form.markupPercent || 0) < 0 || Number(form.discountPercent || 0) < 0) {
            addToast('Rate values cannot be negative', 'error');
            return;
        }

        if ((resourceScope === 'department' || category !== 'room') && !(form.department || '').trim()) {
            addToast('Department is required for this tariff scope', 'error');
            return;
        }

        if ((resourceScope === 'ward' || resourceScope === 'bed') && !form.linkedWardId) {
            addToast('Select a ward for this tariff', 'error');
            return;
        }

        if (resourceScope === 'bed' && !form.linkedBedId) {
            addToast('Select a bed for bed-level tariff', 'error');
            return;
        }

        const rangeChecks: Array<{ min?: number; max?: number; label: string }> = [
            { min: form.ageMinYears, max: form.ageMaxYears, label: 'age' },
            { min: form.minHeightCm, max: form.maxHeightCm, label: 'height' },
            { min: form.minWeightKg, max: form.maxWeightKg, label: 'weight' }
        ];

        for (const range of rangeChecks) {
            if (range.min !== undefined && range.max !== undefined && Number(range.min) > Number(range.max)) {
                addToast(`Minimum ${range.label} cannot be more than maximum ${range.label}`, 'error');
                return;
            }
        }

        const linkedWard = getWardById(wards, form.linkedWardId);
        const linkedBed = linkedWard?.beds.find(bed => bed.id === form.linkedBedId);

        const payload: TariffItem = {
            id: editing?.id || genId('TRF', state.hospitalConfig.hospitalCode),
            name,
            category,
            type: (form.type || 'fixed') as TariffItem['type'],
            billingLink: (form.billingLink || categoryDefaults[category].billingLink),
            serviceScope: form.serviceScope || 'All',
            chargeUnit: form.chargeUnit || 'per_service',
            resourceScope,
            linkedWardId: resourceScope === 'ward' || resourceScope === 'bed' ? linkedWard?.id : undefined,
            linkedWardName: resourceScope === 'ward' || resourceScope === 'bed' ? linkedWard?.name : undefined,
            linkedBedId: resourceScope === 'bed' ? linkedBed?.id : undefined,
            linkedBedNumber: resourceScope === 'bed' ? linkedBed?.number : undefined,
            basePrice,
            taxPercent,
            status: (form.status || 'active') as TariffItem['status'],
            department: resourceScope === 'ward' || resourceScope === 'bed'
                ? (linkedWard?.name || '').trim()
                : (form.department || '').trim(),
            code: (form.code || '').trim(),
            priceCash: cashRate,
            packagePrice,
            discountPercent: Number(form.discountPercent || 0),
            markupPercent: Number(form.markupPercent || 0),
            taxSlab: form.taxSlab || '0',
            genderScope: form.genderScope || 'All',
            ageMinYears: form.ageMinYears,
            ageMaxYears: form.ageMaxYears,
            minHeightCm: form.minHeightCm,
            maxHeightCm: form.maxHeightCm,
            minWeightKg: form.minWeightKg,
            maxWeightKg: form.maxWeightKg,
            notes: (form.notes || '').trim()
        };

        let savedPayload = payload;
        try {
            savedPayload = await saveTariffItem(payload as unknown as Record<string, unknown>) as TariffItem;
        } catch (error) {
            addToast(error instanceof Error ? error.message : 'Unable to save tariff.', 'error');
            return;
        }

        dispatch({ type: editing ? 'UPDATE_TARIFF_ITEM' : 'ADD_TARIFF_ITEM', payload: savedPayload });
        if (currentUser) {
            dispatch({
                type: 'ADD_AUDIT_LOG',
                payload: {
                    id: genId('LOG'),
                    timestamp: new Date().toISOString(),
                    userId: currentUser.id,
                    userName: currentUser.name,
                    action: editing ? 'UPDATE_TARIFF' : 'ADD_TARIFF',
                    module: 'Settings',
                    details: `${editing ? 'Updated' : 'Added'} tariff "${savedPayload.name}" in ${savedPayload.department || savedPayload.category}`,
                    severity: 'info'
                }
            });
        }
        addToast(`Tariff ${editing ? 'updated' : 'created'} successfully`, 'success');
        setShowForm(false);
    };

    const remove = async () => {
        if (!pendingDelete) return;
        try {
            await deleteTariffItem(pendingDelete.id);
        } catch (error) {
            addToast(error instanceof Error ? error.message : 'Unable to delete tariff.', 'error');
            return;
        }
        dispatch({ type: 'DELETE_TARIFF_ITEM', payload: pendingDelete.id });
        if (currentUser) {
            dispatch({
                type: 'ADD_AUDIT_LOG',
                payload: {
                    id: genId('LOG'),
                    timestamp: new Date().toISOString(),
                    userId: currentUser.id,
                    userName: currentUser.name,
                    action: 'DELETE_TARIFF',
                    module: 'Settings',
                    details: `Deleted tariff "${pendingDelete.name}"`,
                    severity: 'warning'
                }
            });
        }
        setPendingDelete(null);
    };

    const isRoomCategory = form.category === 'room';
    const isWardScope = form.resourceScope === 'ward' || form.resourceScope === 'bed';
    const isBedScope = form.resourceScope === 'bed';

    useEffect(() => {
        setPage(1);
    }, [search, categoryFilter, statusFilter]);

    return (
        <div className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                    <h3 className="font-bold text-text-main text-lg">Tariff Master</h3>
                    <p className="text-xs text-text-muted">Scalable tariffs for beds, wards, labs, surgeries, consultations, and department services.</p>
                </div>
                <button onClick={openAdd} className="bg-primary text-white font-semibold py-2 px-5 rounded-lg text-sm hover:bg-primary-dark flex items-center gap-2 shadow-sm">
                    <span className="material-icons-outlined text-base">add</span>
                    Add Tariff
                </button>
            </div>

            <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
                <div className="bg-white border border-border-light rounded-xl p-4">
                    <p className="text-xs text-text-muted">Total Tariffs</p>
                    <p className="text-xl font-bold text-text-main">{stats.total}</p>
                </div>
                <div className="bg-white border border-border-light rounded-xl p-4">
                    <p className="text-xs text-text-muted">Active</p>
                    <p className="text-xl font-bold text-emerald-600">{stats.active}</p>
                </div>
                <div className="bg-white border border-border-light rounded-xl p-4">
                    <p className="text-xs text-text-muted">Inactive</p>
                    <p className="text-xl font-bold text-gray-700">{stats.inactive}</p>
                </div>
                <div className="bg-white border border-border-light rounded-xl p-4">
                    <p className="text-xs text-text-muted">Room Tariffs Synced</p>
                    <p className="text-xl font-bold text-blue-600">{stats.syncedRoomTariffs}</p>
                </div>
                <div className="bg-white border border-border-light rounded-xl p-4">
                    <p className="text-xs text-text-muted">Average Base Rate</p>
                    <p className="text-xl font-bold text-text-main">Rs {stats.avgBase.toFixed(0)}</p>
                </div>
            </div>
            <div className="bg-white rounded-xl border border-border-light p-4">
                <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
                    <FormField label="Search">
                        <FormInput
                            value={search}
                            onChange={e => setSearch(e.target.value)}
                            placeholder="Search by service, code, department, ward, or bed"
                        />
                    </FormField>
                    <FormField label="Category">
                        <FormSelect
                            value={categoryFilter}
                            onChange={e => setCategoryFilter(e.target.value as 'all' | TariffItem['category'])}
                            options={[{ value: 'all', label: 'All Categories' }, ...CATEGORY_OPTIONS]}
                        />
                    </FormField>
                    <FormField label="Status">
                        <FormSelect
                            value={statusFilter}
                            onChange={e => setStatusFilter(e.target.value as 'all' | TariffItem['status'])}
                            options={[
                                { value: 'all', label: 'All Statuses' },
                                { value: 'active', label: 'Active' },
                                { value: 'inactive', label: 'Inactive' }
                            ]}
                        />
                    </FormField>
                    <div className="flex items-end">
                        <button
                            onClick={() => {
                                setSearch('');
                                setCategoryFilter('all');
                                setStatusFilter('all');
                                setPage(1);
                            }}
                            className="w-full rounded-lg border border-border-light px-4 py-2.5 text-sm font-medium text-text-muted hover:bg-gray-50 transition-colors"
                        >
                        Reset Filters
                        </button>
                    </div>
                </div>
            </div>

            <div className="bg-white rounded-xl border border-border-light overflow-hidden table-card-patients-match flex flex-col">
                <div className="h-[64px] px-5 border-b border-border-light flex justify-between items-center bg-gray-50/30">
                    <h4 className="font-bold text-text-main text-lg flex items-center gap-2">
                        <span className="material-icons-outlined text-primary">payments</span>
                        Tariff Master
                    </h4>
                    <div className="text-xs text-text-muted font-semibold">{filtered.length} records</div>
                </div>
                <div className="overflow-x-auto overflow-y-visible h-[698px] flex flex-col table-scroll-patients-match">
                    <table className="table-unified w-full min-w-[1420px] text-sm">
                        <thead className="bg-gray-50 text-text-muted uppercase text-xs font-semibold tracking-wider h-[48px]">
                            <tr>
                                <th className="px-4 py-3 text-left">Service</th>
                                <th className="px-4 py-3 text-left">Category</th>
                                <th className="px-4 py-3 text-left">Department / Location</th>
                                <th className="px-4 py-3 text-right">Rate</th>
                                <th className="px-4 py-3 text-left">Status</th>
                                <th className="px-4 py-3 text-right">Actions</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-border-light">
                            {pageSlice.map(item => {
                                const syncState = getSyncState(item);
                                return (
                                    <tr key={item.id} className="h-[64px] hover:bg-gray-50">
                                        <td className="px-4 py-3">
                                            <div className="font-semibold text-text-main">{item.name}</div>
                                            <div className="text-xs text-text-muted">{item.chargeUnit || 'per_service'} | {item.serviceScope || 'All'}{item.code ? ` | ${item.code}` : ''}</div>
                                        </td>
                                        <td className="px-4 py-3 capitalize">{item.category}</td>
                                        <td className="px-4 py-3">
                                            <div className="text-xs text-text-main">{item.department || '-'}</div>
                                            <div className="text-xs text-text-muted">
                                                {item.linkedWardName || item.resourceScope || '-'}
                                                {item.linkedBedNumber ? ` | Bed ${item.linkedBedNumber}` : ''}
                                                {item.category === 'room' ? ` | ${syncState.label}` : ''}
                                            </div>
                                        </td>
                                        <td className="px-4 py-3 text-right">Rs {effectiveRate(item).toFixed(2)}</td>
                                        <td className="px-4 py-3">
                                            <span className={`px-2 py-0.5 rounded-full text-xs ${item.status === 'active' ? 'bg-emerald-100 text-emerald-700' : 'bg-gray-100 text-gray-600'}`}>{item.status}</span>
                                        </td>
                                        <td className="px-4 py-3 text-right">
                                            <div className="inline-flex items-center gap-2">
                                                <button onClick={() => openEdit(item)} className="text-primary hover:text-primary-dark text-xs font-semibold">Edit</button>
                                                <button onClick={() => setPendingDelete(item)} className="text-red-500 hover:text-red-700 text-xs font-semibold">Delete</button>
                                            </div>
                                        </td>
                                    </tr>
                                );
                            })}
                            {pageSlice.length > 0 && pageSlice.length < PER_PAGE && <tr className="flex-1 border-0 border-transparent"></tr>}
                            {pageSlice.length === 0 && (
                                <tr>
                                    <td colSpan={6} className="h-[420px] px-6 py-8 text-center align-middle">
                                        <EmptyState
                                            variant="table"
                                            icon="payments"
                                            title="No Tariff Records Found"
                                            description="No tariff records match your current filters."
                                        />
                                    </td>
                                </tr>
                            )}
                        </tbody>
                    </table>
                </div>
                <Pagination page={page} total={filtered.length} perPage={PER_PAGE} onChange={setPage} />
            </div>

            <Modal
                open={showForm}
                onClose={() => setShowForm(false)}
                title={editing ? `Edit Tariff: ${editing.name}` : 'Add Tariff'}
                size="lg"
                footer={
                    <>
                        <button onClick={() => setShowForm(false)} className="px-5 py-2.5 rounded-lg border border-border-light text-sm font-medium text-text-muted hover:bg-gray-50 transition-colors">Cancel</button>
                        <button onClick={save} className="px-5 py-2.5 rounded-lg bg-primary text-white text-sm font-semibold hover:bg-primary-dark transition-colors">{editing ? 'Update Tariff' : 'Create Tariff'}</button>
                    </>
                }
            >
                <div className="space-y-5">
                    <div className="rounded-xl border border-border-light bg-white px-4 py-3 flex items-center justify-between gap-3">
                        <div className="flex items-center gap-3">
                            {hospitalConfig.logo ? (
                                <img src={hospitalConfig.logo} alt="Hospital Logo" className="h-10 w-10 rounded-lg object-cover border border-border-light" />
                            ) : (
                                <div className="ui-icon-shell ui-brand-icon-shell h-10 w-10 rounded-lg flex items-center justify-center">
                                    <span className="material-icons-outlined text-lg">local_hospital</span>
                                </div>
                            )}
                            <div>
                                <p className="text-sm font-bold text-text-main">{hospitalConfig.name || 'Hospital Tariff Control'}</p>
                                <p className="text-[11px] text-text-muted">Tariff creation workflow with billing and bed sync logic</p>
                            </div>
                        </div>
                        <span className="text-[11px] font-bold uppercase tracking-wider px-2 py-1 rounded-full bg-slate-100 text-slate-600">
                            {editing ? 'Edit Mode' : 'New Tariff'}
                        </span>
                    </div>

                    <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 px-4 py-3">
                        <div className="flex flex-wrap items-center gap-2">
                            <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-700">Category: {form.category || 'consultation'}</span>
                            <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-700">Scope: {form.resourceScope || 'department'}</span>
                            <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-700">Unit: {form.chargeUnit || 'per_service'}</span>
                        </div>
                        <p className="mt-1 text-xs text-emerald-800">Follow this order: setup service, map scope, set pricing, then add eligibility rules.</p>
                    </div>

                    <section className="rounded-xl border border-border-light p-4 space-y-4 bg-white">
                        <p className="text-xs font-bold uppercase tracking-wider text-text-muted">Service Setup</p>
                        <FormRow cols={2}>
                            <FormField label="Service Name" required>
                                <div className="relative">
                                    <FormInput
                                        value={form.name || ''}
                                        onFocus={() => setShowServiceSuggestions(true)}
                                        onClick={() => setShowServiceSuggestions(true)}
                                        onBlur={() => setTimeout(() => setShowServiceSuggestions(false), 120)}
                                        onChange={e => {
                                            setForm(f => ({ ...f, name: e.target.value }));
                                            setShowServiceSuggestions(true);
                                        }}
                                        placeholder="Click here to get service suggestions"
                                    />
                                    {showServiceSuggestions && (
                                        <div className="absolute z-20 mt-2 w-full rounded-xl border border-blue-100 bg-white shadow-lg">
                                            <div className="border-b border-blue-50 px-3 py-2">
                                                <p className="text-[11px] font-bold uppercase tracking-wider text-blue-700">Suggested Services</p>
                                                <p className="mt-0.5 text-[11px] text-text-muted">Pick a service and the form will fill it for you.</p>
                                            </div>
                                            <div className="max-h-56 overflow-y-auto p-2">
                                                {suggestionItems.slice(0, 50).map((suggestion) => (
                                                    <button
                                                        key={suggestion.code}
                                                        type="button"
                                                        onMouseDown={(e) => {
                                                            e.preventDefault();
                                                            applySuggestion(suggestion);
                                                        }}
                                                        className="flex w-full items-start justify-between gap-3 rounded-lg px-3 py-2 text-left hover:bg-blue-50 transition-colors"
                                                    >
                                                        <div className="min-w-0">
                                                            <p className="text-sm font-semibold text-text-main">{suggestion.name}</p>
                                                            <p className="text-[11px] text-text-muted">{suggestion.department || 'General'} | {suggestion.code}</p>
                                                        </div>
                                                        <span className="material-icons-outlined text-base text-blue-500">arrow_outward</span>
                                                    </button>
                                                ))}
                                            </div>
                                        </div>
                                    )}
                                </div>
                            </FormField>
                            <FormField label="Internal Code">
                                <FormInput value={form.code || ''} onChange={e => setForm(f => ({ ...f, code: e.target.value }))} placeholder="e.g. RM-ICU-DAY" />
                            </FormField>
                        </FormRow>
                        <FormRow cols={3}>
                            <FormField label="Category">
                                <FormSelect value={form.category || 'other'} onChange={e => applyCategoryDefaults(e.target.value as TariffItem['category'])} options={CATEGORY_OPTIONS} />
                            </FormField>
                            <FormField label="Billing Link">
                                <FormSelect value={form.billingLink || 'other'} onChange={e => setForm(f => ({ ...f, billingLink: e.target.value as NonNullable<TariffItem['billingLink']> }))} options={BILLING_LINK_OPTIONS} />
                            </FormField>
                            <FormField label="Status">
                                <FormSelect value={form.status || 'active'} onChange={e => setForm(f => ({ ...f, status: e.target.value as TariffItem['status'] }))} options={[{ value: 'active', label: 'Active' }, { value: 'inactive', label: 'Inactive' }]} />
                            </FormField>
                        </FormRow>
                    </section>

                    <section className="rounded-xl border border-border-light p-4 space-y-4 bg-white">
                        <p className="text-xs font-bold uppercase tracking-wider text-text-muted">Scope Mapping</p>
                        <FormRow cols={3}>
                            <FormField label="Resource Scope">
                                <FormSelect
                                    value={form.resourceScope || 'global'}
                                    onChange={e => {
                                        const scope = e.target.value as NonNullable<TariffItem['resourceScope']>;
                                        setForm(f => ({
                                            ...f,
                                            resourceScope: scope,
                                            linkedWardId: scope === 'ward' || scope === 'bed' ? f.linkedWardId : undefined,
                                            linkedWardName: scope === 'ward' || scope === 'bed' ? f.linkedWardName : undefined,
                                            linkedBedId: scope === 'bed' ? f.linkedBedId : undefined,
                                            linkedBedNumber: scope === 'bed' ? f.linkedBedNumber : undefined
                                        }));
                                    }}
                                    options={RESOURCE_SCOPE_OPTIONS}
                                />
                            </FormField>
                            <FormField label="Department">
                                <FormSelect
                                    disabled={isRoomCategory && isWardScope}
                                    value={form.department || ''}
                                    onChange={e => setForm(f => ({ ...f, department: e.target.value }))}
                                    options={[{ value: '', label: 'General / Unassigned' }, ...departments.map(d => ({ value: d.name, label: d.name }))]}
                                />
                            </FormField>
                            <FormField label="Service Scope">
                                <FormSelect value={form.serviceScope || 'All'} onChange={e => setForm(f => ({ ...f, serviceScope: e.target.value as NonNullable<TariffItem['serviceScope']> }))} options={SERVICE_SCOPE_OPTIONS} />
                            </FormField>
                        </FormRow>

                        {(isRoomCategory || isWardScope) && (
                            <FormRow cols={isBedScope ? 3 : 2}>
                                <FormField label="Ward">
                                    <FormSelect
                                        disabled={!isWardScope}
                                        value={form.linkedWardId || ''}
                                        onChange={e => {
                                            const ward = getWardById(wards, e.target.value);
                                            setForm(f => ({
                                                ...f,
                                                linkedWardId: ward?.id,
                                                linkedWardName: ward?.name,
                                                linkedBedId: undefined,
                                                linkedBedNumber: undefined,
                                                department: ward?.name || f.department
                                            }));
                                        }}
                                        options={[{ value: '', label: 'Select Ward' }, ...wardOptions]}
                                    />
                                </FormField>

                                {isBedScope && (
                                    <FormField label="Bed">
                                        <FormSelect
                                            disabled={!isBedScope}
                                            value={form.linkedBedId || ''}
                                            onChange={e => {
                                                const bed = (selectedWard?.beds || []).find(b => b.id === e.target.value);
                                                setForm(f => ({ ...f, linkedBedId: bed?.id, linkedBedNumber: bed?.number }));
                                            }}
                                            options={[{ value: '', label: 'Select Bed' }, ...bedOptions]}
                                        />
                                    </FormField>
                                )}

                                <FormField label="Charge Unit">
                                    <FormSelect value={form.chargeUnit || 'per_service'} onChange={e => setForm(f => ({ ...f, chargeUnit: e.target.value as NonNullable<TariffItem['chargeUnit']> }))} options={CHARGE_UNIT_OPTIONS} />
                                </FormField>
                            </FormRow>
                        )}
                    </section>

                    <section className="rounded-xl border border-border-light p-4 space-y-4 bg-white">
                        <p className="text-xs font-bold uppercase tracking-wider text-text-muted">Pricing & Tax</p>
                        <FormRow cols={4}>
                            <FormField label="Base Rate (Rs)">
                                <FormInput type="number" value={String(form.basePrice ?? 0)} onChange={e => setForm(f => ({ ...f, basePrice: Number(e.target.value) }))} />
                            </FormField>
                            <FormField label="Cash Rate (Rs)">
                                <FormInput type="number" value={String(form.priceCash ?? form.basePrice ?? 0)} onChange={e => setForm(f => ({ ...f, priceCash: Number(e.target.value) }))} />
                            </FormField>
                            <FormField label="Package Rate (Rs)">
                                <FormInput type="number" value={String(form.packagePrice ?? 0)} onChange={e => setForm(f => ({ ...f, packagePrice: Number(e.target.value) }))} />
                            </FormField>
                        </FormRow>

                        <FormRow cols={4}>
                            <FormField label="Tax %">
                                <FormInput type="number" value={String(form.taxPercent ?? 0)} onChange={e => setForm(f => ({ ...f, taxPercent: Number(e.target.value) }))} />
                            </FormField>
                            <FormField label="Tax Slab">
                                <FormSelect value={form.taxSlab || '0'} onChange={e => setForm(f => ({ ...f, taxSlab: e.target.value as NonNullable<TariffItem['taxSlab']> }))} options={TAX_SLAB_OPTIONS} />
                            </FormField>
                            <FormField label="Markup %">
                                <FormInput type="number" value={String(form.markupPercent ?? 0)} onChange={e => setForm(f => ({ ...f, markupPercent: Number(e.target.value) }))} />
                            </FormField>
                            <FormField label="Discount %">
                                <FormInput type="number" value={String(form.discountPercent ?? 0)} onChange={e => setForm(f => ({ ...f, discountPercent: Number(e.target.value) }))} />
                            </FormField>
                        </FormRow>
                    </section>

                    <section className="rounded-xl border border-border-light p-4 space-y-3 bg-slate-50/60">
                        <p className="text-xs font-bold uppercase tracking-wider text-text-muted">Patient Eligibility Rules</p>
                        <FormRow cols={3}>
                            <FormField label="Gender">
                                <FormSelect value={form.genderScope || 'All'} onChange={e => setForm(f => ({ ...f, genderScope: e.target.value as NonNullable<TariffItem['genderScope']> }))} options={GENDER_SCOPE_OPTIONS} />
                            </FormField>
                            <FormField label="Age Min (Years)">
                                <FormInput type="number" value={String(form.ageMinYears ?? '')} onChange={e => setForm(f => ({ ...f, ageMinYears: e.target.value === '' ? undefined : Number(e.target.value) }))} />
                            </FormField>
                            <FormField label="Age Max (Years)">
                                <FormInput type="number" value={String(form.ageMaxYears ?? '')} onChange={e => setForm(f => ({ ...f, ageMaxYears: e.target.value === '' ? undefined : Number(e.target.value) }))} />
                            </FormField>
                        </FormRow>
                        <FormRow cols={4}>
                            <FormField label="Min Height (cm)">
                                <FormInput type="number" value={String(form.minHeightCm ?? '')} onChange={e => setForm(f => ({ ...f, minHeightCm: e.target.value === '' ? undefined : Number(e.target.value) }))} />
                            </FormField>
                            <FormField label="Max Height (cm)">
                                <FormInput type="number" value={String(form.maxHeightCm ?? '')} onChange={e => setForm(f => ({ ...f, maxHeightCm: e.target.value === '' ? undefined : Number(e.target.value) }))} />
                            </FormField>
                            <FormField label="Min Weight (kg)">
                                <FormInput type="number" value={String(form.minWeightKg ?? '')} onChange={e => setForm(f => ({ ...f, minWeightKg: e.target.value === '' ? undefined : Number(e.target.value) }))} />
                            </FormField>
                            <FormField label="Max Weight (kg)">
                                <FormInput type="number" value={String(form.maxWeightKg ?? '')} onChange={e => setForm(f => ({ ...f, maxWeightKg: e.target.value === '' ? undefined : Number(e.target.value) }))} />
                            </FormField>
                        </FormRow>
                    </section>

                    <FormField label="Notes">
                        <textarea
                            value={form.notes || ''}
                            onChange={e => setForm(f => ({ ...f, notes: e.target.value }))}
                            className="w-full min-h-[88px] rounded-lg border border-border-light px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary"
                            placeholder="Optional notes for package composition, bed policies, or billing logic."
                        />
                    </FormField>
                </div>
            </Modal>

            <ConfirmDialog
                open={!!pendingDelete}
                onClose={() => setPendingDelete(null)}
                onConfirm={remove}
                title="Delete Tariff Item"
                message={`Are you sure you want to delete "${pendingDelete?.name}" from Tariff Master?`}
                confirmLabel="Delete Tariff"
            />
        </div>
    );
}
