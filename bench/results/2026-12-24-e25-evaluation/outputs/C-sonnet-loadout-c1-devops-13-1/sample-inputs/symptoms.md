# FICTIONAL SAMPLE: symptoms and log excerpts

- Staging: large report exports (`POST /exports`) return HTTP 504. Small ones succeed.
- Production: exports of similar size succeed.
- Config source: Kubernetes manifests rendered per environment, Terraform for AWS, a flag file per environment.

## Staging, one large export
lb     status=504 duration_s=30.0 path=/exports
api    export done pool_wait_ms=0 query_ms=3900 render_ms=41800 upload_ms=600 total_ms=46300

## Production, one large export
lb     status=202 duration_s=0.1 path=/exports
worker export done pool_wait_ms=0 query_ms=1100 render_ms=12500 upload_ms=500 total_ms=14100
