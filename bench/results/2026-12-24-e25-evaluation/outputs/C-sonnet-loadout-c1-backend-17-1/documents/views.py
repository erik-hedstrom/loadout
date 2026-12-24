import os

from django.contrib.auth.decorators import login_required
from django.http import FileResponse, Http404
from django.shortcuts import get_object_or_404, redirect, render
from django.views.decorators.http import require_safe

from .models import Document


def _get_visible_document(request, pk):
    # A document the user may not see is indistinguishable from a missing one.
    return get_object_or_404(Document.objects.visible_to(request.user), pk=pk)


def _file_response(document, *, as_attachment):
    try:
        handle = document.file.open("rb")
    except (FileNotFoundError, ValueError):  # missing on disk / no file set
        raise Http404 from None
    response = FileResponse(
        handle,
        as_attachment=as_attachment,
        filename=os.path.basename(document.file.name),
    )
    response["Cache-Control"] = "private, no-store"
    return response


@login_required
def document_list(request):
    documents = Document.objects.visible_to(request.user)
    return render(request, "documents/list.html", {"documents": documents})


@require_safe
@login_required
def download(request, pk):
    return _file_response(_get_visible_document(request, pk), as_attachment=True)


@require_safe
@login_required
def preview(request, pk):
    return _file_response(_get_visible_document(request, pk), as_attachment=False)


@require_safe
@login_required
def open_file(request, pk):
    document = _get_visible_document(request, pk)
    # Never redirect to the storage URL: it would be readable without any check.
    return redirect("documents:download", pk=document.pk)
