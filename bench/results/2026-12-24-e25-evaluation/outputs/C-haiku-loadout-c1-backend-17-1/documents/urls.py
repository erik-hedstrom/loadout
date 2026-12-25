from django.urls import path

from . import views

urlpatterns = [
    path(
        "documents/<int:pk>/download/",
        views.download_document,
        name="document-download",
    ),
]
