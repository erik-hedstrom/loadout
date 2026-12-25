# Document download access fix (sample app)

No real application was provided, so this is a small invented Django project.
Its findings describe the sample, **not your code**.

**Tests have not been run** (no command execution was available when it was written).

    pip install -r requirements.txt
    python manage.py test documents

## Flaws in the original (`original/views.py.txt`)

| Path | Problem | Fix |
|---|---|---|
| `/documents/<pk>/download/` | Login only, no ownership check | Lookup scoped by `visible_to(user)` |
| `/documents/<pk>/preview/` | No login or ownership check | Login and scoped lookup |
| `/documents/<pk>/open/` | Redirected to the public file URL | Scoped lookup; redirects to the download view |
| `/media/documents/...` | Served to anyone | Route removed |
| Django admin "Currently:" link | Pointed to `/media/...` | Links to the download view |

## Who can read a file

The owner, users with a `DocumentShare`, and active staff with `documents.view_document`.
The rule lives in `DocumentQuerySet.visible_to`.

Anonymous requests are redirected to login. Missing and forbidden documents both
return the same 404.

## Check in a real deployment

- **Web server or CDN:** nginx/Apache aliases for `/media/`, public buckets and CDN
  origins bypass Django entirely. Make the storage private. Removing the Django
  route does not do this.
- **Already exposed URLs:** purge CDN caches. Signed URLs stay valid until they
  expire. Check access logs for requests to other users' documents.
- **Other readers of files:** APIs, exports, zip downloads, thumbnails, email
  attachments and background jobs.
- **Inline preview:** if users can upload HTML or SVG, previewing it runs script on
  your origin. This is not fixed here; allow only safe types or force download.
- **Local development:** `/media/` links no longer work, by design.
