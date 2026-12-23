import { router } from '@inertiajs/react';
import { ChevronDown, Printer } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';

type TablePrintMenuProps = {
    currentViewIds: (string | number)[];
    selectedIds: (string | number)[];
    buildPrintUrl: (ids?: (string | number)[]) => string;
    disabled?: boolean;
};

export function TablePrintMenu({
    currentViewIds,
    selectedIds,
    buildPrintUrl,
    disabled = false,
}: TablePrintMenuProps) {
    const openPrint = (ids?: (string | number)[]) => {
        router.visit(buildPrintUrl(ids));
    };

    return (
        <DropdownMenu>
            <DropdownMenuTrigger asChild>
                <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={disabled}
                    className="h-9 gap-1.5"
                >
                    <Printer aria-hidden="true" className="size-4" />
                    <span>Print</span>
                    <ChevronDown
                        aria-hidden="true"
                        className="size-3.5 opacity-60"
                    />
                </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-48">
                <DropdownMenuItem
                    disabled={currentViewIds.length === 0}
                    onSelect={() => openPrint(currentViewIds)}
                >
                    Print Current View
                </DropdownMenuItem>
                <DropdownMenuItem
                    disabled={selectedIds.length === 0}
                    onSelect={() => openPrint(selectedIds)}
                >
                    Print Selected ({selectedIds.length})
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={() => openPrint()}>
                    Print All Filtered
                </DropdownMenuItem>
            </DropdownMenuContent>
        </DropdownMenu>
    );
}
