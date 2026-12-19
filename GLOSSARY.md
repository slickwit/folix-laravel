# Folix

Folix helps service businesses manage client intake, service history, and payment summaries.

## Language

**Organization**

A business using Folix to serve its **Clients**.

**Client**

An individual or business served by an **Organization**. Clients may share contact details.

**Archived Client**

A **Client** set aside while their intake, service, and payment history remains available.

**IntakeForm**

A configurable set of questions and optional consent requirements that an **Organization** shares for intake. Draft changes leave the published version available, and the QR link stays the same when an update is published. Closed or expired forms stop accepting submissions.

**IntakeSubmission**

A completed response to an **IntakeForm** that preserves the questions and consent wording shown to the respondent, including when a newer version was published during completion. Staff can link it to a **Client** or correct a mistaken link while retaining who made the change and when. A **Client** can submit the same form again, and corrections become new submissions while the original response stays unchanged.

**Signer**

An individual who provides consent for a **Client**. A Signer may be the Client or a representative whose relationship to the Client is recorded.

**ServiceRecord**

A record of one service that occurred for a **Client**. A **Client** can have several **ServiceRecords** on the same day. The service date can precede the entry date. Corrections retain the previous values and who made the change.

**Payment**

Money received or awaiting confirmation for a **Client**, including money from a third party. Each **Payment** uses one currency, defaulting to the **Organization**'s currency when configured. A **Payment** may relate to one **ServiceRecord** for the same **Client**. A **ServiceRecord** may have several **Payments**.

**Pending Payment**

A **Payment** awaiting confirmation.

**Confirmed Payment**

A **Payment** whose receipt has been confirmed.

**Failed Payment**

A **Payment** attempt that did not succeed.

**Voided Payment**

A **Payment** marked as an erroneous entry.

**Received total**

The sum of **Confirmed Payments** in one currency. Pending amounts are shown separately.
