import json
import os
import re
import urllib.error
import urllib.parse
import urllib.request

from django.db.models import Q

from .models import MedicineStock, Pharmacy, PlatformSettings, RegistrationPopupConfig


def _format_inr(amount) -> str:
    try:
        return f"₹{int(amount):,}"
    except (TypeError, ValueError):
        return f"₹{amount}"


def _clean_whatsapp_digits(raw: str) -> str:
    digits = re.sub(r"\D", "", raw or "")
    if len(digits) == 10:
        return f"91{digits}"
    return digits


def _find_matching_medicines(pharmacy: Pharmacy, user_message: str):
    """Find medicines in an active store matching terms in the user's question."""
    if not pharmacy or not pharmacy.is_active:
        return []
    tokens = [
        tok
        for tok in re.findall(r"[A-Za-z0-9]{3,}", user_message or "")
        if tok.lower()
        not in {
            "the",
            "and",
            "for",
            "with",
            "have",
            "you",
            "this",
            "that",
            "what",
            "price",
            "cost",
            "rate",
            "mrp",
            "ptr",
            "ptc",
            "stock",
            "available",
            "medicine",
            "medicines",
            "tablet",
            "tablets",
            "syrup",
            "capsule",
            "hai",
            "kya",
            "store",
            "shop",
            "pharmacy",
            "reconmart",
            "please",
            "need",
            "want",
            "check",
            "find",
            "show",
            "give",
            "tell",
            "about",
        }
    ]
    if not tokens:
        return []
    query = Q()
    for tok in tokens[:5]:
        query |= (
            Q(brand_name__icontains=tok)
            | Q(generic_drug_name__icontains=tok)
            | Q(manufacturer_name__icontains=tok)
        )
    return list(
        MedicineStock.objects.filter(pharmacy=pharmacy)
        .filter(query)
        .order_by("-in_stock", "brand_name")[:6]
    )


def _gather_context(user_message: str, store_slug: str = ""):
    settings_obj = PlatformSettings.get_solo()
    popup_obj = RegistrationPopupConfig.get_solo()

    support_email = (settings_obj.support_email or "support@reconmart.com").strip()
    if support_email == "support@reconmart.in":
        support_email = "support@reconmart.com"
    support_phone = (settings_obj.support_phone or "").strip()
    support_whatsapp = (settings_obj.support_whatsapp or support_phone or "").strip()

    pharmacy = None
    medicines = []
    if store_slug:
        pharmacy = (
            Pharmacy.objects.prefetch_related("pharmacists")
            .filter(slug__iexact=store_slug.strip())
            .first()
        )
        if pharmacy and pharmacy.is_active:
            medicines = _find_matching_medicines(pharmacy, user_message)

    return {
        "settings": settings_obj,
        "popup": popup_obj,
        "support_email": support_email,
        "support_phone": support_phone,
        "support_whatsapp": support_whatsapp,
        "whatsapp_digits": _clean_whatsapp_digits(support_whatsapp),
        "pharmacy": pharmacy,
        "medicines": medicines,
    }


def _build_system_prompt(ctx: dict) -> str:
    s: PlatformSettings = ctx["settings"]
    popup: RegistrationPopupConfig = ctx["popup"]
    pharmacy: Pharmacy | None = ctx["pharmacy"]
    medicines = ctx["medicines"]

    lines = [
        f"You are {s.ai_assistant_name or 'ReconMart AI Assistant'}, the helpful AI conversation assistant for ReconMart (reconmart.com), India's UPFSDA Order 01/10/2026 Medicine Price & Stock Public Self-Disclosure Portal for retail pharmacies and hospitals.",
        "Keep answers clear, concise, friendly, and accurate. Support both English and Hindi/Hinglish depending on how the user writes.",
        "Never invent drug prices, license numbers, or phone numbers not provided in the context below.",
        "",
        "LIVE PLATFORM DETAILS:",
        f"- Brand / Website: ReconMart (https://reconmart.com)",
        f"- Registration & OTP: Free 7-day trial available at /register. Store owners verify their email via 6-digit OTP, upload Drug License / Store Logo / Pharmacist details, and immediately get a Counter QR Code + printable Standee (/admin/standee).",
        f"- Plan 1 ({s.self_update_plan_name}): {_format_inr(s.self_update_annual_price)}/year — {s.self_update_description}",
        f"- Plan 2 ({s.managed_plan_name}): {_format_inr(s.managed_annual_price)}/year — {s.managed_description}",
        f"- Owner Backpanel URL: /admin (update weekly stock CSV/Excel from Marg/Busy, update store logo, edit prices, print QR standee).",
        f"- Support Email: {ctx['support_email']}",
    ]
    if ctx["support_phone"]:
        lines.append(f"- Support Phone: {ctx['support_phone']}")
    if ctx["support_whatsapp"]:
        lines.append(f"- WhatsApp Support Number: {ctx['support_whatsapp']}")
    if popup.is_enabled and popup.offer_highlight:
        coupon = f" (Coupon: {popup.coupon_code})" if popup.coupon_code else ""
        lines.append(f"- Current Promo Offer: {popup.offer_highlight}{coupon}")
    if s.ai_custom_instructions.strip():
        lines.extend(["", "ADMIN CUSTOM INSTRUCTIONS:", s.ai_custom_instructions.strip()])

    if pharmacy:
        lines.append("")
        if pharmacy.is_active:
            total_meds = MedicineStock.objects.filter(pharmacy=pharmacy).count()
            lines.append(
                f"ACTIVE STORE CONTEXT ({pharmacy.name} | slug: {pharmacy.slug}):"
            )
            lines.append(
                f"- Type: {pharmacy.get_pharmacy_type_display()} | District: {pharmacy.district}, {pharmacy.state} | Drug License: {pharmacy.license_no} | Medicines listed: {total_meds}"
            )
            if medicines:
                lines.append("- Matching Medicines in Store Stock:")
                for m in medicines:
                    stock_text = "In Stock" if m.in_stock else "Out of Stock"
                    lines.append(
                        f"  * {m.brand_name} ({m.generic_drug_name}) by {m.manufacturer_name} | PTR: ₹{m.ptr_price}, PTC: ₹{m.ptc_price}, MRP: ₹{m.mrp_price} | {stock_text}"
                    )
        else:
            lines.append(
                f"STORE CONTEXT ({pharmacy.name} | slug: {pharmacy.slug}): Currently BLOCKED (QR Disabled). Direct the visitor or store owner to WhatsApp Support or {ctx['support_email']} to reactivate QR access."
            )

    return "\n".join(lines)


def _call_gemini(system_prompt: str, history: list, user_message: str) -> str | None:
    api_key = os.getenv("GEMINI_API_KEY", "").strip()
    if not api_key:
        return None
    model = os.getenv("GEMINI_MODEL", "gemini-2.5-flash").strip() or "gemini-2.5-flash"
    endpoint = (
        f"https://generativelanguage.googleapis.com/v1beta/models/"
        f"{urllib.parse.quote(model, safe='')}:generateContent?key={urllib.parse.quote(api_key, safe='')}"
    )
    contents = []
    for item in history[-10:]:
        role = "model" if item.get("role") == "assistant" else "user"
        text = (item.get("content") or "").strip()
        if text:
            contents.append({"role": role, "parts": [{"text": text}]})
    contents.append({"role": "user", "parts": [{"text": user_message}]})

    payload = {
        "system_instruction": {"parts": [{"text": system_prompt}]},
        "contents": contents,
        "generationConfig": {
            "temperature": 0.4,
            "maxOutputTokens": 500,
        },
    }
    req = urllib.request.Request(
        endpoint,
        data=json.dumps(payload).encode("utf-8"),
        headers={"Content-Type": "application/json"},
        method="POST",
    )
    try:
        with urllib.request.urlopen(req, timeout=20) as resp:
            body = json.loads(resp.read().decode("utf-8"))
        candidates = body.get("candidates") or []
        if not candidates:
            return None
        parts = candidates[0].get("content", {}).get("parts") or []
        text = "".join(p.get("text", "") for p in parts).strip()
        return text or None
    except Exception:
        return None


def _call_openai(system_prompt: str, history: list, user_message: str) -> str | None:
    api_key = os.getenv("OPENAI_API_KEY", "").strip()
    if not api_key:
        return None
    model = os.getenv("OPENAI_MODEL", "gpt-4o-mini").strip() or "gpt-4o-mini"
    messages = [{"role": "system", "content": system_prompt}]
    for item in history[-10:]:
        role = "assistant" if item.get("role") == "assistant" else "user"
        text = (item.get("content") or "").strip()
        if text:
            messages.append({"role": role, "content": text})
    messages.append({"role": "user", "content": user_message})

    payload = {
        "model": model,
        "messages": messages,
        "temperature": 0.4,
        "max_tokens": 500,
    }
    req = urllib.request.Request(
        "https://api.openai.com/v1/chat/completions",
        data=json.dumps(payload).encode("utf-8"),
        headers={
            "Content-Type": "application/json",
            "Authorization": f"Bearer {api_key}",
        },
        method="POST",
    )
    try:
        with urllib.request.urlopen(req, timeout=20) as resp:
            body = json.loads(resp.read().decode("utf-8"))
        choices = body.get("choices") or []
        if not choices:
            return None
        text = (choices[0].get("message", {}).get("content") or "").strip()
        return text or None
    except Exception:
        return None


def _rule_based_ai_reply(ctx: dict, user_message: str) -> tuple[str, list[str]]:
    s: PlatformSettings = ctx["settings"]
    popup: RegistrationPopupConfig = ctx["popup"]
    pharmacy: Pharmacy | None = ctx["pharmacy"]
    medicines = ctx["medicines"]
    text = (user_message or "").lower()

    default_suggestions = [
        "Annual plan pricing kya hai?",
        "How do I register my store?",
        "How to upload weekly stock CSV?",
        "Connect on WhatsApp Support",
    ]

    if pharmacy and not pharmacy.is_active:
        reply = (
            f"Store '{pharmacy.name}' ({pharmacy.slug}) is currently blocked and its QR portal is temporarily paused.\n\n"
            f"Please contact ReconMart Support via WhatsApp or email {ctx['support_email']} to resolve & reactivate QR access."
        )
        return reply, ["Connect on WhatsApp Support", "Annual plan pricing kya hai?"]

    if medicines:
        med_lines = [
            f"• {m.brand_name} ({m.generic_drug_name}) — MRP ₹{m.mrp_price}, PTC ₹{m.ptc_price}, PTR ₹{m.ptr_price} [{'In Stock' if m.in_stock else 'Out of Stock'}]"
            for m in medicines
        ]
        reply = (
            f"Here are matching medicines at {pharmacy.name}:\n"
            + "\n".join(med_lines)
            + "\n\nYou can also use the search bar on this store page to order or upload a prescription."
        )
        return reply, [
            "Connect on WhatsApp Support",
            "Show pharmacy license & pharmacist info",
        ]

    if any(k in text for k in ("price", "pricing", "plan", "fee", "charge", "cost", "4999", "9999", "trial", "offer", "coupon", "kitna", "paisa")):
        offer_line = ""
        if popup.is_enabled and popup.offer_highlight:
            coupon = f" (Coupon: {popup.coupon_code})" if popup.coupon_code else ""
            offer_line = f"\nActive Offer: {popup.offer_highlight}{coupon}"
        reply = (
            f"ReconMart offers a 7-Day Free Trial plus two transparent annual plans:\n"
            f"1. {s.self_update_plan_name}: {_format_inr(s.self_update_annual_price)}/year — {s.self_update_description}\n"
            f"2. {s.managed_plan_name}: {_format_inr(s.managed_annual_price)}/year — {s.managed_description}"
            f"{offer_line}\n\n"
            f"Reply with 'register' to start free or tap WhatsApp Support for plan assistance."
        )
        return reply, ["How do I register my store?", "Connect on WhatsApp Support"]

    if any(k in text for k in ("register", "signup", "sign up", "join", "otp", "account", "start", "new store", "hospital")):
        reply = (
            "Joining ReconMart takes under 2 minutes:\n"
            "1. Open /register and choose Pharmacy or Hospital Store.\n"
            "2. Verify your email with the 6-digit OTP sent to your inbox.\n"
            "3. Enter Drug License No., Store Logo, Pharmacist details & create your login.\n"
            "4. Your public QR URL (reconmart.com/<slug>/home) and printable Counter QR Standee go live immediately!"
        )
        return reply, ["Annual plan pricing kya hai?", "How to upload weekly stock CSV?", "Connect on WhatsApp Support"]

    if any(k in text for k in ("stock", "csv", "excel", "xlsx", "marg", "busy", "upload", "weekly", "ptr", "ptc", "mrp")):
        reply = (
            "To update weekly medicine stock & PTR/PTC prices:\n"
            "1. Log in at /login and open your Store Backpanel (/admin).\n"
            "2. Download the Sample Excel/CSV template or export directly from Marg / Busy billing software.\n"
            "3. Upload the file under Bulk Stock Upload — all brand names, batches, PTR, PTC, and MRP update instantly on your Counter QR page."
        )
        return reply, ["How do I update my store logo & QR?", "Connect on WhatsApp Support"]

    if any(k in text for k in ("qr", "standee", "logo", "print", "block", "blocked", "unblock", "scan")):
        reply = (
            "Your Counter QR Code is generated automatically when you register:\n"
            "• Update Store Logo: Go to /admin → Store Profile & upload your pharmacy/hospital logo (it also appears on your QR!).\n"
            "• Print Counter Standee: Open /admin/standee to print a ready A4/Counter QR poster.\n"
            f"• Need a blocked QR reactivated? Message us on WhatsApp or email {ctx['support_email']}."
        )
        return reply, ["Connect on WhatsApp Support", "How to upload weekly stock CSV?"]

    if any(k in text for k in ("whatsapp", "contact", "support", "help", "call", "phone", "mail", "email", "human", "agent", "talk")):
        phone_note = f" | Phone: {ctx['support_phone']}" if ctx["support_phone"] else ""
        reply = (
            "You can reach the ReconMart Support Team directly:\n"
            f"• Email: {ctx['support_email']}{phone_note}\n"
            "• Support Hours: Mon–Sat, 09:00 AM – 07:00 PM IST\n"
            "Click the green 'Chat on WhatsApp' button below to continue this conversation directly on WhatsApp!"
        )
        return reply, ["Annual plan pricing kya hai?", "How do I register my store?"]

    if any(k in text for k in ("upfsda", "rule", "order", "compliance", "mandatory", "law", "guideline")):
        reply = (
            "Under the UPFSDA directive dated 01/10/2026, retail medical stores and hospital pharmacies must display:\n"
            "• Drug License Number(s) & Expiry\n"
            "• Registered Pharmacist Name, Reg. No. & Photo\n"
            "• Weekly updated medicine stock with PTR, PTC & MRP via a scannable public QR code.\n\n"
            "ReconMart automates all of this with one scannable Counter QR."
        )
        return reply, ["How do I register my store?", "Annual plan pricing kya hai?"]

    welcome = (s.ai_welcome_message or "").strip() or (
        "Namaste! I am ReconMart AI Assistant."
    )
    reply = (
        f"{welcome}\n\n"
        "You can ask me about:\n"
        "• Store Registration & Email OTP\n"
        "• Annual Plans (Self-Update & Managed) & Free Trial\n"
        "• Weekly Stock CSV Upload (Marg/Busy) & Counter QR Standee\n"
        "• Medicine prices/availability (when chatting on a store page) or WhatsApp Support."
    )
    return reply, default_suggestions


def generate_ai_conversation_reply(
    user_message: str, history: list = None, store_slug: str = ""
) -> dict:
    history = history or []
    ctx = _gather_context(user_message=user_message, store_slug=store_slug)
    system_prompt = _build_system_prompt(ctx)

    provider = "built_in"
    reply_text = _call_gemini(system_prompt, history, user_message)
    if reply_text:
        provider = "gemini"
    else:
        reply_text = _call_openai(system_prompt, history, user_message)
        if reply_text:
            provider = "openai"

    suggestions = [
        "Annual plan pricing kya hai?",
        "How do I register my store?",
        "Connect on WhatsApp Support",
    ]
    if not reply_text:
        reply_text, suggestions = _rule_based_ai_reply(ctx, user_message)

    store_tag = f" [Store: {ctx['pharmacy'].name}]" if ctx["pharmacy"] else ""
    whatsapp_handoff_text = (
        f"Hello ReconMart Support Team{store_tag}, I chatted with ReconMart AI regarding: {user_message[:250]}"
    )

    return {
        "reply": reply_text,
        "provider": provider,
        "assistant_name": ctx["settings"].ai_assistant_name or "ReconMart AI Assistant",
        "suggestions": suggestions,
        "whatsapp_handoff_text": whatsapp_handoff_text,
        "support_whatsapp": ctx["support_whatsapp"],
        "support_whatsapp_digits": ctx["whatsapp_digits"],
        "support_email": ctx["support_email"],
        "support_phone": ctx["support_phone"],
    }
