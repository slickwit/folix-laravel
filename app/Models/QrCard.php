<?php

namespace App\Models;

use App\Models\Concerns\BelongsToOrganization;
use Illuminate\Database\Eloquent\Concerns\HasUlids;
use Illuminate\Database\Eloquent\Model;

class QrCard extends Model
{
    use BelongsToOrganization, HasUlids;

    public const TYPE_INTAKE = 'intake';

    public const TYPE_PAYMENT = 'payment';

    public const TYPE_LINK = 'link';

    public const TYPE_WIFI = 'wifi';

    /**
     * @var list<string>
     */
    public const TYPES = [
        self::TYPE_INTAKE,
        self::TYPE_PAYMENT,
        self::TYPE_LINK,
        self::TYPE_WIFI,
    ];

    public const LOGO_TOP_CENTER = 'top_center';

    public const LOGO_TOP_LEFT = 'top_left';

    public const LOGO_CENTER_QR = 'center_qr';

    public const LOGO_HIDDEN = 'hidden';

    /**
     * @var list<string>
     */
    public const LOGO_POSITIONS = [
        self::LOGO_TOP_CENTER,
        self::LOGO_TOP_LEFT,
        self::LOGO_CENTER_QR,
        self::LOGO_HIDDEN,
    ];

    public const PRINT_SIZE_A6 = 'a6';

    public const PRINT_SIZE_A5 = 'a5';

    public const PRINT_SIZE_A4 = 'a4';

    /**
     * @var list<string>
     */
    public const PRINT_SIZES = [
        self::PRINT_SIZE_A6,
        self::PRINT_SIZE_A5,
        self::PRINT_SIZE_A4,
    ];

    /**
     * @var list<string>
     */
    public const WIFI_SECURITIES = [
        'WPA',
        'WEP',
        'nopass',
    ];

    protected $fillable = [
        'type',
        'title',
        'subtitle',
        'footer_note',
        'payload',
        'wifi_ssid',
        'wifi_password',
        'wifi_security',
        'logo_position',
        'accent_color',
        'print_size',
        'show_org_name',
        'show_slogan',
        'show_phone',
        'is_default_intake',
        'sort_order',
    ];

    /**
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return [
            'show_org_name' => 'boolean',
            'show_slogan' => 'boolean',
            'show_phone' => 'boolean',
            'is_default_intake' => 'boolean',
            'sort_order' => 'integer',
        ];
    }
}
