interface PaginationProps {
    page: number;
    total: number;
    perPage: number;
    onChange: (page: number) => void;
    simple?: boolean;
    countAlign?: 'left' | 'right';
}

export default function Pagination({ page, total, perPage, onChange, simple, countAlign = 'left' }: PaginationProps) {
    const totalPages = Math.ceil(total / perPage);

    // Calculate range
    const from = total === 0 ? 0 : (page - 1) * perPage + 1;
    const to = Math.min(page * perPage, total);

    // Build visible page numbers (abbreviated if simple)
    const pages: (number | '...')[] = [];
    if (simple) {
        if (totalPages <= 3) {
            for (let i = 1; i <= totalPages; i++) pages.push(i);
        } else {
            pages.push(1);
            if (page > 2) pages.push('...');
            if (page !== 1 && page !== totalPages) pages.push(page);
            if (page < totalPages - 1) pages.push('...');
            pages.push(totalPages);
        }
    } else {
        if (totalPages <= 7) {
            for (let i = 1; i <= totalPages; i++) pages.push(i);
        } else {
            pages.push(1);
            if (page > 3) pages.push('...');
            for (let i = Math.max(2, page - 1); i <= Math.min(totalPages - 1, page + 1); i++) pages.push(i);
            if (page < totalPages - 2) pages.push('...');
            pages.push(totalPages);
        }
    }

    const countBlock = !simple ? (
        <p className="text-[13px] text-slate-500 font-medium tracking-tight">
            Showing <span className="font-bold text-slate-900">{from}-{to}</span> of <span className="font-bold text-slate-900">{total}</span>
        </p>
    ) : (
        <p className="text-[11px] text-text-muted font-black uppercase tracking-tighter">
            {page}/{totalPages}
        </p>
    );

    const controlsBlock = (
        <div className={`flex items-center ${simple ? 'gap-1' : 'gap-2'}`}>
            <button
                onClick={() => onChange(page - 1)}
                disabled={page === 1}
                className={`flex items-center justify-center rounded-xl border border-slate-200 text-slate-400 hover:bg-slate-50 hover:text-primary transition-all disabled:opacity-20 disabled:cursor-not-allowed ${simple ? 'w-8 h-8' : 'w-10 h-10'}`}
                aria-label="Previous page"
            >
                <span className={`material-icons-outlined ${simple ? 'text-lg' : 'text-xl'}`}>chevron_left</span>
            </button>
            
            <div className="flex items-center gap-1.5">
                {pages.map((p, i) =>
                    p === '...' ? (
                        <span key={`e${i}`} className="w-8 flex justify-center text-slate-400 text-xs font-bold tracking-widest italic">...</span>
                    ) : (
                        <button
                            key={p}
                            onClick={() => onChange(p)}
                            className={`flex items-center justify-center rounded-xl font-bold transition-all ${
                                simple ? 'w-8 h-8 text-[11px]' : 'w-10 h-10 text-[13px]'
                            } ${p === page
                                ? 'bg-primary text-white shadow-lg shadow-primary/20 scale-105 z-10'
                                : 'text-slate-500 hover:bg-slate-50 hover:text-slate-900 border border-transparent'
                                }`}
                        >
                            {p}
                        </button>
                    )
                )}
            </div>

            <button
                onClick={() => onChange(page + 1)}
                disabled={page >= totalPages}
                className={`flex items-center justify-center rounded-xl border border-slate-200 text-slate-400 hover:bg-slate-50 hover:text-primary transition-all disabled:opacity-20 disabled:cursor-not-allowed ${simple ? 'w-8 h-8' : 'w-10 h-10'}`}
                aria-label="Next page"
            >
                <span className={`material-icons-outlined ${simple ? 'text-lg' : 'text-xl'}`}>chevron_right</span>
            </button>
        </div>
    );

    return (
        <div className={`flex items-center justify-between w-full ${simple ? 'px-2 py-1' : 'px-6 py-4 border-t border-slate-100 bg-white/50'}`}>
            {countAlign === 'right' ? controlsBlock : countBlock}
            {countAlign === 'right' ? countBlock : controlsBlock}
        </div>
    );
}

