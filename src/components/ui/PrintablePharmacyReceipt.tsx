import { resolveHospitalConfig, useDataStore } from '../../context/dataStore';
import { resolveServiceLabels } from '../../utils/serviceLabels';

export interface ReceiptItem {
    id: string;
    name: string;
    qty: number;
    price: number;
    amount: number;
    hsnSac?: string;
    expiryDate?: string;
    gstRate?: number;
    cgstRate?: number;
    sgstRate?: number;
    taxableAmount?: number;
    taxAmount?: number;
    cgstAmount?: number;
    sgstAmount?: number;
}

export interface ReceiptData {
    receiptNo: string;
    date: string;
    patientName: string;
    patientId?: string;
    mobileNumber?: string;
    pharmacistName: string;
    items: ReceiptItem[];
    subtotal: number;
    discount: number;
    tax: number;
    gstRate?: number;
    cgstRate?: number;
    sgstRate?: number;
    total: number;
}

interface Props {
    data: ReceiptData | null;
}

export default function PrintablePharmacyReceipt({ data }: Props) {
    const { state } = useDataStore();
    const cfg = resolveHospitalConfig(state.hospitalConfig, state.currentUser);
    const serviceLabels = resolveServiceLabels(cfg);
    if (!data) return null;

    const facilityName = cfg.name || 'Healthcare Facility';
    const facilitySubtitle = cfg.subtitle || serviceLabels.pharmacy;
    const facilityAddress = cfg.address || '';
    const facilityPhone = cfg.phone || '';
    const facilityEmail = cfg.email || '';
    const primary = cfg.primaryColor || '#111827';
    const headerContact = [facilityPhone, facilityEmail].filter(Boolean).join(' | ');
    const legacyGstRate = Math.min(100, Math.max(0, Number(data.gstRate ?? cfg.posGstRate ?? 5) || 0));
    const cgstRate = Math.min(100, Math.max(0, Number(data.cgstRate ?? cfg.posCgstRate ?? (legacyGstRate / 2)) || 0));
    const sgstRate = Math.min(100, Math.max(0, Number(data.sgstRate ?? cfg.posSgstRate ?? (legacyGstRate / 2)) || 0));
    const hasItemTaxData = data.items.some(item => item.cgstAmount !== undefined || item.sgstAmount !== undefined || item.gstRate !== undefined);
    const cgst = Number((hasItemTaxData ? data.items.reduce((sum, item) => sum + Number(item.cgstAmount || 0), 0) : ((data.subtotal * cgstRate) / 100)).toFixed(2));
    const sgst = Number((hasItemTaxData ? data.items.reduce((sum, item) => sum + Number(item.sgstAmount || 0), 0) : ((data.subtotal * sgstRate) / 100)).toFixed(2));

    return (
        <div className="hidden print:block w-full max-w-3xl mx-auto bg-white text-black p-8 text-sm font-sans" id="printable-receipt">
            <div className="text-center mb-8 pb-6" style={{ borderBottom: `2px solid ${primary}` }}>
                <div className="flex justify-center items-center gap-2 mb-2">
                    <div className="h-10 w-10 flex items-center justify-center border-2 rounded-lg" style={{ borderColor: primary }}>
                        <span className="material-icons-outlined text-black font-bold text-2xl">local_pharmacy</span>
                    </div>
                </div>
                <h1 className="text-2xl font-bold uppercase tracking-wider mb-1">{facilityName}</h1>
                {facilityAddress && <p className="text-gray-700 whitespace-pre-line">{facilityAddress}</p>}
                {headerContact && <p className="text-gray-700">{headerContact}</p>}
                <h2 className="text-xl font-bold mt-4 uppercase">{serviceLabels.pharmacy} Invoice / Cash Receipt</h2>
                {facilitySubtitle && <p className="text-[11px] text-gray-500 font-semibold uppercase tracking-wider mt-1">{facilitySubtitle}</p>}
            </div>

            <div className="flex justify-between mb-8">
                <div className="space-y-1">
                    <p><span className="font-bold inline-block w-24">Patient Name:</span> {data.patientName || 'Walk-in / Cash'}</p>
                    {data.patientId && <p><span className="font-bold inline-block w-24">Patient ID:</span> {data.patientId}</p>}
                    {data.mobileNumber && <p><span className="font-bold inline-block w-24">Mobile:</span> {data.mobileNumber}</p>}
                </div>
                <div className="space-y-1 text-right">
                    <p><span className="font-bold">Receipt No:</span> {data.receiptNo}</p>
                    <p><span className="font-bold">Date:</span> {data.date}</p>
                    <p><span className="font-bold">Served By:</span> {data.pharmacistName}</p>
                </div>
            </div>

            <table className="w-full mb-8 border-collapse table-fixed">
                <thead>
                    <tr className="border-y-2 border-black bg-gray-50">
                        <th className="py-2 px-2 text-center w-[5%] font-bold">S.No.</th>
                        <th className="py-2 px-2 text-left font-bold border-l border-gray-300 w-[31%]">Item Description</th>
                        <th className="py-2 px-2 text-center w-[9%] font-bold border-l border-gray-300">HSN</th>
                        <th className="py-2 px-2 text-right w-[8%] font-bold border-l border-gray-300">Qty</th>
                        <th className="py-2 px-2 text-right w-[11%] font-bold border-l border-gray-300">Rate</th>
                        <th className="py-2 px-2 text-center w-[11%] font-bold border-l border-gray-300">Expiry</th>
                        <th className="py-2 px-2 text-right w-[10%] font-bold border-l border-gray-300">CGST</th>
                        <th className="py-2 px-2 text-right w-[10%] font-bold border-l border-gray-300">SGST</th>
                        <th className="py-2 px-2 text-right w-[10%] font-bold border-l border-gray-300">Amount</th>
                    </tr>
                </thead>
                <tbody className="border-b-2 border-black">
                    {data.items.map((item, index) => (
                        <tr key={item.id} className="border-b border-gray-200">
                            <td className="py-2 px-2 text-center truncate max-w-0">{index + 1}</td>
                            <td className="py-2 px-2 border-l border-gray-300 truncate max-w-0">{item.name}</td>
                            <td className="py-2 px-2 text-center border-l border-gray-300 truncate max-w-0">{item.hsnSac || '-'}</td>
                            <td className="py-2 px-2 text-right border-l border-gray-300 truncate max-w-0">{item.qty}</td>
                            <td className="py-2 px-2 text-right border-l border-gray-300 truncate max-w-0">{item.price.toFixed(2)}</td>
                            <td className="py-2 px-2 text-center border-l border-gray-300 truncate max-w-0">{item.expiryDate || '-'}</td>
                            <td className="py-2 px-2 text-right border-l border-gray-300 truncate max-w-0">{Number(item.cgstRate ?? cgstRate).toFixed(2)}%</td>
                            <td className="py-2 px-2 text-right border-l border-gray-300 truncate max-w-0">{Number(item.sgstRate ?? sgstRate).toFixed(2)}%</td>
                            <td className="py-2 px-2 text-right font-medium border-l border-gray-300 truncate max-w-0">{item.amount.toFixed(2)}</td>
                        </tr>
                    ))}
                </tbody>
            </table>

            <div className="flex justify-end mb-12">
                <div className="w-64 space-y-2">
                    <div className="flex justify-between text-gray-700">
                        <span>Subtotal:</span>
                        <span>INR {data.subtotal.toFixed(2)}</span>
                    </div>
                    {data.discount > 0 && (
                        <div className="flex justify-between text-gray-700">
                            <span>Discount:</span>
                            <span>- INR {data.discount.toFixed(2)}</span>
                        </div>
                    )}
                    <div className="flex justify-between text-gray-700">
                        <span>CGST ({cgstRate.toFixed(2)}%):</span>
                        <span>INR {cgst.toFixed(2)}</span>
                    </div>
                    <div className="flex justify-between text-gray-700">
                        <span>SGST ({sgstRate.toFixed(2)}%):</span>
                        <span>INR {sgst.toFixed(2)}</span>
                    </div>
                    <div className="border-t-2 border-black pt-2 flex justify-between font-bold text-lg mt-2">
                        <span>Grand Total:</span>
                        <span>INR {data.total.toFixed(2)}</span>
                    </div>
                </div>
            </div>

            <div className="text-center text-sm text-gray-500 border-t border-gray-300 pt-6">
                <p className="font-bold text-black mb-1">Thank you for trusting {facilityName}!</p>
                <p>Goods once sold cannot be taken back or exchanged.</p>
                <p>Prescription drugs are dispensed under the supervision of a registered pharmacist.</p>
            </div>
        </div>
    );
}
