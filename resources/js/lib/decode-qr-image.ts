import { prepareZXingModule, readBarcodes } from 'zxing-wasm/reader';
import zxingReaderWasmUrl from 'zxing-wasm/reader/zxing_reader.wasm?url';

export type DecodedQrResult = {
    text: string;
    isEmvQrPh: boolean;
};

let zxingPrepared = false;

function ensureZXingPrepared(): void {
    if (zxingPrepared) {
        return;
    }

    prepareZXingModule({
        overrides: {
            locateFile: (path: string) =>
                path.endsWith('.wasm') ? zxingReaderWasmUrl : path,
        },
    });

    zxingPrepared = true;
}

const READ_OPTIONS = {
    formats: ['QRCode'] as ['QRCode'],
    tryHarder: true,
    tryRotate: true,
    tryInvert: true,
    textMode: 'Plain' as const,
    maxNumberOfSymbols: 1,
};

async function decodeViaUpscaledCanvas(file: File): Promise<string | null> {
    if (
        typeof document === 'undefined' ||
        typeof createImageBitmap === 'undefined'
    ) {
        return null;
    }

    const bitmap = await createImageBitmap(file);
    try {
        const minSide = Math.min(bitmap.width, bitmap.height);
        const scale =
            minSide > 0 && minSide < 900
                ? Math.min(3, Math.ceil(900 / minSide))
                : 1;
        const padding = 24;
        const width = Math.round(bitmap.width * scale) + padding * 2;
        const height = Math.round(bitmap.height * scale) + padding * 2;

        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');

        if (!ctx) {
            return null;
        }

        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, width, height);
        ctx.imageSmoothingEnabled = false;
        ctx.drawImage(
            bitmap,
            padding,
            padding,
            Math.round(bitmap.width * scale),
            Math.round(bitmap.height * scale),
        );

        const imageData = ctx.getImageData(0, 0, width, height);
        const results = await readBarcodes(imageData, READ_OPTIONS);
        const match = results.find(
            (item) => item.isValid && item.text.length > 0,
        );

        return match ? match.text : null;
    } finally {
        bitmap.close();
    }
}

/**
 * Decode a QR code image purely on the client using self-hosted zxing-wasm.
 * Returns the exact raw payload byte-for-byte (never trimmed or altered) to preserve EMVCo/QRPh CRC16 checksums.
 */
export async function decodeQrImage(file: File): Promise<DecodedQrResult> {
    ensureZXingPrepared();

    const directResults = await readBarcodes(file, READ_OPTIONS);
    const directMatch = directResults.find(
        (item) => item.isValid && item.text.length > 0,
    );

    let text: string | null = directMatch ? directMatch.text : null;

    if (text === null) {
        text = await decodeViaUpscaledCanvas(file);
    }

    if (text === null) {
        throw new Error(
            'No readable QR code found in this image. Try cropping closer to the QR square or uploading a clearer screenshot.',
        );
    }

    // Do NOT trim, normalize whitespace, or alter case — preserve exact CRC16 checksums.
    return {
        text,
        isEmvQrPh: text.startsWith('000201'),
    };
}
