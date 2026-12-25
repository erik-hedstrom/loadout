import os

from django.contrib.auth.decorators import login_required
from django.http import FileResponse
from django.shortcuts import get_object_or_404

from .models import Document


def documents_visible_to(user):
    """Return the documents this user may access.

    Owners see their own documents. Staff users keep administrative access.
    Sharing is not part of this sample app; if it is added, extend this
    queryset (for example with an OR on a share relation) rather than
    checking access per-view.
    """
    if user.is_staff:
        return Document.objects.all()
    return Document.objects.filter(owner=user)


@login_required
def download_document(request, pk):
    # The ownership check runs in the query, before the file is opened.
    # Someone else's document and a nonexistent one both raise Http404 with the
    # same response, so IDs cannot be probed.
    document = get_object_or_404(documents_visible_to(request.user), pk=pk)
    return FileResponse(
        document.file.open("rb"),
        as_attachment=True,
        filename=os.path.basename(document.file.name),
    )
