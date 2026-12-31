# WebVeriq security review — 31 December 2026

This is a scoped source and configuration review, not a penetration test or a guarantee that the system is vulnerability-free. Items are marked as verified, partially verified, or requiring an external/manual action.

## Twenty-point checklist

| # | Check | Review status | Evidence / remaining work |
|---|---|---|---|
| 1 | Hide API keys | Verified for reviewed paths | Browser code uses a Supabase publishable key. Server-only Supabase service credentials and provider keys are read from Edge Function environment variables. Developer API keys are shown once and stored as hashes. No secret values are included in this review. |
| 2 | Check environment variables | Partially verified | The Render static-site service has no service environment variables. Edge Functions read required keys from server environment variables. The available account tools expose secret names/configuration only incompletely, not secret values, so presence and rotation of every Edge Function secret still need an owner-side check. |
| 3 | Protect admin routes | Verified for Templates Studio | Templates Studio checks the signed-in user and admin role in JWT app_metadata; database write policies repeat the admin check. |
| 4 | Add proper authentication | Verified for reviewed flows | Private app pages use Supabase Auth getUser(). Website/code scanners verify the bearer session or developer key server-side. Account deletion uses its own authenticated function and confirmation phrase. |
| 5 | Check user access | Verified for reviewed data paths | RLS is enabled on all reviewed public tables. Owner-only policies protect profiles, audits, reports, credits, orders and API passes. Repair output and operational tables deny client-role table privileges. |
| 6 | Sanitize forms | Partially verified | Email, password, URL, upload size/type and repair inputs have validation. Output code uses textContent or HTML escaping in the inspected report paths. A full field-by-field review of every future form is still required. |
| 7 | Protect against XSS | Partially verified | Audited report content is escaped before HTML rendering; Templates Studio builds user-visible cards with DOM APIs and textContent. Continue using safe DOM APIs for any new user-supplied content. |
| 8 | Add rate limiting | Partially verified | Website/code previews have per-user and per-network daily limits; Developer API keys have a 120-request daily limit; repair flows have plan quotas, prepaid-credit settlement and upload limits. Auth-wide and every endpoint's abuse limits still need a full operational review. |
| 9 | Secure API endpoints | Verified for reviewed endpoints | Edge Functions validate sessions or API keys, verify ownership, enforce plan/credit entitlement and perform server-side URL/file checks. No service-role key is placed in browser code. |
| 10 | Check CORS settings | Partially verified | Bearer-token endpoints currently use wildcard CORS for browser and external Developer API clients; they do not rely on cookie credentials. This is intentional for the API surface, but web-only endpoints should use a narrower origin allowlist where possible. |
| 11 | Add security headers | Requires Render Dashboard action | Add X-Content-Type-Options: nosniff, X-Frame-Options: DENY, Referrer-Policy: strict-origin-when-cross-origin, Permissions-Policy: camera=(), microphone=(), geolocation=() and HSTS in the static site's response-header settings. Do not add a restrictive CSP until inline scripts and trusted CDN origins have been migrated/allowlisted and tested. |
| 12 | Turn off debug mode | Partially verified | No debugger statement was found in the reviewed page/feature files. Three retired integration-test endpoints return HTTP 410 with Cache-Control: no-store. Runtime flags and all function logs were not exhaustively audited. |
| 13 | Update dependencies | Partially verified | Browser and Edge Function dependencies are pinned to explicit versions. There is no root package manifest/lockfile for a standard npm audit; the browser Supabase SDK and Edge Function SDK pins differ and should be reviewed before a coordinated update. |
| 14 | Remove unused packages | Not fully verified | No root package manifest or node_modules is part of the static-site repository. An exhaustive dependency-usage inventory has not been completed. |
| 15 | Check for exposed files | Partially verified | The deployed static root contains the expected HTML, JS, CSS, assets and docs; no .env file was present in the root listing. This does not replace a complete Git-history and deployed-path secret scan. |
| 16 | Secure the database | Verified with remaining function-grant review | RLS is enabled on all 18 public tables. Anonymous privileges on existing public tables/sequences and default grants for new public tables/sequences have been revoked. Authenticated and service-role access was verified unchanged. Nine operational tables intentionally have no client policies or client table grants. Review default PUBLIC function execution separately before changing it. |
| 17 | Hash passwords properly | Verified by architecture | Passwords are handled by Supabase Auth; the application does not maintain its own plaintext password table. Leaked-password protection is currently disabled in Auth. |
| 18 | Check Git for leaked secrets | Partially verified | Reviewed client files contain the public publishable key, not a service-role key. No obvious .env file was present. A complete repository-history secret scan and rotation review were not performed. |
| 19 | Run a full security audit | Partially completed | This review covered selected frontend routes, Edge Functions, database grants/RLS, Supabase advisors, URL validation, upload handling and CI tests. It is not a penetration test or formal third-party security assessment. |
| 20 | Make no mistakes | Cannot be guaranteed | Automated tests and release checks reduce regressions; they cannot prove the absence of all defects. Review generated fixes, test in staging where possible, and back up before production schema changes. |

## Confirmed protections in the reviewed implementation

- Public website audits accept only HTTP/HTTPS URLs, reject userinfo and nonstandard ports, reject private/local/reserved IPs and hostnames, and validate both A and AAAA DNS answers before the PageSpeed request.
- PageSpeed response reads are bounded; redirects are revalidated before saving results.
- Codebase upload size is plan-limited. ZIP processing has path, entry-count, expanded-size, per-entry and sensitive-file safeguards.
- Repaired ZIP outputs are stored in a private bucket, delivered with short-lived signed URLs, and have expiry cleanup.
- Developer API keys are hashed at rest and can be revoked. Per-key usage is metered.
- The monthly repair-usage RPC is a constrained SECURITY DEFINER function: it obtains the caller from auth.uid() and only returns that caller's plan usage. The Supabase advisor flags the grant because authenticated users can execute it; do not revoke it without replacing the frontend allowance check.

## Outstanding owner actions

1. Add the response headers listed above in Render Dashboard → the auditflow static site → Settings → Headers. Test the live site after saving. A strict CSP needs a separate change because the current pages include inline scripts and external CDN assets.
2. In Supabase Auth settings, review minimum password strength and enable leaked-password protection when the project plan supports it. The current Supabase organization is on the Free plan and the feature is reported disabled.
3. Review the pg_net extension placement advisory before moving it. The project currently has no pending pg_net HTTP requests but retains 366 saved HTTP responses; recreating the extension can remove those records.
4. Anonymous table/sequence privileges and their public-schema default grants have been revoked. Review the remaining default EXECUTE grant to PUBLIC on newly created functions before changing it; some future RPCs may require explicit role grants.
5. Run a complete Git-history secret scan, dependency audit and external penetration test before a broad public launch.

## Scope

Reviewed the primary static-site source and selected live Supabase project metadata on 31 December 2026. No secret values or customer row contents are included here. A signed-in customer end-to-end test of every dashboard control was not available during this review.
