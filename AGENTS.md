# Folix Domain Conventions

- Keep the shared product core industry-agnostic. Use `Organization` for a tenant/business, `Client` for its customer, `IntakeForm` and `IntakeSubmission` for configurable intake, `Visit` or `ServiceRecord` for service history, and `Payment` for payment summaries.
- Do not introduce `Clinic`, `Patient`, medical, or dental terminology into shared models, migrations, route names, or base layouts.
- Scope tenant-owned records by `organization_id` through the `BelongsToOrganization` concern. Resolve the active organization in request middleware before querying tenant-owned models; unauthenticated public flows must validate their opaque form token and establish the organization context before accessing tenant data.
- Keep industry-specific fields in structured `metadata` and put vertical behavior in isolated modules under `app/Modules/<Vertical>` with matching UI under `resources/js/Components/Modules/<Vertical>`.
- The first vertical is the optional `Dental` preset. Dental-specific UI and rules belong in that module and must not become assumptions in the shared core.
- Use ULIDs or UUIDs for public-facing identifiers such as intake links. Internal numeric keys must not be exposed in public URLs.
- Use pnpm for JavaScript dependency installation and scripts; commit `pnpm-lock.yaml` and do not add npm or Yarn lockfiles.
