from rest_framework.pagination import PageNumberPagination


class StandardResultsPagination(PageNumberPagination):
    """Allow clients/admin panels to request larger pages (e.g. ?page_size=1000)."""

    page_size = 25
    page_size_query_param = "page_size"
    max_page_size = 5000
