import { useState, useEffect } from 'react';
import Button from '../components/ui/Button';

// Design Token Configuration (Same as DevLayoutControls)
const LAYOUT_TOKENS = [
    { category: 'Global & Effects', tokens: [
        { label: 'Header Margin', key: '--vanta-header-margin', min: 0, max: 40, unit: 'px' },
        { label: 'Glass Blur', key: '--vanta-glass-blur', min: 0, max: 40, unit: 'px' },
        { label: 'Icon Scale', key: '--vanta-icon-scale', min: 0.8, max: 1.5, step: 0.05, unit: '' },
    ]},
    { category: 'Header Layout', tokens: [
        { label: 'Header Height', key: '--vanta-header-height', min: 50, max: 120, unit: 'px' },
        { label: 'Header Radius', key: '--vanta-header-radius', min: 0, max: 60, unit: 'px' },
        { label: 'Search Max Width', key: '--vanta-header-search-max-width', min: 300, max: 1000, unit: 'px' },
        { label: 'Search Height', key: '--vanta-search-height', min: 30, max: 64, unit: 'px' },
        { label: 'Search Radius', key: '--vanta-search-radius', min: 0, max: 32, unit: 'px' },
        { label: 'Icon Size', key: '--vanta-header-icon-size', min: 30, max: 64, unit: 'px' },
    ]},
    { category: 'Sidebar Layout', tokens: [
        { label: 'Sidebar Width', key: '--vanta-sidebar-width', min: 200, max: 400, unit: 'px' },
        { label: 'Collapsed Width', key: '--vanta-sidebar-collapsed', min: 60, max: 120, unit: 'px' },
        { label: 'Brand Height', key: '--vanta-sidebar-brand-height', min: 60, max: 160, unit: 'px' },
        { label: 'Horizontal Padding', key: '--vanta-sidebar-px', min: 0, max: 48, unit: 'px' },
        { label: 'Sidebar Radius', key: '--vanta-sidebar-radius', min: 0, max: 60, unit: 'px' },
        { label: 'Item Height', key: '--vanta-sidebar-item-height', min: 40, max: 72, unit: 'px' },
        { label: 'Item Radius', key: '--vanta-sidebar-item-radius', min: 0, max: 32, unit: 'px' },
        { label: 'Item Gap', key: '--vanta-sidebar-item-gap', min: 0, max: 32, unit: 'px' },
        { label: 'Vertical Alignment', key: '--vanta-sidebar-nav-justify', min: 0, max: 2, unit: '' },
        { label: 'Icon Track Width', key: '--vanta-sidebar-icon-width', min: 30, max: 64, unit: 'px' },
    ]}
];

const ALIGN_MAP: Record<string, string> = { '0': 'flex-start', '1': 'center', '2': 'flex-end' };
const ALIGN_REV_MAP: Record<string, string> = { 'flex-start': '0', 'center': '1', 'flex-end': '2' };
const ALIGN_LABEL_MAP: Record<string, string> = { '0': 'Top', '1': 'Middle', '2': 'Bottom' };

export default function LayoutConfigPage() {
    const [values, setValues] = useState<Record<string, string>>({});

    useEffect(() => {
        const rootStyles = getComputedStyle(document.documentElement);
        const initialValues: Record<string, string> = {};
        LAYOUT_TOKENS.forEach(cat => {
            cat.tokens.forEach(token => {
                let val = rootStyles.getPropertyValue(token.key).trim();
                if (token.key === '--vanta-sidebar-nav-justify') {
                    val = ALIGN_REV_MAP[val] || '0';
                }
                if (val) initialValues[token.key] = val;
            });
        });
        setValues(initialValues);
    }, []);

    const handleChange = (key: string, val: string, unit: string) => {
        let fullVal = val + unit;
        if (key === '--vanta-sidebar-nav-justify') {
            fullVal = ALIGN_MAP[val];
        }
        setValues(prev => ({ ...prev, [key]: val + unit }));
        document.documentElement.style.setProperty(key, fullVal);
    };

    const exportCSS = () => {
        let css = ':root {\n';
        Object.entries(values).forEach(([key, val]) => {
            css += `    ${key}: ${val};\n`;
        });
        css += '}';
        return css;
    };

    return (
        <div className="flex flex-col h-full animate-fade-in overflow-hidden">
            <div className="flex items-center justify-between mb-8">
                <div>
                    <h1 className="text-3xl font-black text-slate-900 tracking-tight">Design & Layout Config</h1>
                    <p className="text-slate-500 font-medium mt-1">Fine-tune the Vanta premium design system real-time.</p>
                </div>
                <Button
                    onClick={() => {
                        navigator.clipboard.writeText(exportCSS());
                        alert('Design configuration copied to clipboard!');
                    }}
                    variant="secondary"
                    size="lg"
                    className="flex items-center gap-2 bg-slate-900 text-white hover:bg-black border-transparent rounded-2xl shadow-premium"
                >
                    <span className="material-icons-outlined">content_copy</span>
                    Copy CSS Bundle
                </Button>
            </div>

            <div className="flex-1 overflow-y-auto pr-4 custom-scrollbar">
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8 pb-12">
                    {LAYOUT_TOKENS.map(cat => (
                        <div key={cat.category} className="space-y-6">
                            <div className="flex items-center gap-3 mb-6">
                                <div className="w-10 h-10 rounded-xl bg-[var(--color-primary)] flex items-center justify-center text-[var(--color-primary)]">
                                    <span className="material-icons-outlined">category</span>
                                </div>
                                <h3 className="text-lg font-bold text-slate-800">{cat.category}</h3>
                            </div>
                            
                            <div className="space-y-6">
                                {cat.tokens.map(token => {
                                    const currentVal = parseFloat(values[token.key] || '0');
                                    return (
                                        <div key={token.key} className="bg-white p-6 rounded-3xl border border-slate-100 shadow-sm space-y-4 hover:shadow-md transition-all">
                                            <div className="flex items-center justify-between">
                                                <span className="text-sm font-bold text-slate-600 tracking-tight uppercase">{token.label}</span>
                                                <span className="font-mono text-[var(--color-primary)] font-black bg-[var(--color-primary)]/5 px-3 py-1 rounded-lg">
                                                    {token.key === '--vanta-sidebar-nav-justify' ? ALIGN_LABEL_MAP[values[token.key]] : values[token.key]}
                                                </span>
                                            </div>
                                            <input
                                                type="range"
                                                min={token.min}
                                                max={token.max}
                                                step={token.step || 1}
                                                value={currentVal}
                                                onChange={(e) => handleChange(token.key, e.target.value, token.unit)}
                                                className="w-full h-2 bg-slate-100 rounded-lg appearance-none cursor-pointer accent-[var(--color-primary)]"
                                            />
                                            <div className="flex justify-between text-[10px] text-slate-400 font-bold uppercase tracking-widest">
                                                <span>{token.min}{token.unit}</span>
                                                <span>{token.max}{token.unit}</span>
                                            </div>
                                        </div>
                                    );
                                })}
                            </div>
                        </div>
                    ))}
                </div>

                <div className="bg-slate-900 rounded-[32px] p-8 mt-4 relative overflow-hidden group">
                    <div className="absolute top-0 right-0 w-64 h-64 bg-[var(--color-primary)] blur-[100px] rounded-full -mr-32 -mt-32 transition-all group-hover:bg-[var(--color-primary)]" />
                    <div className="relative z-10">
                        <div className="flex items-center justify-between mb-6">
                            <h3 className="text-white font-bold flex items-center gap-2">
                                <span className="material-icons-outlined text-[var(--color-primary)]">code</span>
                                Current Configuration Output
                            </h3>
                            <span className="text-[10px] bg-white text-white px-3 py-1 rounded-full font-bold tracking-widest uppercase">
                                Root CSS Block
                            </span>
                        </div>
                        <pre className="text-xs text-slate-400 font-mono leading-relaxed bg-black p-6 rounded-2xl h-64 overflow-y-auto custom-scrollbar border border-white shadow-inner">
                            {exportCSS()}
                        </pre>
                    </div>
                </div>
            </div>
        </div>
    );
}

