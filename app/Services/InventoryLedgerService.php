<?php

namespace App\Services;

use App\Models\InventoryMovement;
use App\Models\Product;
use App\Models\User;
use App\Support\AuditLog;
use Carbon\CarbonInterface;
use Illuminate\Database\UniqueConstraintViolationException;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

/**
 * Single writer for the append-only stock ledger. Every stock change flows through
 * recordMovement() so products.stock_on_hand always reconciles with the ledger.
 */
final class InventoryLedgerService
{
    private const MAX_BALANCE = 2_000_000_000;

    /**
     * @var list<string>
     */
    private const POSITIVE_ONLY_TYPES = [
        InventoryMovement::TYPE_INITIAL_STOCK,
        InventoryMovement::TYPE_STOCK_IN,
        InventoryMovement::TYPE_VOID_RESTOCK,
        InventoryMovement::TYPE_RETURN_IN,
    ];

    /**
     * @var list<string>
     */
    private const NEGATIVE_ONLY_TYPES = [
        InventoryMovement::TYPE_SALE,
        InventoryMovement::TYPE_DAMAGE_SHRINKAGE,
    ];

    /**
     * @param  array{idempotency_key?: ?string, unit_cost_centavos?: ?int, reference_type?: ?string, reference_id?: ?string, notes?: ?string, occurred_at?: ?CarbonInterface}  $meta
     */
    public function recordMovement(
        Product $product,
        string $type,
        int $quantityDelta,
        User $actor,
        array $meta = [],
        bool $allowNegative = false,
    ): InventoryMovement {
        if (! in_array($type, InventoryMovement::TYPES, true)) {
            throw ValidationException::withMessages(['type' => 'Unknown stock movement type.']);
        }

        if ($quantityDelta === 0) {
            throw ValidationException::withMessages(['quantity' => 'Quantity must not be zero.']);
        }

        if (in_array($type, self::POSITIVE_ONLY_TYPES, true) && $quantityDelta < 0) {
            throw ValidationException::withMessages(['quantity' => 'This movement type can only add stock.']);
        }

        if (in_array($type, self::NEGATIVE_ONLY_TYPES, true) && $quantityDelta > 0) {
            throw ValidationException::withMessages(['quantity' => 'This movement type can only deduct stock.']);
        }

        $rawKey = $meta['idempotency_key'] ?? null;
        $key = is_string($rawKey) && trim($rawKey) !== '' ? trim($rawKey) : null;

        try {
            return DB::transaction(function () use ($product, $type, $quantityDelta, $actor, $meta, $allowNegative, $key): InventoryMovement {
                $locked = Product::query()->whereKey($product->id)->lockForUpdate()->firstOrFail();

                if ($key !== null) {
                    $existing = InventoryMovement::query()->where('idempotency_key', $key)->first();

                    if ($existing instanceof InventoryMovement) {
                        if ($existing->product_id !== $locked->id) {
                            throw ValidationException::withMessages([
                                'idempotency_key' => 'This idempotency key was already used for a different product.',
                            ]);
                        }

                        return $existing;
                    }
                }

                if (! $locked->track_inventory) {
                    throw ValidationException::withMessages([
                        'product' => 'Inventory tracking is turned off for this product.',
                    ]);
                }

                $newBalance = $locked->stock_on_hand + $quantityDelta;

                if (! $allowNegative && $newBalance < 0) {
                    throw ValidationException::withMessages([
                        'quantity' => "Not enough stock. Only {$locked->stock_on_hand} {$locked->unit} on hand.",
                    ]);
                }

                if (abs($newBalance) > self::MAX_BALANCE) {
                    throw ValidationException::withMessages(['quantity' => 'Resulting stock is out of range.']);
                }

                $occurredAt = $meta['occurred_at'] ?? now();

                $movement = InventoryMovement::query()->create([
                    'product_id' => $locked->id,
                    'user_id' => $actor->id,
                    'idempotency_key' => $key,
                    'type' => $type,
                    'quantity_delta' => $quantityDelta,
                    'balance_after' => $newBalance,
                    'unit_cost_centavos' => $meta['unit_cost_centavos'] ?? null,
                    'reference_type' => $meta['reference_type'] ?? null,
                    'reference_id' => $meta['reference_id'] ?? null,
                    'notes' => $this->cleanNotes($meta['notes'] ?? null),
                    'occurred_at' => $occurredAt,
                ]);

                $locked->forceFill(['stock_on_hand' => $newBalance])->save();

                $product->setAttribute('stock_on_hand', $newBalance);
                $product->syncOriginalAttribute('stock_on_hand');

                AuditLog::record(
                    'inventory',
                    "stock_{$type}",
                    sprintf('Stock %s for %s: %+d (balance %d).', str_replace('_', ' ', $type), $locked->name, $quantityDelta, $newBalance),
                    $locked,
                    [
                        'product_id' => $locked->id,
                        'movement_id' => $movement->id,
                        'type' => $type,
                        'quantity_delta' => $quantityDelta,
                        'balance_after' => $newBalance,
                    ],
                    causer: $actor,
                );

                return $movement;
            });
        } catch (UniqueConstraintViolationException $exception) {
            // Concurrent request with the same idempotency key won the race: return its movement.
            if ($key !== null) {
                $existing = InventoryMovement::query()->where('idempotency_key', $key)->first();

                if ($existing instanceof InventoryMovement && $existing->product_id === $product->id) {
                    return $existing;
                }
            }

            throw $exception;
        }
    }

    private function cleanNotes(mixed $notes): ?string
    {
        if (! is_string($notes)) {
            return null;
        }

        $trimmed = trim($notes);

        return $trimmed !== '' ? mb_substr($trimmed, 0, 500) : null;
    }
}
