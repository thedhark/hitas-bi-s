interface FormRadioGroupProps {
    name: string;
    value: string;
    onChange: (value: string) => void;
    options: { value: string; label: string; description?: string }[];
    direction?: 'horizontal' | 'vertical';
    error?: boolean;
}

export default function FormRadioGroup({
    name,
    value,
    onChange,
    options,
    direction = 'horizontal',
    error,
}: FormRadioGroupProps) {
    return (
        <div className={`flex ${direction === 'horizontal' ? 'flex-row flex-wrap gap-5' : 'flex-col gap-3'}`}>
            {options.map(opt => (
                <label
                    key={opt.value}
                    className={`flex items-start gap-2.5 cursor-pointer group ${error ? 'text-red-600' : ''
                        }`}
                >
                    <input
                        type="radio"
                        name={name}
                        value={opt.value}
                        checked={value === opt.value}
                        onChange={() => onChange(opt.value)}
                        className={`mt-0.5 h-4 w-4 border-gray-300 text-primary focus:ring-2 focus:ring-primary/30 cursor-pointer transition-colors ${error ? 'border-red-400' : ''
                            }`}
                    />
                    <div className="select-none">
                        <span className="text-sm font-medium text-text-main group-hover:text-primary transition-colors">
                            {opt.label}
                        </span>
                        {opt.description && (
                            <p className="text-xs text-text-muted mt-0.5">{opt.description}</p>
                        )}
                    </div>
                </label>
            ))}
        </div>
    );
}
