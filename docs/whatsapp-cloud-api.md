# WhatsApp notifications

EdiCut can send payment confirmations and video-ready messages to clients who opt in under **Dashboard → Profile settings → WhatsApp updates**. Clients can turn off messages there or reply `STOP` or `UNSUBSCRIBE`. Keep WhatsApp opt-outs available through the business’s normal support process as well.

Live alerts start disabled. Meta bills these utility templates per delivered message at the recipient market’s rate. The free monthly allowance applies to service replies. EdiCut reserves up to 1,000 alert attempts each UTC calendar month across its configured database. Failed or unconfirmed attempts count toward the cap, and an event is attempted at most once. [Meta pricing](https://developers.facebook.com/documentation/business-messaging/whatsapp/pricing)

## Meta setup

1. Create or select EdiCut’s app with the WhatsApp use case in the Meta App Dashboard. Connect its business messaging account and register its sending number. Test connectivity from Meta’s API Setup screen with the test number and a verified test recipient. [Meta Cloud API setup](https://developers.facebook.com/documentation/business-messaging/whatsapp/get-started)
2. Generate a system user token with `whatsapp_business_messaging` and access to the sending number. Store it as `WHATSAPP_ACCESS_TOKEN`. Set `WHATSAPP_PHONE_NUMBER_ID` to Meta’s numeric phone number ID and `WHATSAPP_APP_SECRET` to the Meta app secret. Generate a random `WHATSAPP_WEBHOOK_VERIFY_TOKEN`. Keep all three secrets in the server’s secret store or a gitignored local environment file.
3. In WhatsApp Manager, submit these **Utility** templates in `en_US`. Both bodies take one positional parameter for the reference. Set the approved template names in `WHATSAPP_PAYMENT_TEMPLATE` and `WHATSAPP_REVIEW_TEMPLATE`, and set the approved locale in `WHATSAPP_TEMPLATE_LANGUAGE`. [Meta template documentation](https://developers.facebook.com/documentation/business-messaging/whatsapp/templates/overview)

   | Template name | Body |
   | --- | --- |
   | `edicut_payment_received` | EdiCut received your payment for reference {{1}}. View your purchase at https://edicut.com/dashboard. Reply STOP to turn off WhatsApp updates. |
   | `edicut_video_ready` | Your EdiCut video for project {{1}} is ready for review. Open https://edicut.com/dashboard/projects to view it. Reply STOP to turn off WhatsApp updates. |

4. Apply the WhatsApp notifications migration for the target database. The Supabase migration is `20261206145218_whatsapp_notifications.sql`. The equivalent for environments that use the Drizzle journal is `0041_whatsapp_notifications.sql`.
5. Set the Meta WhatsApp webhook callback to `https://edicut.com/api/whatsapp/webhook`. Use the same verify token as the server and subscribe to `messages` for the registered business account. Verify that a `STOP` sent from a test recipient turns off that recipient’s preference. [Meta webhooks](https://developers.facebook.com/documentation/business-messaging/whatsapp/webhooks/overview)
6. When ready for billed customer deliveries, set `WHATSAPP_LIVE_ALERTS_ENABLED=true` in the production runtime. The app requires `APP_ENV=production` and an HTTPS `APP_URL` on `edicut.com` or `www.edicut.com`. Only new payment and review events trigger alerts.
