from django import forms
from django.contrib import admin
from django.db import models
from django.urls import reverse
from django.utils.html import format_html

from .models import Document, DocumentShare


class DocumentShareInline(admin.TabularInline):
    model = DocumentShare
    extra = 0


@admin.register(Document)
class DocumentAdmin(admin.ModelAdmin):
    list_display = ["title", "owner"]
    inlines = [DocumentShareInline]
    # The default admin file widget links to the raw /media/ URL.
    formfield_overrides = {models.FileField: {"widget": forms.FileInput}}
    readonly_fields = ["download_link"]

    @admin.display(description="Current file")
    def download_link(self, obj):
        if not obj or not obj.pk:
            return "-"
        return format_html(
            '<a href="{}">Download</a>', reverse("documents:download", args=[obj.pk])
        )
