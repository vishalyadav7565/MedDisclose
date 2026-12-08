from io import BytesIO
import shutil
import tempfile
from PIL import Image
from django.core import mail
from django.core.exceptions import ValidationError
from django.core.files.uploadedfile import SimpleUploadedFile
from django.core.management import call_command
from django.test import override_settings
from openpyxl import Workbook
from rest_framework import status
from rest_framework.test import APITestCase

from compliance.models import EmailOTP, MedicineStock, Pharmacy, StockUpdateLog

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

        # 1. Request Email OTP
        otp_resp = self.client.post(
            "/api/auth/send-email-otp/", {"email": email}, format="json"
        )
        self.assertEqual(otp_resp.status_code, status.HTTP_200_OK)
        otp_code = EmailOTP.objects.get(email=email, is_consumed=False).code

        # 2. Wrong OTP should fail
        bad_verify = self.client.post(
            "/api/auth/verify-email-otp/",
            {"email": email, "otp": "000000" if otp_code != "000000" else "111111"},
            format="json",
        )
        self.assertEqual(bad_verify.status_code, status.HTTP_400_BAD_REQUEST)

        # 3. Missing photo/license/OTP verification should fail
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

        # 4. Verify Email OTP
        good_verify = self.client.post(
            "/api/auth/verify-email-otp/",
            {"email": email, "otp": otp_code},
            format="json",
        )
        self.assertEqual(good_verify.status_code, status.HTTP_200_OK)
        self.assertTrue(good_verify.data["verified"])

        # 5. Complete multipart registration with photo + license & pharmacist certificates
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
            DEFAULT_FROM_EMAIL="MedDisclose UP <sender@example.com>",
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
        self.assertEqual(body["sender"], {"name": "MedDisclose UP", "email": "sender@example.com"})
        self.assertEqual(body["to"], [{"email": "owner@example.com"}])
        self.assertEqual(body["textContent"], "Code: 123456")
        self.assertEqual(body["htmlContent"], "<p>Code: <b>123456</b></p>")
        self.assertEqual(body["attachment"][0]["name"], "qr.png")

    def test_register_pharmacy_without_otp(self):
        payload = {
            "email": "nootp@sharmamedical.in",
            "password": "StrongPassword123",
            "name": "Direct Medical Store",
            "slug": "DIRECTMEDICAL",
            "pharmacy_type": "RETAIL",
            "license_no": "UP-32-20B/21B-2026-7777",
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
        }
        resp = self.client.post("/api/auth/register-pharmacy/", payload, format="multipart")
        self.assertEqual(resp.status_code, status.HTTP_201_CREATED)
        self.assertIn("access", resp.data)
        self.assertEqual(resp.data["pharmacy"]["slug"], "DIRECTMEDICAL")
