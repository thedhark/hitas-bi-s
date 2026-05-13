import type { ReactElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

const MIME_EXTENSION_MAP: Record<string, string> = {
    'application/pdf': 'pdf',
    'application/json': 'json',
    'text/csv': 'csv',
    'text/plain': 'txt',
    'text/html': 'html',
    'image/png': 'png',
    'image/jpeg': 'jpg',
    'image/jpg': 'jpg',
    'image/webp': 'webp',
    'image/gif': 'gif',
    'application/msword': 'doc',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document': 'docx',
};

export const sanitizeDownloadName = (value: string, fallback = 'document') => {
    const trimmed = String(value || '').trim();
    const safe = trimmed.replace(/[<>:"/\\|?*\u0000-\u001F]+/g, '-').replace(/\s+/g, ' ').trim();
    return safe || fallback;
};

const ensureFileExtension = (fileName: string, mimeType?: string, fallbackExtension = 'html') => {
    const safeName = sanitizeDownloadName(fileName);
    if (/\.[a-z0-9]{2,8}$/i.test(safeName)) {
        return safeName;
    }

    const normalizedMimeType = String(mimeType || '').split(';')[0].trim().toLowerCase();
    const extension = MIME_EXTENSION_MAP[normalizedMimeType] || fallbackExtension;
    return `${safeName}.${extension}`;
};

const triggerAnchorDownload = (href: string, fileName: string) => {
    const anchor = document.createElement('a');
    anchor.href = href;
    anchor.download = fileName;
    anchor.rel = 'noopener';
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
};

export const downloadBlobContent = (content: BlobPart, mimeType: string, fileName: string) => {
    const blob = new Blob([content], { type: mimeType });
    const url = URL.createObjectURL(blob);
    triggerAnchorDownload(url, ensureFileExtension(fileName, mimeType));
    window.setTimeout(() => URL.revokeObjectURL(url), 0);
};

export const downloadUrlAsFile = (url: string, fileName: string, mimeType?: string) => {
    if (!url) return;
    triggerAnchorDownload(url, ensureFileExtension(fileName, mimeType, 'bin'));
};

const collectDocumentCss = () => {
    const cssChunks: string[] = [];
    for (const styleSheet of Array.from(document.styleSheets)) {
        try {
            const rules = Array.from(styleSheet.cssRules || []);
            if (rules.length > 0) {
                cssChunks.push(rules.map((rule) => rule.cssText).join('\n'));
            }
        } catch {
            // Ignore cross-origin or protected stylesheets.
        }
    }
    return cssChunks.join('\n');
};

interface DownloadHtmlOptions {
    fileName: string;
    title: string;
    bodyClassName?: string;
    extraHeadMarkup?: string;
}

export const downloadHtmlDocument = (markup: string, options: DownloadHtmlOptions) => {
    const css = collectDocumentCss();
    const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>${options.title}</title>
<style>${css}</style>
${options.extraHeadMarkup || ''}
</head>
<body class="${options.bodyClassName || ''}">
${markup}
</body>
</html>`;

    downloadBlobContent(html, 'text/html;charset=utf-8', ensureFileExtension(options.fileName, 'text/html'));
};

export const downloadReactElementAsHtml = (element: ReactElement, options: DownloadHtmlOptions) => {
    downloadHtmlDocument(renderToStaticMarkup(element), options);
};
