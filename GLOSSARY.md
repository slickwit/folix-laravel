# Folix

Folix helps service businesses manage client intake, service history, and payment summaries.

## Language

**Organization**

A business using Folix to serve its **Clients**.

**Client**

An individual or business served by an **Organization**. Clients may share contact details.

**Archived Client**

A **Client** set aside while their history remains available. The Client must be restored before new services or intake links are added, and payments for existing services can still be recorded.

**IntakeForm**

A configurable set of questions and consent requirements that an **Organization** shares for intake. Draft changes leave the published version available, and the QR link stays the same when an update is published. Closed or expired forms stop accepting submissions, and required consent and signatures must be provided.

**IntakeSubmission**

A completed response to an **IntakeForm** that preserves the questions and consent wording shown to the respondent. A response to an earlier version can be submitted while the form remains open. Staff can link it to a **Client** or correct a mistaken link while retaining who made the change and when. A **Client** can submit the same form again, and corrections become new submissions while the original response stays unchanged.

**Signer**

An individual who provides consent for a **Client**. A Signer may be the Client or a representative whose relationship to the Client is recorded.

**Preset**

An optional set of industry specific templates that an **Organization** can copy and edit. Later changes to a Preset leave existing copies unchanged.

**ServiceRecord**

A record of one service that occurred for a **Client**. A **Client** can have several **ServiceRecords** on the same day. The service date can precede the entry date. Corrections retain the previous values and who made the change. An **IntakeSubmission** alone does not establish that a service occurred.

**Payment**

A record of money received or attempted for a **Client**, including money from a third party. Each **Payment** has a positive amount and one currency, defaulting to the **Organization**'s currency when configured. A **Payment** may relate to one **ServiceRecord** for the same **Client**. A **ServiceRecord** may have several **Payments**.

**Payer**

The person or business that provides the money for a **Payment** on a **Client**'s behalf.

**Payment method**

The means used to make a **Payment**, such as cash or bank transfer.

**Pending Payment**

A **Payment** awaiting confirmation. It can become confirmed or failed.

**Confirmed Payment**

A **Payment** whose receipt has been confirmed on a recorded date. That date determines its reporting period.

**Failed Payment**

A **Payment** attempt that did not succeed.

**Voided Payment**

A **Payment** marked as an erroneous entry. Correcting a confirmed Payment retains who voided it, when, and why, and creates a replacement.

**Received total**

The sum of **Confirmed Payments** in one currency. Pending amounts are shown separately.

**Appointment**

A scheduled or walk-in visit slot for an **Organization**, tracking arrival status (`scheduled`, `checked_in`, `in_progress`, `completed`, `cancelled`, `no_show`), optional linked **Client**, assigned provider, and optional linked **ServiceRecord**. Manual bookings show a non-blocking overlap warning when touching active appointments or unlinked pending online booking requests. Open scheduled appointments past their end time plus grace window display a separate **Past due** indicator so front-desk staff can reconcile forgotten visits retroactively (recording who made the update and when without altering the original scheduled time, never auto-marking missed visits as `no_show`, and keeping today's live waiting queue scoped to today's scheduled date).

**OnlineBookingSetting**

The per-**Organization** configuration for the public `/book/{slug}` storefront, including booking mode (`request` or `instant`), weekly hours and breaks, blocked dates, `allow_overlapping_bookings` (default `false`), concurrency cap, symmetric buffer minutes, notice window, and `max_advance_days`.

**OnlineBookingRequest**

A client-submitted booking request or instant booking created through `/book/{slug}`. Stores a unique reference code, immutable service/price/duration snapshots, source channel, optional linked **Appointment**, and review status (`pending`, `confirmed`, `rescheduled`, `expired`, `declined`, `cancelled`).
