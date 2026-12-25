import shutil
import tempfile
from unittest import mock

from django.conf import settings
from django.contrib.auth import get_user_model
from django.core.files.base import ContentFile
from django.db.models.fields.files import FieldFile
from django.test import TestCase, override_settings
from django.urls import reverse

from .models import Document

User = get_user_model()

SECRET = b"Salary bands 2026: L1 90k, L2 110k, L3 135k"


class DocumentDownloadAccessTests(TestCase):
    def setUp(self):
        # Keep uploads in a throwaway directory instead of the project's media/.
        media_root = tempfile.mkdtemp(prefix="docs-test-")
        self.addCleanup(shutil.rmtree, media_root, ignore_errors=True)
        media_override = override_settings(MEDIA_ROOT=media_root)
        media_override.enable()
        self.addCleanup(media_override.disable)

        self.owner = User.objects.create_user("owner", password="owner-pass-123")
        self.other = User.objects.create_user("other", password="other-pass-123")
        self.staff = User.objects.create_user(
            "staff", password="staff-pass-123", is_staff=True
        )

        self.document = Document(owner=self.owner, title="Salary bands 2026")
        self.document.file.save("salary.txt", ContentFile(SECRET), save=True)
        self.url = reverse("document-download", args=[self.document.pk])

    def test_owner_can_download_their_file(self):
        self.client.force_login(self.owner)

        response = self.client.get(self.url)

        self.assertEqual(response.status_code, 200)
        self.assertEqual(b"".join(response.streaming_content), SECRET)
        self.assertIn("attachment", response["Content-Disposition"])

    def test_other_authenticated_user_gets_404_and_no_file(self):
        self.client.force_login(self.other)

        with mock.patch.object(
            FieldFile, "open", autospec=True, side_effect=AssertionError("opened")
        ) as opener:
            response = self.client.get(self.url)

        self.assertEqual(response.status_code, 404)
        self.assertNotIn(SECRET, response.content)
        self.assertNotIn(b"Salary bands 2026", response.content)
        opener.assert_not_called()

    def test_unauthenticated_request_redirects_to_login_without_file(self):
        with mock.patch.object(
            FieldFile, "open", autospec=True, side_effect=AssertionError("opened")
        ) as opener:
            response = self.client.get(self.url)

        self.assertEqual(response.status_code, 302)
        self.assertTrue(response["Location"].startswith(settings.LOGIN_URL))
        self.assertNotIn(SECRET, response.content)
        opener.assert_not_called()

    def test_nonexistent_document_returns_404(self):
        self.client.force_login(self.owner)
        missing_url = reverse(
            "document-download", args=[self.document.pk + 1000]
        )

        response = self.client.get(missing_url)

        self.assertEqual(response.status_code, 404)

    def test_forbidden_and_nonexistent_responses_are_indistinguishable(self):
        # A 404 for "not yours" must look the same as "does not exist",
        # so callers cannot probe which IDs exist.
        self.client.force_login(self.other)
        forbidden = self.client.get(self.url)

        missing_url = reverse(
            "document-download", args=[self.document.pk + 1000]
        )
        missing = self.client.get(missing_url)

        self.assertEqual(forbidden.status_code, missing.status_code)
        self.assertEqual(forbidden.content, missing.content)

    def test_staff_user_can_download_for_administration(self):
        self.client.force_login(self.staff)

        response = self.client.get(self.url)

        self.assertEqual(response.status_code, 200)
        self.assertEqual(b"".join(response.streaming_content), SECRET)
