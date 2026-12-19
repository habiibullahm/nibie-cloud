# Nibie security harness (nibie-cloud)

This repository runs the Nibie Production Harness v0.1 security gate in `ci.yml`. Existing-product gates start in advisory mode; set repository Actions variable `HARNESS_ENFORCE=true` to enforce.

| Control | Check |
| --- | --- |
| `SEC-SECRET-01` | gitleaks 8.30.1 (sha256-pinned download) |
| `SEC-SAST-01` | Semgrep OSS 1.190.0 + `security/semgrep.yml` |
| `SEC-SUPPLY-01` | `pnpm audit --json` high/critical findings for every lockfile |
| `SEC-WORKFLOW-01` | workflow permissions, production write path, action SHA pins and actionlint 1.7.12 |
| `SEC-INTEGRATION-01` | `ci` includes integration and security jobs; host auto-deploy waits for `ci` success |
| `SEC-DAST-01` | gap until an isolated staging URL exists |

## Production change gate

- `ci.yml` runs backend unit tests, the new `integration` job (Postgres 16.6 on `127.0.0.1:5433`, Redis 7.4 on `127.0.0.1:6380`, Docker), the web/landing/docs checks, and the security gate.
- `ops/host/hermes-auto-deploy.sh` only deploys a commit after its `ci` workflow succeeds, so integration and security results gate the host auto-deploy.
- Only `.github/workflows/deploy.yml` holds the production deploy secrets (`DEPLOY_SSH_KEY`, `DEPLOY_HOST`, `DEPLOY_KNOWN_HOSTS`). The SSH key stays restricted on the VPS to `hermes-auto-deploy`. Agents must not receive these values or direct host/Docker access.
- Migrations remain forward-only through `ops/host/deploy.sh`; the database dump and readiness rollback stay in that script.

## Modes

- `local`: `node security/check.mjs`. Reports findings, skips missing scanners and never writes production.
- `advisory`: default for this existing repository. Records findings and `security-evidence.json` without failing the job.
- `enforce`: `HARNESS_ENFORCE=true`. Failures, missing scanners, invalid/expired exceptions and the deferred DAST gap block the job.

`security/exceptions.json` starts empty. Exceptions must name one control, scope `nibie-cloud`, include risk and compensating control, cite `founder` approval and an approval reference, and expire. Invalid or expired exceptions fail `SEC-EXCEPTION-01`.

## Operational boundary

- Cloud host auto-deploy is the only production write path; it verifies the commit's `ci` workflow is `success` before running `deploy.sh`.
- The security job runs on `ubuntu-latest` with read-only repository permissions and never receives deploy secrets.
- `SEC-DAST-01` remains a tracked Phase 3 gap until an isolated staging URL and DAST workflow are provisioned.
