import csv
import re
from decimal import Decimal, InvalidOperation
from io import BytesIO, StringIO
from typing import Any

import openpyxl
import pandas as pd
from django.db import transaction
from django.utils import timezone

from .models import MedicineStock, Pharmacy, StockUpdateLog

HEADER_ALIASES = {
    "manufacturer_name": {
        "manufacturer",
        "manufacturer name",
        "company",
        "company name",
        "mfr",
        "mfr name",
        "mfg",
        "mfg name",
        "make",
    },
    "brand_name": {
        "brand",
        "brand name",
        "item",
        "item name",
        "product",
        "product name",
        "medicine",
        "medicine name",
        "drug",
    },
    "generic_drug_name": {
        "generic",
        "generic name",
        "generic drug",
        "generic drug name",
        "salt",
        "salt name",
        "composition",
        "generic composition",
        "formula",
    },
    "ptr_price": {
        "ptr",
        "ptr price",
        "price to retail",
        "price to retail hospital",
        "hospital price",
        "retailer price",
        "rate",
    },
    "ptc_price": {
        "ptc",
        "ptc price",
        "price to consumer",
        "consumer price",
        "mrp",
        "retail price",
    },
    "category": {
        "category",
        "medicine category",
        "therapeutic category",
        "group",
    },
    "in_stock": {
        "stock",
        "in stock",
        "stock status",
        "availability",
        "available",
        "status",
        "qty",
        "quantity",
    },
}

REQUIRED_CANONICAL_FIELDS = (
    "manufacturer_name",
    "brand_name",
    "generic_drug_name",
    "ptr_price",
    "ptc_price",
)

TEMPLATE_HEADERS = [
    "Manufacturer Name",
    "Brand Name",
    "Generic Drug Name",
    "PTR",
    "PTC",
    "Category",
    "In Stock",
]

TEMPLATE_SAMPLE_ROWS = [
    [
        "GlaxoSmithKline Pharmaceuticals Ltd.",
        "Augmentin 625 Duo Tablet (10s)",
        "Amoxycillin 500mg + Clavulanic Acid 125mg",
        "162.40",
        "201.71",
        "Antibiotics & IV",
        "Yes",
    ],
    [
        "Alkem Laboratories Ltd.",
        "Pan-D Capsule PR (15s)",
        "Pantoprazole 40mg + Domperidone 30mg SR",
        "158.00",
        "199.00",
        "Gastro & Acidity",
        "Yes",
    ],
    [
        "Micro Labs Ltd.",
        "Dolo 650 Tablet (15s)",
        "Paracetamol IP 650mg",
        "26.80",
        "33.76",
        "Fever & Pain",
        "No",
    ],
]


def _normalize_header(header: Any) -> str:
    raw = str(header or "").strip().lower()
    raw = re.sub(r"[_\-/().]+", " ", raw)
    return re.sub(r"\s+", " ", raw).strip()


def _resolve_column_mapping(columns: list[Any]) -> dict[str, str]:
    """Map actual spreadsheet column names to canonical MedicineStock fields."""
    mapping: dict[str, str] = {}
    for col in columns:
        norm = _normalize_header(col)
        if not norm:
            continue
        for canonical, aliases in HEADER_ALIASES.items():
            if canonical in mapping:
                continue
            if norm in aliases or norm == canonical.replace("_", " "):
                mapping[canonical] = col
                break
    return mapping


def _parse_decimal_price(raw: Any) -> Decimal:
    cleaned = str(raw or "").strip()
    cleaned = re.sub(r"[₹$,\s]|\brs\.?", "", cleaned, flags=re.IGNORECASE)
    if not cleaned:
        raise ValueError("Price value is empty.")
    try:
        value = Decimal(cleaned).quantize(Decimal("0.01"))
    except (InvalidOperation, ValueError) as exc:
        raise ValueError(f"Invalid price '{raw}'.") from exc
    if value <= Decimal("0.00"):
        raise ValueError(f"Price must be greater than zero (got {value}).")
    return value


def _parse_in_stock(raw: Any) -> bool:
    if raw is None:
        return True
    text = str(raw).strip().lower()
    if not text:
        return True
    if text in {"false", "0", "no", "n", "out of stock", "out", "unavailable", "nil"}:
        return False
    if text in {"true", "1", "yes", "y", "available", "in stock", "instock"}:
        return True
    try:
        return float(text) > 0
    except ValueError:
        return "out" not in text and "unavail" not in text


def _read_dataframe(uploaded_file) -> pd.DataFrame:
    filename = (getattr(uploaded_file, "name", "") or "").lower()
    if filename.endswith(".csv"):
        raw_bytes = uploaded_file.read()
        for encoding in ("utf-8-sig", "utf-8", "latin-1"):
            try:
                text = raw_bytes.decode(encoding)
                return pd.read_csv(StringIO(text), dtype=str, keep_default_na=False)
            except UnicodeDecodeError:
                continue
        raise ValueError("Unable to decode CSV file. Please save as UTF-8.")

    if filename.endswith(".xlsx") or filename.endswith(".xls"):
        engine = "openpyxl" if filename.endswith(".xlsx") else None
        return pd.read_excel(
            uploaded_file,
            dtype=str,
            keep_default_na=False,
            engine=engine,
        )

    raise ValueError("Unsupported file format. Please upload a .csv, .xlsx, or .xls file.")


def process_medicine_bulk_upload(pharmacy: Pharmacy, uploaded_file) -> dict[str, Any]:
    """
    Parse a CSV/Excel file and perform an atomic bulk upsert for a single pharmacy tenant.
    """
    df = _read_dataframe(uploaded_file)
    if df.empty:
        raise ValueError("The uploaded file contains no medicine rows.")

    col_map = _resolve_column_mapping(list(df.columns))
    missing = [f for f in REQUIRED_CANONICAL_FIELDS if f not in col_map]
    if missing:
        friendly = {
            "manufacturer_name": "Manufacturer Name",
            "brand_name": "Brand Name",
            "generic_drug_name": "Generic Drug Name",
            "ptr_price": "PTR",
            "ptc_price": "PTC",
        }
        missing_names = ", ".join(friendly.get(m, m) for m in missing)
        raise ValueError(
            f"Missing required column(s): {missing_names}. "
            f"Detected headers: {list(df.columns)}"
        )

    parsed_rows: dict[tuple[str, str], dict[str, Any]] = {}
    errors: list[dict[str, Any]] = []

    for idx, row in df.iterrows():
        excel_row_num = int(idx) + 2  # Account for 1-based indexing + header row
        manufacturer = str(row.get(col_map["manufacturer_name"], "")).strip()
        brand = str(row.get(col_map["brand_name"], "")).strip()
        generic = str(row.get(col_map["generic_drug_name"], "")).strip()

        # Skip completely blank trailing lines
        if not manufacturer and not brand and not generic:
            continue

        if not manufacturer or not brand or not generic:
            errors.append(
                {
                    "row": excel_row_num,
                    "error": "Manufacturer Name, Brand Name, and Generic Drug Name are required.",
                }
            )
            continue

        try:
            ptr = _parse_decimal_price(row.get(col_map["ptr_price"]))
            ptc = _parse_decimal_price(row.get(col_map["ptc_price"]))
        except ValueError as exc:
            errors.append({"row": excel_row_num, "brand_name": brand, "error": str(exc)})
            continue

        category = "All Medicines"
        if "category" in col_map:
            raw_cat = str(row.get(col_map["category"], "")).strip()
            if raw_cat:
                category = raw_cat[:100]

        in_stock = True
        if "in_stock" in col_map:
            in_stock = _parse_in_stock(row.get(col_map["in_stock"]))

        dedup_key = (brand.lower(), manufacturer.lower())
        parsed_rows[dedup_key] = {
            "manufacturer_name": manufacturer[:255],
            "brand_name": brand[:255],
            "generic_drug_name": generic[:255],
            "ptr_price": ptr,
            "ptc_price": ptc,
            "category": category,
            "in_stock": in_stock,
        }

    created_count = 0
    updated_count = 0
    now = timezone.now()

    if parsed_rows:
        with transaction.atomic():
            existing_map = {
                (m.brand_name.strip().lower(), m.manufacturer_name.strip().lower()): m
                for m in MedicineStock.objects.select_for_update().filter(
                    pharmacy=pharmacy
                )
            }

            to_create: list[MedicineStock] = []
            to_update: list[MedicineStock] = []

            for key, payload in parsed_rows.items():
                existing = existing_map.get(key)
                if existing is not None:
                    existing.manufacturer_name = payload["manufacturer_name"]
                    existing.brand_name = payload["brand_name"]
                    existing.generic_drug_name = payload["generic_drug_name"]
                    existing.ptr_price = payload["ptr_price"]
                    existing.ptc_price = payload["ptc_price"]
                    existing.category = payload["category"]
                    existing.in_stock = payload["in_stock"]
                    existing.updated_at = now
                    to_update.append(existing)
                else:
                    to_create.append(MedicineStock(pharmacy=pharmacy, **payload))

            if to_create:
                MedicineStock.objects.bulk_create(to_create, batch_size=500)
                created_count = len(to_create)

            if to_update:
                MedicineStock.objects.bulk_update(
                    to_update,
                    fields=[
                        "manufacturer_name",
                        "brand_name",
                        "generic_drug_name",
                        "ptr_price",
                        "ptc_price",
                        "category",
                        "in_stock",
                        "updated_at",
                    ],
                    batch_size=500,
                )
                updated_count = len(to_update)

            pharmacy.last_stock_updated_at = now
            pharmacy.save(update_fields=["last_stock_updated_at", "updated_at"])

            StockUpdateLog.objects.create(
                pharmacy=pharmacy,
                update_type=StockUpdateLog.UpdateType.CSV_EXCEL_UPLOAD,
                records_processed=created_count + updated_count,
                remarks=(
                    f"Bulk upload ({getattr(uploaded_file, 'name', 'file')}): "
                    f"{created_count} created, {updated_count} updated, {len(errors)} errors"
                )[:255],
            )

    return {
        "created_count": created_count,
        "updated_count": updated_count,
        "total_processed": created_count + updated_count,
        "error_count": len(errors),
        "errors": errors,
        "last_stock_updated_at": pharmacy.last_stock_updated_at,
    }


def generate_sample_template_csv() -> bytes:
    """Return UTF-8 CSV template bytes with official UPFSDA column headers."""
    buffer = StringIO()
    writer = csv.writer(buffer)
    writer.writerow(TEMPLATE_HEADERS)
    for row in TEMPLATE_SAMPLE_ROWS:
        writer.writerow(row)
    return buffer.getvalue().encode("utf-8-sig")


def generate_sample_template_xlsx() -> bytes:
    """Return formatted Excel (.xlsx) template bytes with official UPFSDA column headers."""
    workbook = openpyxl.Workbook()
    sheet = workbook.active
    sheet.title = "UPFSDA Stock Template"
    sheet.append(TEMPLATE_HEADERS)

    for cell in sheet[1]:
        cell.font = openpyxl.styles.Font(bold=True, color="FFFFFF")
        cell.fill = openpyxl.styles.PatternFill(
            start_color="047857", end_color="047857", fill_type="solid"
        )

    for row in TEMPLATE_SAMPLE_ROWS:
        sheet.append(row)

    column_widths = [36, 30, 42, 12, 12, 22, 12]
    for idx, width in enumerate(column_widths, start=1):
        col_letter = openpyxl.utils.get_column_letter(idx)
        sheet.column_dimensions[col_letter].width = width

    output = BytesIO()
    workbook.save(output)
    return output.getvalue()
