import React from 'react';
import { resolveHospitalConfig, useDataStore } from '../../context/dataStore';
import PrintableDocument from './PrintableDocument';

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
    const cfg = resolveHospitalConfig(state.hospitalConfig, state.currentUser);
    const primary = cfg.primaryColor || '#10B981';

    React.useEffect(() => {
        if (autoClose) {
            setTimeout(() => {
                window.print();
                window.close();
            }, 500);
        }
    }, [autoClose]);

    return (
        <PrintableDocument
            cfg={cfg}
            title="Discharge Summary"
            label="Clinical Document"
            kind="discharge"
            meta={[
                ['Date', data.dischargeDate],
                ['UHID', data.uhid],
            ]}
            hideTitleBlock
            className="text-sm text-black"
        >

            <section className="print-avoid-break mb-5 rounded-2xl border border-slate-200 bg-white p-5">
                <div className="grid grid-cols-3 gap-6 text-[13px]">
                    <div className="space-y-3">
                        <p className="text-sm font-black uppercase tracking-[0.16em] text-slate-500">Patient</p>
                        <p className="text-slate-700">Name: <span className="font-semibold text-slate-900">{data.patientName}</span></p>
                        <p className="text-slate-700">UHID: <span className="font-semibold text-slate-900">{data.uhid}</span></p>
                        <p className="text-slate-700">Ward/Bed: <span className="font-semibold text-slate-900">{data.wardBed || 'N/A'}</span></p>
                    </div>
                    <div className="space-y-3">
                        <p className="text-sm font-black uppercase tracking-[0.16em] text-slate-500">Visit</p>
                        <p className="text-slate-700">Doctor: <span className="font-semibold text-slate-900">{data.doctor || 'N/A'}</span></p>
                        <p className="text-slate-700">Admit Date: <span className="font-semibold text-slate-900">{data.admitDate || 'N/A'}</span></p>
                        <p className="text-slate-700">Type: <span className="font-semibold text-slate-900">IP</span></p>
                    </div>
                    <div className="space-y-3">
                        <p className="text-sm font-black uppercase tracking-[0.16em] text-slate-500">Discharge Summary</p>
                        <p className="text-slate-700">Date: <span className="font-semibold text-slate-900">{data.dischargeDate || 'N/A'}</span></p>
                        <p className="text-slate-700">Status: <span className="font-semibold text-slate-900 uppercase">Discharged</span></p>
                        <p className="text-slate-700">Document: <span className="font-semibold text-slate-900">Clinical Summary</span></p>
                    </div>
                </div>
            </section>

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
        </PrintableDocument>
    );
}
