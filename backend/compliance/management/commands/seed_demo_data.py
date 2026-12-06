from decimal import Decimal
from django.contrib.auth import get_user_model
from django.core.management.base import BaseCommand
from django.db import transaction
from django.utils import timezone

from compliance.models import MedicineStock, Pharmacist, Pharmacy, StockUpdateLog

User = get_user_model()

DEMO_MEDICINES_15 = [
    ("GlaxoSmithKline Pharmaceuticals Ltd.", "Augmentin 625 Duo Tablet (10s)", "Amoxycillin 500mg + Clavulanic Acid 125mg", "162.40", "201.71", "Antibiotics & IV", True),
    ("Alkem Laboratories Ltd.", "Pan-D Capsule PR (15s)", "Pantoprazole 40mg + Domperidone 30mg SR", "158.00", "199.00", "Gastro & Acidity", True),
    ("Micro Labs Ltd.", "Dolo 650 Tablet (15s)", "Paracetamol IP 650mg", "26.80", "33.76", "Fever & Pain", True),
    ("Aristo Pharmaceuticals Pvt. Ltd.", "Monocef 1g Injection (Vial)", "Ceftriaxone Sodium IP 1000mg", "51.20", "64.50", "Antibiotics & IV", True),
    ("Alembic Pharmaceuticals Ltd.", "Azithral 500 Tablet (5s)", "Azithromycin IP 500mg", "94.50", "119.50", "Antibiotics & IV", True),
    ("Glenmark Pharmaceuticals Ltd.", "Telma 40 Tablet (30s)", "Telmisartan IP 40mg", "274.00", "344.20", "Cardiac & Diabetes", True),
    ("USV Pvt. Ltd.", "Glycomet-GP 2 Tablet SR (15s)", "Glimepiride 2mg + Metformin 500mg SR", "171.60", "215.40", "Cardiac & Diabetes", False),
    ("Ipca Laboratories Ltd.", "Zerodol-SP Tablet (10s)", "Aceclofenac 100mg + Paracetamol 325mg + Serratiopeptidase 15mg", "96.40", "121.00", "Fever & Pain", True),
    ("Cipla Ltd.", "Montair LC Tablet (15s)", "Montelukast 10mg + Levocetirizine 5mg", "252.00", "317.80", "Allergy & Respiratory", True),
    ("Torrent Pharmaceuticals Ltd.", "Shelcal 500 Tablet (15s)", "Elemental Calcium 500mg + Vitamin D3 250 IU", "114.80", "144.30", "Vitamins & Care", True),
    ("Sanofi India Ltd.", "Allegra 120mg Tablet (10s)", "Fexofenadine Hydrochloride 120mg", "174.50", "219.65", "Allergy & Respiratory", False),
    ("Sun Pharmaceutical Industries Ltd.", "Pantocid 40 Tablet (15s)", "Pantoprazole Sodium IP 40mg", "124.00", "155.80", "Gastro & Acidity", True),
    ("Pfizer Ltd.", "Meronem 1g IV Injection (Vial)", "Meropenem IP 1000mg", "890.00", "1195.00", "Antibiotics & IV", True),
    ("Novo Nordisk India Pvt. Ltd.", "Mixtard 30/70 HM Penfill (3ml)", "Biphasic Isophane Insulin Injection IP (Human)", "288.00", "358.40", "Cardiac & Diabetes", False),
    ("Dr. Reddy's Laboratories Ltd.", "Omez 20 Capsule (20s)", "Omeprazole IP 20mg", "49.50", "63.20", "Gastro & Acidity", True),
]

BHAGWATI_MEDICINES = [
    ("Cipla Ltd.", "Foracort 200 Inhaler", "Budesonide 200mcg + Formoterol 6mcg", "312.00", "394.50", "Allergy & Respiratory", True),
    ("Sun Pharmaceutical Industries Ltd.", "Rosuvas 10 Tablet (15s)", "Rosuvastatin IP 10mg", "235.00", "298.00", "Cardiac & Diabetes", True),
    ("Abbott India Ltd.", "Thyronorm 50mcg Tablet (120s)", "Levothyroxine Sodium IP 50mcg", "168.00", "211.40", "Cardiac & Diabetes", True),
    ("Mankind Pharma Ltd.", "Moxikind-CV 625 Tablet (10s)", "Amoxycillin 500mg + Clavulanic Acid 125mg", "132.50", "168.00", "Antibiotics & IV", False),
    ("Zydus Lifesciences Ltd.", "Atorva 20 Tablet (15s)", "Atorvastatin IP 20mg", "178.00", "224.50", "Cardiac & Diabetes", True),
]


class Command(BaseCommand):
    help = "Populate DEMOMEDICALSTORE and BHAGWATIMEDICALSTORE with realistic UPFSDA demo data."

    @transaction.atomic
    def handle(self, *args, **options):
        now = timezone.now()

        stores_spec = [
            {
                "username": "demomedical",
                "email": "info@demomedicalstore.in",
                "slug": "DEMOMEDICALSTORE",
                "name": "DEMO MEDICAL STORE",
                "pharmacy_type": Pharmacy.PharmacyType.RETAIL,
                "license_no": "UP-32-20B/21B-2026-0001",
                "license_holder_name": "Ramesh Kumar Gupta",
                "address": "Ground Floor, Demo Market Complex, Hazratganj Main Road, Lucknow, Uttar Pradesh - 226001",
                "pincode": "226001",
                "district": "Lucknow",
                "state": "Uttar Pradesh",
                "phone": "+91 98000-00000",
                "opening_hours": "Open Daily: 08:00 AM - 11:00 PM",
                "plan_type": Pharmacy.PlanType.RETAIL_ANNUAL,
                "pharmacist_name": "Demo Pharmacist, B.Pharm",
                "pharmacist_reg_no": "UPPC/LKO/2026/000123",
                "medicines": DEMO_MEDICINES_15,
            },
            {
                "username": "bhagwatimedical",
                "email": "pharmacy@bhagwatihospital.in",
                "slug": "BHAGWATIMEDICALSTORE",
                "name": "BHAGWATI MEDICAL STORE",
                "pharmacy_type": Pharmacy.PharmacyType.HOSPITAL,
                "license_no": "UP-65-20B/21B-2026-0412",
                "license_holder_name": "Bhagwati Charitable Hospital Trust",
                "address": "Gate No. 2, Bhagwati Multispeciality Hospital Campus, Sigra, Varanasi, Uttar Pradesh - 221010",
                "pincode": "221010",
                "district": "Varanasi",
                "state": "Uttar Pradesh",
                "phone": "+91 98390-11223",
                "opening_hours": "Open 24 Hours (Hospital Counter)",
                "plan_type": Pharmacy.PlanType.HOSPITAL_ANNUAL,
                "pharmacist_name": "Dr. Anurag Mishra, M.Pharm",
                "pharmacist_reg_no": "UPPC/VNS/2026/004567",
                "medicines": BHAGWATI_MEDICINES,
            },
        ]

        for spec in stores_spec:
            user, user_created = User.objects.get_or_create(
                username=spec["username"],
                defaults={"email": spec["email"]},
            )
            if user_created:
                user.set_password("DemoPass@123")
                user.save()

            pharmacy, pharm_created = Pharmacy.objects.get_or_create(
                slug=spec["slug"],
                defaults={
                    "owner": user,
                    "name": spec["name"],
                    "pharmacy_type": spec["pharmacy_type"],
                    "license_no": spec["license_no"],
                    "license_holder_name": spec["license_holder_name"],
                    "address": spec["address"],
                    "pincode": spec["pincode"],
                    "district": spec["district"],
                    "state": spec["state"],
                    "phone": spec["phone"],
                    "email": spec["email"],
                    "opening_hours": spec["opening_hours"],
                    "plan_type": spec["plan_type"],
                    "last_stock_updated_at": now,
                },
            )
            if not pharm_created:
                pharmacy.last_stock_updated_at = now
                pharmacy.save(update_fields=["last_stock_updated_at", "updated_at"])

            Pharmacist.objects.get_or_create(
                pharmacy=pharmacy,
                registration_no=spec["pharmacist_reg_no"],
                defaults={
                    "name": spec["pharmacist_name"],
                    "council_name": "UP State Pharmacy Council",
                    "is_active": True,
                },
            )

            count = 0
            for mfg, brand, generic, ptr, ptc, category, in_stock in spec["medicines"]:
                MedicineStock.objects.update_or_create(
                    pharmacy=pharmacy,
                    brand_name=brand,
                    manufacturer_name=mfg,
                    defaults={
                        "generic_drug_name": generic,
                        "ptr_price": Decimal(ptr),
                        "ptc_price": Decimal(ptc),
                        "category": category,
                        "in_stock": in_stock,
                    },
                )
                count += 1

            StockUpdateLog.objects.create(
                pharmacy=pharmacy,
                update_type=StockUpdateLog.UpdateType.CSV_EXCEL_UPLOAD,
                records_processed=count,
                remarks="Seeded initial UPFSDA compliance catalog",
            )

            self.stdout.write(
                self.style.SUCCESS(
                    f"Seeded {pharmacy.slug} ({count} medicines) • Owner login: {spec['username']} / DemoPass@123"
                )
            )
