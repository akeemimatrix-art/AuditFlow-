import ipaddr from "npm:ipaddr.js@2.5.0";

export type DnsResolver = (host: string, recordType: "A" | "AAAA") => Promise<string[]>;

export type PublicUrlValidation =
  | { ok: true; url: string; hostname: string; addresses: string[] }
  | { ok: false; code: string; message: string };

const BLOCKED_SUFFIXES = [
  ".localhost", ".local", ".internal", ".lan", ".home",
  ".test", ".invalid", ".example", ".onion"
];
const BLOCKED_HOSTS = new Set([
  "localhost", "metadata", "metadata.google.internal",
  "metadata.google", "instance-data", "instance-data.ec2.internal"
]);

export function isPublicUnicastAddress(value: string): boolean {
  const address = value.trim().replace(/^\[|\]$/g, "");
  if (!ipaddr.isValid(address)) return false;
  try {
    return ipaddr.process(address).range() === "unicast";
  } catch {
    return false;
  }
}

function dnsDefault(): DnsResolver {
  return async (host, type) => await Deno.resolveDns(host, type, {
    signal: AbortSignal.timeout(5000)
  });
}

export async function validatePublicHttpUrl(
  rawUrl: string,
  resolver: DnsResolver = dnsDefault()
): Promise<PublicUrlValidation> {
  let url: URL;
  try {
    url = new URL(rawUrl);
  } catch {
    return { ok: false, code: "URL_INVALID", message: "Enter a valid public website address." };
  }

  if (!["http:", "https:"].includes(url.protocol) ||
      url.username || url.password ||
      (url.protocol === "http:" && url.port !== "" && url.port !== "80") ||
      (url.protocol === "https:" && url.port !== "" && url.port !== "443") ||
      url.href.length > 500) {
    return { ok: false, code: "URL_SCHEME_OR_PORT_REJECTED", message: "Use a public HTTP or HTTPS website on port 80 or 443." };
  }

  const hostname = url.hostname.toLowerCase().replace(/^\[|\]$/g, "").replace(/\.$/, "");
  if (!hostname || BLOCKED_HOSTS.has(hostname) ||
      BLOCKED_SUFFIXES.some(suffix => hostname.endsWith(suffix))) {
    return { ok: false, code: "URL_PRIVATE_HOST_REJECTED", message: "Private, local and reserved hostnames cannot be audited." };
  }

  if (ipaddr.isValid(hostname)) {
    if (!isPublicUnicastAddress(hostname)) {
      return { ok: false, code: "URL_NON_PUBLIC_IP_REJECTED", message: "Private, loopback, link-local and reserved IP addresses cannot be audited." };
    }
    return { ok: true, url: url.href, hostname, addresses: [ipaddr.process(hostname).toString()] };
  }

  if (!hostname.includes(".") || hostname.includes(":") || /^\d+(?:\.\d+)*$/.test(hostname)) {
    return { ok: false, code: "URL_IP_FORMAT_REJECTED", message: "The website hostname is not a valid public address." };
  }

  const [aResult, aaaaResult] = await Promise.allSettled([
    resolver(hostname, "A"),
    resolver(hostname, "AAAA")
  ]);
  const addresses = [
    ...(aResult.status === "fulfilled" ? aResult.value : []),
    ...(aaaaResult.status === "fulfilled" ? aaaaResult.value : [])
  ].map(value => value.trim());

  if (!addresses.length) {
    return { ok: false, code: "URL_DNS_RESOLUTION_FAILED", message: "The website hostname could not be verified as publicly reachable. Check its DNS and retry." };
  }
  if (addresses.length > 32) {
    return { ok: false, code: "URL_DNS_TOO_MANY_ADDRESSES", message: "The website hostname returned too many DNS addresses to verify safely." };
  }
  if (addresses.some(address => !isPublicUnicastAddress(address))) {
    return { ok: false, code: "URL_DNS_NON_PUBLIC_ADDRESS", message: "The website hostname resolves to a private, local, link-local or reserved IP address and cannot be audited." };
  }

  return {
    ok: true,
    url: url.href,
    hostname,
    addresses: [...new Set(addresses.map(address => ipaddr.process(address).toString()))]
  };
}

export async function readTextBodyLimited(
  response: Response,
  maxBytes = 5_000_000
): Promise<string> {
  const contentLength = Number(response.headers.get("content-length") || 0);
  if (Number.isFinite(contentLength) && contentLength > maxBytes) {
    await response.body?.cancel();
    throw new Error("response_too_large");
  }
  if (!response.body) return "";
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value) continue;
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel();
        throw new Error("response_too_large");
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  const merged = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return new TextDecoder("utf-8", { fatal: true }).decode(merged);
}
