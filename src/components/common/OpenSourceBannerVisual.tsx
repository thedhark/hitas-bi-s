import {
    BadgeIndianRupee,
    BriefcaseMedical,
    Building2,
    CalendarDays,
    CreditCard,
    Files,
    Pill,
    Receipt,
    ShieldPlus,
    Users,
} from 'lucide-react';

type Variant = 'appointments' | 'pharmacy' | 'billing' | 'hr' | 'institutions';

interface OpenSourceBannerVisualProps {
    variant: Variant;
    className?: string;
}

const variants: Record<
    Variant,
    {
        shell: string;
        bubbleA: string;
        bubbleB: string;
        primaryImage: {
            src: string;
            alt: string;
            className: string;
        };
        secondaryImage?: {
            src: string;
            alt: string;
            className: string;
        };
        chips: Array<{
            icon: typeof Receipt;
            className: string;
            chipClassName: string;
        }>;
    }
> = {
    appointments: {
        shell: 'from-sky-50 via-blue-50 to-emerald-50',
        bubbleA: 'bg-sky-200/55',
        bubbleB: 'bg-emerald-200/45',
        primaryImage: {
            src: '/illustrations/in-the-office.svg',
            alt: 'Open-source office illustration',
            className: 'bottom-0 right-[8%] h-[84%] md:h-[90%] w-auto max-w-[58%] object-contain',
        },
        secondaryImage: {
            src: '/illustrations/doctor.svg',
            alt: 'Open-source doctor illustration',
            className: 'bottom-[2%] left-[6%] h-[62%] md:h-[68%] w-auto max-w-[34%] object-contain drop-shadow-[0_18px_38px_rgba(15,23,42,0.14)]',
        },
        chips: [
            { icon: CalendarDays, className: 'left-[33%] top-[10%] rotate-[-8deg]', chipClassName: 'border-sky-200 bg-white/92 text-sky-700' },
            { icon: ShieldPlus, className: 'left-[42%] bottom-[10%] rotate-[6deg]', chipClassName: 'border-emerald-200 bg-white/92 text-emerald-700' },
            { icon: Users, className: 'right-[16%] top-[10%] rotate-[8deg]', chipClassName: 'border-blue-200 bg-white/92 text-blue-700' },
        ],
    },
    pharmacy: {
        shell: 'from-cyan-50 via-emerald-50 to-indigo-50',
        bubbleA: 'bg-emerald-200/50',
        bubbleB: 'bg-indigo-200/38',
        primaryImage: {
            src: '/illustrations/medicine.svg',
            alt: 'Open-source medicine illustration',
            className: 'bottom-0 right-[6%] h-[88%] md:h-[94%] w-auto max-w-[56%] object-contain',
        },
        secondaryImage: {
            src: '/illustrations/doctor.svg',
            alt: 'Open-source doctor illustration',
            className: 'bottom-[4%] left-[7%] h-[56%] md:h-[60%] w-auto max-w-[30%] object-contain drop-shadow-[0_18px_38px_rgba(15,23,42,0.12)]',
        },
        chips: [
            { icon: Pill, className: 'left-[35%] top-[10%] rotate-[-8deg]', chipClassName: 'border-emerald-200 bg-white/92 text-emerald-700' },
            { icon: BriefcaseMedical, className: 'right-[18%] top-[12%] rotate-[8deg]', chipClassName: 'border-cyan-200 bg-white/92 text-cyan-700' },
            { icon: Receipt, className: 'left-[42%] bottom-[8%] rotate-[6deg]', chipClassName: 'border-indigo-200 bg-white/92 text-indigo-700' },
        ],
    },
    billing: {
        shell: 'from-emerald-50 via-teal-50 to-sky-50',
        bubbleA: 'bg-emerald-200/50',
        bubbleB: 'bg-sky-200/40',
        primaryImage: {
            src: '/illustrations/payments.svg',
            alt: 'Open-source payments illustration',
            className: 'bottom-0 right-[10%] h-[96%] w-auto max-w-[50%] object-contain',
        },
        chips: [
            { icon: Receipt, className: 'left-[14%] top-[18%] rotate-[-6deg]', chipClassName: 'border-emerald-200 bg-white/92 text-emerald-700' },
            { icon: CreditCard, className: 'left-[28%] bottom-[16%] rotate-[8deg]', chipClassName: 'border-teal-200 bg-white/92 text-teal-700' },
            { icon: BadgeIndianRupee, className: 'right-[18%] top-[16%] rotate-[8deg]', chipClassName: 'border-sky-200 bg-white/92 text-sky-700' },
        ],
    },
    hr: {
        shell: 'from-sky-50 via-blue-50 to-violet-50',
        bubbleA: 'bg-sky-200/55',
        bubbleB: 'bg-violet-200/40',
        primaryImage: {
            src: '/illustrations/selecting-team.svg',
            alt: 'Open-source team selection illustration',
            className: 'bottom-0 right-[5%] h-[86%] md:h-[92%] w-auto max-w-[54%] object-contain',
        },
        secondaryImage: {
            src: '/illustrations/team-collaboration.svg',
            alt: 'Open-source team collaboration illustration',
            className: 'bottom-[3%] left-[4%] h-[62%] md:h-[68%] w-auto max-w-[38%] object-contain drop-shadow-[0_18px_38px_rgba(15,23,42,0.12)]',
        },
        chips: [
            { icon: Users, className: 'left-[40%] top-[10%] rotate-[-7deg]', chipClassName: 'border-sky-200 bg-white/92 text-sky-700' },
            { icon: Files, className: 'right-[14%] top-[12%] rotate-[8deg]', chipClassName: 'border-blue-200 bg-white/92 text-blue-700' },
        ],
    },
    institutions: {
        shell: 'from-violet-50 via-indigo-50 to-sky-50',
        bubbleA: 'bg-violet-200/48',
        bubbleB: 'bg-sky-200/38',
        primaryImage: {
            src: '/illustrations/building-blocks.svg',
            alt: 'Open-source building illustration',
            className: 'bottom-[4%] right-[7%] h-[82%] md:h-[88%] w-auto max-w-[50%] object-contain',
        },
        secondaryImage: {
            src: '/illustrations/team-collaboration.svg',
            alt: 'Open-source collaboration illustration',
            className: 'bottom-[2%] left-[4%] h-[60%] md:h-[66%] w-auto max-w-[36%] object-contain drop-shadow-[0_18px_38px_rgba(15,23,42,0.12)]',
        },
        chips: [
            { icon: Building2, className: 'left-[38%] top-[10%] rotate-[-7deg]', chipClassName: 'border-violet-200 bg-white/92 text-violet-700' },
            { icon: Users, className: 'right-[14%] top-[13%] rotate-[7deg]', chipClassName: 'border-indigo-200 bg-white/92 text-indigo-700' },
            { icon: Files, className: 'left-[46%] bottom-[8%] rotate-[6deg]', chipClassName: 'border-sky-200 bg-white/92 text-sky-700' },
        ],
    },
};

export default function OpenSourceBannerVisual({
    variant,
    className = '',
}: OpenSourceBannerVisualProps) {
    const config = variants[variant];

    return (
        <div className={`relative h-full w-full overflow-hidden rounded-[inherit] bg-gradient-to-br ${config.shell} ${className}`}>
            <div className={`absolute left-[8%] top-[10%] h-24 w-24 rounded-full blur-2xl ${config.bubbleA}`} />
            <div className={`absolute bottom-[4%] right-[10%] h-28 w-28 rounded-full blur-3xl ${config.bubbleB}`} />

            {config.secondaryImage ? (
                <img
                    src={config.secondaryImage.src}
                    alt={config.secondaryImage.alt}
                    className={`pointer-events-none absolute ${config.secondaryImage.className}`}
                    loading="lazy"
                />
            ) : null}

            <img
                src={config.primaryImage.src}
                alt={config.primaryImage.alt}
                className={`pointer-events-none absolute ${config.primaryImage.className}`}
                loading="lazy"
            />

            {config.chips.map(({ icon: Icon, className: itemClassName, chipClassName }, index) => (
                <div
                    key={`${variant}-${index}`}
                    className={`absolute flex h-9 w-9 items-center justify-center rounded-2xl border shadow-[0_14px_34px_-24px_rgba(15,23,42,0.75)] ${chipClassName} ${itemClassName}`}
                >
                    <Icon className="h-4 w-4 md:h-[18px] md:w-[18px]" strokeWidth={2.1} />
                </div>
            ))}
        </div>
    );
}
