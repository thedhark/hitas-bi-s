import type { ReactNode } from 'react';
import OpenSourceBannerVisual from '../common/OpenSourceBannerVisual';
import { useDataStore } from '../../context/dataStore';

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

const normalizeHex = (hex: string, fallback: string) => {
    const value = (hex || '').trim();
    if (/^#[\da-fA-F]{6}$/.test(value)) return value;
    if (/^#[\da-fA-F]{3}$/.test(value)) {
        return `#${value[1]}${value[1]}${value[2]}${value[2]}${value[3]}${value[3]}`;
    }
    return fallback;
};

const hexToRgb = (hex: string) => {
    const normalized = normalizeHex(hex, '#10B981').slice(1);
    const int = Number.parseInt(normalized, 16);
    return {
        r: (int >> 16) & 255,
        g: (int >> 8) & 255,
        b: int & 255
    };
};

const withAlpha = (hex: string, alpha: number) => {
    const { r, g, b } = hexToRgb(hex);
    return `rgba(${r}, ${g}, ${b}, ${clamp(alpha, 0, 1)})`;
};

interface BillingBrandWrapperProps {
    children: ReactNode;
    joinWithContent?: boolean;
    radiusClassName?: string;
    visualClassName?: string;
    visual?: ReactNode;
    showGlow?: boolean;
    containerClassName?: string;
}

export default function BillingBrandWrapper({
    children,
    joinWithContent = false,
    radiusClassName,
    visualClassName,
    visual,
    showGlow = true,
    containerClassName
}: BillingBrandWrapperProps) {
    const { state } = useDataStore();
    const config = state.hospitalConfig;
    const primaryColor = normalizeHex(config?.primaryColor || '#10B981', '#10B981');
    const accentColor = normalizeHex(config?.accentColor || '#3B82F6', '#3B82F6');
    const gradientStart = normalizeHex(
        config?.gradientSyncWithBrand ? primaryColor : (config?.gradientStartColor || primaryColor),
        primaryColor
    );
    const gradientEnd = normalizeHex(
        config?.gradientUseSecondColor === false
            ? gradientStart
            : (config?.gradientSyncWithBrand ? accentColor : (config?.gradientEndColor || accentColor)),
        accentColor
    );
    const radiusClass = radiusClassName || 'rounded-xl';
    const sectionRadiusClass = joinWithContent ? `rounded-t-xl rounded-b-none border-b-0` : radiusClass;
    const resolvedVisual = visual ?? <OpenSourceBannerVisual variant="billing" />;

    return (
        <>
            <section
                className={`relative overflow-hidden bg-gradient-to-r from-white via-slate-50 to-emerald-50/60 border border-slate-200/60 shadow-[0_18px_48px_-35px_rgba(15,23,42,0.65)] ${sectionRadiusClass} ${containerClassName || ''}`}
                style={{
                    backgroundImage: `linear-gradient(90deg, ${withAlpha('#ffffff', 1)} 0%, ${withAlpha(gradientStart, 0.08)} 52%, ${withAlpha(gradientEnd, 0.14)} 100%)`,
                    borderColor: withAlpha(primaryColor, 0.14),
                    boxShadow: config?.disableShadows ? 'none' : '0 18px 48px -35px rgba(15, 23, 42, 0.65)'
                }}
            >
                {showGlow && (
                    <div
                        className="absolute top-0 right-0 -mr-20 -mt-20 w-80 h-80 rounded-full blur-3xl pointer-events-none"
                        style={{ backgroundColor: withAlpha(gradientEnd, 0.14) }}
                    ></div>
                )}
                <div className={`relative z-10 h-[60px] md:h-[80px] flex items-center justify-center py-2 md:py-3 px-4 ${visualClassName || ''}`}>
                    {resolvedVisual}
                </div>
            </section>
            {children}
        </>
    );
}
