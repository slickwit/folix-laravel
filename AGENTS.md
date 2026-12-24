# Folix Domain Conventions

- Keep the shared product core industry-agnostic. Use `Organization` for a tenant/business, `Client` for its customer, `IntakeForm` and `IntakeSubmission` for configurable intake, `Visit` or `ServiceRecord` for service history, and `Payment` for payment summaries.
- Do not introduce `Clinic`, `Patient`, medical, or dental terminology into shared models, migrations, route names, or base layouts.
- Scope tenant-owned records by `organization_id` through the `BelongsToOrganization` concern. Resolve the active organization in request middleware before querying tenant-owned models; unauthenticated public flows must validate their opaque form token and establish the organization context before accessing tenant data.
- Role and permission checks use `spatie/laravel-permission` in `teams` mode keyed by `organization_id` (ULID). Always synchronize the active team via `OrganizationContext` / `PermissionRegistrar::setPermissionsTeamId($organizationId)` and clear cached user `roles`/`permissions` relations when switching organizations so permissions never bleed across tenants.
- Store all private tenant files (intake signatures and client attachments) with `spatie/laravel-medialibrary` on private disks (never `public/storage`). Never expose `$media->getUrl()` for private files; always serve them through authenticated, organization-scoped controller routes that resolve the parent model through `BelongsToOrganization` and verify the `Media` item belongs to that parent record.
- Audit trail events use `spatie/laravel-activitylog` (`App\Models\Activity` via `App\Support\AuditLog`), scoped by `organization_id` through `BelongsToOrganization`. Never store raw signature base64 strings, invite tokens, passwords, or full sensitive intake answer payloads in `activity_log.properties`.
- Keep industry-specific fields in structured `metadata` and put vertical behavior in isolated modules under `app/Modules/<Vertical>` with matching UI under `resources/js/Components/Modules/<Vertical>`.
- The first vertical is the optional `Dental` preset. Dental-specific UI and rules belong in that module and must not become assumptions in the shared core.
- Use ULIDs or UUIDs for public-facing identifiers such as intake links. Internal numeric keys must not be exposed in public URLs.
- Place domain and multi-step business logic inside `app/Services/` (do not create domain folders like `Billing`, `Intake`, or `Records` under `app/Actions/`; only Fortify's auth hooks remain in `app/Actions/Fortify/`).
- Use pnpm for JavaScript dependency installation and scripts; commit `pnpm-lock.yaml` and do not add npm or Yarn lockfiles.
- Before finishing any frontend or full-stack task, always run `pnpm run types:check`, `pnpm run lint`, and `pnpm build` (or `pnpm run check && pnpm build`) alongside `php artisan test`.

## UI & Layout Conventions
- Always extend Laravel's built-in `AppLayout` (`AppSidebarLayout`) and existing `resources/js/components/ui/*` shadcn/ui primitives. Do NOT create parallel workspace layouts or duplicate UI primitives when a starter component already exists.
- **shadcn/ui-First:** Always check `resources/js/components/ui/` first and use installed shadcn/ui components (`Dialog`, `AlertDialog`, `Alert`, `Select`, `Popover`, `Tooltip`, `Badge`, `Switch`, `Tabs`, `Separator`, `Checkbox`, `Skeleton`, etc.) instead of hand-rolling raw HTML `<select>`, custom modal `<div>`s, or browser `confirm()` dialogs. When a new UI pattern benefits from an official shadcn primitive not yet installed, install it cleanly via `pnpm dlx shadcn@latest add <component>` (keeping filenames lowercase kebab-case).
- Keep all authenticated routes (including `routes/settings.php`) behind the active organization middleware so sidebar branding and preset navigation stay consistent across every page.
- Styling uses Tailwind CSS + shadcn/ui CSS variables (`app.css`). Change look-and-feel by updating design tokens and shared component styles rather than hardcoding one-off color themes per page.
- **Navigable Links (Middle-Click / New-Tab Support):** Any UI element that navigates to a record, detail view, or inspectable item must render as a real `<Link>` (or `<Button asChild><Link href={...}>`) rather than a `<button onClick={...}>` so browser wheel-click and right-click → *Open in new tab* always work. Even when an unmodified left-click opens an in-page drawer/modal, back it with a real `href` (e.g., `?inspect=<id>`).
- **Misclick Protection & Toast Undo:** High-impact or one-click state-changing actions (e.g., confirming payments, marking follow-ups done, voiding/archiving) must either open a confirmation dialog before submitting or provide a toast **Undo** action (`flash.toast.action`) so users can recover immediately from accidental clicks.

===

<laravel-boost-guidelines>
=== foundation rules ===

# Laravel Boost Guidelines

## Foundational Context

This application is a Laravel application running on PHP 8.4. Always use the APIs that match the installed major version of each package — do not assume a version.

Before relying on a package's API, confirm its installed version:
- PHP packages: run `composer show --direct` to list direct dependencies with versions, or `composer show <vendor/package>` for a single package.
- JS packages: check `package.json` for the installed versions.

## Skills Activation

This project has domain-specific skills available in `**/skills/**`. You MUST activate the relevant skill whenever you work in that domain — don't wait until you're stuck.

## Conventions

- You must follow all existing code conventions used in this application. When creating or editing a file, check sibling files for the correct structure, approach, and naming.
- Use descriptive names for variables and methods. For example, `isRegisteredForDiscounts`, not `discount()`.
- Check for existing components to reuse before writing a new one.

## Verification Scripts

- Do not create verification scripts or tinker when tests cover that functionality and prove they work. Unit and feature tests are more important.

## Application Structure & Architecture

- Stick to existing directory structure; don't create new base folders without approval.
- Do not change the application's dependencies without approval.

## Frontend Bundling

- If a frontend change doesn't show in the UI or you get a "Unable to locate file in Vite manifest" error, run `pnpm run build` or ask the user to run `pnpm run dev` or `composer run dev`.

## Documentation Files

- You must only create documentation files if explicitly requested by the user.

=== boost rules ===

# Laravel Boost

## Tools

- Laravel Boost is an MCP server with tools designed specifically for this application. Prefer Boost tools over manual alternatives like shell commands or file reads.
- Use `database-query` to run read-only queries against the database instead of writing raw SQL in tinker.
- Use `database-schema` to inspect table structure before writing migrations or models.
- Use `get-absolute-url` to resolve the correct scheme, domain, and port for project URLs. Always use this before sharing a URL with the user.
- Use `browser-logs` to read browser logs, errors, and exceptions. Only recent logs are useful, ignore old entries.

## Searching Documentation (IMPORTANT)

- Use `search-docs` before changes that depend on Laravel ecosystem APIs, behavior, configuration, or version-specific syntax. Skip it for copy-only edits and other changes where package documentation is irrelevant. Reuse sufficient results already in context instead of searching again.
- Pass a `packages` array to scope results when you know which packages are relevant.
- Use multiple broad, topic-based queries: `['rate limiting', 'routing rate limiting', 'routing']`. Expect the most relevant results first.
- Do not add package names to queries because package info is already shared. Use `test resource table`, not `filament 4 test resource table`.

### Search Syntax

1. Use words for auto-stemmed AND logic: `rate limit` matches both "rate" AND "limit".
2. Use `"quoted phrases"` for exact position matching: `"infinite scroll"` requires adjacent words in order.
3. Combine words and phrases for mixed queries: `middleware "rate limit"`.
4. Use multiple queries for OR logic: `queries=["authentication", "middleware"]`.

## Artisan

- Run Artisan commands directly via the command line (e.g., `php artisan route:list`). Use `php artisan list` to discover available commands and `php artisan [command] --help` to check parameters.
- Inspect routes with `php artisan route:list`. Filter with: `--method=GET`, `--name=users`, `--path=api`, `--except-vendor`, `--only-vendor`.
- Read configuration values using dot notation: `php artisan config:show app.name`, `php artisan config:show database.default`. Or read config files directly from the `config/` directory.

## Tinker

- Execute PHP in app context for debugging and testing code. Do not create models without user approval, prefer tests with factories instead. Prefer existing Artisan commands over custom tinker code.
- Always use single quotes to prevent shell expansion: `php artisan tinker --execute 'Your::code();'`
  - Double quotes for PHP strings inside: `php artisan tinker --execute 'User::where("active", true)->count();'`

=== php rules ===

# PHP

- Always use curly braces for control structures, even for single-line bodies.
- Use PHP 8 constructor property promotion: `public function __construct(public GitHub $github) { }`. Do not leave empty zero-parameter `__construct()` methods unless the constructor is private.
- Use explicit return type declarations and type hints for all method parameters: `function isAccessible(User $user, ?string $path = null): bool`
- Use TitleCase for Enum keys: `FavoritePerson`, `BestLake`, `Monthly`.
- Prefer PHPDoc blocks over inline comments. Only add inline comments for exceptionally complex logic.
- Use array shape type definitions in PHPDoc blocks.

=== deployments rules ===

# Deployment

- Laravel can be deployed using [Laravel Cloud](https://cloud.laravel.com/), which is the fastest way to deploy and scale production Laravel applications.
- Activate the `deploying-to-cloud` skill whenever deploying to Laravel Cloud, configuring Cloud environments or resources, using the Cloud CLI, or troubleshooting Cloud deployments.

=== tests rules ===

# Test Enforcement

- Add or update tests for behavior and logic changes when a test provides meaningful regression coverage.
- Pure copy, styling, and layout-only changes do not require new or updated tests.
- When test coverage applies, run the affected tests and ensure they pass.
- Test the changed behavior and its important failure modes, but do not add tests beyond them.
- Read the `testing-best-practices` skill before writing tests.

=== inertia-laravel/core rules ===

# Inertia

- Inertia creates fully client-side rendered SPAs without modern SPA complexity, leveraging existing server-side patterns.
- Components live in `resources/js/Pages` (unless specified in `vite.config.js`). Use `Inertia::render()` for server-side routing instead of Blade views.
- ALWAYS use `search-docs` tool for version-specific Inertia documentation and updated code examples.
- IMPORTANT: Activate `inertia-react-development` when working with Inertia client-side patterns.

# Inertia v3

- Use all Inertia features from v1, v2, and v3. Check the documentation before making changes to ensure the correct approach.
- New v3 features: standalone HTTP requests (`useHttp` hook), optimistic updates with automatic rollback, layout props (`useLayoutProps` hook), instant visits, simplified SSR via `@inertiajs/vite` plugin, custom exception handling for error pages.
- Carried over from v2: deferred props, infinite scroll, merging props, polling, prefetching, once props, flash data.
- When using deferred props, add an empty state with a pulsing or animated skeleton.
- Axios has been removed. Use the built-in XHR client with interceptors, or install Axios separately if needed.
- `Inertia::lazy()` / `LazyProp` has been removed. Use `Inertia::optional()` instead.
- Prop types (`Inertia::optional()`, `Inertia::defer()`, `Inertia::merge()`) work inside nested arrays with dot-notation paths.
- SSR works automatically in Vite dev mode with `@inertiajs/vite` - no separate Node.js server needed during development.
- Event renames: `invalid` is now `httpException`, `exception` is now `networkError`.
- `router.cancel()` replaced by `router.cancelAll()`.
- The `future` configuration namespace has been removed - all v2 future options are now always enabled.

=== laravel/core rules ===

# Do Things the Laravel Way

- Use `php artisan make:` commands to create new files (i.e. migrations, controllers, models, etc.). You can list available Artisan commands using `php artisan list` and check their parameters with `php artisan [command] --help`.
- If you're creating a generic PHP class, use `php artisan make:class`.
- Pass `--no-interaction` to all Artisan commands to ensure they work without user input. You should also pass the correct `--options` to ensure correct behavior.

### Model Creation

- When creating new models, create useful factories and seeders for them too. Ask the user if they need any other things, using `php artisan make:model --help` to check the available options.

## APIs & Eloquent Resources

- For APIs, default to using Eloquent API Resources and API versioning unless existing API routes do not, then you should follow existing application convention.

## URL Generation

- When generating links to other pages, prefer named routes and the `route()` function.

## Testing

- When creating models for tests, use the factories for the models. Check if the factory has custom states that can be used before manually setting up the model.
- Faker: Use methods such as `$this->faker->word()` or `fake()->randomDigit()`. Follow existing conventions whether to use `$this->faker` or `fake()`.
- When creating tests, make use of `php artisan make:test [options] {name}` to create a feature test, and pass `--unit` to create a unit test. Most tests should be feature tests.

=== wayfinder/core rules ===

# Laravel Wayfinder

Use Wayfinder to generate TypeScript functions for Laravel routes. Import from `@/actions/` (controllers) or `@/routes/` (named routes).

=== pint/core rules ===

# Laravel Pint Code Formatter

- If you have modified any PHP files, you must run `vendor/bin/pint --dirty --format agent` before finalizing changes to ensure your code matches the project's expected style.
- Do not run `vendor/bin/pint --test --format agent`, simply run `vendor/bin/pint --format agent` to fix any formatting issues.

=== phpunit/core rules ===

# PHPUnit

- This project uses PHPUnit. Create tests with `php artisan make:test --phpunit {name}`.
- Do not include the test suite directory in `{name}`. Use `SomeFeatureTest`, not `Feature/SomeFeatureTest`.
- Read the `testing-best-practices` skill for guidance on coverage, naming, structure, dependency isolation, and review.

## Running Tests

- Run the narrowest set of tests that covers the change. Pass a file path or `--filter=testName` to `php artisan test --compact`.
- Rerun a test after each change to it.
- Run `vendor/bin/phpunit` to call the test runner directly. It accepts the same file path and `--filter=testName` arguments.

=== inertia-react/core rules ===

# Inertia + React

- IMPORTANT: Activate `inertia-react-development` when working with Inertia React client-side patterns.
- All files and folders under `resources/js/pages`, `resources/js/components`, and `resources/js/layouts` MUST use lowercase **kebab-case** filenames and paths (e.g., `resources/js/pages/workspace/check-ins/index.tsx`, `resources/js/components/intake-qr-dialog.tsx`, `resources/js/layouts/app-layout.tsx`). Keep React component symbols inside files in PascalCase, and ensure all `Inertia::render(...)` and test `->component(...)` paths match the lowercase kebab-case paths.
- Store non-critical frontend-only UI preferences (theme, content width, table density, etc.) in `resources/js/stores/use-ui-preferences-store.ts` using Zustand's `persist` middleware (`folix-ui-preferences`) instead of scattering separate `localStorage` keys/hooks.
- Use `react-hook-form` + `zod` + shadcn `Form` (`resources/js/components/ui/form.tsx`), bridged with Inertia `router.post` / `router.patch` and `resources/js/lib/inertia-form-errors.ts` (`applyInertiaFormErrors`), for all new or updated forms requiring validation.

</laravel-boost-guidelines>
