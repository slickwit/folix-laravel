# Folix

Folix helps service businesses manage client intake, service history, and payment summaries.

## Language

**Organization**

A business using Folix to serve its **Clients**.

**Client**

An individual or business served by an **Organization**.

**IntakeForm**

A configurable set of questions and optional consent requirements that an **Organization** shares for intake. Draft changes leave the published version available, and the QR link stays the same when an update is published.

**IntakeSubmission**

A completed response to an **IntakeForm** that preserves the questions and consent wording shown to the respondent. Staff can link it to an existing **Client** or create a new **Client** from it. A **Client** can submit the same form again, and corrections become new submissions while the original response stays unchanged.

**Signer**

An individual who provides consent for a **Client**. A Signer may be the Client or a representative whose relationship to the Client is recorded.

**ServiceRecord**

A record of one service that occurred for a **Client**. A **Client** can have several **ServiceRecords** on the same day. Corrections retain the previous values and who made the change.

**Payment**

Money received or awaiting confirmation for a **Client**, including money from a third party. Each **Payment** uses one currency and may relate to one **ServiceRecord** for the same **Client**. A **ServiceRecord** may have several **Payments**.
