# URL audit network security

## Controls active in \`run-audit\`

Before the URL is sent to Google PageSpeed, AuditFlow:

- Accepts only HTTP/HTTPS URLs on ports 80/443.
- Rejects credentials embedded in the URL and local/reserved hostname suffixes.
- Resolves both A and AAAA DNS records.
- Rejects the URL if any returned address is not classified as public unicast (including private, loopback, link-local, carrier-grade NAT, multicast, reserved and documentation ranges).
- Fails closed when DNS cannot be resolved.
- Allows at most 32 returned addresses.
- Validates the final URL reported by Lighthouse after PageSpeed finishes.
- Reads at most 5 MB of PageSpeed response data and requires a JSON content type.
- Retains the existing bounded timeout and one retry for temporary PageSpeed errors.

The DNS resolver uses Deno's \`Deno.resolveDns\` API, which requires network permission. The IP classifier uses \`ipaddr.js\` to identify special-use IPv4 and IPv6 ranges.

## Important architectural limitation

AuditFlow sends the requested URL to Google's PageSpeed service; Google performs the actual browser crawl. AuditFlow therefore does not open a direct HTTP connection to the submitted host, and it cannot inspect, pin or revalidate every intermediate redirect hop taken inside Google's infrastructure.

The preflight DNS check and final-URL check are defence in depth. They do **not** guarantee protection against a DNS change between AuditFlow's check and Google's independent resolution, nor do they provide redirect-by-redirect enforcement inside PageSpeed.

To claim complete redirect-chain SSRF protection, the crawling architecture would need a controlled fetch layer that owns DNS resolution, pins the validated destination, enforces redirect-count limits and revalidates every redirect before connecting. Until that architecture exists, this limitation remains explicit.
