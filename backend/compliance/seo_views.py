from html import escape
import re
from xml.sax.saxutils import escape as xml_escape

from django.conf import settings
from django.http import HttpResponse

from .models import Pharmacy


def _public_base_url(request) -> str:
    configured = (getattr(settings, "FRONTEND_URL", "") or "").strip().rstrip("/")
    if configured and "localhost" not in configured and "127.0.0.1" not in configured:
        return configured
    if request is not None:
        try:
            host = request.get_host()
            if host and "testserver" not in host:
                scheme = "https" if request.is_secure() else request.scheme
                return f"{scheme}://{host}".rstrip("/")
        except Exception:
            pass
    return configured or "https://reconmart.com"


def robots_txt_view(request):
    """GET /robots.txt — Search engine crawl rules and dynamic sitemap reference."""
    base_url = _public_base_url(request)
    lines = [
        "User-agent: *",
        "Allow: /",
        "Disallow: /api/",
        "Disallow: /django-admin/",
        "Disallow: /reconmart-admin",
        "Disallow: /meddisclose-admin",
        "Disallow: /admin",
        "",
        f"Sitemap: {base_url}/sitemap.xml",
    ]
    response = HttpResponse("\n".join(lines) + "\n", content_type="text/plain; charset=utf-8")
    response["Cache-Control"] = "public, max-age=3600"
    return response


def sitemap_xml_view(request):
    """GET /sitemap.xml — Dynamic XML sitemap with core pages and active pharmacy QR pages."""
    base_url = _public_base_url(request)
    entries = [
        (f"{base_url}/", None, "daily", "1.0"),
        (f"{base_url}/register", None, "weekly", "0.8"),
        (f"{base_url}/login", None, "monthly", "0.5"),
    ]

    for pharmacy in Pharmacy.objects.filter(is_active=True).only("slug", "updated_at").order_by("pk"):
        lastmod = pharmacy.updated_at.date().isoformat() if pharmacy.updated_at else None
        entries.append((f"{base_url}/{pharmacy.slug}/home", lastmod, "weekly", "0.8"))

    xml_parts = [
        '<?xml version="1.0" encoding="UTF-8"?>',
        '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ]
    for loc, lastmod, changefreq, priority in entries:
        xml_parts.append("  <url>")
        xml_parts.append(f"    <loc>{xml_escape(loc)}</loc>")
        if lastmod:
            xml_parts.append(f"    <lastmod>{xml_escape(lastmod)}</lastmod>")
        xml_parts.append(f"    <changefreq>{changefreq}</changefreq>")
        xml_parts.append(f"    <priority>{priority}</priority>")
        xml_parts.append("  </url>")
    xml_parts.append("</urlset>")

    response = HttpResponse("\n".join(xml_parts) + "\n", content_type="application/xml; charset=utf-8")
    response["Cache-Control"] = "public, max-age=1800"
    return response


def _replace_meta(html_text: str, attr_name: str, attr_val: str, content: str) -> str:
    safe_content = escape(content, quote=True)
    pattern = re.compile(
        rf'(<meta[^>]*\b{attr_name}=["\']{re.escape(attr_val)}["\'][^>]*\bcontent=)(["\']).*?\2',
        re.IGNORECASE | re.DOTALL,
    )
    if pattern.search(html_text):
        return pattern.sub(rf'\g<1>"{safe_content}"', html_text, count=1)
    return html_text


def apply_route_seo_meta(html_text: str, request) -> str:
    """Inject route-specific title, description, canonical, and Google verification meta tags."""
    base_url = _public_base_url(request)
    path = (getattr(request, "path", "/") or "/").strip() or "/"

    verification = (getattr(settings, "GOOGLE_SITE_VERIFICATION", "") or "").strip()
    if verification and 'name="google-site-verification"' not in html_text:
        html_text = html_text.replace(
            "</head>",
            f'    <meta name="google-site-verification" content="{escape(verification, quote=True)}" />\n  </head>',
            1,
        )

    title = None
    description = None
    canonical = f"{base_url}{path if path != '/' else '/'}"
    robots_directive = None

    if path == "/register":
        title = "Register Your Pharmacy — ReconMart UPFSDA Compliance Portal"
        description = (
            "Register your retail medical store or hospital pharmacy on ReconMart to generate "
            "UPFSDA-compliant counter QR price disclosure standees and manage medicine stock."
        )
    elif path == "/login":
        title = "Store Admin Login — ReconMart"
        description = (
            "Sign in to your ReconMart Pharmacy Admin dashboard to update weekly medicine stock, "
            "MRP/PTR/PTC disclosures, and download your QR standee."
        )
    elif path.startswith(("/admin", "/reconmart-admin", "/meddisclose-admin", "/platform-admin")):
        robots_directive = "noindex, nofollow"
    else:
        slug_match = re.match(r"^/([A-Za-z0-9_-]+)(?:/home)?/?$", path)
        if slug_match:
            slug = slug_match.group(1)
            pharmacy = (
                Pharmacy.objects.filter(slug__iexact=slug)
                .only("slug", "name", "hospital_name", "district", "state", "is_active")
                .first()
            )
            if pharmacy:
                if not pharmacy.is_active:
                    robots_directive = "noindex, nofollow"
                    title = f"Blocked QR ({pharmacy.name}) — ReconMart"
                else:
                    store_label = (
                        f"{pharmacy.name} ({pharmacy.hospital_name})"
                        if pharmacy.hospital_name
                        else pharmacy.name
                    )
                    loc_label = ", ".join(p for p in (pharmacy.district, pharmacy.state) if p)
                    title = f"{store_label} — UPFSDA Medicine Stock & Price Ledger | ReconMart"
                    description = (
                        f"View verified weekly medicine availability, MRP, PTR, and PTC price disclosures for "
                        f"{store_label}{f' in {loc_label}' if loc_label else ''} on ReconMart."
                    )
                    canonical = f"{base_url}/{pharmacy.slug}/home"

    if title:
        html_text = re.sub(
            r"<title>.*?</title>",
            f"<title>{escape(title)}</title>",
            html_text,
            count=1,
            flags=re.IGNORECASE | re.DOTALL,
        )
        html_text = _replace_meta(html_text, "property", "og:title", title)
        html_text = _replace_meta(html_text, "name", "twitter:title", title)

    if description:
        html_text = _replace_meta(html_text, "name", "description", description)
        html_text = _replace_meta(html_text, "property", "og:description", description)
        html_text = _replace_meta(html_text, "name", "twitter:description", description)

    if robots_directive:
        html_text = _replace_meta(html_text, "name", "robots", robots_directive)

    html_text = _replace_meta(html_text, "property", "og:url", canonical)
    html_text = re.sub(
        r'(<link[^>]*\brel=["\']canonical["\'][^>]*\bhref=)(["\']).*?\2',
        rf'\g<1>"{escape(canonical, quote=True)}"',
        html_text,
        count=1,
        flags=re.IGNORECASE,
    )
    return html_text
