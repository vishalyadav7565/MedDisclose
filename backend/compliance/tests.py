from io import BytesIO
import re
import shutil
import tempfile
from pathlib import Path
from PIL import Image
from django.contrib.auth import get_user_model
from django.core import mail
from django.core.exceptions import ValidationError
from django.core.files.uploadedfile import SimpleUploadedFile
from django.core.management import call_command
from django.test import override_settings
from openpyxl import Workbook
from rest_framework import status
from rest_framework.test import APITestCase

from compliance.models import MedicineStock, Pharmacy, StockUpdateLog, StoredMedia

TEMP_MEDIA_DIR = tempfile.mkdtemp(prefix="meddisclose_test_media_")


@override_settings(MEDIA_ROOT=TEMP_MEDIA_DIR)
class MedDiscloseBackendTests(APITestCase):
    @classmethod
    def tearDownClass(cls):
        super().tearDownClass()
        shutil.rmtree(TEMP_MEDIA_DIR, ignore_errors=True)
    def setUp(self):
        call_command("seed_demo_data")
        self.demo_store = Pharmacy.objects.get(slug="DEMOMEDICALSTORE")
        self.bhagwati_store = Pharmacy.objects.get(slug="BHAGWATIMEDICALSTORE")

    def test_public_directory_and_store_detail(self):
        health = self.client.get("/api/health/")
        self.assertEqual(health.status_code, status.HTTP_200_OK)
        self.assertEqual(health.data["status"], "ok")

        resp = self.client.get("/api/public/directory/?search=Varanasi")
        self.assertEqual(resp.status_code, status.HTTP_200_OK)
        results = resp.data["results"]
        self.assertEqual(len(results), 1)
        self.assertEqual(results[0]["slug"], "BHAGWATIMEDICALSTORE")

        detail = self.client.get("/api/public/store/DEMOMEDICALSTORE/")
        self.assertEqual(detail.status_code, status.HTTP_200_OK)
        self.assertTrue(detail.data["is_weekly_compliant"])
        self.assertEqual(detail.data["stock_summary"]["total_listed"], 15)
        self.assertIsNotNone(detail.data["active_pharmacist"])
        self.assertIn("DEMOMEDICALSTORE_qr", detail.data["qr_code_url"])
        self.assertTrue(detail.data["qr_code_url"].endswith(".png"))

    def test_public_medicines_search_and_filters(self):
        resp = self.client.get(
            "/api/public/store/DEMOMEDICALSTORE/medicines/?search=Paracetamol&in_stock=true"
        )
        self.assertEqual(resp.status_code, status.HTTP_200_OK)
        brands = [item["brand_name"] for item in resp.data["results"]]
        self.assertIn("Dolo 650 Tablet (15s)", brands)
        self.assertIn("Zerodol-SP Tablet (10s)", brands)

    def _make_test_image(self, filename="pharmacist.png"):
        buf = BytesIO()
        Image.new("RGB", (64, 64), color=(16, 185, 129)).save(buf, format="PNG")
        buf.seek(0)
        return SimpleUploadedFile(filename, buf.getvalue(), content_type="image/png")

    def test_register_login_and_slug_immutability(self):
        email = "sharma@pharmacy.in"

        # 1. Send & verify Email OTP before registration
        otp_resp = self.client.post(
            "/api/auth/send-email-otp/", {"email": email}, format="json"
        )
        self.assertEqual(otp_resp.status_code, status.HTTP_200_OK)
        self.assertEqual(len(mail.outbox), 1)
        otp_match = re.search(r"\b(\d{6})\b", mail.outbox[-1].body)
        self.assertIsNotNone(otp_match)
        sent_otp = otp_match.group(1)

        bad_verify = self.client.post(
            "/api/auth/verify-email-otp/",
            {"email": email, "otp": "000000"},
            format="json",
        )
        self.assertEqual(bad_verify.status_code, status.HTTP_400_BAD_REQUEST)

        verify_resp = self.client.post(
            "/api/auth/verify-email-otp/",
            {"email": email, "otp": sent_otp},
            format="json",
        )
        self.assertEqual(verify_resp.status_code, status.HTTP_200_OK)
        self.assertTrue(verify_resp.data["verified"])

        # 2. Missing required fields should fail validation
        incomplete = self.client.post(
            "/api/auth/register-pharmacy/",
            {
                "email": email,
                "password": "StrongPassword123",
                "name": "Sharma Medical Store",
            },
            format="multipart",
        )
        self.assertEqual(incomplete.status_code, status.HTTP_400_BAD_REQUEST)

        # 3. Complete multipart registration with verified OTP
        reg_payload = {
            "email": email,
            "password": "StrongPassword123",
            "name": "Sharma Medical Store",
            "slug": "SHARMAMEDICAL",
            "pharmacy_type": "RETAIL",
            "license_no": "UP-32-20B/21B-2026-9999",
            "license_holder_name": "Anil Sharma",
            "license_document": SimpleUploadedFile(
                "drug_license.pdf", b"%PDF-1.4 demo license", content_type="application/pdf"
            ),
            "address": "Gomti Nagar, Lucknow",
            "pincode": "226010",
            "district": "Lucknow",
            "state": "Uttar Pradesh",
            "phone": "9811122233",
            "plan_type": "RETAIL_ANNUAL",
            "pharmacist_name": "Pooja Verma, B.Pharm",
            "pharmacist_registration_no": "UPPC/LKO/2026/009999",
            "pharmacist_photo": self._make_test_image("pooja.png"),
            "pharmacist_certificate_doc": SimpleUploadedFile(
                "uppc_cert.pdf", b"%PDF-1.4 uppc cert", content_type="application/pdf"
            ),
        }
        reg_resp = self.client.post(
            "/api/auth/register-pharmacy/", reg_payload, format="multipart"
        )
        self.assertEqual(reg_resp.status_code, status.HTTP_201_CREATED)
        self.assertIn("access", reg_resp.data)
        self.assertEqual(reg_resp.data["pharmacy"]["slug"], "SHARMAMEDICAL")
        self.assertTrue(bool(reg_resp.data["pharmacy"]["license_document_url"]))
        self.assertTrue(
            bool(reg_resp.data["pharmacy"]["active_pharmacist"]["photo_url"])
        )
        self.assertTrue(
            bool(reg_resp.data["pharmacy"]["active_pharmacist"]["certificate_doc_url"])
        )

        # Verify QR was auto-generated, pincode/state saved, and welcome email sent with QR + backpanel link
        self.assertTrue(reg_resp.data["welcome_email_sent"])
        self.assertEqual(len(mail.outbox), 2)  # 1 OTP mail + 1 Welcome portal mail
        welcome_mail = mail.outbox[-1]
        self.assertIn("/admin", welcome_mail.body)
        self.assertIn("/SHARMAMEDICAL/home", welcome_mail.body)
        self.assertEqual(len(welcome_mail.attachments), 1)
        self.assertEqual(welcome_mail.attachments[0][0], "SHARMAMEDICAL_counter_qr.png")

        new_store = Pharmacy.objects.get(slug="SHARMAMEDICAL")
        self.assertTrue(bool(new_store.qr_code))
        self.assertEqual(new_store.pincode, "226010")
        self.assertEqual(new_store.state, "Uttar Pradesh")

        # Verify model-level slug immutability
        new_store.slug = "CHANGEDSLUG"
        with self.assertRaises(ValidationError):
            new_store.save()

        # Verify login by phone works
        login_resp = self.client.post(
            "/api/auth/login/",
            {"identifier": "9811122233", "password": "StrongPassword123"},
            format="json",
        )
        self.assertEqual(login_resp.status_code, status.HTTP_200_OK)
        self.assertEqual(login_resp.data["pharmacy"]["slug"], "SHARMAMEDICAL")

        # Verify regenerate QR & send portal email endpoints
        self.client.credentials(
            HTTP_AUTHORIZATION=f"Bearer {login_resp.data['access']}"
        )
        qr_resp = self.client.post("/api/admin/pharmacy/regenerate-qr/")
        self.assertEqual(qr_resp.status_code, status.HTTP_200_OK)
        self.assertIn("qr_code_url", qr_resp.data)

        email_resp = self.client.post("/api/admin/pharmacy/send-portal-email/")
        self.assertEqual(email_resp.status_code, status.HTTP_200_OK)
        self.assertEqual(email_resp.data["sent_to"], email)

    def test_tenant_isolation_and_bulk_upload(self):
        login_resp = self.client.post(
            "/api/auth/login/",
            {"identifier": "demomedical", "password": "DemoPass@123"},
            format="json",
        )
        token = login_resp.data["access"]
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {token}")

        # Attempt to modify Bhagwati Medical Store's medicine -> must return 404
        other_med = MedicineStock.objects.filter(pharmacy=self.bhagwati_store).first()
        forbidden = self.client.patch(
            f"/api/admin/medicines/{other_med.id}/",
            {"in_stock": False},
            format="json",
        )
        self.assertEqual(forbidden.status_code, status.HTTP_404_NOT_FOUND)

        # CSV bulk upload with flexible headers (1 update + 1 create)
        csv_content = (
            "Company,Item Name,Salt,PTR,PTC,Stock Status,Category\n"
            "Micro Labs Ltd.,Dolo 650 Tablet (15s),Paracetamol IP 650mg,27.00,34.00,Available,Fever & Pain\n"
            "Zydus,Atorva 10 Tablet (15s),Atorvastatin 10mg,110.00,140.00,Out of Stock,Cardiac & Diabetes\n"
        ).encode("utf-8")
        csv_file = SimpleUploadedFile("weekly.csv", csv_content, content_type="text/csv")
        upload_resp = self.client.post(
            "/api/admin/medicines/bulk-upload/",
            {"file": csv_file},
            format="multipart",
        )
        self.assertEqual(upload_resp.status_code, status.HTTP_200_OK)
        self.assertEqual(upload_resp.data["created_count"], 1)
        self.assertEqual(upload_resp.data["updated_count"], 1)
        self.assertEqual(upload_resp.data["errors"], [])

        # Excel (.xlsx) bulk upload
        wb = Workbook()
        ws = wb.active
        ws.append(["Manufacturer", "Brand", "Generic", "PTR", "PTC", "In Stock"])
        ws.append(["Lupin", "Gluconorm G1", "Glimepiride 1mg + Metformin 500mg", 95.5, 122.0, "Yes"])
        buf = BytesIO()
        wb.save(buf)
        buf.seek(0)
        xlsx_file = SimpleUploadedFile(
            "stock.xlsx",
            buf.getvalue(),
            content_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        )
        xlsx_resp = self.client.post(
            "/api/admin/medicines/bulk-upload/",
            {"file": xlsx_file},
            format="multipart",
        )
        self.assertEqual(xlsx_resp.status_code, status.HTTP_200_OK)
        self.assertEqual(xlsx_resp.data["created_count"], 1)

        self.assertTrue(
            StockUpdateLog.objects.filter(
                pharmacy=self.demo_store,
                update_type=StockUpdateLog.UpdateType.CSV_EXCEL_UPLOAD,
            ).exists()
        )

        # Sample template download (CSV and XLSX)
        csv_tpl = self.client.get("/api/admin/medicines/sample-template/")
        self.assertEqual(csv_tpl.status_code, status.HTTP_200_OK)
        xlsx_tpl = self.client.get("/api/admin/medicines/sample-template/?export=xlsx")
        self.assertEqual(xlsx_tpl.status_code, status.HTTP_200_OK)

        # Profile update keeps slug immutable and updates active pharmacist
        profile_patch = self.client.patch(
            "/api/admin/pharmacy/profile/",
            {
                "slug": "HACKEDSLUG",
                "opening_hours": "24 Hours",
                "pharmacist_name": "Updated Pharmacist, M.Pharm",
            },
            format="json",
        )
        self.assertEqual(profile_patch.status_code, status.HTTP_200_OK)
        self.assertEqual(profile_patch.data["slug"], "DEMOMEDICALSTORE")
        self.assertEqual(profile_patch.data["opening_hours"], "24 Hours")
        self.assertEqual(
            profile_patch.data["active_pharmacist"]["name"],
            "Updated Pharmacist, M.Pharm",
        )

        # Audit logs endpoint
        logs_resp = self.client.get("/api/admin/stock-logs/")
        self.assertEqual(logs_resp.status_code, status.HTTP_200_OK)
        self.assertGreaterEqual(len(logs_resp.data["results"]), 1)

    def test_medicine_batch_number_and_expiry_date(self):
        login_resp = self.client.post(
            "/api/auth/login/",
            {"identifier": "demomedical", "password": "DemoPass@123"},
            format="json",
        )
        token = login_resp.data["access"]
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {token}")

        # 1. Manual creation with batch_number, expiry_date, and mrp_price
        create_resp = self.client.post(
            "/api/admin/medicines/",
            {
                "manufacturer_name": "Cipla Ltd.",
                "brand_name": "Azee 500 Tablet (5s)",
                "generic_drug_name": "Azithromycin IP 500mg",
                "batch_number": "AZE2610X",
                "expiry_date": "2028-10-31",
                "ptr_price": "92.00",
                "ptc_price": "118.00",
                "mrp_price": "130.00",
                "category": "Antibiotics & IV",
                "in_stock": True,
            },
            format="json",
        )
        self.assertEqual(create_resp.status_code, status.HTTP_201_CREATED)
        self.assertEqual(create_resp.data["batch_number"], "AZE2610X")
        self.assertEqual(create_resp.data["expiry_date"], "2028-10-31")
        self.assertEqual(create_resp.data["mrp_price"], "130.00")

        # 2. Manual creation with empty expiry_date and mrp_price normalizes to None
        blank_exp_resp = self.client.post(
            "/api/admin/medicines/",
            {
                "manufacturer_name": "Sun Pharma",
                "brand_name": "Volini Gel 30g",
                "generic_drug_name": "Diclofenac Diethylamine",
                "batch_number": "VOL2601",
                "expiry_date": "",
                "ptr_price": "85.00",
                "ptc_price": "110.00",
                "mrp_price": "",
                "category": "Fever & Pain",
                "in_stock": True,
            },
            format="json",
        )
        self.assertEqual(blank_exp_resp.status_code, status.HTTP_201_CREATED)
        self.assertEqual(blank_exp_resp.data["batch_number"], "VOL2601")
        self.assertIsNone(blank_exp_resp.data["expiry_date"])
        self.assertIsNone(blank_exp_resp.data["mrp_price"])

        # 3. Public endpoint exposes batch_number, expiry_date, mrp_price, and searches by batch_number
        public_resp = self.client.get(
            "/api/public/store/DEMOMEDICALSTORE/medicines/?search=AZE2610X"
        )
        self.assertEqual(public_resp.status_code, status.HTTP_200_OK)
        self.assertEqual(len(public_resp.data["results"]), 1)
        self.assertEqual(public_resp.data["results"][0]["brand_name"], "Azee 500 Tablet (5s)")
        self.assertEqual(public_resp.data["results"][0]["expiry_date"], "2028-10-31")
        self.assertEqual(public_resp.data["results"][0]["mrp_price"], "130.00")

        # 4. Bulk CSV upload with Batch Number, Expiry Date & MRP (plus invalid expiry error check)
        csv_content = (
            "Manufacturer Name,Brand Name,Generic Drug Name,Batch Number,Expiry Date,PTR,PTC,MRP,Category,In Stock\n"
            "Mankind Pharma,Prega News Kit,hCG Test Kit,PRG2605Z,31/05/2028,42.00,60.00,65.00,Vitamins & Care,Available\n"
            "Test Mfg,Bad Exp Med,Test Salt,BAD01,not-a-date,10.00,15.00,18.00,Fever & Pain,Available\n"
        ).encode("utf-8")
        csv_file = SimpleUploadedFile("batch_exp.csv", csv_content, content_type="text/csv")
        bulk_resp = self.client.post(
            "/api/admin/medicines/bulk-upload/",
            {"file": csv_file},
            format="multipart",
        )
        self.assertEqual(bulk_resp.status_code, status.HTTP_200_OK)
        self.assertEqual(bulk_resp.data["created_count"], 1)
        self.assertEqual(len(bulk_resp.data["errors"]), 1)
        saved_med = MedicineStock.objects.get(
            pharmacy=self.demo_store, brand_name="Prega News Kit"
        )
        self.assertEqual(saved_med.batch_number, "PRG2605Z")
        self.assertEqual(str(saved_med.expiry_date), "2028-05-31")
        self.assertEqual(str(saved_med.mrp_price), "65.00")

    def test_health_and_spa_routing(self):
        from pathlib import Path
        import tempfile
        from django.test import override_settings

        health = self.client.get("/api/health/")
        self.assertEqual(health.status_code, status.HTTP_200_OK)
        self.assertEqual(health.data["status"], "ok")

        missing_api = self.client.get("/api/does-not-exist/")
        self.assertEqual(missing_api.status_code, status.HTTP_404_NOT_FOUND)

        with tempfile.TemporaryDirectory() as tmpdir:
            dist = Path(tmpdir)
            (dist / "index.html").write_text("<html><body>SPA OK</body></html>", encoding="utf-8")
            with override_settings(FRONTEND_DIST_DIR=dist):
                for route in ("/", "/login", "/register", "/admin", "/admin/standee", "/DEMOMEDICALSTORE/home"):
                    resp = self.client.get(route)
                    self.assertEqual(resp.status_code, status.HTTP_200_OK)
                    body = b"".join(resp.streaming_content).decode("utf-8")
                    self.assertIn("SPA OK", body)

    def test_brevo_http_email_backend_sends_html_and_attachment(self):
        import json
        from unittest.mock import MagicMock, patch
        from django.core.mail import EmailMultiAlternatives
        from django.test import override_settings

        fake_resp = MagicMock()
        fake_resp.status = 201
        fake_resp.__enter__.return_value = fake_resp
        fake_resp.__exit__.return_value = False

        with override_settings(
            BREVO_API_KEY="xkeysib-test-key",
            EMAIL_BACKEND="compliance.email_backends.BrevoAPIEmailBackend",
            DEFAULT_FROM_EMAIL="ReconMart <sender@example.com>",
        ):
            with patch("urllib.request.urlopen", return_value=fake_resp) as mock_open:
                msg = EmailMultiAlternatives(
                    subject="OTP Test",
                    body="Code: 123456",
                    to=["owner@example.com"],
                )
                msg.attach_alternative("<p>Code: <b>123456</b></p>", "text/html")
                msg.attach("qr.png", b"PNGDATA", "image/png")
                sent = msg.send()

        self.assertEqual(sent, 1)
        req = mock_open.call_args[0][0]
        body = json.loads(req.data.decode("utf-8"))
        self.assertEqual(req.get_header("Api-key"), "xkeysib-test-key")
        self.assertEqual(body["sender"], {"name": "ReconMart", "email": "sender@example.com"})
        self.assertEqual(body["to"], [{"email": "owner@example.com"}])
        self.assertEqual(body["textContent"], "Code: 123456")
        self.assertEqual(body["htmlContent"], "<p>Code: <b>123456</b></p>")
        self.assertEqual(body["attachment"][0]["name"], "qr.png")

    def test_register_pharmacy_requires_otp_and_supports_inline_otp(self):
        payload = {
            "email": "inlineotp@sharmamedical.in",
            "password": "StrongPassword123",
            "name": "Direct Medical Store",
            "slug": "DIRECTMEDICAL",
            "pharmacy_type": "HOSPITAL",
            "hospital_name": "Awadh Multispeciality Hospital",
            "license_no": "UP-32-20B/21B-2026-7777",
            "second_license_no": "UP-32-20/21-2026-8888",
            "license_holder_name": "Vikram Singh",
            "license_document": SimpleUploadedFile(
                "drug_license.pdf", b"%PDF-1.4 direct license", content_type="application/pdf"
            ),
            "address": "Alambagh, Lucknow",
            "pincode": "226005",
            "district": "Lucknow",
            "state": "Uttar Pradesh",
            "phone": "9811100099",
            "plan_type": "TRIAL",
            "pharmacist_name": "Ritu Sharma, B.Pharm",
            "pharmacist_registration_no": "UPPC/LKO/2026/007777",
            "pharmacist_photo": self._make_test_image("ritu.png"),
            "store_logo": self._make_test_image("store_logo.png"),
            "hospital_logo": self._make_test_image("hospital_logo.png"),
        }
        # Without OTP -> must be rejected
        no_otp_resp = self.client.post(
            "/api/auth/register-pharmacy/", payload, format="multipart"
        )
        self.assertEqual(no_otp_resp.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("email_otp", no_otp_resp.data)

        # Request OTP and submit it inline during registration
        otp_resp = self.client.post(
            "/api/auth/send-email-otp/",
            {"email": "inlineotp@sharmamedical.in"},
            format="json",
        )
        self.assertEqual(otp_resp.status_code, status.HTTP_200_OK)
        inline_match = re.search(r"\b(\d{6})\b", mail.outbox[-1].body)
        self.assertIsNotNone(inline_match)
        payload["email_otp"] = inline_match.group(1)
        payload["license_document"] = SimpleUploadedFile(
            "drug_license.pdf", b"%PDF-1.4 direct license", content_type="application/pdf"
        )
        payload["pharmacist_photo"] = self._make_test_image("ritu.png")
        payload["store_logo"] = self._make_test_image("store_logo.png")
        payload["hospital_logo"] = self._make_test_image("hospital_logo.png")

        resp = self.client.post("/api/auth/register-pharmacy/", payload, format="multipart")
        self.assertEqual(resp.status_code, status.HTTP_201_CREATED)
        self.assertIn("access", resp.data)
        self.assertEqual(resp.data["pharmacy"]["slug"], "DIRECTMEDICAL")
        self.assertEqual(
            resp.data["pharmacy"]["second_license_no"], "UP-32-20/21-2026-8888"
        )
        self.assertEqual(
            resp.data["pharmacy"]["hospital_name"], "Awadh Multispeciality Hospital"
        )
        self.assertTrue(bool(resp.data["pharmacy"]["store_logo_url"]))
        self.assertTrue(bool(resp.data["pharmacy"]["hospital_logo_url"]))

        # Public store detail & directory search by second_license_no and hospital_name
        detail_resp = self.client.get("/api/public/store/DIRECTMEDICAL/")
        self.assertEqual(detail_resp.status_code, status.HTTP_200_OK)
        self.assertEqual(
            detail_resp.data["second_license_no"], "UP-32-20/21-2026-8888"
        )
        self.assertEqual(
            detail_resp.data["hospital_name"], "Awadh Multispeciality Hospital"
        )
        self.assertTrue(bool(detail_resp.data["store_logo_url"]))
        self.assertTrue(bool(detail_resp.data["hospital_logo_url"]))

        dir_resp = self.client.get(
            "/api/public/directory/?search=UP-32-20/21-2026-8888"
        )
        self.assertEqual(dir_resp.status_code, status.HTTP_200_OK)
        rows = (
            dir_resp.data
            if isinstance(dir_resp.data, list)
            else dir_resp.data.get("results", [])
        )
        self.assertEqual(len(rows), 1)
        self.assertEqual(rows[0]["slug"], "DIRECTMEDICAL")

        hosp_dir_resp = self.client.get(
            "/api/public/directory/?search=Awadh%20Multispeciality"
        )
        self.assertEqual(hosp_dir_resp.status_code, status.HTTP_200_OK)
        hosp_rows = (
            hosp_dir_resp.data
            if isinstance(hosp_dir_resp.data, list)
            else hosp_dir_resp.data.get("results", [])
        )
        self.assertEqual(len(hosp_rows), 1)
        self.assertEqual(hosp_rows[0]["hospital_name"], "Awadh Multispeciality Hospital")

        # StoredMedia persistence: delete uploaded pharmacist photo from local disk and confirm /media/ still serves it
        created_store = Pharmacy.objects.get(slug="DIRECTMEDICAL")
        active_pharm = created_store.pharmacists.first()
        photo_rel_name = active_pharm.photo.name
        self.assertTrue(StoredMedia.objects.filter(name=photo_rel_name).exists())
        local_photo_path = Path(TEMP_MEDIA_DIR) / photo_rel_name
        if local_photo_path.exists():
            local_photo_path.unlink()
        media_resp = self.client.get(f"/media/{photo_rel_name}")
        self.assertEqual(media_resp.status_code, status.HTTP_200_OK)
        self.assertTrue(media_resp.content.startswith(b"\x89PNG"))

        # Update second_license_no and hospital_name via admin profile endpoint
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {resp.data['access']}")
        patch_resp = self.client.patch(
            "/api/admin/pharmacy/profile/",
            {
                "second_license_no": "UP-32-21C-2026-9090",
                "hospital_name": "Awadh Trauma & Medical Center",
            },
            format="json",
        )
        self.assertEqual(patch_resp.status_code, status.HTTP_200_OK)
        self.assertEqual(patch_resp.data["second_license_no"], "UP-32-21C-2026-9090")
        self.assertEqual(
            patch_resp.data["hospital_name"], "Awadh Trauma & Medical Center"
        )

        # Update & clear store_logo / hospital_logo via admin profile endpoint
        old_qr_name = Pharmacy.objects.get(slug="DIRECTMEDICAL").qr_code.name
        logo_patch = self.client.patch(
            "/api/admin/pharmacy/profile/",
            {
                "store_logo": self._make_test_image("new_store_logo.png"),
                "clear_hospital_logo": "true",
            },
            format="multipart",
        )
        self.assertEqual(logo_patch.status_code, status.HTTP_200_OK)
        self.assertIn("new_store_logo", logo_patch.data["store_logo_url"])
        self.assertEqual(logo_patch.data["hospital_logo_url"], "")
        new_qr_name = Pharmacy.objects.get(slug="DIRECTMEDICAL").qr_code.name
        self.assertNotEqual(old_qr_name, new_qr_name)

    def test_platform_superadmin_endpoints(self):
        User = get_user_model()
        # Regular pharmacy owner must be denied (403)
        owner_login = self.client.post(
            "/api/auth/login/",
            {"identifier": "demomedical", "password": "DemoPass@123"},
            format="json",
        )
        self.assertEqual(owner_login.status_code, status.HTTP_200_OK)
        self.assertFalse(owner_login.data["user"]["is_superuser"])
        self.client.credentials(
            HTTP_AUTHORIZATION=f"Bearer {owner_login.data['access']}"
        )
        denied = self.client.get("/api/platform/overview/")
        self.assertEqual(denied.status_code, status.HTTP_403_FORBIDDEN)

        # Create superuser & login via /api/auth/login/ (even if email matches an existing owner)
        User.objects.create_superuser(
            username="medadmin",
            email="info@demomedicalstore.in",
            password="SuperSecret@123",
        )
        admin_login = self.client.post(
            "/api/auth/login/",
            {"identifier": "info@demomedicalstore.in", "password": "SuperSecret@123"},
            format="json",
        )
        self.assertEqual(admin_login.status_code, status.HTTP_200_OK)
        self.assertTrue(admin_login.data["user"]["is_superuser"])
        self.assertIsNone(admin_login.data["pharmacy"])
        # Existing store owner with same email can still sign in with their own password
        owner_same_email = self.client.post(
            "/api/auth/login/",
            {"identifier": "info@demomedicalstore.in", "password": "DemoPass@123"},
            format="json",
        )
        self.assertEqual(owner_same_email.status_code, status.HTTP_200_OK)
        self.assertFalse(owner_same_email.data["user"]["is_superuser"])
        self.client.credentials(
            HTTP_AUTHORIZATION=f"Bearer {admin_login.data['access']}"
        )

        # Overview KPIs
        ov = self.client.get("/api/platform/overview/")
        self.assertEqual(ov.status_code, status.HTTP_200_OK)
        self.assertEqual(ov.data["total_pharmacies"], 2)
        self.assertEqual(ov.data["active_pharmacies"], 2)

        # List & search pharmacies
        lst = self.client.get("/api/platform/pharmacies/?search=Bhagwati")
        self.assertEqual(lst.status_code, status.HTTP_200_OK)
        rows = lst.data["results"] if isinstance(lst.data, dict) else lst.data
        self.assertEqual(len(rows), 1)
        bhagwati_id = rows[0]["id"]

        # Detail & PATCH store status/plan
        detail = self.client.get(f"/api/platform/pharmacies/{bhagwati_id}/")
        self.assertEqual(detail.status_code, status.HTTP_200_OK)
        self.assertEqual(detail.data["pharmacy"]["slug"], "BHAGWATIMEDICALSTORE")

        # Log in as Bhagwati owner before blocking so we can verify existing JWT also loses access
        bhagwati_login = self.client.post(
            "/api/auth/login/",
            {"identifier": "bhagwatimedical", "password": "DemoPass@123"},
            format="json",
        )
        self.assertEqual(bhagwati_login.status_code, status.HTTP_200_OK)
        bhagwati_token = bhagwati_login.data["access"]

        self.client.credentials(
            HTTP_AUTHORIZATION=f"Bearer {admin_login.data['access']}"
        )

        # Block store from admin panel -> QR endpoints, directory & owner login must fail
        patch_resp = self.client.patch(
            f"/api/platform/pharmacies/{bhagwati_id}/",
            {
                "is_active": False,
                "plan_type": "TRIAL",
                "block_reason": "Weekly update overdue",
            },
            format="json",
        )
        self.assertEqual(patch_resp.status_code, status.HTTP_200_OK)
        self.assertFalse(patch_resp.data["is_active"])
        self.assertEqual(patch_resp.data["plan_type"], "TRIAL")
        self.assertEqual(patch_resp.data["block_reason"], "Weekly update overdue")
        self.assertIsNotNone(patch_resp.data["blocked_at"])

        # Configure support team details in platform settings so blocked QR returns them
        self.client.patch(
            "/api/platform/pricing/",
            {
                "support_email": "help@reconmart.in",
                "support_phone": "+919919855322",
                "support_whatsapp": "919919855322",
            },
            format="json",
        )

        # Public QR endpoints must return 403 STORE_BLOCKED with support contact
        blocked_store_resp = self.client.get("/api/public/store/BHAGWATIMEDICALSTORE/")
        self.assertEqual(blocked_store_resp.status_code, status.HTTP_403_FORBIDDEN)
        self.assertEqual(blocked_store_resp.data["code"], "STORE_BLOCKED")
        self.assertTrue(blocked_store_resp.data["blocked"])
        self.assertEqual(blocked_store_resp.data["block_reason"], "Weekly update overdue")
        self.assertEqual(blocked_store_resp.data["support_email"], "help@reconmart.in")
        self.assertEqual(blocked_store_resp.data["support_phone"], "+919919855322")
        self.assertEqual(blocked_store_resp.data["support_whatsapp"], "919919855322")

        blocked_meds_resp = self.client.get(
            "/api/public/store/BHAGWATIMEDICALSTORE/medicines/"
        )
        self.assertEqual(blocked_meds_resp.status_code, status.HTTP_403_FORBIDDEN)
        self.assertEqual(blocked_meds_resp.data["code"], "STORE_BLOCKED")

        # Blocked store excluded from public directory
        dir_resp = self.client.get("/api/public/directory/?search=Bhagwati")
        self.assertEqual(dir_resp.status_code, status.HTTP_200_OK)
        self.assertEqual(len(dir_resp.data["results"]), 0)

        # Blocked store owner cannot log in or use existing token
        blocked_owner_login = self.client.post(
            "/api/auth/login/",
            {"identifier": "bhagwatimedical", "password": "DemoPass@123"},
            format="json",
        )
        self.assertEqual(blocked_owner_login.status_code, status.HTTP_400_BAD_REQUEST)

        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {bhagwati_token}")
        blocked_owner_profile = self.client.get("/api/admin/pharmacy/profile/")
        self.assertEqual(blocked_owner_profile.status_code, status.HTTP_403_FORBIDDEN)

        # Unblock store as admin -> QR portal works again
        self.client.credentials(
            HTTP_AUTHORIZATION=f"Bearer {admin_login.data['access']}"
        )
        unblock_resp = self.client.patch(
            f"/api/platform/pharmacies/{bhagwati_id}/",
            {"is_active": True},
            format="json",
        )
        self.assertEqual(unblock_resp.status_code, status.HTTP_200_OK)
        self.assertTrue(unblock_resp.data["is_active"])
        self.assertIsNone(unblock_resp.data["blocked_at"])
        self.assertEqual(unblock_resp.data["block_reason"], "")

        restored_qr = self.client.get("/api/public/store/BHAGWATIMEDICALSTORE/")
        self.assertEqual(restored_qr.status_code, status.HTTP_200_OK)

        # Regenerate QR
        qr_resp = self.client.post(
            f"/api/platform/pharmacies/{bhagwati_id}/regenerate-qr/"
        )
        self.assertEqual(qr_resp.status_code, status.HTTP_200_OK)
        self.assertTrue(bool(qr_resp.data["qr_code_url"]))

        # Delete store
        del_resp = self.client.delete(f"/api/platform/pharmacies/{bhagwati_id}/")
        self.assertEqual(del_resp.status_code, status.HTTP_204_NO_CONTENT)
        self.assertFalse(Pharmacy.objects.filter(pk=bhagwati_id).exists())

        # Platform pricing GET & PATCH + public pricing check
        pub_pricing = self.client.get("/api/public/pricing/")
        self.assertEqual(pub_pricing.status_code, status.HTTP_200_OK)
        self.assertEqual(pub_pricing.data["self_update_annual_price"], 4999)
        self.assertEqual(pub_pricing.data["managed_annual_price"], 9999)

        patch_pricing = self.client.patch(
            "/api/platform/pricing/",
            {
                "self_update_annual_price": 5499,
                "managed_annual_price": 10999,
            },
            format="json",
        )
        self.assertEqual(patch_pricing.status_code, status.HTTP_200_OK)
        self.assertEqual(patch_pricing.data["self_update_annual_price"], 5499)
        self.assertEqual(patch_pricing.data["managed_annual_price"], 10999)

        pub_pricing_after = self.client.get("/api/public/pricing/")
        self.assertEqual(pub_pricing_after.data["self_update_annual_price"], 5499)
        self.assertEqual(pub_pricing_after.data["managed_annual_price"], 10999)

        # Registration popup & offer style config (public GET + platform PATCH)
        pub_popup = self.client.get("/api/public/popup/")
        self.assertEqual(pub_popup.status_code, status.HTTP_200_OK)
        self.assertTrue(pub_popup.data["is_enabled"])
        self.assertEqual(pub_popup.data["popup_version"], 1)

        patch_popup = self.client.patch(
            "/api/platform/popup/",
            {
                "title": "Diwali Special Pharmacy Registration Offer",
                "offer_highlight": "Flat ₹1,000 Off on Auto Managed Plan!",
                "coupon_code": "DIWALI1000",
                "theme_style": "gold",
                "layout_style": "corner_card",
                "card_radius": "pill_soft",
                "delay_seconds": 3,
                "show_frequency": "once_per_update",
            },
            format="json",
        )
        self.assertEqual(patch_popup.status_code, status.HTTP_200_OK)
        self.assertEqual(patch_popup.data["popup_version"], 2)
        self.assertEqual(patch_popup.data["theme_style"], "gold")
        self.assertEqual(patch_popup.data["layout_style"], "corner_card")
        self.assertEqual(patch_popup.data["coupon_code"], "DIWALI1000")

        pub_popup_after = self.client.get("/api/public/popup/")
        self.assertEqual(pub_popup_after.data["popup_version"], 2)
        self.assertEqual(
            pub_popup_after.data["offer_highlight"],
            "Flat ₹1,000 Off on Auto Managed Plan!",
        )

        # Public support request submission (anonymous visitor on blocked QR) + admin management
        self.client.credentials()  # anonymous visitor
        sup_resp = self.client.post(
            "/api/public/support-request/",
            {
                "store_slug": "DEMOMEDICALSTORE",
                "contact_name": "Ramesh Gupta",
                "contact_phone": "9876543210",
                "message": "QR code showing blocked, please help reactivate.",
            },
            format="json",
        )
        self.assertEqual(sup_resp.status_code, status.HTTP_201_CREATED)
        ticket_id = sup_resp.data["ticket"]["id"]
        self.assertEqual(sup_resp.data["ticket"]["store_slug"], "DEMOMEDICALSTORE")
        self.assertEqual(sup_resp.data["ticket"]["status"], "OPEN")

        self.client.credentials(
            HTTP_AUTHORIZATION=f"Bearer {admin_login.data['access']}"
        )
        tickets_list = self.client.get("/api/platform/support-requests/")
        self.assertEqual(tickets_list.status_code, status.HTTP_200_OK)
        ticket_rows = (
            tickets_list.data["results"]
            if isinstance(tickets_list.data, dict)
            else tickets_list.data
        )
        self.assertEqual(len(ticket_rows), 1)
        self.assertEqual(ticket_rows[0]["contact_name"], "Ramesh Gupta")

        resolve_resp = self.client.patch(
            f"/api/platform/support-requests/{ticket_id}/",
            {"status": "RESOLVED", "admin_note": "Verified & unblocked"},
            format="json",
        )
        self.assertEqual(resolve_resp.status_code, status.HTTP_200_OK)
        self.assertEqual(resolve_resp.data["status"], "RESOLVED")

    def test_custom_domain_and_railway_hosts_configured(self):
        from django.conf import settings as django_settings

        for host in ("reconmart.com", "www.reconmart.com", "reconmart.up.railway.app"):
            self.assertIn(host, django_settings.ALLOWED_HOSTS)

        for origin in (
            "https://reconmart.com",
            "https://www.reconmart.com",
            "https://reconmart.up.railway.app",
        ):
            self.assertIn(origin, django_settings.CSRF_TRUSTED_ORIGINS)
            self.assertIn(origin, django_settings.CORS_ALLOWED_ORIGINS)

    def test_platform_broadcast_email_to_stores(self):
        User = get_user_model()
        User.objects.create_superuser(
            username="broadcaster",
            email="admin@reconmart.com",
            password="SuperSecret@123",
        )
        # Non-admin store owner must get 403
        owner_login = self.client.post(
            "/api/auth/login/",
            {"identifier": "demomedical", "password": "DemoPass@123"},
            format="json",
        )
        self.client.credentials(
            HTTP_AUTHORIZATION=f"Bearer {owner_login.data['access']}"
        )
        denied = self.client.post(
            "/api/platform/send-email/",
            {"audience": "all", "subject": "Test", "message": "Hello"},
            format="json",
        )
        self.assertEqual(denied.status_code, status.HTTP_403_FORBIDDEN)

        # Platform superadmin broadcasts custom info + store links + QR to all stores
        admin_login = self.client.post(
            "/api/auth/login/",
            {"identifier": "broadcaster", "password": "SuperSecret@123"},
            format="json",
        )
        self.client.credentials(
            HTTP_AUTHORIZATION=f"Bearer {admin_login.data['access']}"
        )
        mail.outbox.clear()
        broadcast_resp = self.client.post(
            "/api/platform/send-email/",
            {
                "audience": "all",
                "subject": "UPFSDA Weekly Update Notice",
                "message": "Please upload your weekly medicine stock sheet.",
                "include_store_links": True,
                "attach_qr": True,
            },
            format="json",
        )
        self.assertEqual(broadcast_resp.status_code, status.HTTP_200_OK)
        self.assertEqual(broadcast_resp.data["sent_count"], 2)
        self.assertEqual(len(mail.outbox), 2)
        sent_bodies = "\n".join(m.body for m in mail.outbox)
        self.assertIn("Please upload your weekly medicine stock sheet.", sent_bodies)
        self.assertIn("/DEMOMEDICALSTORE/home", sent_bodies)
        self.assertIn("/BHAGWATIMEDICALSTORE/home", sent_bodies)
        self.assertIn("support@reconmart.com", sent_bodies)
        self.assertEqual(mail.outbox[0].reply_to, ["support@reconmart.com"])
        self.assertEqual(len(mail.outbox[0].attachments), 1)

        # Single-store send
        mail.outbox.clear()
        single_resp = self.client.post(
            "/api/platform/send-email/",
            {
                "audience": "single",
                "pharmacy_id": self.demo_store.id,
                "subject": "Store Specific Update",
                "message": "Only for Demo store.",
                "include_store_links": False,
                "attach_qr": False,
            },
            format="json",
        )
        self.assertEqual(single_resp.status_code, status.HTTP_200_OK)
        self.assertEqual(single_resp.data["sent_count"], 1)
        self.assertEqual(len(mail.outbox), 1)
        self.assertEqual(len(mail.outbox[0].attachments), 0)

    def test_public_ai_chat_and_whatsapp_support(self):
        from .models import PlatformSettings

        settings_obj = PlatformSettings.get_solo()
        settings_obj.support_whatsapp = "9919855322"
        settings_obj.ai_assistant_enabled = True
        settings_obj.save()

        # 1. General pricing & WhatsApp handoff query
        pricing_resp = self.client.post(
            "/api/public/ai-chat/",
            {"message": "Annual plan pricing kya hai?", "history": []},
            format="json",
        )
        self.assertEqual(pricing_resp.status_code, status.HTTP_200_OK)
        self.assertEqual(pricing_resp.data["provider"], "built_in")
        self.assertIn("4,999", pricing_resp.data["reply"])
        self.assertEqual(pricing_resp.data["support_whatsapp_digits"], "919919855322")
        self.assertIn("ReconMart", pricing_resp.data["whatsapp_handoff_text"])

        # 2. Store medicine lookup via AI chat on QR page
        first_med = self.demo_store.medicines.first()
        med_resp = self.client.post(
            "/api/public/ai-chat/",
            {
                "message": f"Do you have {first_med.brand_name} price?",
                "store_slug": self.demo_store.slug,
                "history": [{"role": "user", "content": "hi"}],
            },
            format="json",
        )
        self.assertEqual(med_resp.status_code, status.HTTP_200_OK)
        self.assertIn(first_med.brand_name, med_resp.data["reply"])

        # 3. Disabling AI returns 503 cleanly
        settings_obj.ai_assistant_enabled = False
        settings_obj.save()
        paused_resp = self.client.post(
            "/api/public/ai-chat/",
            {"message": "hello"},
            format="json",
        )
        self.assertEqual(paused_resp.status_code, status.HTTP_503_SERVICE_UNAVAILABLE)

    def test_public_store_medicines_csv_and_xlsx_export(self):
        csv_resp = self.client.get(
            f"/api/public/store/{self.demo_store.slug}/medicines/export/?export=csv"
        )
        self.assertEqual(csv_resp.status_code, status.HTTP_200_OK)
        self.assertIn("text/csv", csv_resp["Content-Type"])
        csv_text = csv_resp.content.decode("utf-8-sig")
        self.assertIn("Brand Name", csv_text)
        self.assertIn("PTC (INR)", csv_text)

        xlsx_resp = self.client.get(
            f"/api/public/store/{self.demo_store.slug}/medicines/export/?export=xlsx"
        )
        self.assertEqual(xlsx_resp.status_code, status.HTTP_200_OK)
        self.assertIn(
            "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
            xlsx_resp["Content-Type"],
        )
        # XLSX files are ZIP archives starting with PK
        self.assertTrue(xlsx_resp.content.startswith(b"PK"))

    def test_erp_medical_software_purchase_billing_party_summary(self):
        from .models import MedicineStock

        login = self.client.post(
            "/api/auth/login/",
            {"identifier": "demomedical", "password": "DemoPass@123"},
            format="json",
        )
        self.client.credentials(
            HTTP_AUTHORIZATION=f"Bearer {login.data['access']}"
        )

        # 1. Create wholesale supplier & credit customer
        sup_resp = self.client.post(
            "/api/admin/erp/parties/",
            {
                "party_type": "SUPPLIER",
                "name": "Lucknow Pharma Agency",
                "phone": "9876543210",
                "gstin": "09ABCDE1234F1Z5",
                "opening_balance": "0.00",
            },
            format="json",
        )
        self.assertEqual(sup_resp.status_code, status.HTTP_201_CREATED)
        supplier_id = sup_resp.data["id"]

        cust_resp = self.client.post(
            "/api/admin/erp/parties/",
            {
                "party_type": "CUSTOMER",
                "name": "Ramesh Verma",
                "phone": "9988776655",
            },
            format="json",
        )
        self.assertEqual(cust_resp.status_code, status.HTTP_201_CREATED)
        customer_id = cust_resp.data["id"]

        # 2. Record wholesale purchase invoice -> auto-adds stock & supplier payable
        po_resp = self.client.post(
            "/api/admin/erp/purchases/",
            {
                "supplier_id": supplier_id,
                "invoice_no": "PO-2026-88",
                "amount_paid": "500.00",
                "items": [
                    {
                        "brand_name": "ErpTestCin 500",
                        "manufacturer_name": "Cipla",
                        "generic_drug_name": "Azithromycin 500mg",
                        "batch_number": "BATCH88",
                        "qty": 10,
                        "free_qty": 2,
                        "purchase_rate": "80.00",
                        "ptr_price": "95.00",
                        "ptc_price": "118.00",
                        "mrp_price": "120.00",
                        "gst_percent": "12",
                    }
                ],
            },
            format="json",
        )
        self.assertEqual(po_resp.status_code, status.HTTP_201_CREATED)
        self.assertEqual(float(po_resp.data["total_amount"]), 896.0)
        self.assertEqual(float(po_resp.data["balance_due"]), 396.0)

        med = MedicineStock.objects.get(
            pharmacy=self.demo_store, brand_name="ErpTestCin 500"
        )
        self.assertEqual(med.stock_quantity, 12)
        self.assertTrue(med.in_stock)

        # 3. Create POS sale bill -> deducts stock & records customer credit
        bill_resp = self.client.post(
            "/api/admin/erp/bills/",
            {
                "customer_id": customer_id,
                "payment_mode": "CREDIT",
                "discount_percent": "0",
                "amount_paid": "100.00",
                "items": [
                    {
                        "medicine_id": med.id,
                        "brand_name": med.brand_name,
                        "qty": 2,
                        "unit_price": "118.00",
                        "gst_percent": "12",
                    }
                ],
            },
            format="json",
        )
        self.assertEqual(bill_resp.status_code, status.HTTP_201_CREATED)
        self.assertEqual(float(bill_resp.data["net_total"]), 236.0)
        self.assertEqual(float(bill_resp.data["balance_due"]), 136.0)

        med.refresh_from_db()
        self.assertEqual(med.stock_quantity, 10)

        # 4. ERP summary reflects sales, purchases, payables & receivables
        sum_resp = self.client.get("/api/admin/erp/summary/")
        self.assertEqual(sum_resp.status_code, status.HTTP_200_OK)
        self.assertEqual(sum_resp.data["today_sales"], 236.0)
        self.assertEqual(sum_resp.data["supplier_payable"], 396.0)
        self.assertEqual(sum_resp.data["customer_receivable"], 136.0)

        # 5. Tenant isolation: Bhagwati store cannot access Demo's party
        b_login = self.client.post(
            "/api/auth/login/",
            {"identifier": "bhagwatimedical", "password": "DemoPass@123"},
            format="json",
        )
        self.client.credentials(
            HTTP_AUTHORIZATION=f"Bearer {b_login.data['access']}"
        )
        isolated = self.client.get(f"/api/admin/erp/parties/{supplier_id}/")
        self.assertEqual(isolated.status_code, status.HTTP_404_NOT_FOUND)

    def test_superadmin_only_ocr_extract_and_stock_commit(self):
        from django.core.files.uploadedfile import SimpleUploadedFile
        from PIL import Image
        import io
        from .models import MedicineStock, StockUpdateLog

        # 1. Store owner MUST receive 403 Forbidden on both OCR endpoints
        owner_login = self.client.post(
            "/api/auth/login/",
            {"identifier": "demomedical", "password": "DemoPass@123"},
            format="json",
        )
        self.client.credentials(
            HTTP_AUTHORIZATION=f"Bearer {owner_login.data['access']}"
        )
        denied_extract = self.client.post(
            "/api/platform/ocr/extract/",
            {"ocr_text": "Dolo 650 | Micro | 11/28 | 25.00 | 30.00 | 33.00 | 20"},
            format="json",
        )
        self.assertEqual(denied_extract.status_code, status.HTTP_403_FORBIDDEN)

        denied_commit = self.client.post(
            "/api/platform/ocr/commit/",
            {
                "pharmacy_id": self.demo_store.id,
                "rows": [{"brand_name": "Dolo 650", "ptr_price": 25, "ptc_price": 30}],
            },
            format="json",
        )
        self.assertEqual(denied_commit.status_code, status.HTTP_403_FORBIDDEN)

        # 2. Platform Super Admin can scan photo & parse OCR text
        User = get_user_model()
        User.objects.create_superuser(
            username="ocrsuper",
            email="ocradmin@reconmart.com",
            password="SuperSecret@123",
        )
        admin_login = self.client.post(
            "/api/auth/login/",
            {"identifier": "ocrsuper", "password": "SuperSecret@123"},
            format="json",
        )
        self.client.credentials(
            HTTP_AUTHORIZATION=f"Bearer {admin_login.data['access']}"
        )

        # Upload a PNG image without LLM key configured -> signals client_tesseract fallback
        buf = io.BytesIO()
        Image.new("RGB", (40, 40), color=(255, 255, 255)).save(buf, format="PNG")
        png_file = SimpleUploadedFile("bill.png", buf.getvalue(), content_type="image/png")
        img_resp = self.client.post(
            "/api/platform/ocr/extract/",
            {"image": png_file},
            format="multipart",
        )
        self.assertEqual(img_resp.status_code, status.HTTP_200_OK)
        self.assertTrue(img_resp.data["needs_client_ocr"])

        # Parse OCR text lines into structured stock rows
        text_resp = self.client.post(
            "/api/platform/ocr/extract/",
            {
                "ocr_text": "1 OcrPan 40 | Alkem | Pantoprazole 40mg | P40B1 | 08/29 | 88.50 | 110.00 | 125.00 | 25"
            },
            format="json",
        )
        self.assertEqual(text_resp.status_code, status.HTTP_200_OK)
        self.assertEqual(len(text_resp.data["rows"]), 1)
        parsed_row = text_resp.data["rows"][0]
        self.assertEqual(parsed_row["brand_name"], "OcrPan 40")
        self.assertEqual(parsed_row["expiry_date"], "2029-08-31")

        # 3. Super Admin commits reviewed OCR rows to store's MedicineStock table
        commit_resp = self.client.post(
            "/api/platform/ocr/commit/",
            {
                "pharmacy_id": self.demo_store.id,
                "stock_mode": "set",
                "rows": text_resp.data["rows"],
            },
            format="json",
        )
        self.assertEqual(commit_resp.status_code, status.HTTP_200_OK)
        self.assertEqual(commit_resp.data["created_count"], 1)
        saved_med = MedicineStock.objects.get(
            pharmacy=self.demo_store, brand_name="OcrPan 40"
        )
        self.assertEqual(saved_med.stock_quantity, 25)
        self.assertTrue(
            StockUpdateLog.objects.filter(
                pharmacy=self.demo_store, remarks__icontains="SuperAdmin OCR"
            ).exists()
        )

    def test_medicines_more_than_25_bulk_upload_and_listing(self):
        from django.core.files.uploadedfile import SimpleUploadedFile

        login = self.client.post(
            "/api/auth/login/",
            {"identifier": "demomedical", "password": "DemoPass@123"},
            format="json",
        )
        self.client.credentials(
            HTTP_AUTHORIZATION=f"Bearer {login.data['access']}"
        )

        # Upload 35 new medicines via bulk CSV upload (> 25 default page size)
        lines = ["Manufacturer Name,Brand Name,Generic Drug Name,PTR,PTC,In Stock"]
        for i in range(1, 36):
            lines.append(f"Mfg{i},BulkMed-{i:02d},Salt-{i:02d},50.00,65.00,Available")
        csv_bytes = "\n".join(lines).encode("utf-8")
        csv_file = SimpleUploadedFile("bulk35.csv", csv_bytes, content_type="text/csv")

        upload_resp = self.client.post(
            "/api/admin/medicines/bulk-upload/",
            {"file": csv_file},
            format="multipart",
        )
        self.assertEqual(upload_resp.status_code, status.HTTP_200_OK)
        self.assertEqual(upload_resp.data["created_count"], 35)

        # Admin endpoint with ?page_size=500 must return all 50 (15 seeded + 35 uploaded)
        admin_list = self.client.get("/api/admin/medicines/?page_size=500")
        self.assertEqual(admin_list.status_code, status.HTTP_200_OK)
        self.assertGreaterEqual(len(admin_list.data["results"]), 50)

        # Public QR endpoint with ?page_size=500 must also return all 50
        self.client.credentials()
        public_list = self.client.get(
            f"/api/public/store/{self.demo_store.slug}/medicines/?page_size=500"
        )
        self.assertEqual(public_list.status_code, status.HTTP_200_OK)
        self.assertGreaterEqual(len(public_list.data["results"]), 50)

    def test_superadmin_software_release_upload_and_public_download(self):
        from django.core.files.uploadedfile import SimpleUploadedFile

        # Store owner blocked (403)
        owner_login = self.client.post(
            "/api/auth/login/",
            {"identifier": "demomedical", "password": "DemoPass@123"},
            format="json",
        )
        self.client.credentials(
            HTTP_AUTHORIZATION=f"Bearer {owner_login.data['access']}"
        )
        denied = self.client.get("/api/platform/software/")
        self.assertEqual(denied.status_code, status.HTTP_403_FORBIDDEN)

        # Super Admin uploads Electron setup file
        User = get_user_model()
        User.objects.create_superuser(
            username="softadmin",
            email="softadmin@reconmart.com",
            password="SuperSecret@123",
        )
        admin_login = self.client.post(
            "/api/auth/login/",
            {"identifier": "softadmin", "password": "SuperSecret@123"},
            format="json",
        )
        self.client.credentials(
            HTTP_AUTHORIZATION=f"Bearer {admin_login.data['access']}"
        )

        setup_file = SimpleUploadedFile(
            "ReconMart-POS-Setup.exe",
            b"MZ-electron-binary-payload",
            content_type="application/octet-stream",
        )
        upload_resp = self.client.post(
            "/api/platform/software/",
            {
                "software_name": "ReconMart POS Desktop",
                "version": "1.2.0",
                "platform": "WINDOWS_DESKTOP",
                "installer_file": setup_file,
                "is_latest": "true",
                "is_active": "true",
            },
            format="multipart",
        )
        self.assertEqual(upload_resp.status_code, status.HTTP_201_CREATED)
        release_id = upload_resp.data["id"]
        self.assertEqual(upload_resp.data["file_name"], "ReconMart-POS-Setup.exe")

        # Public listing + file download
        self.client.credentials()
        pub_list = self.client.get("/api/public/software/")
        self.assertEqual(pub_list.status_code, status.HTTP_200_OK)
        self.assertEqual(len(pub_list.data), 1)

        dl_resp = self.client.get(f"/api/public/software/{release_id}/download/")
        self.assertEqual(dl_resp.status_code, status.HTTP_200_OK)
        self.assertIn("ReconMart-POS-Setup.exe", dl_resp["Content-Disposition"])
        body = b"".join(dl_resp.streaming_content)
        self.assertEqual(body, b"MZ-electron-binary-payload")

        # Chunked upload flow (for >100MB installers bypassing Cloudflare limit)
        self.client.credentials(
            HTTP_AUTHORIZATION=f"Bearer {admin_login.data['access']}"
        )
        c0 = SimpleUploadedFile("p0", b"CHUNK_A_", content_type="application/octet-stream")
        c1 = SimpleUploadedFile("p1", b"CHUNK_B", content_type="application/octet-stream")
        r0 = self.client.post(
            "/api/platform/software/chunk/",
            {"upload_id": "testchunk99", "chunk_index": 0, "total_chunks": 2, "chunk": c0},
            format="multipart",
        )
        r1 = self.client.post(
            "/api/platform/software/chunk/",
            {"upload_id": "testchunk99", "chunk_index": 1, "total_chunks": 2, "chunk": c1},
            format="multipart",
        )
        self.assertEqual(r0.status_code, status.HTTP_200_OK)
        self.assertEqual(r1.status_code, status.HTTP_200_OK)

        comp = self.client.post(
            "/api/platform/software/chunk-complete/",
            {
                "upload_id": "testchunk99",
                "total_chunks": 2,
                "file_name": "PharmaCarePro-Setup-1.0.0.exe",
                "software_name": "PharmaCare Pro",
                "version": "1.0.0",
                "platform": "WINDOWS_DESKTOP",
            },
            format="json",
        )
        self.assertEqual(comp.status_code, status.HTTP_201_CREATED)
        self.assertEqual(comp.data["file_size_bytes"], 15)

        self.client.credentials()
        dl_chunk = self.client.get(f"/api/public/software/{comp.data['id']}/download/")
        self.assertEqual(dl_chunk.status_code, status.HTTP_200_OK)
        self.assertEqual(b"".join(dl_chunk.streaming_content), b"CHUNK_A_CHUNK_B")

        # Simulate Railway redeploy wiping ephemeral container disk -> download still streams from DB chunks!
        from pathlib import Path
        from django.conf import settings as django_settings
        from .models import SoftwareRelease

        rel_obj = SoftwareRelease.objects.get(pk=comp.data["id"])
        disk_path = Path(django_settings.MEDIA_ROOT) / rel_obj.installer_file.name
        disk_path.unlink(missing_ok=True)
        dl_after_redeploy = self.client.get(f"/api/public/software/{rel_obj.id}/download/")
        self.assertEqual(dl_after_redeploy.status_code, status.HTTP_200_OK)
        self.assertEqual(b"".join(dl_after_redeploy.streaming_content), b"CHUNK_A_CHUNK_B")

    def test_robots_txt_sitemap_xml_and_route_meta(self):
        from django.test import RequestFactory, override_settings
        from .seo_views import apply_route_seo_meta

        # Robots & Sitemap
        robots_res = self.client.get("/robots.txt")
        self.assertEqual(robots_res.status_code, status.HTTP_200_OK)
        self.assertIn("text/plain", robots_res["Content-Type"])
        robots_text = robots_res.content.decode("utf-8")
        self.assertIn("Disallow: /api/", robots_text)
        self.assertIn("Sitemap:", robots_text)

        # Pause bhagwati_store so inactive stores stay out of sitemap
        self.bhagwati_store.is_active = False
        self.bhagwati_store.save(update_fields=["is_active"])
        try:
            sitemap_res = self.client.get("/sitemap.xml")
            self.assertEqual(sitemap_res.status_code, status.HTTP_200_OK)
            self.assertIn("application/xml", sitemap_res["Content-Type"])
            xml_text = sitemap_res.content.decode("utf-8")
            self.assertIn(f"/{self.demo_store.slug}/home", xml_text)
            self.assertNotIn(f"/{self.bhagwati_store.slug}/home", xml_text)
        finally:
            self.bhagwati_store.is_active = True
            self.bhagwati_store.save(update_fields=["is_active"])

        # Per-route SEO metadata injection
        sample_html = (
            '<!doctype html><html><head>'
            '<meta name="robots" content="index, follow" />'
            '<title>Default Title</title>'
            '<meta name="description" content="Default desc" />'
            '<link rel="canonical" href="https://reconmart.com/" />'
            '<meta property="og:title" content="Default OG" />'
            '<meta property="og:description" content="Default OG desc" />'
            '<meta property="og:url" content="https://reconmart.com/" />'
            '<meta name="twitter:title" content="Default TW" />'
            '<meta name="twitter:description" content="Default TW desc" />'
            '</head><body></body></html>'
        )
        rf = RequestFactory()
        with override_settings(
            FRONTEND_URL="https://reconmart.com",
            GOOGLE_SITE_VERIFICATION="test-gsc-token-123",
        ):
            store_html = apply_route_seo_meta(
                sample_html, rf.get(f"/{self.demo_store.slug}/home")
            )
            self.assertIn(self.demo_store.name, store_html)
            self.assertIn('name="google-site-verification" content="test-gsc-token-123"', store_html)
            self.assertIn(f'href="https://reconmart.com/{self.demo_store.slug}/home"', store_html)

            admin_html = apply_route_seo_meta(sample_html, rf.get("/reconmart-admin"))
            self.assertIn('name="robots" content="noindex, nofollow"', admin_html)
