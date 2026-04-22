import { type ChangeEvent, type InputHTMLAttributes, forwardRef, useEffect, useMemo, useRef, useState } from 'react';
import { formControlStyles } from './formControlStyles';

interface FormInputProps extends InputHTMLAttributes<HTMLInputElement> {
    error?: boolean;
    icon?: string;
}

const PICKER_TYPES = new Set(['date', 'time', 'datetime-local']);

const formatPickerLabel = (type: string, raw: string) => {
    if (!raw) {
        if (type === 'time') return 'Select time';
        if (type === 'datetime-local') return 'Select date and time';
        return 'Select date';
    }

    if (type === 'time') {
        const [hours, minutes] = raw.split(':');
        if (hours === undefined || minutes === undefined) return raw;
        const date = new Date();
        date.setHours(Number(hours), Number(minutes), 0, 0);
        if (Number.isNaN(date.getTime())) return raw;
        return date.toLocaleTimeString('en-IN', {
            hour: 'numeric',
            minute: '2-digit',
            hour12: true
        });
    }

    if (type === 'datetime-local') {
        const date = new Date(raw);
        if (Number.isNaN(date.getTime())) return raw;
        return date.toLocaleString('en-GB', {
            day: '2-digit',
            month: 'short',
            year: 'numeric',
            hour: 'numeric',
            minute: '2-digit',
            hour12: true
        });
    }

    const date = new Date(`${raw}T00:00:00`);
    if (Number.isNaN(date.getTime())) return raw;
    return date.toLocaleDateString('en-GB', {
        day: '2-digit',
        month: 'short',
        year: 'numeric'
    });
};

const FormInput = forwardRef<HTMLInputElement, FormInputProps>(
    ({ error, icon, className = '', ...props }, ref) => {
        const inputRef = useRef<HTMLInputElement | null>(null);
        const base = `${formControlStyles.fieldBase} ${formControlStyles.fieldFocus}`;
        const errorStyle = error ? formControlStyles.fieldError : '';
        const type = String(props.type || '');
        const { onClick, onChange, value, defaultValue, disabled, readOnly, ...restProps } = props;
        const isPickerInput = PICKER_TYPES.has(type);
        const pickerIcon = type === 'time' ? 'schedule' : 'calendar_today';
        const padding = icon ? 'pl-9' : 'pl-3';
        const rightPadding = isPickerInput ? 'pr-11' : 'pr-3';
        const isControlled = value !== undefined;
        const [pickerValue, setPickerValue] = useState(String(value ?? defaultValue ?? ''));

        useEffect(() => {
            if (isControlled) {
                setPickerValue(String(value ?? ''));
            }
        }, [isControlled, value]);

        const openNativePicker = (el: HTMLInputElement) => {
            if (!isPickerInput || disabled || readOnly) return;
            try {
                const pickerInput = el as HTMLInputElement & { showPicker?: () => void };
                pickerInput.showPicker?.();
            } catch {
                // Some browsers may block showPicker; fallback is native focus behavior.
            }
            el.focus();
        };
        const setRefs = (node: HTMLInputElement | null) => {
            inputRef.current = node;
            if (typeof ref === 'function') {
                ref(node);
                return;
            }
            if (ref) {
                ref.current = node;
            }
        };

        const pickerLabel = useMemo(
            () => formatPickerLabel(type, pickerValue),
            [pickerValue, type]
        );

        if (isPickerInput) {
            const handlePickerChange = (e: ChangeEvent<HTMLInputElement>) => {
                if (!isControlled) {
                    setPickerValue(e.target.value);
                }
                onChange?.(e);
            };

            const pickerBase = `${formControlStyles.fieldBase} ${disabled ? formControlStyles.fieldDisabled : ''}`;
            const pickerState = error ? formControlStyles.fieldError : formControlStyles.fieldHover;
            const pickerClasses = `${pickerBase} ${pickerState} ${readOnly ? 'cursor-default' : disabled ? '' : 'cursor-pointer'} ${className}`;
            const accentTone = error
                ? 'bg-red-100 text-red-500'
                : type === 'time'
                    ? 'bg-primary/10 text-primary'
                    : 'bg-slate-100 text-slate-500';
            const affordanceTone = error ? 'text-red-400' : isControlled || pickerValue ? 'text-slate-500' : 'text-slate-400';

            return (
                <div className="relative">
                    <div
                        className={`${pickerClasses} flex items-center gap-3 px-3 pr-11`}
                        onMouseDown={(e) => {
                            if (disabled || readOnly) return;
                            e.preventDefault();
                            if (inputRef.current) openNativePicker(inputRef.current);
                        }}
                    >
                        <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${accentTone}`}>
                            <span className="material-icons-outlined text-[18px]">
                                {icon || pickerIcon}
                            </span>
                        </span>
                        <span className={`truncate text-[15px] font-medium ${pickerValue ? 'text-slate-800' : 'text-slate-400'}`}>
                            {pickerLabel}
                        </span>
                        <span className="absolute inset-y-0 right-3 flex items-center">
                            <span className={`material-icons-outlined text-[18px] ${affordanceTone}`}>
                                expand_more
                            </span>
                        </span>
                    </div>
                    <input
                        ref={setRefs}
                        type={type}
                        value={isControlled ? String(value ?? '') : undefined}
                        defaultValue={isControlled ? undefined : defaultValue}
                        disabled={disabled}
                        readOnly={readOnly}
                        aria-invalid={error || undefined}
                        className={`absolute inset-0 z-10 opacity-0 ${disabled ? 'cursor-not-allowed' : readOnly ? 'cursor-default' : 'cursor-pointer'} ${className}`}
                        {...restProps}
                        onClick={(e) => {
                            onClick?.(e);
                            if (inputRef.current) openNativePicker(inputRef.current);
                        }}
                        onChange={handlePickerChange}
                    />
                </div>
            );
        }

        return (
            <div className="relative">
                {icon && (
                    <span className={formControlStyles.iconLeft}>
                        <span className="material-icons-outlined text-gray-400 text-[18px]">{icon}</span>
                    </span>
                )}
                <input
                    ref={setRefs}
                    className={`${base} ${errorStyle} ${padding} ${rightPadding} ${className}`}
                    {...restProps}
                    value={value}
                    defaultValue={defaultValue}
                    disabled={disabled}
                    readOnly={readOnly}
                    onClick={(e) => {
                        onClick?.(e);
                    }}
                    onChange={onChange}
                />
            </div>
        );
    }
);

FormInput.displayName = 'FormInput';
export default FormInput;
