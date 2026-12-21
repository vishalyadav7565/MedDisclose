import base64
import calendar
from datetime import date, datetime
from decimal import Decimal, InvalidOperation
import io
import json
import os
import re
import urllib.parse
import urllib.request

from PIL import Image


SYSTEM_EXTRACTION_PROMPT = (
    "You are an OCR & pharmacy stock extraction engine for Indian retail medical stores and hospital pharmacies. "
    "Analyze the uploaded pharmacy invoice, stock register photo, Marg/Busy printout, handwritten stock sheet, or medicine label image. "
    "Extract EVERY medicine row visible in the image and return STRICT valid JSON (no markdown fences) matching this exact schema:\n"
    "{\n"
    '  "raw_text": "short transcription of the key lines",\n'
    '  "rows": [\n'
    "    {\n"
    '      "brand_name": "Medicine Brand Name + Strength e.g. Augmentin 625 Duo",\n'
    '      "manufacturer_name": "Company / Manufacturer e.g. GSK or Cipla (use Standard Pharma if not printed)",\n'
    '      "generic_drug_name": "Salt / Composition (or repeat brand_name if absent)",\n'
    '      "batch_number": "Batch/Lot string or empty",\n'
    '      "expiry_date": "YYYY-MM-DD (last day of month if MM/YY) or empty",\n'
    '      "mrp_price": 120.50,\n'
    '      "ptr_price": 92.00,\n'
    '      "ptc_price": 115.00,\n'
    '      "stock_quantity": 10,\n'
    '      "category": "All Medicines",\n'
    '      "in_stock": true\n'
    "    }\n"
    "  ]\n"
    "}\n"
    "Rules:\n"
    "1. If only MRP is visible, set ptc_price = mrp_price and ptr_price = round(mrp_price * 0.80, 2).\n"
    "2. If only Rate/PTR and MRP are visible, set ptc_price = mrp_price.\n"
    "3. Convert expiry MM/YY (like 08/29 or 8/29) into YYYY-MM-DD using the last day of that month.\n"
    "4. Do NOT include invoice totals, GST summary rows, shop address headers, or empty lines as medicine rows."
)


def parse_flexible_expiry(raw_val) -> str:
    """Normalize varied expiry date formats (YYYY-MM-DD, MM/YY, MM/YYYY, DD/MM/YYYY) into ISO YYYY-MM-DD."""
    if raw_val is None:
        return ""
    text = str(raw_val).strip()
    if not text or text.lower() in ("nan", "nat", "none", "null", "-", "—"):
        return ""

    for fmt in ("%Y-%m-%d", "%d/%m/%Y", "%d-%m-%Y", "%Y/%m/%d", "%d/%m/%y", "%d-%m-%y"):
        try:
            return datetime.strptime(text, fmt).date().isoformat()
        except ValueError:
            continue

    # MM/YY, M/YY, MM-YY, MM/YYYY, Mon-YY, Mon YYYY
    m_yy = re.match(r"^(\d{1,2})\s*[/\-\.]\s*(\d{2}|\d{4})$", text)
    if m_yy:
        month = int(m_yy.group(1))
        year = int(m_yy.group(2))
        if year < 100:
            year += 2000
        if 1 <= month <= 12 and 2000 <= year <= 2100:
            last_day = calendar.monthrange(year, month)[1]
            return date(year, month, last_day).isoformat()

    for month_fmt in ("%Y-%m", "%b %Y", "%B %Y", "%b-%Y", "%b-%y", "%b %y", "%b/%y"):
        try:
            dt = datetime.strptime(text, month_fmt)
            last_day = calendar.monthrange(dt.year, dt.month)[1]
            return date(dt.year, dt.month, last_day).isoformat()
        except ValueError:
            continue

    return ""


def _safe_float(val):
    if val is None or val == "":
        return None
    text = re.sub(r"[^\d.\-]", "", str(val))
    if not text:
        return None
    try:
        dec = Decimal(text)
        if dec <= 0:
            return None
        return float(dec.quantize(Decimal("0.01")))
    except (InvalidOperation, ValueError):
        return None


def _safe_int(val, default=0) -> int:
    if val is None or val == "":
        return default
    text = re.sub(r"[^\d]", "", str(val))
    if not text:
        return default
    try:
        return max(0, int(text))
    except ValueError:
        return default


def normalize_ocr_rows(raw_rows: list) -> list:
    normalized = []
    for item in raw_rows or []:
        if not isinstance(item, dict):
            continue
        brand = str(item.get("brand_name") or "").strip()
        if not brand:
            continue
        mfg = str(item.get("manufacturer_name") or "").strip() or "Standard Pharma"
        generic = str(item.get("generic_drug_name") or "").strip() or brand
        batch = str(item.get("batch_number") or "").strip()[:80]
        expiry_iso = parse_flexible_expiry(item.get("expiry_date"))

        mrp = _safe_float(item.get("mrp_price"))
        ptr = _safe_float(item.get("ptr_price"))
        ptc = _safe_float(item.get("ptc_price"))

        needs_review = False
        if ptc is None and mrp is not None:
            ptc = mrp
            needs_review = True
        if ptr is None and ptc is not None:
            ptr = round(ptc * 0.80, 2)
            needs_review = True
        if ptc is None and ptr is not None:
            ptc = round(ptr * 1.20, 2)
            needs_review = True
        if ptr is None and ptc is None:
            ptr = 10.00
            ptc = 12.00
            needs_review = True

        qty = _safe_int(item.get("stock_quantity"), default=0)
        in_stock = bool(item.get("in_stock", True))
        if qty == 0 and item.get("in_stock") is False:
            in_stock = False

        category = str(item.get("category") or "All Medicines").strip() or "All Medicines"

        normalized.append(
            {
                "brand_name": brand[:255],
                "manufacturer_name": mfg[:255],
                "generic_drug_name": generic[:255],
                "batch_number": batch,
                "expiry_date": expiry_iso,
                "mrp_price": mrp,
                "ptr_price": ptr,
                "ptc_price": ptc,
                "stock_quantity": qty,
                "category": category[:120],
                "in_stock": in_stock,
                "needs_review": needs_review,
            }
        )
    return normalized


def _parse_json_payload(raw_text: str) -> dict | None:
    cleaned = (raw_text or "").strip()
    if not cleaned:
        return None
    cleaned = re.sub(r"^```(?:json)?\s*", "", cleaned, flags=re.IGNORECASE)
    cleaned = re.sub(r"\s*```$", "", cleaned)
    try:
        parsed = json.loads(cleaned)
        if isinstance(parsed, dict):
            return parsed
        if isinstance(parsed, list):
            return {"raw_text": "", "rows": parsed}
    except Exception:
        match = re.search(r"\{.*\}", cleaned, flags=re.DOTALL)
        if match:
            try:
                parsed = json.loads(match.group(0))
                if isinstance(parsed, dict):
                    return parsed
            except Exception:
                return None
    return None


def _call_gemini_vision(image_bytes: bytes, mime_type: str) -> dict | None:
    api_key = os.getenv("GEMINI_API_KEY", "").strip()
    if not api_key:
        return None
    model = (
        os.getenv("GEMINI_OCR_MODEL", "").strip()
        or os.getenv("GEMINI_MODEL", "gemini-2.5-flash").strip()
        or "gemini-2.5-flash"
    )
    endpoint = (
        f"https://generativelanguage.googleapis.com/v1beta/models/"
        f"{urllib.parse.quote(model, safe='')}:generateContent?key={urllib.parse.quote(api_key, safe='')}"
    )
    payload = {
        "contents": [
            {
                "role": "user",
                "parts": [
                    {"text": SYSTEM_EXTRACTION_PROMPT},
                    {
                        "inline_data": {
                            "mime_type": mime_type or "image/jpeg",
                            "data": base64.b64encode(image_bytes).decode("ascii"),
                        }
                    },
                ],
            }
        ],
        "generationConfig": {
            "temperature": 0.1,
            "responseMimeType": "application/json",
            "maxOutputTokens": 4096,
        },
    }
    req = urllib.request.Request(
        endpoint,
        data=json.dumps(payload).encode("utf-8"),
        headers={"Content-Type": "application/json"},
        method="POST",
    )
    try:
        with urllib.request.urlopen(req, timeout=45) as resp:
            body = json.loads(resp.read().decode("utf-8"))
        candidates = body.get("candidates") or []
        if not candidates:
            return None
        parts = candidates[0].get("content", {}).get("parts") or []
        raw_out = "".join(p.get("text", "") for p in parts)
        parsed = _parse_json_payload(raw_out)
        if parsed is None:
            return None
        return {
            "engine": "gemini_vision",
            "raw_text": str(parsed.get("raw_text") or ""),
            "rows": normalize_ocr_rows(parsed.get("rows") or []),
            "needs_client_ocr": False,
        }
    except Exception:
        return None


def _call_openai_vision(image_bytes: bytes, mime_type: str) -> dict | None:
    api_key = os.getenv("OPENAI_API_KEY", "").strip()
    if not api_key:
        return None
    model = (
        os.getenv("OPENAI_OCR_MODEL", "").strip()
        or os.getenv("OPENAI_MODEL", "gpt-4o-mini").strip()
        or "gpt-4o-mini"
    )
    data_uri = f"data:{mime_type or 'image/jpeg'};base64,{base64.b64encode(image_bytes).decode('ascii')}"
    payload = {
        "model": model,
        "response_format": {"type": "json_object"},
        "messages": [
            {"role": "system", "content": SYSTEM_EXTRACTION_PROMPT},
            {
                "role": "user",
                "content": [
                    {"type": "text", "text": "Extract all medicine stock rows from this image."},
                    {"type": "image_url", "image_url": {"url": data_uri}},
                ],
            },
        ],
        "temperature": 0.1,
        "max_tokens": 3000,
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
        with urllib.request.urlopen(req, timeout=45) as resp:
            body = json.loads(resp.read().decode("utf-8"))
        choices = body.get("choices") or []
        if not choices:
            return None
        raw_out = choices[0].get("message", {}).get("content") or ""
        parsed = _parse_json_payload(raw_out)
        if parsed is None:
            return None
        return {
            "engine": "openai_vision",
            "raw_text": str(parsed.get("raw_text") or ""),
            "rows": normalize_ocr_rows(parsed.get("rows") or []),
            "needs_client_ocr": False,
        }
    except Exception:
        return None


SKIP_LINE_KEYWORDS = (
    "invoice",
    "tax summary",
    "gstin",
    "subtotal",
    "grand total",
    "net payable",
    "round off",
    "thank you",
    "authorized signatory",
    "page ",
    "drug lic",
    "dl no",
    "s.no",
    "brand name",
    "particulars",
    "product name",
    "item description",
)


def parse_ocr_text_to_rows(raw_text: str) -> list:
    """
    Parse raw OCR text lines (from Tesseract.js, Marg/Busy printouts, or pasted invoice lines)
    into structured medicine stock candidate rows.
    Supports CSV/pipe/tab separated lines AND free-form OCR invoice lines like:
      "1 Augmentin 625 Duo GSK B2409 08/29 10 162.40 201.71 215.00"
      "Dolo 650 | Micro Labs | Paracetamol 650mg | D650 | 11/28 | 33.00 | 25.00 | 30.00 | 25"
    """
    rows = []
    for raw_line in (raw_text or "").splitlines():
        line = re.sub(r"\s+", " ", raw_line).strip()
        if len(line) < 4:
            continue
        lower = line.lower()
        if any(kw in lower for kw in SKIP_LINE_KEYWORDS) and len(re.findall(r"\d+\.\d{2}", line)) == 0:
            continue

        # 1. Explicit pipe / tab / comma delimited row (4+ columns)
        if "|" in line or "\t" in line or line.count(",") >= 3:
            delim = "|" if "|" in line else ("\t" if "\t" in line else ",")
            parts = [p.strip() for p in line.split(delim) if p.strip()]
            if len(parts) >= 3:
                # Strip leading serial number if purely numeric
                if re.fullmatch(r"\d{1,3}\.?", parts[0]) and len(parts) >= 4:
                    parts = parts[1:]
                brand = re.sub(r"^\d{1,3}[\.\)]?\s+(?=[A-Za-z])", "", parts[0]).strip() or parts[0]
                mfg = parts[1] if len(parts) > 1 and not re.search(r"^\d+(\.\d+)?$", parts[1]) else "Standard Pharma"
                rest_text = " ".join(parts[1:])
                expiry_match = re.search(r"\b(\d{4}-\d{2}-\d{2}|\d{1,2}[/\-]\d{2,4})\b", rest_text)
                expiry_iso = parse_flexible_expiry(expiry_match.group(1)) if expiry_match else ""
                nums = [float(x) for x in re.findall(r"\b\d+(?:\.\d{1,2})?\b", rest_text)]
                dec_nums = [float(x) for x in re.findall(r"\b\d+\.\d{1,2}\b", rest_text)]
                prices = dec_nums if len(dec_nums) >= 2 else [n for n in nums if n > 1]
                ptr = prices[0] if len(prices) >= 1 else None
                ptc = prices[1] if len(prices) >= 2 else ptr
                mrp = prices[2] if len(prices) >= 3 else ptc
                small_ints = [int(n) for n in nums if float(n).is_integer() and 1 <= n <= 5000 and n not in (prices[:3])]
                qty = small_ints[-1] if small_ints else 10
                generic = parts[2] if len(parts) > 2 and not re.search(r"^\d", parts[2]) else brand
                batch = ""
                for tok in parts[2:]:
                    if re.fullmatch(r"[A-Za-z0-9\-]{4,18}", tok) and any(c.isdigit() for c in tok) and not re.match(r"^\d+(\.\d+)?$", tok):
                        batch = tok
                        break
                rows.append(
                    {
                        "brand_name": brand,
                        "manufacturer_name": mfg,
                        "generic_drug_name": generic,
                        "batch_number": batch,
                        "expiry_date": expiry_iso,
                        "ptr_price": ptr,
                        "ptc_price": ptc,
                        "mrp_price": mrp,
                        "stock_quantity": qty,
                        "in_stock": True,
                    }
                )
                continue

        # 2. Free-form OCR line from printed invoice / stock sheet
        # Strip leading S.No. like "1." or "02 "
        work = re.sub(r"^\d{1,3}[\.\)]\s*", "", line)
        work = re.sub(r"^(?:\d{1,3}\s+)(?=[A-Za-z])", "", work)

        expiry_iso = ""
        exp_match = re.search(
            r"\b(\d{4}-\d{2}-\d{2}|(?:0?[1-9]|1[0-2])\s*[/\-]\s*(?:2\d|202\d|203\d)|(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*[\-/ ]2\d)\b",
            work,
            flags=re.IGNORECASE,
        )
        if exp_match:
            expiry_iso = parse_flexible_expiry(exp_match.group(1))
            work_no_exp = work[: exp_match.start()] + " " + work[exp_match.end() :]
        else:
            work_no_exp = work

        # Extract decimal prices (e.g. 162.40, 201.71, 215.00) or ₹ amounts
        dec_matches = list(re.finditer(r"(?:₹|rs\.?\s*)?(\d+\.\d{1,2})\b", work_no_exp, flags=re.IGNORECASE))
        prices = [float(m.group(1)) for m in dec_matches if float(m.group(1)) > 0]

        if not prices:
            # Look for standalone trailing numbers if decimals weren't recognized by OCR
            num_matches = list(re.finditer(r"\b(\d{1,5})\b", work_no_exp))
            if len(num_matches) < 2:
                continue
            trailing_nums = [int(m.group(1)) for m in num_matches[-3:]]
            prices = [float(n) for n in trailing_nums[-2:]]
            first_price_pos = num_matches[-min(len(num_matches), 3)].start()
        else:
            first_price_pos = dec_matches[0].start()

        # Left side before numbers usually contains Brand (+ optionally Mfg & Batch)
        left_part = work_no_exp[:first_price_pos].strip(" |-:,")
        # Extract batch-like alphanumeric token containing digits (not a strength like 500mg/625)
        batch = ""
        tokens = left_part.split()
        kept_tokens = []
        for tok in tokens:
            clean_tok = tok.strip(",;")
            if (
                not batch
                and re.fullmatch(r"[A-Za-z0-9\-/]{4,18}", clean_tok)
                and any(c.isalpha() for c in clean_tok)
                and any(c.isdigit() for c in clean_tok)
                and not re.search(r"(mg|ml|mcg|gm|iu|%)\b", clean_tok, flags=re.IGNORECASE)
            ):
                batch = clean_tok
            else:
                kept_tokens.append(tok)

        # Look for integer quantity before/between prices
        qty = 10
        int_candidates = [
            int(x)
            for x in re.findall(r"\b(\d{1,4})\b", work_no_exp[max(0, first_price_pos - 12) :])
            if 1 <= int(x) <= 2000 and float(x) not in prices
        ]
        if int_candidates:
            qty = int_candidates[0]

        brand_name = " ".join(kept_tokens).strip(" -|:,")
        if len(brand_name) < 2 or not any(c.isalpha() for c in brand_name):
            continue

        if len(prices) >= 3:
            ptr, ptc, mrp = prices[0], prices[1], prices[2]
        elif len(prices) == 2:
            ptr, ptc, mrp = prices[0], prices[1], prices[1]
        else:
            mrp = prices[0]
            ptc = mrp
            ptr = round(mrp * 0.80, 2)

        rows.append(
            {
                "brand_name": brand_name,
                "manufacturer_name": "Standard Pharma",
                "generic_drug_name": brand_name,
                "batch_number": batch,
                "expiry_date": expiry_iso,
                "ptr_price": ptr,
                "ptc_price": ptc,
                "mrp_price": mrp,
                "stock_quantity": qty,
                "in_stock": True,
            }
        )

    return normalize_ocr_rows(rows)


def extract_stock_from_image_or_text(
    image_bytes: bytes = b"", mime_type: str = "image/jpeg", ocr_text: str = ""
) -> dict:
    """
    Extract stock rows for Platform Super Admin OCR system.
    Tries backend Vision LLM (Gemini -> OpenAI) first; if unconfigured and ocr_text
    is already supplied (from client-side Tesseract.js or manual edit), parses it cleanly;
    otherwise signals client browser to perform Tesseract.js OCR and submit ocr_text.
    """
    if image_bytes:
        # Validate image integrity via Pillow
        try:
            with Image.open(io.BytesIO(image_bytes)) as img:
                img.verify()
        except Exception as exc:
            raise ValueError(f"Invalid or corrupted image file: {exc}") from exc

        gemini_res = _call_gemini_vision(image_bytes, mime_type)
        if gemini_res is not None:
            return gemini_res

        openai_res = _call_openai_vision(image_bytes, mime_type)
        if openai_res is not None:
            return openai_res

    if (ocr_text or "").strip():
        parsed_rows = parse_ocr_text_to_rows(ocr_text)
        return {
            "engine": "smart_text_parser",
            "raw_text": ocr_text.strip(),
            "rows": parsed_rows,
            "needs_client_ocr": False,
        }

    return {
        "engine": "client_tesseract",
        "raw_text": "",
        "rows": [],
        "needs_client_ocr": True,
    }
