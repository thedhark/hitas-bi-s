import { useState, useRef, useEffect, useMemo, useId, type InputHTMLAttributes } from 'react';
import { formControlStyles } from './formControlStyles';

interface Option {
    value: string;
    label: string;
}

interface FormSearchSelectProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'onChange' | 'onSelect'> {
    options: Option[];
    onSelectValue: (value: string) => void;
    onChange?: (e: React.ChangeEvent<HTMLInputElement>) => void;
    error?: boolean;
    icon?: string;
    hideArrow?: boolean;
    allowCustom?: boolean;
    hideClear?: boolean;
    showAllOnOpen?: boolean;
}

const FormSearchSelect = ({
    options,
    onSelectValue,
    onChange,
    value,
    placeholder,
    error,
    icon,
    hideArrow = false,
    allowCustom = true,
    hideClear = false,
    showAllOnOpen = true,
    className = '',
    ...props
}: FormSearchSelectProps) => {
    const [isOpen, setIsOpen] = useState(false);
    const [inputValue, setInputValue] = useState('');
    const [activeIndex, setActiveIndex] = useState(-1);
    const containerRef = useRef<HTMLDivElement>(null);
    const listboxId = useId();

    useEffect(() => {
        const selected = options.find(o => o.value === value);
        if (selected) {
            setInputValue(selected.label);
        } else if (value === '' || value === undefined) {
            setInputValue('');
        } else {
            setInputValue(String(value));
        }
    }, [value, options]);

    const filteredOptions = useMemo(() => {
        const query = inputValue.toLowerCase().trim();
        if (!query && showAllOnOpen) {
            return options;
        }
        return options.filter(opt =>
            opt.label.toLowerCase().includes(query) ||
            opt.value.toLowerCase().includes(query)
        );
    }, [inputValue, options, showAllOnOpen]);

    useEffect(() => {
        const handleClickOutside = (event: MouseEvent) => {
            if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
                setIsOpen(false);
                setActiveIndex(-1);
            }
        };
        document.addEventListener('mousedown', handleClickOutside);
        return () => document.removeEventListener('mousedown', handleClickOutside);
    }, []);

    const handleSelect = (option: Option) => {
        onSelectValue(option.value);
        setInputValue(option.label);
        setIsOpen(false);
        setActiveIndex(-1);
    };

    const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
        if (e.key === 'ArrowDown') {
            e.preventDefault();
            setIsOpen(true);
            setActiveIndex(prev => (prev < filteredOptions.length - 1 ? prev + 1 : prev));
        } else if (e.key === 'ArrowUp') {
            e.preventDefault();
            setIsOpen(true);
            setActiveIndex(prev => (prev > 0 ? prev - 1 : 0));
        } else if (e.key === 'Enter') {
            e.preventDefault();
            if (activeIndex >= 0 && activeIndex < filteredOptions.length) {
                handleSelect(filteredOptions[activeIndex]);
            } else if (inputValue) {
                const exactMatch = options.find(
                    o => o.value.toLowerCase() === inputValue.toLowerCase() || o.label.toLowerCase() === inputValue.toLowerCase()
                );
                if (exactMatch) {
                    handleSelect(exactMatch);
                } else if (allowCustom) {
                    onSelectValue(inputValue);
                    setIsOpen(false);
                }
            }
        } else if (e.key === 'Escape') {
            setIsOpen(false);
            setActiveIndex(-1);
        }
    };

    const base = `${formControlStyles.fieldBase} ${formControlStyles.fieldFocus}`;
    const focus = '';
    const errorStyle = error
        ? 'border-red-400 bg-red-50 focus:ring-red-200 focus:border-red-400 text-red-900'
        : formControlStyles.fieldHover;
    const padding = icon ? 'pl-9 pr-18' : 'pl-3 pr-18';

    const showDropdown = isOpen && filteredOptions.length > 0;

    return (
        <div className="relative" ref={containerRef}>
            {icon && (
                <span className={`${formControlStyles.iconLeft} z-10`}>
                    <span className="material-icons-outlined text-gray-400 text-[18px]">{icon}</span>
                </span>
            )}
            <input
                type="text"
                role="combobox"
                aria-expanded={isOpen}
                aria-controls={listboxId}
                aria-invalid={error || undefined}
                aria-autocomplete="list"
                className={`${base} ${focus} ${errorStyle} ${padding} ${className}`}
                value={inputValue}
                onChange={(e) => {
                    const val = e.target.value;
                    setInputValue(val);
                    setIsOpen(true);
                    setActiveIndex(-1);
                    if (allowCustom) {
                        onSelectValue(val);
                    }
                    if (onChange) onChange(e);
                }}
                onKeyDown={handleKeyDown}
                onFocus={() => setIsOpen(true)}
                placeholder={placeholder}
                {...props}
            />

            {!hideClear && inputValue && (
                <button
                    type="button"
                    onClick={() => {
                        setInputValue('');
                        setIsOpen(false);
                        setActiveIndex(-1);
                        onSelectValue('');
                    }}
                    className="absolute inset-y-0 right-8 flex items-center text-slate-400 hover:text-slate-600"
                    aria-label="Clear selected value"
                >
                    <span className="material-icons-outlined text-[18px]">close</span>
                </button>
            )}

            {!hideArrow && (
                <div className={formControlStyles.iconRight}>
                    <span className="material-icons-outlined text-gray-400 text-[20px]">
                        {isOpen ? 'expand_less' : 'expand_more'}
                    </span>
                </div>
            )}

            {showDropdown && (
                <div id={listboxId} role="listbox" className={`absolute z-50 w-full mt-1 max-h-60 overflow-y-auto ${formControlStyles.dropdownPanel}`}>
                    {filteredOptions.map((opt, index) => (
                        <button
                            key={opt.value}
                            type="button"
                            role="option"
                            aria-selected={index === activeIndex}
                            className={`w-full text-left px-4 py-2.5 text-[15px] font-medium transition-colors border-b border-gray-50 last:border-0 ${index === activeIndex ? 'bg-primary-light text-primary' : 'hover:bg-primary-light hover:text-primary'}`}
                            onClick={() => handleSelect(opt)}
                            onMouseEnter={() => setActiveIndex(index)}
                        >
                            <div className="truncate">{opt.label}</div>
                        </button>
                    ))}
                </div>
            )}
        </div>
    );
};

export default FormSearchSelect;
