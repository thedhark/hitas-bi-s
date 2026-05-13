import type { CSSProperties, ReactNode } from 'react';
import type { HospitalConfig } from '../../context/dataStore';

type PrintableDocumentKind = 'invoice' | 'lab' | 'discharge' | 'ot';

interface PrintableDocumentProps {
    cfg: HospitalConfig;
    title: string;
    label?: string;
    meta?: Array<[string, ReactNode]>;
    children: ReactNode;
    className?: string;
    kind?: PrintableDocumentKind;
    hideTitleBlock?: boolean;
}

const buildHeaderLines = (cfg: HospitalConfig) => {
    const addressLine = String(cfg.address || '').trim();
    const uniqueContactParts = Array.from(new Set([cfg.phone, cfg.email].filter(Boolean).map((part) => String(part).trim()).filter(Boolean)));
    const contactParts = [...uniqueContactParts];
    if (cfg.gstin) {
        contactParts.push(`GSTIN: ${cfg.gstin}`);
    }

    return {
        addressLine,
        contactLine: contactParts.join(' | '),
    };
};

export default function PrintableDocument({
    cfg,
    title,
    label,
    meta = [],
    children,
    className = '',
    kind = 'invoice',
    hideTitleBlock = false,
}: PrintableDocumentProps) {
    const primary = cfg.primaryColor || '#166534';
    const accent = cfg.accentColor || '#0f172a';
    const logo = String(cfg.logo || '').trim();
    const { addressLine, contactLine } = buildHeaderLines(cfg);
    void kind;
    return (
        <article
            data-orientation="portrait"
            className={`print-page printable-document border border-slate-200 bg-white p-[12mm] font-sans text-slate-900 shadow-lg ${className}`}
            style={{ '--print-brand-primary': primary, '--print-brand-accent': accent } as CSSProperties}
        >
            <header className="print-doc-header">
                <div className="print-doc-brand">
                    <div className="min-w-0 print-doc-brand-copy">
                        <div className="print-doc-name-row">
                            <h1 className="print-doc-name">{cfg.name || 'Healthcare Facility'}</h1>
                            <div className="print-doc-logo" style={{ borderColor: primary }}>
                                {logo ? (
                                    <img src={logo} alt={`${cfg.name || 'Hospital'} logo`} />
                                ) : (
                                    <span className="material-icons-outlined">local_hospital</span>
                                )}
                            </div>
                        </div>
                        {addressLine && <p className="print-doc-subtitle">{addressLine}</p>}
                        {contactLine && (
                            <div className="print-doc-contact">
                                <p>{contactLine}</p>
                            </div>
                        )}
                    </div>
                </div>
                {!hideTitleBlock && (
                    <div className="print-doc-title" style={{ borderColor: primary }}>
                        <p className="print-doc-label" style={{ color: primary }}>{label || title}</p>
                        <h2>{title}</h2>
                        {meta.map(([key, value]) => (
                            <p key={key}>
                                <span>{key}</span>
                                <strong>{value}</strong>
                            </p>
                        ))}
                    </div>
                )}
            </header>
            {children}
        </article>
    );
}
