export const bytesToSizeLabel = (bytes: number) => {
    if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
    const units = ['B', 'KB', 'MB', 'GB'];
    let size = bytes;
    let unitIndex = 0;
    while (size >= 1024 && unitIndex < units.length - 1) {
        size /= 1024;
        unitIndex += 1;
    }
    const rounded = size >= 10 || unitIndex === 0 ? Math.round(size) : Number(size.toFixed(1));
    return `${rounded} ${units[unitIndex]}`;
};

export const MAX_LOGO_UPLOAD_SIZE_BYTES = 15 * 1024 * 1024;
export const MAX_LOGO_UPLOAD_SIZE_LABEL = bytesToSizeLabel(MAX_LOGO_UPLOAD_SIZE_BYTES);

export const readFileAsDataUrl = (file: File) =>
    new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => reject(reader.error || new Error('Failed to read file'));
        reader.readAsDataURL(file);
    });
