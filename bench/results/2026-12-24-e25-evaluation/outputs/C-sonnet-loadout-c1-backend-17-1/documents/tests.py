import shutil
import tempfile
from unittest import mock

from django.contrib.auth.models import Permission, User
from django.core.files.base import ContentFile
from django.db.models.fields.files import FieldFile
from django.test import TestCase, override_settings
from django.urls import reverse

from .models import Document, DocumentShare

CONTENT = b"alice private content"
FILE_ROUTES = ["documents:download", "documents:preview", "documents:open"]


class DocumentAccessTests(TestCase):
    def setUp(self):
        media = tempfile.mkdtemp()
        self.addCleanup(shutil.rmtree, media, ignore_errors=True)
        override = override_settings(MEDIA_ROOT=media)
        override.enable()
        self.addCleanup(override.disable)

        self.owner = User.objects.create_user("alice", password="x")
        self.other = User.objects.create_user("bob", password="x")
        self.document = Document(owner=self.owner, title="Secret plan")
        self.document.file.save("plan.txt", ContentFile(CONTENT))

    def url(self, route, pk=None):
        return reverse(route, args=[pk or self.document.pk])

    def assert_serves_file(self, user):
        self.client.force_login(user)
        for route in FILE_ROUTES:
            with self.subTest(route=route):
                response = self.client.get(self.url(route), follow=True)
                self.assertEqual(response.status_code, 200)
                self.assertEqual(b"".join(response.streaming_content), CONTENT)
                self.assertEqual(response["Cache-Control"], "private, no-store")

    def assert_hidden(self, pk=None):
        with mock.patch.object(FieldFile, "open") as opened:
            for route in FILE_ROUTES:
                with self.subTest(route=route):
                    response = self.client.get(self.url(route, pk))
                    self.assertEqual(response.status_code, 404)
                    self.assertNotIn(b"Secret plan", response.content)
                    self.assertNotIn(b"plan.txt", response.content)
        opened.assert_not_called()

    def test_owner(self):
        self.assert_serves_file(self.owner)

    def test_other_user(self):
        self.client.force_login(self.other)
        self.assert_hidden()

    def test_unauthenticated(self):
        with mock.patch.object(FieldFile, "open") as opened:
            for route in FILE_ROUTES:
                for pk in (self.document.pk, 999999):
                    with self.subTest(route=route, pk=pk):
                        response = self.client.get(self.url(route, pk))
                        self.assertEqual(response.status_code, 302)
                        self.assertTrue(response["Location"].startswith("/accounts/login/"))
        opened.assert_not_called()

    def test_nonexistent_document(self):
        self.client.force_login(self.owner)
        self.assert_hidden(pk=999999)

    def test_forbidden_and_missing_look_identical(self):
        self.client.force_login(self.other)
        for route in FILE_ROUTES:
            with self.subTest(route=route):
                forbidden = self.client.get(self.url(route))
                missing = self.client.get(self.url(route, 999999))
                self.assertEqual(forbidden.status_code, missing.status_code)
                self.assertEqual(forbidden.content, missing.content)

    def test_shared_user(self):
        DocumentShare.objects.create(document=self.document, user=self.other)
        self.assert_serves_file(self.other)

    def test_revoked_share(self):
        share = DocumentShare.objects.create(document=self.document, user=self.other)
        share.delete()
        self.client.force_login(self.other)
        self.assert_hidden()

    def test_staff_with_view_permission(self):
        self.other.is_staff = True
        self.other.save()
        self.other.user_permissions.add(
            Permission.objects.get(
                content_type__app_label="documents", codename="view_document"
            )
        )
        self.assert_serves_file(self.other)

    def test_staff_without_view_permission(self):
        self.other.is_staff = True
        self.other.save()
        self.client.force_login(self.other)
        self.assert_hidden()

    def test_raw_media_url_is_not_served(self):
        for user in (None, self.other, self.owner):
            if user:
                self.client.force_login(user)
            self.assertEqual(self.client.get(self.document.file.url).status_code, 404)

    def test_list_shows_only_visible_documents(self):
        self.client.force_login(self.other)
        response = self.client.get(reverse("documents:list"))
        self.assertNotContains(response, "Secret plan")

    def test_file_missing_from_storage(self):
        self.document.file.storage.delete(self.document.file.name)
        self.client.force_login(self.owner)
        self.assertEqual(self.client.get(self.url("documents:download")).status_code, 404)
