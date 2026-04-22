import { type ChangeEvent, type SelectHTMLAttributes, forwardRef, useMemo, useState } from 'react';
import FormCustomSelect from './FormCustomSelect';

interface FormSelectProps extends SelectHTMLAttributes<HTMLSelectElement> {
    error?: boolean;
    options: { value: string; label: string; disabled?: boolean }[];
    placeholder?: string;
    searchable?: boolean;
}

const FormSelect = forwardRef<HTMLSelectElement, FormSelectProps>(
    ({ error, options, placeholder, className = '', disabled, value, defaultValue, onChange, onBlur, onFocus, name, id, required, searchable, ...props }, ref) => {
        const isControlled = value !== undefined;
        const [internalValue, setInternalValue] = useState<string>(String(defaultValue ?? ''));
        const selectedValue = isControlled ? String(value ?? '') : internalValue;
        const timeLikeOptionPattern = /^(?:[01]?\d|2[0-3]):[0-5]\d(?:\s?(?:AM|PM))?$/i;
        const hasOnlyTimeLikeOptions = useMemo(
            () => options.length > 0 && options.every((opt) => timeLikeOptionPattern.test(opt.label.trim()) || timeLikeOptionPattern.test(opt.value.trim())),
            [options]
        );
        const shouldEnableSearch = searchable ?? (!hasOnlyTimeLikeOptions && options.length > 10);

        const handleChange = (nextValue: string) => {
            if (!isControlled) setInternalValue(nextValue);
            const syntheticEvent = {
                target: { value: nextValue, name, id },
                currentTarget: { value: nextValue, name, id }
            } as unknown as ChangeEvent<HTMLSelectElement>;
            onChange?.(syntheticEvent);
        };

        const selectedOption = useMemo(
            () => options.find(opt => opt.value === selectedValue),
            [options, selectedValue]
        );

        return (
            <div>
                <select
                    ref={ref}
                    id={id}
                    name={name}
                    required={required}
                    disabled={disabled}
                    aria-invalid={error || undefined}
                    className="sr-only"
                    value={selectedValue}
                    onChange={onChange}
                    onBlur={onBlur}
                    onFocus={onFocus}
                    tabIndex={-1}
                    aria-hidden="true"
                    {...props}
                >
                    {placeholder && (
                        <option value="">
                            {placeholder}
                        </option>
                    )}
                    {options.map(opt => (
                        <option key={opt.value} value={opt.value} disabled={opt.disabled}>
                            {opt.label}
                        </option>
                    ))}
                </select>

                <FormCustomSelect
                    className={className}
                    options={options}
                    value={selectedOption ? selectedValue : ''}
                    onChange={handleChange}
                    placeholder={placeholder}
                    error={error}
                    disabled={disabled}
                    searchable={shouldEnableSearch}
                />
            </div>
        );
    }
);

FormSelect.displayName = 'FormSelect';
export default FormSelect;
