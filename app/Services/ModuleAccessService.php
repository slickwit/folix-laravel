<?php

namespace App\Services;

use App\Models\Organization;
use App\Models\User;
use App\Modules\Dental\DentalPreset;
use App\Support\AuditLog;
use App\Support\OrganizationContext;
use App\Support\WorkspaceOrganization;
use Illuminate\Validation\ValidationException;

/**
 * Centralized registry, entitlement checking, and toggling for Included & Pro Add-On modules.
 */
final class ModuleAccessService
{
    public const MODULE_DENTAL = 'dental';

    public const MODULE_THIRD_PARTY_PAYERS = 'third_party_payers';

    public const MODULE_COMMUNICATION_LOG = 'communication_log';

    public const MODULE_RETAIL_INVENTORY = 'retail_inventory';

    public const MODULE_COUNTER_CHECKOUT = 'counter_checkout';

    public const MODULE_DESKTOP_TERMINAL = 'desktop_terminal';

    /**
     * @return array<string, array{key: string, name: string, tagline: string, description: string, industry_hint: string, highlights: list<string>, icon: string, tier: string, tier_badge: string, availability: string, requires: list<string>}>
     */
    public function definitions(): array
    {
        /** @var array<string, array{key: string, name: string, tagline: string, description: string, industry_hint: string, highlights: list<string>, icon: string, tier: string, tier_badge: string, availability: string, requires: list<string>}> $modules */
        $modules = config('folix_modules.modules', []);

        return $modules;
    }

    public function isKnownModule(string $key): bool
    {
        return array_key_exists($key, $this->definitions());
    }

    /**
     * @return list<string>
     */
    public function addonKeys(): array
    {
        $keys = [];
        foreach ($this->definitions() as $key => $definition) {
            if ($definition['tier'] === 'addon') {
                $keys[] = $key;
            }
        }

        return $keys;
    }

    /**
     * @return list<string>
     */
    public function defaultEntitledAddonKeys(): array
    {
        $raw = config('folix_modules.default_entitled_addons', []);
        if (! is_array($raw)) {
            return [];
        }

        $knownAddons = $this->addonKeys();
        $result = [];

        foreach ($raw as $key) {
            if (is_string($key) && in_array($key, $knownAddons, true) && ! in_array($key, $result, true)) {
                $result[] = $key;
            }
        }

        return $this->orderByRegistry($result);
    }

    /**
     * @return list<string>
     */
    public function defaultEnabledModuleKeys(): array
    {
        $raw = config('folix_modules.default_enabled_modules', []);
        if (! is_array($raw)) {
            return [];
        }

        $definitions = $this->definitions();
        $defaultAddons = $this->defaultEntitledAddonKeys();
        $result = [];

        foreach ($raw as $key) {
            if (! is_string($key) || in_array($key, $result, true)) {
                continue;
            }

            $definition = $definitions[$key] ?? null;
            if ($definition === null) {
                continue;
            }

            if ($definition['tier'] === 'included' || in_array($key, $defaultAddons, true)) {
                $result[] = $key;
            }
        }

        return $this->orderByRegistry($result);
    }

    /**
     * @return list<string>
     */
    public function entitledAddonKeys(Organization $organization): array
    {
        $raw = $organization->entitled_modules;
        if (! is_array($raw)) {
            return [];
        }

        $knownAddons = $this->addonKeys();
        $result = [];

        foreach ($raw as $key) {
            if (is_string($key) && in_array($key, $knownAddons, true) && ! in_array($key, $result, true)) {
                $result[] = $key;
            }
        }

        return $result;
    }

    /**
     * @return list<string>
     */
    public function entitledModuleKeys(Organization $organization): array
    {
        $addons = $this->entitledAddonKeys($organization);
        $keys = [];

        foreach ($this->definitions() as $key => $definition) {
            if ($definition['tier'] === 'included' || in_array($key, $addons, true)) {
                $keys[] = $key;
            }
        }

        return $keys;
    }

    public function isEntitled(Organization $organization, string $key): bool
    {
        $definition = $this->definitions()[$key] ?? null;
        if ($definition === null) {
            return false;
        }

        if ($definition['tier'] === 'included') {
            return true;
        }

        return in_array($key, $this->entitledAddonKeys($organization), true);
    }

    public function isEnabledRaw(Organization $organization, string $key): bool
    {
        if (! $this->isKnownModule($key)) {
            return false;
        }

        if ($key === self::MODULE_THIRD_PARTY_PAYERS) {
            return (bool) $organization->accepts_third_party_payers;
        }

        $enabled = $organization->enabled_modules;
        if (! is_array($enabled)) {
            if ($key === self::MODULE_DENTAL) {
                return WorkspaceOrganization::presetKeyFor($organization) === DentalPreset::KEY;
            }

            return false;
        }

        return in_array($key, $enabled, true);
    }

    /**
     * @param  list<string>  $visited
     */
    public function isActive(Organization $organization, string $key, array $visited = []): bool
    {
        if (in_array($key, $visited, true)) {
            return false;
        }

        $definition = $this->definitions()[$key] ?? null;
        if ($definition === null) {
            return false;
        }

        if (! $this->isEntitled($organization, $key) || ! $this->isEnabledRaw($organization, $key)) {
            return false;
        }

        $visited[] = $key;
        foreach ($definition['requires'] as $requiredKey) {
            if (! $this->isActive($organization, $requiredKey, $visited)) {
                return false;
            }
        }

        return true;
    }

    /**
     * @return list<string>
     */
    public function activeModuleKeys(Organization $organization): array
    {
        $active = [];
        foreach (array_keys($this->definitions()) as $key) {
            if ($this->isActive($organization, $key)) {
                $active[] = $key;
            }
        }

        return $active;
    }

    /**
     * @return list<array<string, mixed>>
     */
    public function catalogFor(Organization $organization): array
    {
        $definitions = $this->definitions();
        $cards = [];

        foreach ($definitions as $key => $definition) {
            $isEntitled = $this->isEntitled($organization, $key);
            $isEnabled = $this->isEnabledRaw($organization, $key);
            $isActive = $this->isActive($organization, $key);

            $missingRequirements = [];
            foreach ($definition['requires'] as $requiredKey) {
                if (! $this->isActive($organization, $requiredKey)) {
                    $missingRequirements[] = [
                        'key' => $requiredKey,
                        'name' => $definitions[$requiredKey]['name'] ?? $requiredKey,
                    ];
                }
            }

            $cards[] = [
                'key' => $key,
                'name' => $definition['name'],
                'tagline' => $definition['tagline'],
                'description' => $definition['description'],
                'industry_hint' => $definition['industry_hint'],
                'highlights' => $definition['highlights'],
                'icon' => $definition['icon'],
                'tier' => $definition['tier'],
                'tier_badge' => $definition['tier_badge'],
                'availability' => $definition['availability'],
                'requires' => $definition['requires'],
                'is_entitled' => $isEntitled,
                'is_enabled' => $isEnabled,
                'is_active' => $isActive,
                'missing_requirements' => $missingRequirements,
            ];
        }

        return $cards;
    }

    /**
     * @return list<array{key: string, name: string, tagline: string, availability: string, requires: list<string>}>
     */
    public function addonCatalog(): array
    {
        $items = [];
        foreach ($this->definitions() as $key => $definition) {
            if ($definition['tier'] !== 'addon') {
                continue;
            }

            $items[] = [
                'key' => $key,
                'name' => $definition['name'],
                'tagline' => $definition['tagline'],
                'availability' => $definition['availability'],
                'requires' => $definition['requires'],
            ];
        }

        return $items;
    }

    /**
     * @return list<string>
     */
    public function toggleForOrganization(
        Organization $organization,
        string $key,
        bool $enabled,
        User $actor,
    ): array {
        $definitions = $this->definitions();
        $definition = $definitions[$key] ?? null;

        if ($definition === null) {
            throw ValidationException::withMessages([
                'module' => 'Unknown module key.',
            ]);
        }

        if ($enabled && ! $this->isEntitled($organization, $key)) {
            abort(403, 'This module is not included in your current plan.');
        }

        if ($enabled) {
            foreach ($definition['requires'] as $requiredKey) {
                if (! $this->isActive($organization, $requiredKey)) {
                    $requiredName = $definitions[$requiredKey]['name'] ?? $requiredKey;
                    throw ValidationException::withMessages([
                        'module' => "Enable {$requiredName} before turning on {$definition['name']}.",
                    ]);
                }
            }
        }

        $nextEnabled = $this->hydratedEnabledKeys($organization);

        if ($enabled) {
            if (! in_array($key, $nextEnabled, true)) {
                $nextEnabled[] = $key;
            }
        } else {
            $toDisable = $this->collectDependentKeys($key);
            $nextEnabled = array_values(array_filter(
                $nextEnabled,
                static fn (string $entry): bool => ! in_array($entry, $toDisable, true),
            ));
        }

        $updates = [
            'enabled_modules' => $this->orderByRegistry($nextEnabled),
        ];

        if ($key === self::MODULE_THIRD_PARTY_PAYERS) {
            $updates['accepts_third_party_payers'] = $enabled;
        }

        $organization->forceFill($updates)->save();

        $activeModules = $this->activeModuleKeys($organization);

        AuditLog::record(
            'organization',
            'module_toggled',
            ($enabled ? 'Enabled' : 'Disabled')." module: {$definition['name']}.",
            $organization,
            [
                'module' => $key,
                'enabled' => $enabled,
                'active_modules' => $activeModules,
            ],
            causer: $actor,
        );

        return $activeModules;
    }

    /**
     * Keep enabled_modules in sync when accepts_third_party_payers changes from Organization Settings or onboarding.
     */
    public function syncThirdPartyPayerModule(Organization $organization, bool $accepts): void
    {
        $raw = $organization->enabled_modules;
        if (! is_array($raw)) {
            return;
        }

        $enabled = array_values(array_filter($raw, static fn (mixed $entry): bool => is_string($entry)));
        $hasKey = in_array(self::MODULE_THIRD_PARTY_PAYERS, $enabled, true);
        if ($accepts && ! $hasKey) {
            $enabled[] = self::MODULE_THIRD_PARTY_PAYERS;
            $organization->forceFill(['enabled_modules' => $this->orderByRegistry($enabled)])->save();
        } elseif (! $accepts && $hasKey) {
            $enabled = array_values(array_filter(
                $enabled,
                static fn (string $entry): bool => $entry !== self::MODULE_THIRD_PARTY_PAYERS,
            ));
            $organization->forceFill(['enabled_modules' => $this->orderByRegistry($enabled)])->save();
        }
    }

    /**
     * Ensure preset-specific included modules (such as Dental FDI Charting) are enabled during onboarding
     * when enabled_modules was already initialized with platform defaults during provisioning.
     */
    public function syncPresetDefaultModules(Organization $organization, string $presetKey): void
    {
        if ($presetKey !== DentalPreset::KEY) {
            return;
        }

        $raw = $organization->enabled_modules;
        if (! is_array($raw)) {
            return;
        }

        $enabled = array_values(array_filter($raw, static fn (mixed $entry): bool => is_string($entry)));
        if (! in_array(self::MODULE_DENTAL, $enabled, true)) {
            $enabled[] = self::MODULE_DENTAL;
            $organization->forceFill(['enabled_modules' => $this->orderByRegistry($enabled)])->save();
        }
    }

    /**
     * Super Admin grant/revoke Pro Add-On entitlements for an organization.
     *
     * @param  list<string>  $addonKeys
     * @return list<string>
     */
    public function updateEntitlements(
        Organization $organization,
        array $addonKeys,
        User $actor,
    ): array {
        $knownAddons = $this->addonKeys();
        $normalized = [];

        foreach ($addonKeys as $key) {
            if (! in_array($key, $knownAddons, true)) {
                throw ValidationException::withMessages([
                    'entitled_modules' => "Unknown add-on module: {$key}.",
                ]);
            }

            if (! in_array($key, $normalized, true)) {
                $normalized[] = $key;
            }
        }

        $normalized = $this->orderByRegistry($normalized);
        $previous = $this->entitledAddonKeys($organization);
        $granted = array_values(array_diff($normalized, $previous));
        $revoked = array_values(array_diff($previous, $normalized));

        $updates = [
            'entitled_modules' => $normalized,
        ];

        if ($revoked !== [] && is_array($organization->enabled_modules)) {
            $toDisable = [];
            foreach ($revoked as $revokedKey) {
                $toDisable = array_merge($toDisable, $this->collectDependentKeys($revokedKey));
            }
            $toDisable = array_values(array_unique($toDisable));

            $updates['enabled_modules'] = $this->orderByRegistry(array_values(array_filter(
                $organization->enabled_modules,
                static fn (mixed $entry): bool => is_string($entry) && ! in_array($entry, $toDisable, true),
            )));
        }

        $organization->forceFill($updates)->save();

        app(OrganizationContext::class)->run($organization->id, static function () use ($organization, $previous, $normalized, $granted, $revoked, $actor): void {
            AuditLog::record(
                'organization',
                'module_entitlements_updated',
                "Updated Pro module entitlements for {$organization->name}.",
                $organization,
                [
                    'before' => $previous,
                    'after' => $normalized,
                    'granted' => $granted,
                    'revoked' => $revoked,
                ],
                causer: $actor,
            );
        });

        return $normalized;
    }

    /**
     * Hydrate current enabled module keys including legacy defaults when enabled_modules is null.
     *
     * @return list<string>
     */
    private function hydratedEnabledKeys(Organization $organization): array
    {
        $enabled = [];

        foreach (array_keys($this->definitions()) as $key) {
            if ($this->isEnabledRaw($organization, $key)) {
                $enabled[] = $key;
            }
        }

        return $enabled;
    }

    /**
     * Collect a module key plus any modules that transitively require it.
     *
     * @return list<string>
     */
    private function collectDependentKeys(string $key): array
    {
        $collected = [$key];
        $definitions = $this->definitions();
        $changed = true;

        while ($changed) {
            $changed = false;
            foreach ($definitions as $candidateKey => $definition) {
                if (in_array($candidateKey, $collected, true)) {
                    continue;
                }

                foreach ($definition['requires'] as $requiredKey) {
                    if (in_array($requiredKey, $collected, true)) {
                        $collected[] = $candidateKey;
                        $changed = true;
                        break;
                    }
                }
            }
        }

        return $collected;
    }

    /**
     * @param  list<string>  $keys
     * @return list<string>
     */
    private function orderByRegistry(array $keys): array
    {
        $unique = array_values(array_unique($keys));
        $ordered = [];

        foreach (array_keys($this->definitions()) as $knownKey) {
            if (in_array($knownKey, $unique, true)) {
                $ordered[] = $knownKey;
            }
        }

        return $ordered;
    }
}
