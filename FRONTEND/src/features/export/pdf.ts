import { downloadBlob } from './download';

export const EXPORT_ROOT_SELECTOR = '[data-export-root]';

/**
 * html2canvas cannot render backdrop-filter or dark translucency, so the clone is forced to light on white.
 * It also draws CJK glyphs lower than the browser does, so an overflow-hidden line clips their bottom half.
 * Extending each such clip box downward (and cancelling it with a negative margin) keeps the layout identical.
 */
export async function captureTimetable(): Promise<HTMLCanvasElement> {
    const el = document.querySelector<HTMLElement>(EXPORT_ROOT_SELECTOR);
    if (!el) throw new Error('找不到課表區域');
    const { default: html2canvas } = await import('html2canvas');
    return html2canvas(el, {
        backgroundColor: '#ffffff',
        scale: 2,
        useCORS: true,
        onclone: (doc) => {
            doc.documentElement.classList.remove('dark');
            for (const line of doc.querySelectorAll<HTMLElement>(`${EXPORT_ROOT_SELECTOR} .truncate`)) {
                line.style.paddingBottom = '0.5em';
                line.style.marginBottom = '-0.5em';
            }
        },
    });
}

export async function savePdf(canvas: HTMLCanvasElement, filename: string) {
    const { jsPDF } = await import('jspdf');
    const pdf = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
    const margin = 8;
    const maxW = pdf.internal.pageSize.getWidth() - margin * 2;
    const maxH = pdf.internal.pageSize.getHeight() - margin * 2;
    const ratio = Math.min(maxW / canvas.width, maxH / canvas.height);
    const w = canvas.width * ratio;
    const h = canvas.height * ratio;
    pdf.addImage(canvas.toDataURL('image/png'), 'PNG', (pdf.internal.pageSize.getWidth() - w) / 2, margin, w, h);
    downloadBlob(pdf.output('blob'), filename);
}
