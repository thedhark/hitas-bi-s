import { useMemo, useState, useRef, useEffect, useId, type KeyboardEvent } from 'react';
import { createPortal } from 'react-dom';
import { formControlStyles } from './formControlStyles';

interface Option {
    value: string;
    label: string;
    icon?: string;
    disabled?: boolean;
}

interface FormCustomSelectProps {
    options: Option[];
    value: string;
    onChange: (value: string) => void;
    placeholder?: string;
    error?: boolean;
    icon?: string;
    className?: string;
    disabled?: boolean;
    searchable?: boolean;
}

const FormCustomSelect = ({
    options,
    value,
    onChange,
    placeholder = 'Select option...',
    error,
    icon,
    className = '',
    disabled = false,
    searchable = true
}: FormCustomSelectProps) => {
    const [isOpen, setIsOpen] = useState(false);
    const [query, setQuery] = useState('');
    const [dropdownStyle, setDropdownStyle] = useState<{ top: number; left: number; width: number; openUp: boolean } | null>(null);
    const [activeIndex, setActiveIndex] = useState(-1);
    const containerRef = useRef<HTMLDivElement>(null);
    const dropdownRef = useRef<HTMLDivElement>(null);
    const searchInputRef = useRef<HTMLInputElement>(null);
    const listboxId = useId();

    const selectedOption = options.find(opt => opt.value === value);
    const queryLower = query.trim().toLowerCase();
    const filteredOptions = useMemo(
        () => (queryLower ? options.filter(opt => opt.label.toLowerCase().includes(queryLower)) : options),
        [options, queryLower]
    );

    const calculateDropdownPosition = () => {
        if (!containerRef.current) return null;
        const rect = containerRef.current.getBoundingClientRect();
        const spaceBelow = window.innerHeight - rect.bottom;
        const spaceAbove = rect.top;
        const openUp = spaceBelow < 280 && spaceAbove > spaceBelow;
        return {
            top: openUp ? rect.top : rect.bottom,
            left: rect.left,
            width: rect.width,
            openUp
        };
    };

    useEffect(() => {
        const handleClickOutside = (event: MouseEvent) => {
            const target = event.target as Node;
            const clickedContainer = !!containerRef.current?.contains(target);
            const clickedDropdown = !!dropdownRef.current?.contains(target);
            if (!clickedContainer && !clickedDropdown) {
                setIsOpen(false);
            }
        };
        document.addEventListener('mousedown', handleClickOutside);
        return () => document.removeEventListener('mousedown', handleClickOutside);
    }, []);

    useEffect(() => {
        if (!isOpen) return;

        const updateDropdownPosition = () => {
            const next = calculateDropdownPosition();
            if (next) setDropdownStyle(next);
        };

        updateDropdownPosition();
        window.addEventListener('resize', updateDropdownPosition);
        window.addEventListener('scroll', updateDropdownPosition, true);

        setActiveIndex(filteredOptions.findIndex(opt => opt.value === value));
        if (searchable && options.length > 8) {
            setTimeout(() => searchInputRef.current?.focus(), 0);
        }

        return () => {
            window.removeEventListener('resize', updateDropdownPosition);
            window.removeEventListener('scroll', updateDropdownPosition, true);
        };
    }, [filteredOptions, isOpen, options.length, searchable, value]);

    const handleSelect = (val: string) => {
        onChange(val);
        setIsOpen(false);
        setQuery('');
        setActiveIndex(-1);
    };

    const openDropdown = () => {
        const next = calculateDropdownPosition();
        if (!next) return;
        setDropdownStyle(next);
        setQuery('');
        setIsOpen(true);
    };

    const toggleOpen = () => {
        if (disabled) return;
        if (!isOpen) {
            openDropdown();
            return;
        }
        setIsOpen(false);
        setQuery('');
        setActiveIndex(-1);
    };

    const handleKeyDown = (e: KeyboardEvent<HTMLButtonElement>) => {
        if (disabled) return;

        if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            if (!isOpen) {
                openDropdown();
                return;
            }
            if (activeIndex >= 0 && filteredOptions[activeIndex] && !filteredOptions[activeIndex].disabled) {
                handleSelect(filteredOptions[activeIndex].value);
            }
            return;
        }

        if (e.key === 'ArrowDown') {
            e.preventDefault();
            if (!isOpen) {
                openDropdown();
                return;
            }
            setActiveIndex(prev => (prev < filteredOptions.length - 1 ? prev + 1 : prev));
            return;
        }

        if (e.key === 'ArrowUp') {
            e.preventDefault();
            if (!isOpen) {
                openDropdown();
                return;
            }
            setActiveIndex(prev => (prev > 0 ? prev - 1 : 0));
            return;
        }

        if (e.key === 'Escape') {
            setIsOpen(false);
            setActiveIndex(-1);
        }
    };

    const base = `${formControlStyles.fieldBase} cursor-pointer flex items-center justify-between shrink-0`;
    const focus = isOpen ? 'ring-2 ring-primary/20 border-primary' : '';
    const errorStyle = error
        ? 'border-red-400 bg-red-50 ring-red-200 text-red-900'
        : formControlStyles.fieldHover;
    const padding = icon ? 'pl-9 pr-3' : 'px-4 pr-3';

    const dropdown = (
        <div
            ref={dropdownRef}
            className={`fixed z-[1200] max-h-60 overflow-y-auto ${formControlStyles.dropdownPanel}`}
            style={{
                top: dropdownStyle ? (dropdownStyle.openUp ? dropdownStyle.top - 4 : dropdownStyle.top + 4) : 0,
                left: dropdownStyle?.left ?? 0,
                width: dropdownStyle?.width ?? 0,
                transform: dropdownStyle?.openUp ? 'translateY(-100%)' : 'none'
            }}
        >
            <div className="p-1">
                {searchable && options.length > 8 && (
                    <div className="p-2 sticky top-0 bg-white z-10 border-b border-slate-100">
                        <input
                            ref={searchInputRef}
                            value={query}
                            onChange={(e) => setQuery(e.target.value)}
                            onMouseDown={(e) => e.stopPropagation()}
                            placeholder="Search options..."
                            className="ui-control w-full h-9 rounded-lg border border-slate-200 px-3 text-sm outline-none focus:ring-2 focus:ring-primary/30 focus:border-primary"
                        />
                    </div>
                )}
                <div role="listbox" id={listboxId}>
                    {filteredOptions.map((opt, index) => (
                        <button
                            key={opt.value}
                            type="button"
                            role="option"
                            aria-selected={value === opt.value}
                            onClick={() => handleSelect(opt.value)}
                            onMouseEnter={() => setActiveIndex(index)}
                            disabled={opt.disabled}
                            className={`${formControlStyles.dropdownOption} group/opt ${
                                opt.disabled
                                    ? 'opacity-50 cursor-not-allowed text-slate-400'
                                    : ''
                            } ${
                                value === opt.value
                                    ? 'bg-primary/10 text-primary'
                                    : index === activeIndex
                                        ? 'bg-slate-100 text-slate-900'
                                        : 'text-slate-700 hover:bg-slate-100 hover:text-slate-900'
                            }`}
                        >
                            <div className="flex items-center gap-2">
                                {opt.icon && <span className="material-icons-outlined text-[16px] leading-none">{opt.icon}</span>}
                                <span>{opt.label}</span>
                            </div>
                            {value === opt.value && (
                                <span className="material-icons-outlined text-sm">check</span>
                            )}
                            {value !== opt.value && (
                                <span className="material-icons-outlined text-[16px] opacity-0 group-hover/opt:opacity-100 text-secondary transition-opacity">
                                    chevron_right
                                </span>
                            )}
                        </button>
                    ))}
                </div>
                {filteredOptions.length === 0 && (
                    <div className="px-3 py-2 text-xs text-slate-400 font-medium text-center">
                        No options found
                    </div>
                )}
            </div>
        </div>
    );

    return (
        <div className="relative group" ref={containerRef}>
            {icon && (
                <span className={`${formControlStyles.iconLeft} z-10 transition-colors group-focus-within:text-primary`}>
                    <span className="material-icons-outlined text-slate-400 text-[18px]">{icon}</span>
                </span>
            )}

            <button
                type="button"
                aria-haspopup="listbox"
                aria-expanded={isOpen}
                aria-controls={listboxId}
                aria-invalid={error || undefined}
                disabled={disabled}
                onClick={toggleOpen}
                onKeyDown={handleKeyDown}
                className={`${base} ${focus} ${errorStyle} ${padding} ${className} ${disabled ? ` pointer-events-none ${formControlStyles.fieldDisabled}` : ''}`}
            >
                <div className="flex items-center gap-2 min-w-0 flex-1">
                    {selectedOption?.icon && <span className="material-icons-outlined text-[16px] leading-none text-slate-400">{selectedOption.icon}</span>}
                    <span className={`truncate ${selectedOption ? 'text-slate-800 font-medium' : 'text-slate-400 font-medium'}`}>
                        {selectedOption ? selectedOption.label : placeholder}
                    </span>
                </div>
                <span className={`material-icons-outlined text-slate-400 text-[20px] leading-none transition-transform duration-200 ${isOpen ? 'rotate-180 text-primary' : ''}`}>
                    expand_more
                </span>
            </button>

            {isOpen && dropdownStyle && createPortal(dropdown, document.body)}
        </div>
    );
};

export default FormCustomSelect;
