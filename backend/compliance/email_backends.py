import base64
import json
import urllib.error
import urllib.request
from email.mime.base import MIMEBase
from email.utils import parseaddr

from django.conf import settings
from django.core.mail.backends.base import BaseEmailBackend


class BrevoAPIEmailBackend(BaseEmailBackend):
    """Send transactional emails via Brevo's HTTPS REST API (port 443)."""

    endpoint = "https://api.brevo.com/v3/smtp/email"

    def send_messages(self, email_messages):
        if not email_messages:
            return 0

        api_key = getattr(settings, "BREVO_API_KEY", "").strip()
        if not api_key:
            if not self.fail_silently:
                raise RuntimeError("BREVO_API_KEY is not configured.")
            return 0

        timeout = int(getattr(settings, "EMAIL_TIMEOUT", 15))
        sent_count = 0

        for message in email_messages:
            try:
                self._send_one(message, api_key, timeout)
                sent_count += 1
            except Exception:
                if not self.fail_silently:
                    raise
        return sent_count

    def _send_one(self, message, api_key: str, timeout: int):
        sender_name, sender_email = parseaddr(
            message.from_email or settings.DEFAULT_FROM_EMAIL
        )
        sender = {"email": sender_email}
        if sender_name:
            sender["name"] = sender_name

        to_list = [
            {"name": name, "email": addr} if name else {"email": addr}
            for name, addr in (parseaddr(item) for item in (message.to or []))
            if addr
        ]
        if not to_list:
            return

        payload = {
            "sender": sender,
            "to": to_list,
            "subject": message.subject or "",
        }

        if message.cc:
            payload["cc"] = [
                {"name": n, "email": a} if n else {"email": a}
                for n, a in (parseaddr(item) for item in message.cc)
                if a
            ]
        if message.bcc:
            payload["bcc"] = [
                {"name": n, "email": a} if n else {"email": a}
                for n, a in (parseaddr(item) for item in message.bcc)
                if a
            ]
        if getattr(message, "reply_to", None):
            r_name, r_email = parseaddr(message.reply_to[0])
            if r_email:
                payload["replyTo"] = (
                    {"name": r_name, "email": r_email} if r_name else {"email": r_email}
                )

        html_content = None
        for alt_content, mimetype in getattr(message, "alternatives", []) or []:
            if mimetype == "text/html":
                html_content = alt_content
                break

        if getattr(message, "content_subtype", "plain") == "html":
            payload["htmlContent"] = message.body or ""
        else:
            if message.body:
                payload["textContent"] = message.body
            if html_content:
                payload["htmlContent"] = html_content

        attachments = []
        for att in getattr(message, "attachments", []) or []:
            if isinstance(att, MIMEBase):
                raw_bytes = att.get_payload(decode=True) or b""
                filename = att.get_filename() or "attachment"
            else:
                filename, content, _mimetype = att
                raw_bytes = (
                    content.encode("utf-8") if isinstance(content, str) else content
                )
            if raw_bytes:
                attachments.append(
                    {
                        "name": filename,
                        "content": base64.b64encode(raw_bytes).decode("ascii"),
                    }
                )
        if attachments:
            payload["attachment"] = attachments

        req = urllib.request.Request(
            self.endpoint,
            data=json.dumps(payload).encode("utf-8"),
            headers={
                "accept": "application/json",
                "content-type": "application/json",
                "api-key": api_key,
            },
            method="POST",
        )
        try:
            with urllib.request.urlopen(req, timeout=timeout) as resp:
                if resp.status >= 400:
                    raise RuntimeError(f"Brevo API error HTTP {resp.status}")
        except urllib.error.HTTPError as exc:
            detail = exc.read().decode("utf-8", errors="replace")
            raise RuntimeError(f"Brevo API HTTP {exc.code}: {detail}") from exc
