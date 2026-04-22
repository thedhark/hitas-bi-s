import { useState, useCallback } from 'react';

// ─── Validation rule types ───────────────────────────────
export interface FieldRule {
    required?: boolean;
    minLength?: number;
    maxLength?: number;
    min?: number;
    max?: number;
    pattern?: RegExp;
    patternMessage?: string;
    custom?: (value: any, allValues: Record<string, any>) => string | undefined;
}

export type ValidationSchema = Record<string, FieldRule>;

// ─── Hook ────────────────────────────────────────────────
export function useFormValidation<T extends Record<string, any>>(schema: ValidationSchema) {
    const [errors, setErrors] = useState<Partial<Record<keyof T, string>>>({});

    // Validate a single field
    const validateField = useCallback(
        (field: string, value: any, allValues?: Record<string, any>): string | undefined => {
            const rule = schema[field];
            if (!rule) return undefined;

            // Required
            if (rule.required) {
                if (value === undefined || value === null || String(value).trim() === '') {
                    return 'This field is required';
                }
            }

            // Skip rest if empty and not required
            const strVal = String(value ?? '').trim();
            if (!strVal) return undefined;

            // Min Length
            if (rule.minLength && strVal.length < rule.minLength) {
                return `Must be at least ${rule.minLength} characters`;
            }

            // Max Length
            if (rule.maxLength && strVal.length > rule.maxLength) {
                return `Must be no more than ${rule.maxLength} characters`;
            }

            // Number min
            if (rule.min !== undefined) {
                const num = Number(value);
                if (isNaN(num) || num < rule.min) {
                    return `Must be at least ${rule.min}`;
                }
            }

            // Number max
            if (rule.max !== undefined) {
                const num = Number(value);
                if (isNaN(num) || num > rule.max) {
                    return `Must be no more than ${rule.max}`;
                }
            }

            // Pattern
            if (rule.pattern && !rule.pattern.test(strVal)) {
                return rule.patternMessage || 'Invalid format';
            }

            // Custom
            if (rule.custom) {
                return rule.custom(value, allValues || {});
            }

            return undefined;
        },
        [schema]
    );

    // Validate a single field and update errors state (for onBlur)
    const validate = useCallback(
        (field: string, value: any, allValues?: Record<string, any>) => {
            const error = validateField(field, value, allValues);
            setErrors(prev => {
                if (error) {
                    return { ...prev, [field]: error };
                }
                const next = { ...prev };
                delete next[field as keyof T];
                return next;
            });
            return error;
        },
        [validateField]
    );

    // Validate all fields at once (for onSubmit)
    const validateAll = useCallback(
        (values: T): boolean => {
            const newErrors: Partial<Record<keyof T, string>> = {};
            let hasErrors = false;

            for (const field of Object.keys(schema)) {
                const error = validateField(field, values[field], values);
                if (error) {
                    newErrors[field as keyof T] = error;
                    hasErrors = true;
                }
            }

            setErrors(newErrors);
            return !hasErrors;
        },
        [schema, validateField]
    );

    // Clear a single error (useful when user starts typing)
    const clearError = useCallback((field: string) => {
        setErrors(prev => {
            const next = { ...prev };
            delete next[field as keyof T];
            return next;
        });
    }, []);

    // Clear all errors
    const clearAllErrors = useCallback(() => {
        setErrors({});
    }, []);

    // Is the form currently error-free?
    const isValid = Object.keys(errors).length === 0;

    return {
        errors,
        validate,
        validateAll,
        clearError,
        clearAllErrors,
        isValid,
    };
}

