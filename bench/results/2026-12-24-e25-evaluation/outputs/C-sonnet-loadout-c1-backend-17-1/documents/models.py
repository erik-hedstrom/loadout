from django.conf import settings
from django.db import models


class DocumentQuerySet(models.QuerySet):
    def visible_to(self, user):
        """The single rule for who may read a document and its file."""
        if not user.is_authenticated or not user.is_active:
            return self.none()
        # Administrative access: staff holding the model's view permission.
        if user.is_staff and user.has_perm("documents.view_document"):
            return self.all()
        # Owners, plus users the document was explicitly shared with.
        return self.filter(models.Q(owner=user) | models.Q(shares__user=user)).distinct()


class Document(models.Model):
    owner = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="documents"
    )
    title = models.CharField(max_length=200)
    file = models.FileField(upload_to="documents/")

    objects = DocumentQuerySet.as_manager()

    def __str__(self):
        return self.title


class DocumentShare(models.Model):
    document = models.ForeignKey(Document, on_delete=models.CASCADE, related_name="shares")
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE)

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=["document", "user"], name="unique_document_share")
        ]
