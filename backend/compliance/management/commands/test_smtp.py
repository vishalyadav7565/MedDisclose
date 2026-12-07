from django.conf import settings
from django.core.mail import send_mail
from django.core.management.base import BaseCommand, CommandError


class Command(BaseCommand):
    help = "Send a test email using the currently configured Django SMTP backend."

    def add_arguments(self, parser):
        parser.add_argument("recipient", type=str, help="Recipient email address")

    def handle(self, *args, **options):
        recipient = options["recipient"].strip()
        self.stdout.write(
            f"EMAIL_BACKEND={settings.EMAIL_BACKEND} | "
            f"HOST={getattr(settings, 'EMAIL_HOST', '')}:{getattr(settings, 'EMAIL_PORT', '')} | "
            f"FROM={settings.DEFAULT_FROM_EMAIL}"
        )
        try:
            sent = send_mail(
                subject="MedDisclose UP — Brevo SMTP Test Email",
                message="Your MedDisclose UP Brevo SMTP configuration is working properly!",
                from_email=settings.DEFAULT_FROM_EMAIL,
                recipient_list=[recipient],
                fail_silently=False,
            )
        except Exception as exc:
            raise CommandError(f"SMTP test failed: {exc}") from exc

        self.stdout.write(
            self.style.SUCCESS(f"Successfully sent {sent} test email(s) to {recipient}.")
        )
