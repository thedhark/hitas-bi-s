import { useEffect, useMemo, useState } from 'react';
import { useDataStore, skipNextBackendStateSync, type Asset } from '../../context/dataStore';
import { usePermissions } from '../../context/permissions';
import Modal from '../ui/Modal';
import { FormField, FormInput, FormCustomSelect, FormRow, FormSection } from '../ui/form';
import Pagination from '../ui/Pagination';
import EmptyState from '../ui/EmptyState';
import ConfirmDialog from '../ui/ConfirmDialog';
import { useToast } from '../ui/Toast';
import { createAsset, deleteAsset as deleteAssetRequest, updateAsset as updateAssetRequest } from '../../utils/api';

const PER_PAGE = 10;

const emptyAsset: Omit<Asset, 'id'> = {
    name: '',
    category: 'Equipment',
    model: '',
    serialNumber: '',
    purchaseDate: new Date().toISOString().split('T')[0],
    purchaseCost: 0,
    status: 'Available',
    location: '',
    department: 'General',
};

interface AssetRegistryWorkspaceProps {
    showOverviewStats?: boolean;
    createTrigger?: number;
}

export default function AssetRegistryWorkspace({
    showOverviewStats = true,
    createTrigger = 0,
}: AssetRegistryWorkspaceProps) {
    const { state, dispatch } = useDataStore();
    const { addToast } = useToast();
    const { create: canCreate, update: canUpdate, delete: canDelete } = usePermissions('settings');

    const [search, setSearch] = useState('');
    const [page, setPage] = useState(1);
    const [showForm, setShowForm] = useState(false);
    const [editingAsset, setEditingAsset] = useState<Asset | null>(null);
    const [form, setForm] = useState(emptyAsset);
    const [deleteTarget, setDeleteTarget] = useState<Asset | null>(null);
    const [actionMenuOpen, setActionMenuOpen] = useState<string | null>(null);

    const assets = state.hospitalAssets || [];

    const filtered = useMemo(() => {
        return assets.filter((asset) =>
            asset.name.toLowerCase().includes(search.toLowerCase()) ||
            asset.serialNumber.toLowerCase().includes(search.toLowerCase()) ||
            asset.id.toLowerCase().includes(search.toLowerCase())
        );
    }, [assets, search]);

    const displayAssets = useMemo(() => {
        return [...filtered].reverse().slice((page - 1) * PER_PAGE, page * PER_PAGE);
    }, [filtered, page]);

    const openAdd = () => {
        setEditingAsset(null);
        setForm(emptyAsset);
        setShowForm(true);
    };

    useEffect(() => {
        if (!createTrigger) return;
        if (!canCreate) {
            addToast('You do not have permission to register new assets.', 'error');
            return;
        }
        openAdd();
    }, [createTrigger, canCreate, addToast]);

    const openEdit = (asset: Asset) => {
        setEditingAsset(asset);
        setForm({ ...asset });
        setShowForm(true);
    };

    const handleSave = async () => {
        if (!form.name.trim()) {
            addToast('Asset descriptor is required', 'error');
            return;
        }
        if (!form.category) {
            addToast('Operational taxonomy is required', 'error');
            return;
        }
        if (!form.serialNumber.trim()) {
            addToast('Serial signature is required', 'error');
            return;
        }
        if (!form.department.trim()) {
            addToast('Owning department is required', 'error');
            return;
        }
        if (!form.location.trim()) {
            addToast('Physical placement is required', 'error');
            return;
        }
        if (!form.purchaseDate) {
            addToast('Acquisition date is required', 'error');
            return;
        }
        if (form.purchaseCost <= 0) {
            addToast('Acquisition cost must be greater than zero', 'error');
            return;
        }

        try {
            if (editingAsset) {
                const savedAsset = await updateAssetRequest(editingAsset.id, { ...editingAsset, ...form, name: form.name.trim(), serialNumber: form.serialNumber.trim(), department: form.department.trim(), location: form.location.trim() } as unknown as Record<string, unknown>);
                skipNextBackendStateSync();
                dispatch({ type: 'UPDATE_ASSET', payload: savedAsset });
                addToast('Asset details updated', 'success');
            } else {
                const newId = `AST-${Math.random().toString(36).substring(2, 9).toUpperCase()}`;
                const savedAsset = await createAsset({ id: newId, ...form, name: form.name.trim(), serialNumber: form.serialNumber.trim(), department: form.department.trim(), location: form.location.trim() } as unknown as Record<string, unknown>);
                skipNextBackendStateSync();
                dispatch({ type: 'ADD_ASSET', payload: savedAsset as Asset });
                addToast('New enterprise asset registered', 'success');
            }
        } catch (error) {
            addToast(error instanceof Error ? error.message : 'Unable to save asset.', 'error');
            return;
        }

        setShowForm(false);
    };

    const handleDelete = async () => {
        if (!deleteTarget) return;
        try {
            await deleteAssetRequest(deleteTarget.id);
            skipNextBackendStateSync();
            dispatch({ type: 'DELETE_ASSET', payload: deleteTarget.id });
            addToast('Asset records purged', 'info');
            setDeleteTarget(null);
        } catch (error) {
            addToast(error instanceof Error ? error.message : 'Unable to delete asset.', 'error');
        }
    };

    return (
        <div className="space-y-6 w-full">
            {showOverviewStats && (
                <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
                    {[
                        { label: 'Total Inventory', val: assets.length, icon: 'inventory_2', color: 'slate' },
                        { label: 'Live Assets', val: assets.filter((asset) => asset.status === 'Available').length, icon: 'check_circle', color: 'emerald' },
                        { label: 'Deployment', val: assets.filter((asset) => asset.status === 'In Use').length, icon: 'room', color: 'blue' },
                        { label: 'Maintenance', val: assets.filter((asset) => asset.status === 'Maintenance').length, icon: 'build', color: 'amber' },
                    ].map((stat, index) => (
                        <div key={index} className="bg-white rounded-2xl p-5 border border-slate-100 shadow-sm flex items-center gap-4">
                            <div className={`w-12 h-12 rounded-xl bg-${stat.color}-50 text-${stat.color}-600 flex items-center justify-center`}>
                                <span className="material-icons-outlined">{stat.icon}</span>
                            </div>
                            <div>
                                <p className="text-2xl font-black text-slate-900 leading-none">{stat.val}</p>
                                <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest mt-1">{stat.label}</p>
                            </div>
                        </div>
                    ))}
                </div>
            )}

            <div className="flex items-center justify-end">
                <button
                    onClick={() => {
                        if (!canCreate) {
                            addToast('You do not have permission to register new assets.', 'error');
                            return;
                        }
                        openAdd();
                    }}
                    className={`font-black py-3 px-6 rounded-2xl text-sm flex items-center gap-2 transition-all active:scale-[0.98] shadow-lg ${
                        canCreate
                            ? 'ui-btn ui-btn-primary shadow-primary/20'
                            : 'bg-slate-200 text-slate-500 cursor-not-allowed shadow-slate-100'
                    }`}
                >
                    <span className="material-icons-outlined text-lg">add_box</span>
                    Register Asset
                </button>
            </div>

            <div className="bg-surface-light rounded-xl shadow-sm border border-border-light overflow-hidden flex flex-col table-card-patients-match">
                <div className="h-[64px] px-5 border-b border-border-light flex justify-between items-center bg-gray-50/30">
                    <h3 className="font-bold text-text-main text-lg flex items-center gap-2">
                        <span className="material-icons-outlined text-primary text-[20px] leading-none">inventory_2</span>
                        Asset Registry
                    </h3>
                    <div className="flex items-center gap-3">
                        <div className="relative group w-[320px] max-w-[45vw]">
                            <span className="material-icons-outlined absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 group-focus-within:text-primary transition-colors text-[18px]">search</span>
                            <input
                                type="text"
                                placeholder="Scan registry by name, serial or ID..."
                                className="w-full h-10 pl-10 pr-3 bg-white border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary transition-all"
                                value={search}
                                onChange={(event) => {
                                    setSearch(event.target.value);
                                    setPage(1);
                                }}
                            />
                        </div>
                        <span className="text-xs bg-white text-text-muted font-bold px-3 py-1.5 rounded-lg border border-border-light shadow-sm tabular-nums whitespace-nowrap">
                            {filtered.length} Records Found
                        </span>
                    </div>
                </div>
                <div className="overflow-x-auto overflow-y-visible table-scroll-patients-match">
                    <table className="table-unified w-full text-left text-sm table-fixed min-w-[1000px]">
                        <thead className="bg-slate-50 text-slate-400 uppercase text-[10px] font-black tracking-[0.15em] h-[48px]">
                            <tr>
                                <th className="px-6 py-3 w-20 text-center slno-header">SL No</th>
                                <th className="px-6 py-3 w-64">Operational Descriptor</th>
                                <th className="px-6 py-3 w-40 text-center">Identity</th>
                                <th className="px-6 py-3 w-48">Deployment Zone</th>
                                <th className="px-6 py-3 w-40 text-center">Live Status</th>
                                <th className="px-6 py-3 w-32 text-center">Acquisition</th>
                                <th className="px-8 py-3 text-center w-24">Actions</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-50">
                            {displayAssets.map((asset, index) => (
                                <tr key={asset.id} className="h-[64px] hover:bg-slate-50/50 transition-colors group/row">
                                    <td className="px-6 py-3 slno-cell">{(page - 1) * PER_PAGE + index + 1}</td>
                                    <td className="px-6 py-3">
                                        <div className="flex flex-col min-w-0">
                                            <p className="font-black text-slate-900 group-hover/row:text-primary transition-colors truncate text-[14px] leading-tight mb-0.5">{asset.name}</p>
                                            <p className="text-[10px] text-slate-400 font-bold uppercase tracking-tight truncate">{asset.model || 'Standard Model'}</p>
                                        </div>
                                    </td>
                                    <td className="px-6 py-3 text-center">
                                        <span className="text-primary font-black font-mono tracking-tighter text-xs bg-primary/5 px-3 py-1 rounded-lg border border-primary/10">{asset.id}</span>
                                    </td>
                                    <td className="px-6 py-3">
                                        <div className="flex flex-col">
                                            <p className="font-bold text-slate-700 text-xs italic truncate">{asset.department}</p>
                                            <p className="text-[10px] text-slate-400 font-black uppercase tracking-widest mt-0.5">{asset.location || 'Central Facility'}</p>
                                        </div>
                                    </td>
                                    <td className="px-6 py-3 text-center">
                                        <span className={`px-3 py-1 rounded-full text-[9px] font-black uppercase tracking-[0.1em] ${
                                            asset.status === 'Available' ? 'bg-emerald-50 text-emerald-600 border border-emerald-100' :
                                            asset.status === 'In Use' ? 'bg-blue-50 text-blue-600 border border-blue-100' :
                                            'bg-amber-50 text-amber-600 border border-amber-100'
                                        }`}>
                                            {asset.status}
                                        </span>
                                    </td>
                                    <td className="px-6 py-3 text-center">
                                        <p className="text-xs font-black text-slate-900">Rs.{asset.purchaseCost.toLocaleString('en-IN')}</p>
                                        <p className="text-[9px] text-slate-400 font-bold uppercase tracking-tighter mt-0.5">{asset.purchaseDate}</p>
                                    </td>
                                    <td className="px-8 py-3 text-center relative overflow-visible">
                                        <div className="relative inline-block">
                                            <button
                                                onClick={() => setActionMenuOpen(actionMenuOpen === asset.id ? null : asset.id)}
                                                className="text-slate-400 hover:text-slate-900 p-2 rounded-xl hover:bg-white border border-transparent hover:border-slate-200 transition-all shadow-sm group/btn"
                                            >
                                                <span className="material-icons-outlined text-[20px] group-hover/btn:rotate-90 transition-transform">more_horiz</span>
                                            </button>

                                            {actionMenuOpen === asset.id && (
                                                <>
                                                    <div className="fixed inset-0 z-[60]" onClick={() => setActionMenuOpen(null)} />
                                                    <div className="absolute right-0 top-full mt-2 z-[70] bg-white rounded-2xl shadow-2xl border border-slate-100 py-2 min-w-[200px] animate-in zoom-in-95 duration-200 origin-top-right">
                                                        <div className="px-4 py-2 border-b border-slate-50 mb-1">
                                                            <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Asset Actions</p>
                                                        </div>
                                                        {canUpdate && (
                                                            <button onClick={() => { openEdit(asset); setActionMenuOpen(null); }} className="w-full flex items-center gap-3 px-4 py-2.5 text-xs font-black text-slate-700 hover:bg-slate-50 transition-colors">
                                                                <span className="material-icons-outlined text-primary">edit</span>Modify Parameters
                                                            </button>
                                                        )}
                                                        {canDelete && (
                                                            <button onClick={() => { setDeleteTarget(asset); setActionMenuOpen(null); }} className="w-full flex items-center gap-3 px-4 py-2.5 text-xs font-black text-rose-600 hover:bg-rose-50 transition-colors">
                                                                <span className="material-icons-outlined text-rose-500">delete_sweep</span>Decommission Asset
                                                            </button>
                                                        )}
                                                    </div>
                                                </>
                                            )}
                                        </div>
                                    </td>
                                </tr>
                            ))}
                            {displayAssets.length > 0 && displayAssets.length < PER_PAGE && (
                                Array.from({ length: PER_PAGE - displayAssets.length }).map((_, index) => (
                                    <tr key={`empty-${index}`} className="h-[64px] border-0 border-transparent pointer-events-none">
                                        <td colSpan={7}></td>
                                    </tr>
                                ))
                            )}
                            {displayAssets.length === 0 && (
                                <tr>
                                    <td colSpan={7} className="h-[420px] px-6 py-8 text-center align-middle">
                                        <EmptyState
                                            variant="table"
                                            icon="inventory"
                                            title="No Registered Assets"
                                            description="Your enterprise asset register is currently empty. Start tracking medical equipment, facility infrastructure, and medical assets here."
                                            actionLabel={canCreate ? 'Add First Asset' : undefined}
                                            onAction={canCreate ? openAdd : undefined}
                                        />
                                    </td>
                                </tr>
                            )}
                        </tbody>
                    </table>
                </div>
                <div className="h-[64px] border-t border-border-light flex items-center mt-auto">
                    <Pagination
                        page={page}
                        total={filtered.length}
                        perPage={PER_PAGE}
                        onChange={setPage}
                    />
                </div>
            </div>

            <Modal
                open={showForm}
                onClose={() => setShowForm(false)}
                title={editingAsset ? 'Edit Asset' : 'New Enterprise Asset'}
                size="lg"
            >
                <div className="space-y-6">
                    <FormSection title="Logistical Configuration" icon="settings_suggest">
                        <FormRow cols={2}>
                            <FormField label="Asset Descriptor" required>
                                <FormInput value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} placeholder="e.g., GE Revolution Max CT" />
                            </FormField>
                            <FormField label="Operational Taxonomy" required>
                                <FormCustomSelect
                                    value={form.category}
                                    onChange={(value) => setForm({ ...form, category: value as Asset['category'] })}
                                    options={[
                                        { value: 'Equipment', label: 'Medical Equipment' },
                                        { value: 'IT', label: 'IT Infrastructure' },
                                        { value: 'Furniture', label: 'Facility Furniture' },
                                        { value: 'Vehicle', label: 'Corporate Fleet' },
                                        { value: 'Other', label: 'General Assets' }
                                    ]}
                                />
                            </FormField>
                        </FormRow>
                        <FormRow cols={2}>
                            <FormField label="Model Identifier">
                                <FormInput value={form.model} onChange={(event) => setForm({ ...form, model: event.target.value })} />
                            </FormField>
                            <FormField label="Serial Signature">
                                <FormInput value={form.serialNumber} onChange={(event) => setForm({ ...form, serialNumber: event.target.value })} />
                            </FormField>
                        </FormRow>
                    </FormSection>

                    <FormSection title="Deployment Metrics" icon="hub">
                        <FormRow cols={3}>
                            <FormField label="Owning Department">
                                <FormInput value={form.department} onChange={(event) => setForm({ ...form, department: event.target.value })} />
                            </FormField>
                            <FormField label="Physical Placement">
                                <FormInput value={form.location} onChange={(event) => setForm({ ...form, location: event.target.value })} />
                            </FormField>
                            <FormField label="Operational Status">
                                <FormCustomSelect
                                    value={form.status}
                                    onChange={(value) => setForm({ ...form, status: value as Asset['status'] })}
                                    options={[
                                        { value: 'Available', label: 'Strategic Reserve' },
                                        { value: 'In Use', label: 'Active Deployment' },
                                        { value: 'Maintenance', label: 'Technical Overhaul' },
                                        { value: 'Decommissioned', label: 'Legacy Vault' }
                                    ]}
                                />
                            </FormField>
                        </FormRow>
                    </FormSection>

                    <FormSection title="Financial Details" icon="payments">
                        <FormRow cols={2}>
                            <FormField label="Acquisition Cost (Rs.)">
                                <FormInput
                                    type="number"
                                    value={String(form.purchaseCost)}
                                    onChange={(event) => setForm({ ...form, purchaseCost: Number(event.target.value) || 0 })}
                                />
                            </FormField>
                            <FormField label="Acquisition Window">
                                <FormInput type="date" value={form.purchaseDate} onChange={(event) => setForm({ ...form, purchaseDate: event.target.value })} />
                            </FormField>
                        </FormRow>
                    </FormSection>

                    <div className="flex justify-end gap-3 pt-4 border-t border-slate-100">
                        <button onClick={() => setShowForm(false)} className="ui-btn ui-btn-secondary px-6 py-3 rounded-2xl text-xs font-black">Cancel</button>
                        <button
                            onClick={handleSave}
                            className="ui-btn ui-btn-primary px-8 py-3 rounded-2xl text-xs font-black shadow-lg shadow-primary/20 active:scale-95 transition-all"
                        >
                            Save Asset
                        </button>
                    </div>
                </div>
            </Modal>

            <ConfirmDialog
                open={!!deleteTarget}
                onClose={() => setDeleteTarget(null)}
                onConfirm={handleDelete}
                title="Purge Enterprise Data"
                message={`Are you absolutely certain about de-registering ${deleteTarget?.name}? This action will permanently remove it from the enterprise asset pool.`}
                confirmLabel="Authorize Permanent Purge"
                danger={true}
            />
        </div>
    );
}
