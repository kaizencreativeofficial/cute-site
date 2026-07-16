# Glowcarebyfs — Complete Frontend + Backend Store

This package includes the complete storefront and order backend:

## Customer experience

- Products and basket
- Product quantities
- Checkout form with:
  - full name
  - mobile number
  - email address
  - city
  - area
  - full address
- Cash on Delivery
- Safepay card payment
- Unique order number
- Automatic customer confirmation email
- Separate card-payment confirmation email after a verified webhook
- Payment success and cancellation pages

## Seller experience

- Every order is stored in Supabase
- New-order email is sent to `SELLER_EMAIL`
- Customer mobile number and email are shown in the order email and admin dashboard
- Optional SMS alert is sent to `SELLER_PHONE` through Twilio
- Admin dashboard at `/admin`
- Order and payment status management

## Services required

### Supabase
Stores all orders securely.

### Netlify
Hosts the website and runs serverless backend functions.

### Resend
Sends:
- customer order confirmation emails
- card-payment confirmation emails
- seller new-order emails

Resend requires an API key and a verified sending domain for production email delivery.

### Twilio — optional
Sends an SMS alert to the seller's mobile number when a new order is placed. The website works without Twilio; only seller SMS alerts are skipped.

### Safepay
Processes hosted card payments. Use sandbox credentials during testing and production credentials only after merchant approval.

## Setup order

1. Create a Supabase project.
2. Run `supabase-schema.sql` in Supabase SQL Editor.
3. Create a Resend account and verify the website's email domain.
4. Create a Safepay sandbox account.
5. Optional: create a Twilio account for seller SMS alerts.
6. Deploy this folder to Netlify.
7. Add every relevant variable from `.env.example` in Netlify Environment Variables.
8. Redeploy.
9. Register the Safepay webhook:
   `https://YOUR-SITE.netlify.app/.netlify/functions/safepay-webhook`
10. Place one COD test order and one Safepay sandbox card order.
11. Confirm:
    - order appears in Supabase;
    - order appears at `/admin`;
    - seller receives the order email;
    - customer receives confirmation;
    - payment confirmation email arrives after card payment.

## Required notification variables

- `SELLER_EMAIL`: email where new orders should arrive
- `SELLER_PHONE`: mobile number for optional SMS alerts, including country code
- `RESEND_API_KEY`
- `EMAIL_FROM`: must use a verified domain for production

## Important

Secrets must only be stored in Netlify environment variables. Never paste the Supabase service-role key, Resend key, Twilio token, or Safepay secrets into `index.html`.

Customer card details are entered only on Safepay's hosted checkout and are never stored by this website.


Default seller contact configured:
- Seller email: kaizencreative.official@gmail.com
- Seller phone: +92 311 13063902
