import { type ChangeEvent, type InputHTMLAttributes, forwardRef, useEffect, useMemo, useRef, useState } from 'react';
import FormCustomSelect from './FormCustomSelect';
import { formControlStyles } from './formControlStyles';

interface FormInputProps extends InputHTMLAttributes<HTMLInputElement> {
    error?: boolean;
    icon?: string;
}

const MANUAL_DATE_TYPES = new Set(['date', 'datetime-local']);
const DATE_SLASH_PATTERN = /^\d{2}\/\d{2}\/\d{4}$/;
const ISO_DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

const HOUR_OPTIONS = Array.from({ length: 24 }, (_, index) => {
    const value = String(index).padStart(2, '0');
    return { value, label: value };
});

const MINUTE_OPTIONS = Array.from({ length: 60 }, (_, index) => {
    const value = String(index).padStart(2, '0');
    return { value, label: value };
});

const getTimeParts = (raw: string) => {
    const [hour = '', minute = ''] = raw.split(':');
    return {
        hour: /^\d{1,2}$/.test(hour) ? hour.padStart(2, '0') : '',
        minute: /^\d{1,2}$/.test(minute) ? minute.padStart(2, '0') : ''
    };
};

const toSlashDate = (raw: string) => {
    if (!raw) return '';
    if (!ISO_DATE_PATTERN.test(raw)) return raw;
    const [year, month, day] = raw.split('-');
    return `${month}/${day}/${year}`;
};

const toIsoDate = (raw: string) => {
    if (!DATE_SLASH_PATTERN.test(raw)) return raw;
    const [month, day, year] = raw.split('/');
    return `${year}-${month}-${day}`;
};

const FormInput = forwardRef<HTMLInputElement, FormInputProps>(
    ({ error, icon, className = '', ...props }, ref) => {
        const inputRef = useRef<HTMLInputElement | null>(null);
        const base = `${formControlStyles.fieldBase} ${formControlStyles.fieldFocus}`;
        const errorStyle = error ? formControlStyles.fieldError : '';
        const type = String(props.type || '');
        const { type: _type, onClick, onChange, value, defaultValue, disabled, readOnly, ...restProps } = props;
        const isTimeInput = type === 'time';
        const isManualDateInput = MANUAL_DATE_TYPES.has(type);
        const padding = icon ? 'pl-9' : 'pl-3';
        const rightPadding = 'pr-3';
        const isControlled = value !== undefined;
        const [pickerValue, setPickerValue] = useState(String(value ?? defaultValue ?? ''));
        const [manualDateValue, setManualDateValue] = useState(toSlashDate(String(value ?? defaultValue ?? '')));
        const timeParts = useMemo(() => getTimeParts(pickerValue), [pickerValue]);

        useEffect(() => {
            if (isControlled) {
                setPickerValue(String(value ?? ''));
                if (type === 'date') {
                    setManualDateValue(toSlashDate(String(value ?? '')));
                }
            }
        }, [isControlled, type, value]);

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

        if (isTimeInput) {
            const handleTimeChange = (part: 'hour' | 'minute', nextPartValue: string) => {
                const nextHour = part === 'hour' ? nextPartValue : (timeParts.hour || '00');
                const nextMinute = part === 'minute' ? nextPartValue : (timeParts.minute || '00');
                const nextValue = `${nextHour}:${nextMinute}`;

                if (!isControlled) {
                    setPickerValue(nextValue);
                }
                const syntheticEvent = {
                    target: { value: nextValue, name: restProps.name, id: restProps.id },
                    currentTarget: { value: nextValue, name: restProps.name, id: restProps.id }
                } as unknown as ChangeEvent<HTMLInputElement>;
                onChange?.(syntheticEvent);
            };

            return (
                <div className={`relative grid grid-cols-[1fr_1fr] gap-2 ${className}`}>
                    <FormCustomSelect
                        options={HOUR_OPTIONS}
                        value={timeParts.hour}
                        onChange={(nextHour) => handleTimeChange('hour', nextHour)}
                        placeholder="HH"
                        error={error}
                        disabled={disabled || readOnly}
                        searchable={false}
                        icon={icon || 'schedule'}
                    />
                    <FormCustomSelect
                        options={MINUTE_OPTIONS}
                        value={timeParts.minute}
                        onChange={(nextMinute) => handleTimeChange('minute', nextMinute)}
                        placeholder="MM"
                        error={error}
                        disabled={disabled || readOnly}
                        searchable={false}
                    />
                    <input
                        ref={setRefs}
                        type="hidden"
                        value={isControlled ? String(value ?? '') : undefined}
                        defaultValue={isControlled ? undefined : defaultValue}
                        disabled={disabled}
                        readOnly
                        aria-invalid={error || undefined}
                        {...restProps}
                    />
                </div>
            );
        }

        const renderedType = isManualDateInput ? 'text' : type;
        const manualPlaceholder =
            props.placeholder ?? (type === 'datetime-local' ? 'MM/DD/YYYY HH:mm' : type === 'date' ? 'MM/DD/YYYY' : undefined);
        const renderedValue = type === 'date' ? manualDateValue : value;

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
                    type={renderedType}
                    value={renderedValue}
                    defaultValue={defaultValue}
                    disabled={disabled}
                    readOnly={readOnly}
                    placeholder={manualPlaceholder}
                    onClick={(e) => {
                        onClick?.(e);
                    }}
                    onChange={(e) => {
                        if (type !== 'date') {
                            onChange?.(e);
                            return;
                        }

                        const nextDisplayValue = e.target.value;
                        setManualDateValue(nextDisplayValue);
                        const syntheticEvent = {
                            ...e,
                            target: { ...e.target, value: toIsoDate(nextDisplayValue) },
                            currentTarget: { ...e.currentTarget, value: toIsoDate(nextDisplayValue) }
                        } as ChangeEvent<HTMLInputElement>;
                        onChange?.(syntheticEvent);
                    }}
                />
            </div>
        );
    }
);

FormInput.displayName = 'FormInput';
export default FormInput;
