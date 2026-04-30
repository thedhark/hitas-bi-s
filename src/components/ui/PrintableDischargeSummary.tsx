import React from 'react';
import { useDataStore, type HospitalConfig } from '../../context/dataStore';

export interface DischargeData {
    patientName: string;
    uhid: string;
    wardBed: string;
    doctor: string;
    admitDate: string;
    dischargeDate: string;
    diagnosis: string;
    condition: string;
    treatmentSummary: string;
    medications: string;
    followUp: string;
    babyDetails?: {
        sex: string;
        weightKg: string;
        condition: string;
        feeding: string;
    };
    labs?: { name: string; date: string; result: string }[];
    surgeries?: { procedure: string; date: string; notes: string }[];
}

interface Props {
    data: DischargeData;
    autoClose?: boolean;
}

export default function PrintableDischargeSummary({ data, autoClose = true }: Props) {
    const { state } = useDataStore();
    const cfg = state.hospitalConfig as HospitalConfig;
    const facilityName = cfg.name || 'Healthcare Facility';
    const facilitySubtitle = cfg.subtitle || 'Discharge Summary';
    const facilityAddress = cfg.address || '';
    const facilityPhone = cfg.phone || '';
    const facilityEmail = cfg.email || '';
    const primary = cfg.primaryColor || '#10B981';
    const headerContact = [facilityPhone, facilityEmail].filter(Boolean).join(' | ');

    React.useEffect(() => {
        if (autoClose) {
            setTimeout(() => {
                window.print();
                window.close();
            }, 500);
        }
    }, [autoClose]);

    return (
        <div data-orientation="portrait" className="print-page bg-white p-8 font-sans text-sm text-black shadow-lg">
            <div className="flex justify-between items-start pb-6 mb-6" style={{ borderBottom: `2px solid ${primary}` }}>
                <div>
                    <h1 className="text-3xl font-bold font-display flex items-center gap-2" style={{ color: primary }}>
                        <span className="material-icons-outlined text-4xl">local_hospital</span>
                        {facilityName}
                    </h1>
                    <p className="text-gray-500 font-medium text-lg mt-1 tracking-wide">{facilitySubtitle}</p>
                    {(facilityAddress || headerContact) && (
                        <p className="text-xs text-gray-500 mt-2 max-w-sm whitespace-pre-line">
                            {facilityAddress}
                            {facilityAddress && headerContact ? <><br /></> : null}
                            {headerContact}
                        </p>
                    )}
                </div>
                <div className="text-right">
                    <h2 className="text-2xl font-bold text-gray-800 uppercase tracking-widest bg-gray-100 px-4 py-2 rounded">Discharge Summary</h2>
                    <p className="text-gray-500 mt-3 font-medium">Date: <span className="text-gray-800">{data.dischargeDate}</span></p>
                </div>
            </div>

            <div className="print-avoid-break mb-8 grid grid-cols-2 gap-6 rounded-xl border border-blue-100 bg-blue-50/50 p-5">
                <div>
                    <p className="text-xs text-gray-500 uppercase tracking-wider font-semibold mb-1">Patient Name</p>
                    <p className="font-bold text-lg text-gray-900">{data.patientName}</p>
                    <p className="text-sm text-gray-600 mt-0.5">UHID: {data.uhid}</p>
                </div>
                <div>
                    <p className="text-xs text-gray-500 uppercase tracking-wider font-semibold mb-1">Admission Details</p>
                    <div className="space-y-1 text-sm text-gray-800">
                        <p><span className="font-medium">Admitted:</span> {data.admitDate}</p>
                        <p><span className="font-medium">Ward/Bed:</span> {data.wardBed || 'N/A'}</p>
                    </div>
                </div>
                <div className="col-span-2 border-t border-blue-100 pt-4 mt-2">
                    <p className="text-xs text-gray-500 uppercase tracking-wider font-semibold mb-1">Consulting Doctor</p>
                    <p className="font-bold text-gray-800">{data.doctor}</p>
                </div>
            </div>

            <div className="space-y-6">
                <div className="print-avoid-break overflow-hidden rounded-xl border border-gray-200">
                    <div className="bg-gray-50 px-4 py-2 border-b border-gray-200">
                        <h3 className="font-bold text-gray-800 uppercase text-xs tracking-wider">Diagnosis & Condition</h3>
                    </div>
                    <div className="p-4 space-y-4">
                        <div>
                            <p className="text-xs text-gray-500 uppercase font-semibold mb-1">Final Diagnosis</p>
                            <p className="text-gray-900 font-medium">{data.diagnosis}</p>
                        </div>
                        <div>
                            <p className="text-xs text-gray-500 uppercase font-semibold mb-1">Condition at Discharge</p>
                            <p className="text-gray-900">{data.condition}</p>
                        </div>
                    </div>
                </div>

                <div className="print-avoid-break overflow-hidden rounded-xl border border-gray-200">
                    <div className="bg-gray-50 px-4 py-2 border-b border-gray-200">
                        <h3 className="font-bold text-gray-800 uppercase text-xs tracking-wider">Treatment Summary</h3>
                    </div>
                    <div className="p-4 whitespace-pre-wrap text-gray-800 leading-relaxed">
                        {data.treatmentSummary}
                    </div>
                </div>

                {data.surgeries && data.surgeries.length > 0 && (
                    <div className="print-avoid-break overflow-hidden rounded-xl border border-gray-200">
                        <div className="bg-gray-50 px-4 py-2 border-b border-gray-200">
                            <h3 className="font-bold text-gray-800 uppercase text-xs tracking-wider">Surgical Procedures</h3>
                        </div>
                        <div className="p-4 space-y-3">
                            {data.surgeries.map((s, idx) => (
                                <div key={idx} className="flex gap-4 items-start">
                                    <span className="material-icons-outlined text-gray-400 text-sm mt-0.5">check_circle</span>
                                    <div>
                                        <p className="font-bold text-gray-900 text-sm">{s.procedure}</p>
                                        <p className="text-[11px] text-gray-500 mt-0.5 uppercase tracking-wide">Date: {s.date}</p>
                                        <p className="text-xs text-gray-700 mt-1">{s.notes}</p>
                                    </div>
                                </div>
                            ))}
                        </div>
                    </div>
                )}

                {data.labs && data.labs.length > 0 && (
                    <div className="print-avoid-break overflow-hidden rounded-xl border border-gray-200">
                        <div className="bg-gray-50 px-4 py-2 border-b border-gray-200">
                            <h3 className="font-bold text-gray-800 uppercase text-xs tracking-wider">Laboratory Investigations</h3>
                        </div>
                        <div className="overflow-x-auto">
                            <table className="print-table w-full text-left text-xs">
                                <thead className="bg-gray-100 border-b border-gray-200">
                                    <tr>
                                        <th className="px-4 py-2 font-bold uppercase tracking-wider text-gray-600">Investigation</th>
                                        <th className="px-4 py-2 font-bold uppercase tracking-wider text-gray-600">Date</th>
                                        <th className="px-4 py-2 font-bold uppercase tracking-wider text-gray-600">Result</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-gray-100">
                                    {data.labs.map((l, idx) => (
                                        <tr key={idx}>
                                            <td className="px-4 py-2 font-medium">{l.name}</td>
                                            <td className="px-4 py-2 text-gray-500">{l.date}</td>
                                            <td className="px-4 py-2 font-bold" style={{ color: primary }}>{l.result}</td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    </div>
                )}

                <div className="print-avoid-break overflow-hidden rounded-xl border border-gray-200">
                    <div className="bg-gray-50 px-4 py-2 border-b border-gray-200">
                        <h3 className="font-bold text-gray-800 uppercase text-xs tracking-wider">Discharge Medications</h3>
                    </div>
                    <div className="p-4 whitespace-pre-wrap text-gray-800 leading-relaxed">
                        {data.medications}
                    </div>
                </div>

                <div className="print-avoid-break overflow-hidden rounded-xl border border-gray-200">
                    <div className="bg-amber-50 px-4 py-2 border-b border-amber-200">
                        <h3 className="font-bold text-amber-900 uppercase text-xs tracking-wider flex items-center gap-2">
                            <span className="material-icons-outlined text-sm">notification_important</span>
                            Follow-Up Instructions & Advice
                        </h3>
                    </div>
                    <div className="p-4 whitespace-pre-wrap text-gray-800 font-medium">
                        {data.followUp}
                    </div>
                </div>

                {data.babyDetails && (
                    <div className="print-avoid-break overflow-hidden rounded-xl border border-gray-200">
                        <div className="bg-pink-50 px-4 py-2 border-b border-pink-200">
                            <h3 className="font-bold text-pink-900 uppercase text-xs tracking-wider">Baby Details</h3>
                        </div>
                        <div className="p-4 grid grid-cols-2 gap-3 text-sm">
                            <div>
                                <p className="text-xs text-gray-500 uppercase font-semibold mb-1">Sex</p>
                                <p className="text-gray-900">{data.babyDetails.sex || 'N/A'}</p>
                            </div>
                            <div>
                                <p className="text-xs text-gray-500 uppercase font-semibold mb-1">Birth Weight (kg)</p>
                                <p className="text-gray-900">{data.babyDetails.weightKg || 'N/A'}</p>
                            </div>
                            <div>
                                <p className="text-xs text-gray-500 uppercase font-semibold mb-1">Condition</p>
                                <p className="text-gray-900">{data.babyDetails.condition || 'N/A'}</p>
                            </div>
                            <div>
                                <p className="text-xs text-gray-500 uppercase font-semibold mb-1">Feeding</p>
                                <p className="text-gray-900">{data.babyDetails.feeding || 'N/A'}</p>
                            </div>
                        </div>
                    </div>
                )}
            </div>

            <div className="mt-16 pt-8 border-t border-gray-200 flex justify-between items-end">
                <div className="text-center">
                    <div className="w-48 h-12 border-b border-gray-300 mb-2"></div>
                    <p className="text-xs text-gray-500 font-semibold uppercase tracking-wider">Patient / Attendant Signature</p>
                </div>
                <div className="text-center">
                    <p className="text-sm font-bold text-gray-800 mb-8">{data.doctor}</p>
                    <div className="w-48 h-px bg-gray-300 mb-2"></div>
                    <p className="text-xs text-gray-500 font-semibold uppercase tracking-wider">Doctor's Signature</p>
                </div>
            </div>

            <div className="mt-8 text-center text-xs text-gray-400 print:text-gray-300">
                <p>This is a computer-generated document. Printed on: {new Date().toLocaleString()}</p>
            </div>
        </div>
    );
}
