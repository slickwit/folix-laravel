import { Eraser, PenLine } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';

type Point = {
    x: number;
    y: number;
};

type Stroke = Point[];

type IntakeSignaturePadProps = {
    id: string;
    value: string;
    onChange: (dataUrl: string) => void;
    disabled?: boolean;
    hasError?: boolean;
    describedBy?: string;
};

const CANVAS_CSS_HEIGHT = 184;
const MIN_INK_DISTANCE_PX = 8;

function strokeDistance(strokes: Stroke[]): number {
    let total = 0;

    for (const stroke of strokes) {
        for (let index = 1; index < stroke.length; index += 1) {
            const dx = stroke[index].x - stroke[index - 1].x;
            const dy = stroke[index].y - stroke[index - 1].y;
            total += Math.hypot(dx, dy);
        }
    }

    return total;
}

function getStrokeColor(): string {
    if (
        typeof document !== 'undefined' &&
        document.documentElement.classList.contains('dark')
    ) {
        return '#ECF3F2';
    }

    return '#10201E';
}

function drawStrokeList(
    ctx: CanvasRenderingContext2D,
    strokes: Stroke[],
    strokeColor: string,
): void {
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.lineWidth = 2.4;
    ctx.strokeStyle = strokeColor;
    ctx.fillStyle = strokeColor;

    for (const points of strokes) {
        if (points.length === 0) {
            continue;
        }

        if (points.length === 1) {
            ctx.beginPath();
            ctx.arc(points[0].x, points[0].y, 1.3, 0, Math.PI * 2);
            ctx.fill();
            continue;
        }

        ctx.beginPath();
        ctx.moveTo(points[0].x, points[0].y);

        for (let index = 1; index < points.length - 1; index += 1) {
            const midX = (points[index].x + points[index + 1].x) / 2;
            const midY = (points[index].y + points[index + 1].y) / 2;
            ctx.quadraticCurveTo(points[index].x, points[index].y, midX, midY);
        }

        const last = points[points.length - 1];
        ctx.lineTo(last.x, last.y);
        ctx.stroke();
    }
}

export function IntakeSignaturePad({
    id,
    value,
    onChange,
    disabled = false,
    hasError = false,
    describedBy,
}: IntakeSignaturePadProps) {
    const canvasRef = useRef<HTMLCanvasElement | null>(null);
    const strokesRef = useRef<Stroke[]>([]);
    const activePointerIdRef = useRef<number | null>(null);
    const [hasInk, setHasInk] = useState(Boolean(value));

    const repaintCanvas = useCallback(() => {
        const canvas = canvasRef.current;

        if (!canvas) {
            return;
        }

        const rect = canvas.getBoundingClientRect();
        const cssWidth = Math.max(1, Math.floor(rect.width));
        const dpr = Math.min(window.devicePixelRatio || 1, 2);

        canvas.width = Math.floor(cssWidth * dpr);
        canvas.height = Math.floor(CANVAS_CSS_HEIGHT * dpr);

        const ctx = canvas.getContext('2d');

        if (!ctx) {
            return;
        }

        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.clearRect(0, 0, cssWidth, CANVAS_CSS_HEIGHT);
        drawStrokeList(ctx, strokesRef.current, getStrokeColor());
    }, []);

    useEffect(() => {
        if (value === '' && strokesRef.current.length > 0) {
            strokesRef.current = [];
            setHasInk(false);
            repaintCanvas();
        }
    }, [value, repaintCanvas]);

    useEffect(() => {
        const canvas = canvasRef.current;

        if (!canvas) {
            return;
        }

        repaintCanvas();

        const observer = new ResizeObserver(() => {
            repaintCanvas();
        });

        observer.observe(canvas);

        return () => {
            observer.disconnect();
        };
    }, [repaintCanvas]);

    const pointFromEvent = (
        event: React.PointerEvent<HTMLCanvasElement>,
    ): Point | null => {
        const canvas = canvasRef.current;

        if (!canvas) {
            return null;
        }

        const rect = canvas.getBoundingClientRect();

        return {
            x: Math.max(0, Math.min(rect.width, event.clientX - rect.left)),
            y: Math.max(
                0,
                Math.min(CANVAS_CSS_HEIGHT, event.clientY - rect.top),
            ),
        };
    };

    const commitSignature = () => {
        const canvas = canvasRef.current;

        if (!canvas || strokeDistance(strokesRef.current) < MIN_INK_DISTANCE_PX) {
            setHasInk(false);
            onChange('');
            return;
        }

        // Export dark ink on a transparent background so stored records remain legible on light paper views.
        const exportCanvas = document.createElement('canvas');
        exportCanvas.width = canvas.width;
        exportCanvas.height = canvas.height;
        const exportCtx = exportCanvas.getContext('2d');

        if (!exportCtx) {
            return;
        }

        const rect = canvas.getBoundingClientRect();
        const dpr = canvas.width / Math.max(1, Math.floor(rect.width));
        exportCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
        drawStrokeList(exportCtx, strokesRef.current, '#10201E');

        setHasInk(true);
        onChange(exportCanvas.toDataURL('image/png'));
    };

    const handlePointerDown = (
        event: React.PointerEvent<HTMLCanvasElement>,
    ) => {
        if (disabled || (event.pointerType === 'mouse' && event.button !== 0)) {
            return;
        }

        const point = pointFromEvent(event);

        if (!point) {
            return;
        }

        event.preventDefault();
        event.currentTarget.setPointerCapture(event.pointerId);
        activePointerIdRef.current = event.pointerId;
        strokesRef.current = [...strokesRef.current, [point]];
        setHasInk(true);
        repaintCanvas();
    };

    const handlePointerMove = (
        event: React.PointerEvent<HTMLCanvasElement>,
    ) => {
        if (disabled || activePointerIdRef.current !== event.pointerId) {
            return;
        }

        const point = pointFromEvent(event);

        if (!point) {
            return;
        }

        event.preventDefault();
        const currentStrokes = strokesRef.current;
        const activeStroke = currentStrokes[currentStrokes.length - 1];

        if (!activeStroke) {
            return;
        }

        const previousPoint = activeStroke[activeStroke.length - 1];

        if (
            previousPoint &&
            Math.hypot(point.x - previousPoint.x, point.y - previousPoint.y) <
                1.5
        ) {
            return;
        }

        activeStroke.push(point);
        repaintCanvas();
    };

    const finishStroke = (event: React.PointerEvent<HTMLCanvasElement>) => {
        if (activePointerIdRef.current !== event.pointerId) {
            return;
        }

        if (event.currentTarget.hasPointerCapture(event.pointerId)) {
            event.currentTarget.releasePointerCapture(event.pointerId);
        }

        activePointerIdRef.current = null;
        repaintCanvas();
        commitSignature();
    };

    const handleClear = () => {
        strokesRef.current = [];
        activePointerIdRef.current = null;
        setHasInk(false);
        repaintCanvas();
        onChange('');
    };

    return (
        <div className="flex flex-col gap-2">
            <div className="flex items-center justify-between gap-2">
                <label
                    htmlFor={id}
                    className="flex items-center gap-1.5 text-sm font-medium text-[#10201E] dark:text-[#ECF3F2]"
                >
                    <PenLine
                        aria-hidden="true"
                        className="size-4 text-[#0F766E] dark:text-teal-400"
                    />
                    <span>Signature</span>
                    <span aria-hidden="true" className="text-[#B91C1C] dark:text-red-400">
                        *
                    </span>
                </label>

                <button
                    type="button"
                    onClick={handleClear}
                    disabled={disabled || (!hasInk && value === '')}
                    className="inline-flex min-h-9 touch-manipulation items-center gap-1.5 rounded-lg border border-[#DCE4E2] bg-white px-3 py-1.5 text-xs font-medium text-[#10201E] transition-colors hover:bg-[#F2F6F5] focus-visible:ring-2 focus-visible:ring-[#0F766E] focus-visible:ring-offset-1 focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-45 dark:border-[#2A3C39] dark:bg-[#141E1D] dark:text-[#ECF3F2] dark:hover:bg-[#1C2A28]"
                >
                    <Eraser aria-hidden="true" className="size-3.5" />
                    <span>Clear Signature</span>
                </button>
            </div>

            <div
                className={`relative overflow-hidden rounded-xl border bg-white select-none focus-within:ring-2 focus-within:ring-[#0F766E] dark:bg-[#101817] ${
                    hasError
                        ? 'border-[#B91C1C] dark:border-red-400'
                        : 'border-[#C5D3D0] dark:border-[#2D403D]'
                }`}
            >
                {!hasInk && (
                    <p
                        aria-hidden="true"
                        className="pointer-events-none absolute inset-x-4 top-4 text-xs text-[#4E6360] dark:text-[#97ACA8]"
                    >
                        Sign inside this box with your finger, stylus, or mouse
                    </p>
                )}

                <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-x-5 bottom-8 flex items-center gap-2"
                >
                    <span className="text-sm font-medium text-[#0F766E]/70 dark:text-teal-400/70">
                        ×
                    </span>
                    <div className="h-px flex-1 border-b border-dashed border-[#B7C8C4] dark:border-[#2F4441]" />
                </div>

                <canvas
                    id={id}
                    ref={canvasRef}
                    tabIndex={0}
                    role="application"
                    aria-label="Signature pad. Draw your signature using touch, stylus, or mouse."
                    aria-invalid={hasError || undefined}
                    aria-describedby={describedBy}
                    onPointerDown={handlePointerDown}
                    onPointerMove={handlePointerMove}
                    onPointerUp={finishStroke}
                    onPointerCancel={finishStroke}
                    style={{ height: `${CANVAS_CSS_HEIGHT}px` }}
                    className="block w-full cursor-crosshair touch-none focus:outline-none"
                />
            </div>

            <p className="text-xs text-[#4E6360] dark:text-[#97ACA8]">
                Need assistance signing on screen? Ask the front desk for help.
            </p>
        </div>
    );
}
