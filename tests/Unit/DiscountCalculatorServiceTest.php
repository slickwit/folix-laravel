<?php

namespace Tests\Unit;

use App\Services\DiscountCalculatorService;
use InvalidArgumentException;
use PHPUnit\Framework\TestCase;

class DiscountCalculatorServiceTest extends TestCase
{
    private DiscountCalculatorService $service;

    protected function setUp(): void
    {
        parent::setUp();
        $this->service = new DiscountCalculatorService;
    }

    public function test_none_discount_returns_gross_as_net(): void
    {
        $result = $this->service->calculate(150000, 'none', null, true, 'OSCA-123', 'promo');

        $this->assertSame(150000, $result['gross_amount_minor']);
        $this->assertSame('none', $result['discount_type']);
        $this->assertSame(0, $result['vat_exempt_amount_minor']);
        $this->assertSame(0, $result['discount_amount_minor']);
        $this->assertSame(150000, $result['net_amount_minor']);
        $this->assertFalse($result['is_vat_exempt_applied']);
        $this->assertNull($result['discount_id_number']);
        $this->assertNull($result['discount_reason']);
    }

    public function test_non_vat_senior_and_pwd_apply_straight_20_percent(): void
    {
        $senior = $this->service->calculate(100000, 'senior_citizen', null, false, 'SC-001');
        $pwd = $this->service->calculate(100000, 'pwd', null, false, 'PWD-002');

        foreach ([$senior, $pwd] as $result) {
            $this->assertSame(100000, $result['gross_amount_minor']);
            $this->assertSame(20.0, $result['discount_value']);
            $this->assertSame(0, $result['vat_exempt_amount_minor']);
            $this->assertSame(20000, $result['discount_amount_minor']);
            $this->assertSame(80000, $result['net_amount_minor']);
            $this->assertFalse($result['is_vat_exempt_applied']);
        }

        $this->assertSame('SC-001', $senior['discount_id_number']);
        $this->assertSame('PWD-002', $pwd['discount_id_number']);
    }

    public function test_vat_registered_sc_and_pwd_remove_vat_then_apply_20_percent(): void
    {
        // ₱1,120.00 gross -> ₱1,000.00 base (-₱120.00 VAT) -> -₱200.00 discount -> ₱800.00 net
        $exact = $this->service->calculate(112000, 'senior_citizen', null, true, 'SC-999');

        $this->assertSame(112000, $exact['gross_amount_minor']);
        $this->assertSame(100000, $exact['vat_exempt_base_minor']);
        $this->assertSame(12000, $exact['vat_exempt_amount_minor']);
        $this->assertSame(20000, $exact['discount_amount_minor']);
        $this->assertSame(80000, $exact['net_amount_minor']);
        $this->assertTrue($exact['is_vat_exempt_applied']);

        // ₱500.00 gross -> 50000 / 1.12 = 44642.857... -> 44643 base (5357 VAT) -> 8929 discount -> 35714 net
        $fiveHundred = $this->service->calculate(50000, 'pwd', null, true);

        $this->assertSame(44643, $fiveHundred['vat_exempt_base_minor']);
        $this->assertSame(5357, $fiveHundred['vat_exempt_amount_minor']);
        $this->assertSame(8929, $fiveHundred['discount_amount_minor']);
        $this->assertSame(35714, $fiveHundred['net_amount_minor']);

        // ₱1,500.00 gross -> 150000 / 1.12 = 133928.571... -> 133929 base (16071 VAT) -> 26786 discount -> 107143 net
        $fifteenHundred = $this->service->calculate(150000, 'senior_citizen', null, true);

        $this->assertSame(133929, $fifteenHundred['vat_exempt_base_minor']);
        $this->assertSame(16071, $fifteenHundred['vat_exempt_amount_minor']);
        $this->assertSame(26786, $fifteenHundred['discount_amount_minor']);
        $this->assertSame(107143, $fifteenHundred['net_amount_minor']);
    }

    public function test_fixed_and_percentage_discounts(): void
    {
        $fixed = $this->service->calculate(100000, 'fixed', 250.50, true, 'IGNORE-ME', 'Holiday promo');
        $this->assertSame(25050, $fixed['discount_amount_minor']);
        $this->assertSame(74950, $fixed['net_amount_minor']);
        $this->assertSame(0, $fixed['vat_exempt_amount_minor']);
        $this->assertNull($fixed['discount_id_number']);
        $this->assertSame('Holiday promo', $fixed['discount_reason']);

        $pct = $this->service->calculate(12345, 'percentage', 15, false, null, 'VIP');
        $this->assertSame(1852, $pct['discount_amount_minor']);
        $this->assertSame(10493, $pct['net_amount_minor']);
        $this->assertSame('VIP', $pct['discount_reason']);
    }

    public function test_rejects_out_of_bounds_fixed_and_percentage_values(): void
    {
        $this->expectException(InvalidArgumentException::class);
        $this->service->calculate(50000, 'fixed', 600, false);
    }

    public function test_rejects_percentage_over_100(): void
    {
        $this->expectException(InvalidArgumentException::class);
        $this->service->calculate(50000, 'percentage', 105, false);
    }
}
