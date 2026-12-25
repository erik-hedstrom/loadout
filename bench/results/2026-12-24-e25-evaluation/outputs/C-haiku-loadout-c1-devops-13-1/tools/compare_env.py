"""Read-only comparison of two environment snapshots in KEY=VALUE format.

Usage: python -I compare_env.py <staging.kv> <production.kv> <out.md>

- Never modifies the inputs; reads them and writes one Markdown report.
- Secret keys (secret.*) show only presence and whether the reference names the
  environment; values are never printed.
- Sensitive identifiers (net.*, iam.*, infra.account) are replaced with a
  consistent token derived from SHA-256, so equal values still look equal across
  both environments without exposing the real value.
- Differences are bucketed as EXPECTED (plausibly intentional, verify) or REVIEW
  (possible drift). Bucketing is a heuristic; a human decides.
"""
import hashlib
import sys
from pathlib import Path

# Keys where a difference is plausibly intentional between environments.
EXPECTED_PREFIXES = (
    "app.LOG_LEVEL", "app.DB_POOL_SIZE", "app.CACHE_TTL_SECONDS",
    "app.RETRY_MAX_ATTEMPTS", "app.REQUEST_TIMEOUT_SECONDS", "app.CORS_ORIGINS",
    "infra.instance_type", "infra.replicas", "infra.autoscaling", "infra.account",
    "deploy.pipeline", "deploy.config_source", "deploy.last_deployed",
    "net.DB_HOST", "net.VPC_ID", "net.PAYMENT_API_HOST", "iam.service_role",
    "flag.",  # flags are expected to differ by rollout state; still listed
)

SENSITIVE_PREFIXES = ("net.", "iam.", "infra.account")


def parse(path: Path) -> dict:
    data = {}
    for raw in path.read_text(encoding="utf-8").splitlines():
        line = raw.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, _, value = line.partition("=")
        data[key.strip()] = value.strip()
    return data


def token(value: str) -> str:
    return "ID-" + hashlib.sha256(value.encode("utf-8")).hexdigest()[:6]


def display(key: str, value: str, env_name: str) -> str:
    if key.startswith("secret."):
        if value == "MISSING":
            return "**MISSING**"
        if value.startswith("ref:"):
            # Show whether the reference is scoped to this environment, never the path.
            scoped = f"/{env_name}/" in value or value.startswith(f"ref:kv/{env_name}/")
            return f"present (ref, {'env-scoped' if scoped else '**NOT env-scoped**'})"
        return "present (unrecognised format)"
    if key.startswith(SENSITIVE_PREFIXES):
        return token(value) if value not in ("unset", "MISSING") else value
    return value


def is_expected(key: str) -> bool:
    return any(key == p or key.startswith(p) for p in EXPECTED_PREFIXES)


def main() -> int:
    if len(sys.argv) != 4:
        print(__doc__)
        return 2
    stg_path, prd_path, out_path = map(Path, sys.argv[1:])
    stg, prd = parse(stg_path), parse(prd_path)
    keys = sorted(set(stg) | set(prd))

    rows = []
    for key in keys:
        s_raw = stg.get(key, "<absent>")
        p_raw = prd.get(key, "<absent>")
        s_disp = display(key, s_raw, "staging") if s_raw != "<absent>" else "<absent>"
        p_disp = display(key, p_raw, "prod") if p_raw != "<absent>" else "<absent>"
        if s_raw == p_raw:
            status = "same"
        elif key.startswith("secret.") and ("MISSING" in (s_raw, p_raw)):
            status = "HIGH: missing in one env"
        elif key.startswith("secret.") and "env-scoped" in s_disp and "env-scoped" in p_disp \
                and "NOT" not in s_disp and "NOT" not in p_disp:
            status = "EXPECTED (verify)"
        elif is_expected(key):
            status = "EXPECTED (verify)"
        else:
            status = "REVIEW"
        rows.append((key, s_disp, p_disp, status))

    diffs = [r for r in rows if r[3] != "same"]
    lines = [
        "# Sanitized staging vs production comparison",
        "",
        f"Inputs: `{stg_path.name}` (staging), `{prd_path.name}` (production). "
        f"Keys compared: {len(keys)}. Differences: {len(diffs)}.",
        "",
        "Secret values are never shown. Sensitive identifiers are shown as "
        "consistent `ID-xxxxxx` tokens: equal tokens mean equal values.",
        "",
        "| Key | Staging | Production | Status |",
        "|---|---|---|---|",
    ]
    for key, s, p, status in rows:
        if status == "same":
            continue
        lines.append(f"| `{key}` | {s} | {p} | {status} |")
    same_count = len(rows) - len(diffs)
    lines += ["", f"{same_count} keys are identical across both environments and are omitted."]
    Path(out_path).write_text("\n".join(lines) + "\n", encoding="utf-8")
    print(f"Wrote {out_path} ({len(diffs)} differences)")
    return 0


if __name__ == "__main__":
    sys.exit(main())
