import { Download } from 'lucide-react';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from '@/components/ui/select';
import { exportMethod } from '@/routes/workspace/payments';

export function PaymentExportDialog({
    defaultDateLocal,
}: {
    defaultDateLocal: string;
}) {
    const [open, setOpen] = useState(false);
    const [dateFrom, setDateFrom] = useState(defaultDateLocal);
    const [dateTo, setDateTo] = useState(defaultDateLocal);
    const [status, setStatus] = useState('all');

    const handleOpen = () => {
        setDateFrom(defaultDateLocal);
        setDateTo(defaultDateLocal);
        setStatus('all');
        setOpen(true);
    };

    const handleExport = (event: React.FormEvent<HTMLFormElement>) => {
        event.preventDefault();

        const url = exportMethod.url({
            query: {
                date_from: dateFrom,
                date_to: dateTo,
                status,
            },
        });

        window.location.assign(url);
        setOpen(false);
    };

    return (
        <>
            <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleOpen}
            >
                <Download aria-hidden="true" />
                <span>Export CSV</span>
            </Button>

            <Dialog open={open} onOpenChange={setOpen}>
                <DialogContent className="sm:max-w-md">
                    <DialogHeader>
                        <DialogTitle>Export Payments CSV</DialogTitle>
                        <DialogDescription>
                            Download a spreadsheet-safe CSV of payments in your
                            organization’s timezone.
                        </DialogDescription>
                    </DialogHeader>

                    <form
                        onSubmit={handleExport}
                        className="flex flex-col gap-4"
                    >
                        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                            <div className="flex min-w-0 flex-col gap-1.5">
                                <Label htmlFor="export-date-from">From</Label>
                                <Input
                                    id="export-date-from"
                                    type="date"
                                    required
                                    value={dateFrom}
                                    onChange={(event) =>
                                        setDateFrom(event.target.value)
                                    }
                                />
                            </div>

                            <div className="flex min-w-0 flex-col gap-1.5">
                                <Label htmlFor="export-date-to">To</Label>
                                <Input
                                    id="export-date-to"
                                    type="date"
                                    required
                                    value={dateTo}
                                    onChange={(event) =>
                                        setDateTo(event.target.value)
                                    }
                                />
                            </div>
                        </div>

                        <div className="flex flex-col gap-1.5">
                            <Label htmlFor="export-status">Status</Label>
                            <Select value={status} onValueChange={setStatus}>
                                <SelectTrigger id="export-status">
                                    <SelectValue />
                                </SelectTrigger>
                                <SelectContent>
                                    <SelectItem value="all">
                                        All statuses
                                    </SelectItem>
                                    <SelectItem value="confirmed">
                                        Confirmed
                                    </SelectItem>
                                    <SelectItem value="pending">
                                        Pending
                                    </SelectItem>
                                    <SelectItem value="voided">
                                        Voided
                                    </SelectItem>
                                </SelectContent>
                            </Select>
                        </div>

                        <DialogFooter>
                            <Button
                                type="button"
                                variant="outline"
                                onClick={() => setOpen(false)}
                            >
                                Cancel
                            </Button>
                            <Button type="submit">
                                <Download aria-hidden="true" />
                                <span>Download CSV</span>
                            </Button>
                        </DialogFooter>
                    </form>
                </DialogContent>
            </Dialog>
        </>
    );
}
