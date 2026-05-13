import { useEffect } from 'react';
import { resolveHospitalConfig, useDataStore, type PrescriptionItem } from '../../context/dataStore';

interface PrintablePrescriptionProps {
    prescriptionId: string;
    patientName: string;
    patientUhid: string;
    date: string;
    doctorName: string;
    items: PrescriptionItem[];
    notes?: string;
    autoClose?: boolean;
}

export default function PrintablePrescription({
    prescriptionId,
    patientName,
    patientUhid,
    date,
    doctorName,
    items,
    notes,
    autoClose = false,
}: PrintablePrescriptionProps) {
    const { state } = useDataStore();
    const cfg = resolveHospitalConfig(state.hospitalConfig, state.currentUser);
    const facilityName = cfg?.name || 'Healthcare Facility';
    const facilitySubtitle = cfg?.subtitle || 'Prescription';
    const facilityAddress = cfg?.address || '';
    const facilityPhone = cfg?.phone || '';
    const primary = cfg?.primaryColor || '#10B981';
    const accent = cfg?.accentColor || '#E91E6D';

    useEffect(() => {
        window.print();
        if (autoClose) {
            setTimeout(() => window.close(), 500);
        }
    }, [autoClose]);

    return (
        <div className="min-h-screen bg-white p-8 font-sans text-gray-900 max-w-3xl mx-auto">
            <div className="flex justify-between items-start mb-8 pb-6" style={{ borderBottom: `2px solid ${primary}` }}>
                <div>
                    <h1 className="text-2xl font-black tracking-tight" style={{ color: primary }}>{facilityName.toUpperCase()}</h1>
                    <p className="text-xs font-semibold uppercase tracking-[0.2em]" style={{ color: accent }}>{facilitySubtitle}</p>
                    {[facilityAddress, facilityPhone].filter(Boolean).length > 0 && (
                        <p className="mt-2 text-xs text-gray-500">
                            {[facilityAddress, facilityPhone].filter(Boolean).join(' | ')}
                        </p>
                    )}
                </div>
                <div className="text-right">
                    <h2 className="text-xl font-black text-gray-800">PRESCRIPTION</h2>
                    <p className="text-sm font-semibold mt-1">{prescriptionId}</p>
                    <p className="text-xs text-gray-500 mt-1">Date: {date}</p>
                </div>
            </div>

            <div className="grid grid-cols-2 gap-8 mb-8">
                <div>
                    <p className="text-[10px] font-bold text-gray-400 uppercase tracking-widest mb-2">Patient</p>
                    <p className="text-lg font-bold text-gray-900">{patientName}</p>
                    <p className="text-xs text-gray-500 mt-0.5">UHID: {patientUhid}</p>
                </div>
                <div>
                    <p className="text-[10px] font-bold text-gray-400 uppercase tracking-widest mb-2">Doctor</p>
                    <p className="text-lg font-bold text-gray-900">{doctorName}</p>
                </div>
            </div>

            <table className="w-full text-sm mb-6 border border-gray-200 rounded-lg overflow-hidden table-fixed">
                <thead>
                    <tr className="text-white text-xs font-semibold uppercase tracking-wider" style={{ backgroundColor: primary }}>
                        <th className="px-4 py-3 w-[5%] text-left">#</th>
                        <th className="px-4 py-3 w-[25%] text-left">Medicine</th>
                        <th className="px-4 py-3 w-[12%] text-left">Dose</th>
                        <th className="px-4 py-3 w-[14%] text-left">Frequency</th>
                        <th className="px-4 py-3 w-[14%] text-left">Duration</th>
                        <th className="px-4 py-3 w-[10%] text-center">Qty</th>
                        <th className="px-4 py-3 w-[20%] text-left">Instructions</th>
                    </tr>
                </thead>
                <tbody>
                    {items.map((item, index) => (
                        <tr key={`${item.drugId}-${index}`} className={`${index % 2 === 0 ? 'bg-white' : 'bg-gray-50'} border-b border-gray-100 align-top`}>
                            <td className="px-4 py-3">{index + 1}</td>
                            <td className="px-4 py-3 font-medium">{item.name}</td>
                            <td className="px-4 py-3">{item.dosage || '-'}</td>
                            <td className="px-4 py-3">{item.frequency || '-'}</td>
                            <td className="px-4 py-3">{item.duration || '-'}</td>
                            <td className="px-4 py-3 text-center">{item.qty || '-'}</td>
                            <td className="px-4 py-3 whitespace-pre-line">{item.instructions || '-'}</td>
                        </tr>
                    ))}
                </tbody>
            </table>

            {notes && (
                <div className="bg-blue-50 border border-blue-200 rounded-lg p-4 mb-6">
                    <p className="text-xs text-blue-700 font-semibold mb-1">Notes</p>
                    <p className="text-sm text-blue-800">{notes}</p>
                </div>
            )}

            <div className="mt-10 pt-8 border-t border-gray-200 grid grid-cols-2 gap-8">
                <div>
                    <p className="text-[10px] uppercase tracking-widest text-gray-400 mb-10">Pharmacist Use</p>
                    <div className="border-b border-gray-400" />
                    <p className="mt-2 text-xs text-gray-500">Dispensed by</p>
                </div>
                <div className="text-right">
                    <p className="text-[10px] uppercase tracking-widest text-gray-400 mb-10">Authorized Signature</p>
                    <div className="border-b border-gray-400" />
                    <p className="mt-2 text-xs text-gray-500">Prescribing doctor</p>
                </div>
            </div>
        </div>
    );
}
