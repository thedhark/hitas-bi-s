import { ReactNode, useEffect } from 'react';

interface PrintPreviewFrameProps {
    title: string;
    children: ReactNode;
    onClose: () => void;
    pageSize?: 'A4' | 'Letter';
    orientation?: 'portrait' | 'landscape';
}

const getPageSizeRule = (pageSize: 'A4' | 'Letter', orientation: 'portrait' | 'landscape') =>
    `${pageSize} ${orientation}`;

export default function PrintPreviewFrame({
    title,
    children,
    onClose,
    pageSize = 'A4',
    orientation = 'portrait'
}: PrintPreviewFrameProps) {
    useEffect(() => {
        document.body.classList.add('print-preview-active');
        return () => document.body.classList.remove('print-preview-active');
    }, []);

    return (
        <div className="fixed inset-0 z-[2000] bg-slate-100">
            <style>{`
                @media print {
                    @page {
                        size: ${getPageSizeRule(pageSize, orientation)};
                        margin: 10mm;
                    }
                }
            `}</style>

            <div className="flex h-full flex-col">
                <div className="print-hide flex items-center justify-between border-b border-slate-200 bg-white px-5 py-4 shadow-sm">
                    <div>
                        <h2 className="text-lg font-bold text-slate-900">{title}</h2>
                        <p className="text-xs text-slate-500">Preview and print layout are now synchronized.</p>
                    </div>
                    <div className="flex items-center gap-2">
                        <button
                            type="button"
                            onClick={() => window.print()}
                            className="inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-primary-dark"
                        >
                            <span className="material-icons-outlined text-lg">print</span>
                            Print
                        </button>
                        <button
                            type="button"
                            onClick={onClose}
                            className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 transition-colors hover:bg-slate-50"
                        >
                            <span className="material-icons-outlined text-lg">close</span>
                            Close
                        </button>
                    </div>
                </div>

                <div className="print-shell flex-1 overflow-auto px-4 py-6 md:px-8">
                    <div className="print-root mx-auto">
                        {children}
                    </div>
                </div>
            </div>
        </div>
    );
}
