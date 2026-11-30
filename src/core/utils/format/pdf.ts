import type { UserOptions } from "jspdf-autotable";

/** Header fill of every PDF table, RGB. */
const PDF_HEAD_FILL: [number, number, number] = [60, 60, 60];

/**
 * Built-in PDF fonts encode WinAnsi only: Latin-1 plus these extras. jsPDF
 * prints any other character as a wrong glyph ("⚠" -> "&"), so those become
 * PDF_UNSUPPORTED_MARK instead.
 */
const PDF_UNSUPPORTED_CHARS = /[^\t\n\r -ÿ€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ]/gu;
const PDF_UNSUPPORTED_MARK = "?";

export function pdfText(value: string): string {
    return value.replace(PDF_UNSUPPORTED_CHARS, PDF_UNSUPPORTED_MARK);
}

/** autoTable head, body and header style of `headers` + `rows`, every cell WinAnsi-safe. */
export function pdfTableContent(headers: string[], rows: string[][]): UserOptions {
    return {
        head: [headers.map(pdfText)],
        body: rows.map((row) => row.map(pdfText)),
        headStyles: { fillColor: PDF_HEAD_FILL },
    };
}
