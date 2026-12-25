from django.contrib import admin
from django.urls import include, path

# No static(MEDIA_URL, ...) route: it served every file without authorization.
urlpatterns = [
    path("admin/", admin.site.urls),
    path("accounts/", include("django.contrib.auth.urls")),
    path("documents/", include("documents.urls")),
]
