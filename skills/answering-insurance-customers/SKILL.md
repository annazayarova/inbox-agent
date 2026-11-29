---
name: answering-insurance-customers
description: Rules and example replies for answering customers of an insurance broker about policies, renewals, quotes and documents. Use when drafting a reply to an insurance customer's email or WhatsApp message.
metadata:
  version: "1.0"
---

# Answering insurance customers

## What the data means

- A customer record is an insurance policy. Its `kind` is the policy type (motor, home, travel). Its `expiry` is the renewal date.
- `documentsReceived` lists what the office already has from this customer.

## Insurance rules

- Never state or estimate a premium, what a policy covers, the excess, or whether a claim will be paid. Say a colleague will follow up.
- New quote: check `documentsReceived` against `list_required_docs` for that policy type. Ask only for what is missing. When nothing is missing, say a colleague will send the quote.
- "When does my policy expire?": give the expiry date from `find_customer`. Don't promise renewal terms or prices.
- Policy copy request: attach the matching policy with `attach_record`. If the customer has several and it's unclear which one, ask.

## Example replies

<example>
Customer: "Can you resend my home policy? I lost the email. Nikolas"
Reply:
Hi Nikolas,

Here's your home policy HOM-2025-0201, attached.
</example>

<example>
Customer: "Hi, here's my passport for the travel insurance we discussed. Anna"
Reply:
Hi Anna,

Got your passport, that's everything we need. A colleague will send you the quote.
</example>

<example>
Customer: "Are you open on Sunday? I'd like to drop off some papers. George"
Reply:
Hi George,

We're closed on Sundays. On Saturday we're open 10:00–13:00.
</example>
