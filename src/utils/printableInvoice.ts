import type { Invoice } from '../context/dataStore';

export interface PrintableInvoiceLineItem {
    description: string;
    qty?: number;
    rate?: number;
    amount: number;
    hsnSac?: string;
    expiryDate?: string;
    gstRate?: number;
    cgstRate?: number;
    sgstRate?: number;
    taxAmount?: number;
    cgstAmount?: number;
    sgstAmount?: number;
}

export interface PrintableInvoiceData {
    invoiceId: string;
    patientName: string;
    uhid: string;
    patientPhone?: string;
    patientSex?: string;
    patientAge?: string | number;
    date: string;
    doctorName?: string;
    department?: string;
    visitType?: string;
    billedBy?: string;
    settledBy?: string;
    paymentMode?: string;
    reference?: string;
    lineItems: PrintableInvoiceLineItem[];
    notes?: string;
    status?: 'draft' | 'pending' | 'settled' | string;
    subtotal?: number;
    discountAmount?: number;
    discountPercent?: number;
    taxableAmount?: number;
    tax?: number;
    cgst?: number;
    sgst?: number;
    grandTotal?: number;
    cgstRate?: number;
    sgstRate?: number;
    taxRate?: number;
    taxLabel?: string;
    recipientAddress?: string;
    recipientGstin?: string;
    placeOfSupply?: string;
    reverseCharge?: boolean;
}

const roundMoney = (value: number) => Number((value || 0).toFixed(2));

export const formatInvoiceCurrency = (value: number) => `INR ${roundMoney(value).toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
})}`;

export const normalizePrintableInvoice = (input: PrintableInvoiceData): PrintableInvoiceData => {
    const lineItems = (input.lineItems || []).map(item => {
        const qty = typeof item.qty === 'number' && item.qty > 0 ? item.qty : 1;
        const amount = roundMoney(item.amount);
        const fallbackRate = qty > 0 ? amount / qty : amount;

        return {
            ...item,
            qty,
            rate: typeof item.rate === 'number' ? roundMoney(item.rate) : roundMoney(fallbackRate),
            amount
        };
    });

    const computedSubtotal = roundMoney(lineItems.reduce((sum, item) => sum + item.amount, 0));
    const subtotal = typeof input.subtotal === 'number' ? roundMoney(input.subtotal) : computedSubtotal;
    const discountAmount = typeof input.discountAmount === 'number' ? roundMoney(input.discountAmount) : 0;
    const taxableAmount = typeof input.taxableAmount === 'number'
        ? roundMoney(input.taxableAmount)
        : roundMoney(Math.max(0, subtotal - discountAmount));
    const tax = typeof input.tax === 'number'
        ? roundMoney(input.tax)
        : typeof input.taxRate === 'number'
            ? roundMoney((taxableAmount * input.taxRate) / 100)
            : 0;
    const cgstRate = typeof input.cgstRate === 'number' ? input.cgstRate : (typeof input.taxRate === 'number' ? input.taxRate / 2 : 0);
    const sgstRate = typeof input.sgstRate === 'number' ? input.sgstRate : (typeof input.taxRate === 'number' ? input.taxRate / 2 : 0);
    const cgst = typeof input.cgst === 'number' ? roundMoney(input.cgst) : roundMoney((taxableAmount * cgstRate) / 100);
    const sgst = typeof input.sgst === 'number' ? roundMoney(input.sgst) : roundMoney((taxableAmount * sgstRate) / 100);
    const grandTotal = typeof input.grandTotal === 'number' ? roundMoney(input.grandTotal) : roundMoney(taxableAmount + tax);

    return {
        ...input,
        lineItems,
        subtotal,
        discountAmount,
        taxableAmount,
        tax,
        cgst,
        sgst,
        cgstRate,
        sgstRate,
        grandTotal
    };
};

export const createPrintableInvoiceFromRecord = (
    invoice: Partial<Invoice> & {
        id?: string;
        invoiceId?: string;
        patientName?: string;
        patient?: string;
        uhid?: string;
        patientPhone?: string;
        patientSex?: string;
        patientAge?: string | number;
        doctorName?: string;
        department?: string;
        visitType?: string;
        billedBy?: string;
        settledBy?: string;
        paymentMethod?: string;
        paymentMode?: string;
        notes?: string;
        lineItems?: PrintableInvoiceLineItem[];
        discountAmount?: number;
        grandTotal?: number;
        taxRate?: number;
        cgst?: number;
        sgst?: number;
        cgstRate?: number;
        sgstRate?: number;
        discountPercent?: number;
        taxableAmount?: number;
        reference?: string;
        taxLabel?: string;
    },
    overrides: Partial<PrintableInvoiceData> = {}
): PrintableInvoiceData => {
    const itemLines = Array.isArray(invoice.items) && invoice.items.length > 0
        ? invoice.items.map(item => {
            const sourceItem = item as typeof item & { expiryDate?: string; expiry?: string };
            return {
                description: item.description,
                qty: item.qty,
                rate: item.rate,
                amount: Number(item.amount || 0),
                hsnSac: item.hsnSac,
                expiryDate: sourceItem.expiryDate || sourceItem.expiry,
                gstRate: item.gstRate,
                cgstRate: item.cgstRate,
                sgstRate: item.sgstRate,
                taxAmount: item.taxAmount,
                cgstAmount: item.cgstAmount,
                sgstAmount: item.sgstAmount
            };
        })
        : (invoice.lineItems || []);

    return normalizePrintableInvoice({
        invoiceId: overrides.invoiceId || invoice.id || invoice.invoiceId || 'INVOICE',
        patientName: overrides.patientName || invoice.patientName || invoice.patient || 'Unknown',
        uhid: overrides.uhid || invoice.patientUhid || invoice.uhid || 'N/A',
        patientPhone: overrides.patientPhone ?? invoice.patientPhone,
        patientSex: overrides.patientSex ?? invoice.patientSex,
        patientAge: overrides.patientAge ?? invoice.patientAge,
        date: overrides.date || invoice.date || new Date().toISOString().split('T')[0],
        doctorName: overrides.doctorName ?? invoice.doctorName,
        department: overrides.department ?? invoice.department,
        visitType: overrides.visitType ?? invoice.visitType,
        billedBy: overrides.billedBy || invoice.billedBy,
        settledBy: overrides.settledBy || invoice.settledBy,
        paymentMode: overrides.paymentMode || invoice.paymentMethod || invoice.paymentMode,
        reference: overrides.reference || invoice.reference,
        lineItems: overrides.lineItems || itemLines,
        notes: overrides.notes || invoice.notes,
        status: overrides.status || invoice.status,
        subtotal: overrides.subtotal ?? invoice.subtotal,
        discountAmount: overrides.discountAmount ?? invoice.discountAmount ?? invoice.discount,
        discountPercent: overrides.discountPercent ?? invoice.discountPercent,
        taxableAmount: overrides.taxableAmount ?? invoice.taxableAmount,
        tax: overrides.tax ?? invoice.tax,
        cgst: overrides.cgst ?? invoice.cgst,
        sgst: overrides.sgst ?? invoice.sgst,
        grandTotal: overrides.grandTotal ?? invoice.grandTotal ?? invoice.total,
        cgstRate: overrides.cgstRate ?? invoice.cgstRate,
        sgstRate: overrides.sgstRate ?? invoice.sgstRate,
        taxRate: overrides.taxRate ?? invoice.gstRate ?? invoice.taxRate,
        taxLabel: overrides.taxLabel ?? invoice.taxLabel,
        recipientAddress: overrides.recipientAddress ?? invoice.recipientAddress,
        recipientGstin: overrides.recipientGstin ?? invoice.recipientGstin,
        placeOfSupply: overrides.placeOfSupply ?? invoice.placeOfSupply,
        reverseCharge: overrides.reverseCharge ?? invoice.reverseCharge
    });
};
