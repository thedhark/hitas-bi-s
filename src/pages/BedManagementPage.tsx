import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useDataStore, genId, skipNextBackendStateSync, type BedStatus } from '../context/dataStore';
import Modal from '../components/ui/Modal';
import ConfirmDialog from '../components/ui/ConfirmDialog';
import { FormField, FormInput, FormCustomSelect } from '../components/ui/form';
import { usePermissions } from '../context/permissions';
import { useToast } from '../components/ui/Toast';
import { createBed, createWard, deleteWard } from '../utils/api';

const statusConfig: Record<BedStatus, { label: string; color: string; bg: string; border: string; dot: string }> = {
    available: { label: 'Available', color: 'text-green-700', bg: 'bg-green-50', border: 'border-green-200', dot: 'bg-green-500' },
    occupied: { label: 'Occupied', color: 'text-red-700', bg: 'bg-red-50', border: 'border-red-200', dot: 'bg-red-500' },
    reserved: { label: 'Reserved', color: 'text-amber-700', bg: 'bg-amber-50', border: 'border-amber-200', dot: 'bg-amber-500' },
    maintenance: { label: 'Maintenance', color: 'text-gray-600', bg: 'bg-gray-100', border: 'border-gray-300', dot: 'bg-gray-400' },
};

export default function BedManagementPage() {
    const navigate = useNavigate();
    const { state, dispatch } = useDataStore();
    const { create: canCreate } = usePermissions('beds');
    const { addToast } = useToast();
    const wards = state.wards;
    const totalBeds = wards.reduce((total, ward) => total + ward.beds.length, 0);
    const bedLimit = Math.max(1, Number(state.subscription?.bedCount || 5));
    const isBedLimitReached = totalBeds >= bedLimit;

    const [selectedWard, setSelectedWard] = useState<string | null>(null);
    const [showWardForm, setShowWardForm] = useState(false);
    const [showBedForm, setShowBedForm] = useState(false);
    const [wardForm, setWardForm] = useState({ name: '', icon: 'hotel', floor: '' });
    const [bedForm, setBedForm] = useState({ number: '', wardId: '' });
    const [deleteWardId, setDeleteWardId] = useState<string | null>(null);

    const filteredWards = selectedWard ? wards.filter(w => w.id === selectedWard) : wards;
    useEffect(() => {
        dispatch({ type: 'CLEAR_EXPIRED_BED_RESERVATIONS' });
    }, [dispatch]);

    const nextWardName = () => {
        let index = wards.length + 1;
        let candidate = `Ward ${index}`;
        while (wards.some((ward) => ward.name.trim().toLowerCase() === candidate.toLowerCase())) {
            index += 1;
            candidate = `Ward ${index}`;
        }
        return candidate;
    };

    const nextBedNumber = (wardId: string) => {
        const targetWard = wards.find((ward) => ward.id === wardId);
        const existing = targetWard?.beds || [];
        let index = existing.length + 1;
        let candidate = String(index);
        while (existing.some((bed) => bed.number.trim().toLowerCase() === candidate.toLowerCase())) {
            index += 1;
            candidate = String(index);
        }
        return candidate;
    };

    const handleAddWard = async () => {
        const resolvedName = wardForm.name.trim() || nextWardName();
        const resolvedFloor = wardForm.floor.trim() || 'Main Building';
        const duplicateWard = wards.some((w) => w.name.trim().toLowerCase() === resolvedName.toLowerCase());
        if (duplicateWard) {
            addToast('Ward with this name already exists', 'error');
            return;
        }
        try {
            const savedWard = await createWard({
                id: genId('W'),
                name: resolvedName,
                icon: wardForm.icon,
                floor: resolvedFloor,
                beds: []
            });
            skipNextBackendStateSync();
            dispatch({
                type: 'ADD_WARD',
                payload: savedWard
            });
        } catch (error) {
            addToast(error instanceof Error ? error.message : 'Unable to create ward.', 'error');
            return;
        }
        setWardForm({ name: '', icon: 'hotel', floor: '' });
        setShowWardForm(false);
    };

    const handleAddBed = async () => {
        if (isBedLimitReached) {
            addToast(`Bed limit reached (${totalBeds}/${bedLimit}). Contact SuperApp admin to increase the bed limit.`, 'error');
            return;
        }
        let resolvedWardId = bedForm.wardId || selectedWard || wards[0]?.id || '';
        if (!resolvedWardId && wards.length === 0) {
            try {
                const savedWard = await createWard({
                    id: genId('W'),
                    name: 'General Ward',
                    icon: 'hotel',
                    floor: 'Main Building',
                    beds: []
                });
                skipNextBackendStateSync();
                dispatch({ type: 'ADD_WARD', payload: savedWard });
                resolvedWardId = savedWard.id;
            } catch (error) {
                addToast(error instanceof Error ? error.message : 'Create a ward first, then add beds.', 'error');
                return;
            }
        }
        if (!resolvedWardId) {
            addToast('Select a ward to add this bed', 'error');
            return;
        }
        const resolvedNumber = bedForm.number.trim() || nextBedNumber(resolvedWardId);
        const targetWard = wards.find((w) => w.id === resolvedWardId);
        const duplicateBed = targetWard?.beds.some((b) => b.number.trim().toLowerCase() === resolvedNumber.toLowerCase());
        if (duplicateBed) {
            addToast('Bed number already exists in selected ward', 'error');
            return;
        }
        try {
            const saved = await createBed(resolvedWardId, { id: genId('B'), number: resolvedNumber, status: 'available' });
            skipNextBackendStateSync();
            dispatch({
                type: 'ADD_BED',
                payload: {
                    wardId: resolvedWardId,
                    bed: saved.bed as any
                }
            });
        } catch (error) {
            addToast(error instanceof Error ? error.message : 'Unable to create bed.', 'error');
            return;
        }
        setBedForm({ number: '', wardId: '' });
        setShowBedForm(false);
    };

    return (
        <div className="space-y-4 h-full flex flex-col pb-24">
            <div className="space-y-4 w-full">
                <div className="flex flex-wrap items-center gap-3 justify-between">
                    <div className="flex flex-wrap items-center gap-3">
                        <span className="text-sm font-semibold text-text-main mr-2">Filter by Ward:</span>
                        <button onClick={() => setSelectedWard(null)} className={`px-4 py-1.5 rounded-full text-sm font-medium transition-colors border ${selectedWard === null ? 'bg-primary text-white border-primary' : 'bg-white text-text-muted border-border-light hover:border-primary hover:text-primary'}`}>All Wards</button>
                        {wards.map(w => (
                            <button key={w.id} onClick={() => setSelectedWard(w.id)} className={`px-4 py-1.5 rounded-full text-sm font-medium transition-colors border flex items-center gap-1.5 ${selectedWard === w.id ? 'bg-primary text-white border-primary' : 'bg-white text-text-muted border-border-light hover:border-primary hover:text-primary'}`}>
                                <span className="material-icons-outlined text-sm">{w.icon}</span>{w.name}
                            </button>
                        ))}
                    </div>
                    <div className="flex flex-wrap items-center gap-3">
                            <button
                                onClick={() => navigate('/beds/insights')}
                                type="button"
                                aria-label="Manage Insights"
                                title="Manage Insights"
                                className="h-10 px-4 rounded-lg bg-white text-primary border border-primary inline-flex items-center justify-center gap-2 hover:bg-primary-light whitespace-nowrap"
                            >
                                <span className="material-icons-outlined text-lg">insights</span>
                                <span className="text-sm font-semibold">Manage Insights</span>
                            </button>
                        {canCreate && (
                            <>
                            <button
                                onClick={() => setShowWardForm(true)}
                                type="button"
                                aria-label="Add Ward"
                                title="Add Ward"
                                className="h-10 px-4 rounded-lg bg-primary text-white inline-flex items-center justify-center gap-2 hover:bg-primary-dark whitespace-nowrap"
                            >
                                <span className="material-icons-outlined text-lg">add</span>
                                <span className="text-sm font-semibold">Add Ward</span>
                            </button>
                            <button
                                onClick={() => {
                                    if (isBedLimitReached) {
                                        addToast(`Bed limit reached (${totalBeds}/${bedLimit}). Contact SuperApp admin to increase the bed limit.`, 'error');
                                        return;
                                    }
                                    setBedForm({ number: '', wardId: wards[0]?.id || '' });
                                    setShowBedForm(true);
                                }}
                                type="button"
                                aria-label="Add Bed"
                                title={isBedLimitReached ? `Bed limit reached (${totalBeds}/${bedLimit})` : 'Add Bed'}
                                disabled={isBedLimitReached}
                                className={`h-10 px-4 rounded-lg border inline-flex items-center justify-center gap-2 whitespace-nowrap ${isBedLimitReached ? 'bg-gray-200 text-gray-500 border-gray-200 cursor-not-allowed' : 'bg-white text-primary border-primary hover:bg-primary-light'}`}
                            >
                                <span className="material-icons-outlined text-lg">add</span>
                                <span className="text-sm font-semibold">Add Bed</span>
                            </button>
                            </>
                        )}
                    </div>
                </div>

                {canCreate && isBedLimitReached && (
                    <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3">
                        <p className="text-xs font-black uppercase tracking-wide text-amber-700">Bed Capacity Block</p>
                        <p className="mt-1 text-sm text-amber-700">Beds are at plan limit ({totalBeds}/{bedLimit}). Ask SuperApp admin to increase the bed limit before adding more.</p>
                    </div>
                )}

                {filteredWards.map(ward => {
                    const wardStats = {
                        total: ward.beds.length,
                        available: ward.beds.filter(b => b.status === 'available').length,
                        occupied: ward.beds.filter(b => b.status === 'occupied').length
                    };
                    return (
                        <div key={ward.id} className="bg-surface-light rounded-xl shadow-sm border border-border-light overflow-hidden">
                            <div className="p-5 border-b border-border-light flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3">
                                <div className="flex items-center gap-3">
                                    <div className="p-2.5 bg-primary-light rounded-lg text-primary"><span className="material-icons-outlined text-xl">{ward.icon}</span></div>
                                    <div>
                                        <h3 className="font-bold text-text-main text-lg">{ward.name}</h3>
                                        <p className="text-xs text-text-muted truncate">{ward.floor} • {wardStats.total} beds</p>
                                    </div>
                                </div>
                                <div className="flex items-center gap-4 text-xs">
                                    <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full bg-green-500" />{wardStats.available} Available</span>
                                    <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full bg-red-500" />{wardStats.occupied} Occupied</span>
                                    <div className="w-24 h-2 bg-gray-200 rounded-full overflow-hidden">
                                        <div className="h-full bg-primary rounded-full transition-all" style={{ width: `${wardStats.total ? (wardStats.occupied / wardStats.total) * 100 : 0}%` }} />
                                    </div>
                                    {canCreate && (
                                        <button onClick={() => setDeleteWardId(ward.id)} className="p-1 rounded hover:bg-red-50 text-text-muted hover:text-red-600" title="Delete Ward">
                                            <span className="material-icons-outlined text-base">delete</span>
                                        </button>
                                    )}
                                </div>
                            </div>
                            <div className="p-5 grid grid-cols-3 sm:grid-cols-4 md:grid-cols-6 lg:grid-cols-8 gap-3">
                                {ward.beds.map(bed => {
                                    const cfg = statusConfig[bed.status];
                                    return (
                                        <button key={bed.id} onClick={() => navigate(`/beds/${ward.id}/${bed.id}`)}
                                            className={`relative p-3 rounded-xl border-2 transition-all text-center group ${cfg.bg} ${cfg.border} hover:shadow-md hover:scale-105`}>
                                            <span className="material-icons-outlined text-2xl mb-1 block opacity-60">{bed.status === 'maintenance' ? 'build' : 'single_bed'}</span>
                                            <p className={`text-sm font-bold ${cfg.color}`}>{bed.number}</p>
                                            <span className={`absolute top-1.5 right-1.5 h-2 w-2 rounded-full ${cfg.dot}`} />
                                            {bed.patientName && <p className="text-[10px] text-text-muted truncate mt-0.5 max-w-full">{bed.patientName.split(' ')[0]}</p>}
                                            {bed.status === 'reserved' && bed.reservationExpiresAt && (
                                                <p className="text-[9px] font-semibold text-amber-700 mt-0.5 truncate">
                                                    Until {new Date(bed.reservationExpiresAt).toLocaleDateString()}
                                                </p>
                                            )}
                                        </button>
                                    );
                                })}
                            </div>
                        </div>
                    );
                })}

                <div className="flex flex-wrap items-center gap-6 text-xs text-text-muted pt-2">
                    <span className="font-semibold text-text-main">Legend:</span>
                    {Object.entries(statusConfig).map(([, cfg]) => (
                        <span key={cfg.label} className="flex items-center gap-1.5"><span className={`h-3 w-3 rounded ${cfg.dot}`} />{cfg.label}</span>
                    ))}
                </div>
            </div>

            <Modal open={showWardForm} onClose={() => setShowWardForm(false)} title="Add New Ward" size="sm"
                footer={<><button onClick={() => setShowWardForm(false)} className="ui-btn ui-btn-secondary px-5 py-2.5 text-sm">Cancel</button><button onClick={handleAddWard} className="ui-btn ui-btn-primary px-5 py-2.5 text-sm">Add Ward</button></>}>
                <div className="space-y-4">
                    <FormField label="Ward Name" helperText="Leave blank to auto-create the next ward">
                        <FormInput value={wardForm.name} onChange={e => setWardForm(f => ({ ...f, name: e.target.value }))} placeholder={`e.g. ICU or ${nextWardName()}`} />
                    </FormField>
                    <FormField label="Floor" helperText="Defaults to Main Building">
                        <FormInput value={wardForm.floor} onChange={e => setWardForm(f => ({ ...f, floor: e.target.value }))} placeholder="e.g. Third Floor" />
                    </FormField>
                    <FormField label="Icon">
                        <FormCustomSelect value={wardForm.icon} onChange={val => setWardForm(f => ({ ...f, icon: val }))} options={['hotel', 'pregnant_woman', 'child_care', 'escalator_warning', 'local_hospital', 'emergency', 'favorite'].map(i => ({ value: i, label: i }))} />
                    </FormField>
                </div>
            </Modal>

            <Modal open={showBedForm} onClose={() => setShowBedForm(false)} title="Add New Bed" size="sm"
                footer={<><button onClick={() => setShowBedForm(false)} className="ui-btn ui-btn-secondary px-5 py-2.5 text-sm">Cancel</button><button onClick={handleAddBed} className="ui-btn ui-btn-primary px-5 py-2.5 text-sm">Add Bed</button></>}>
                <div className="space-y-4">
                    <FormField label="Ward" helperText="Defaults to selected or first ward">
                        <FormCustomSelect value={bedForm.wardId} onChange={val => setBedForm(f => ({ ...f, wardId: val }))} placeholder="Select Ward" options={wards.map(w => ({ value: w.id, label: w.name }))} />
                    </FormField>
                    <FormField label="Bed Number" helperText="Leave blank to use the next available number">
                        <FormInput value={bedForm.number} onChange={e => setBedForm(f => ({ ...f, number: e.target.value }))} placeholder="e.g. 501" />
                    </FormField>
                </div>
            </Modal>

            <ConfirmDialog
                open={!!deleteWardId}
                onClose={() => setDeleteWardId(null)}
                onConfirm={() => {
                    if (!deleteWardId) return;
                    const targetWard = wards.find(w => w.id === deleteWardId);
                    const hasActiveBeds = targetWard?.beds.some(b => b.status === 'occupied' || b.status === 'reserved');
                    if (hasActiveBeds) {
                        addToast(`Cannot delete '${targetWard?.name}'. It still has occupied or reserved beds.`, 'error');
                        setDeleteWardId(null);
                        return;
                    }
                    void (async () => {
                        try {
                            await deleteWard(deleteWardId);
                            skipNextBackendStateSync();
                            dispatch({ type: 'DELETE_WARD', payload: deleteWardId });
                            addToast('Ward deleted successfully', 'success');
                            setDeleteWardId(null);
                        } catch (error) {
                            addToast(error instanceof Error ? error.message : 'Unable to delete ward.', 'error');
                            setDeleteWardId(null);
                        }
                    })();
                }}
                title="Delete Ward"
                message="Are you sure you want to delete this ward? All beds in this ward will also be removed."
                confirmLabel="Delete Ward"
            />
        </div>
    );
}



