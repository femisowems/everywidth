import { describe, expect, it } from "vitest";
import {
  EmbedCheckError,
  assertPublicUrl,
  checkEmbed,
  isPublicIp,
  parseFrameAncestors,
  validateEmbedUrl,
  verdictFromHeaders,
  type HeaderFetcher,
  type Resolver,
} from "../embed-check";

const ANCESTOR = "https://everywidth-xi.vercel.app";

describe("SSRF IP classification", () => {
  it("rejects private, loopback, link-local, metadata and reserved IPv4", () => {
    for (const ip of [
      "127.0.0.1",
      "10.0.0.5",
      "172.16.0.1",
      "172.31.255.255",
      "192.168.1.1",
      "169.254.169.254", // cloud metadata
      "100.64.0.1",
      "0.0.0.0",
      "198.18.0.1",
      "192.0.2.1",
      "224.0.0.1",
      "255.255.255.255",
    ]) {
      expect(isPublicIp(ip), ip).toBe(false);
    }
  });

  it("accepts public IPv4", () => {
    for (const ip of ["93.184.216.34", "140.82.121.4", "1.1.1.1", "172.32.0.1"]) {
      expect(isPublicIp(ip), ip).toBe(true);
    }
  });

  it("rejects private, loopback, link-local and mapped IPv6", () => {
    for (const ip of [
      "::1",
      "::",
      "fe80::1",
      "fd00::1",
      "fc00::1",
      "ff02::1",
      "2001:db8::1",
      "::ffff:127.0.0.1",
      "::ffff:169.254.169.254",
      "64:ff9b::a9fe:a9fe",
    ]) {
      expect(isPublicIp(ip), ip).toBe(false);
    }
    expect(isPublicIp("2606:4700:4700::1111")).toBe(true);
    expect(isPublicIp("::ffff:93.184.216.34")).toBe(true);
  });
});

describe("SSRF URL validation", () => {
  it("rejects schemes, credentials, nonstandard ports and local hosts", () => {
    for (const url of [
      "file:///etc/passwd",
      "javascript:alert(1)",
      "https://user:pass@example.com/",
      "https://example.com:8443/",
      "http://localhost/",
      "http://foo.local/",
      "http://metadata.internal/",
      "https://127.0.0.1/",
      "https://[::1]/",
      "https://169.254.169.254/latest/meta-data/",
    ]) {
      expect(() => validateEmbedUrl(url), url).toThrow(EmbedCheckError);
    }
    expect(validateEmbedUrl("https://example.com/path?q=1").hostname).toBe("example.com");
    expect(validateEmbedUrl("https://example.com:443/").port).toBe("");
  });

  it("rejects hostnames resolving to any non-public address (rebinding set)", async () => {
    const mixed: Resolver = async () => [
      { address: "93.184.216.34", family: 4 },
      { address: "169.254.169.254", family: 4 },
    ];
    await expect(assertPublicUrl("https://evil.example.com/", mixed)).rejects.toMatchObject({
      code: "private-address",
    });
    const privateOnly: Resolver = async () => [{ address: "10.1.2.3", family: 4 }];
    await expect(assertPublicUrl("https://evil.example.com/", privateOnly)).rejects.toMatchObject({
      code: "private-address",
    });
    const failing: Resolver = async () => {
      throw new Error("NXDOMAIN");
    };
    await expect(assertPublicUrl("https://nope.example.com/", failing)).rejects.toMatchObject({
      code: "dns-failed",
    });
  });
});

describe("framing verdict from headers", () => {
  const verdict = (input: {
    xfo?: string | null;
    csp?: string[];
    target?: string;
  }) =>
    verdictFromHeaders({
      xFrameOptions: input.xfo ?? null,
      contentSecurityPolicy: input.csp ?? [],
      ancestorOrigin: ANCESTOR,
      targetUrl: input.target ?? "https://github.com/",
    });

  it("no framing headers → embeddable", () => {
    expect(verdict({})).toBe("embeddable");
    expect(verdict({ csp: ["upgrade-insecure-requests"] })).toBe("embeddable");
  });

  it("X-Frame-Options DENY / SAMEORIGIN → blocked", () => {
    expect(verdict({ xfo: "deny" })).toBe("blocked");
    expect(verdict({ xfo: "SAMEORIGIN" })).toBe("blocked");
    expect(verdict({ xfo: "sameorigin", target: `${ANCESTOR}/` })).toBe("embeddable");
  });

  it("frame-ancestors 'none' / 'self' / other hosts → blocked", () => {
    expect(verdict({ csp: ["frame-ancestors 'none'"] })).toBe("blocked");
    expect(verdict({ csp: ["default-src 'self'; frame-ancestors 'self'"] })).toBe("blocked");
    expect(
      verdict({ csp: ["frame-ancestors 'self' https://x.com https://twitter.com"] }),
    ).toBe("blocked");
  });

  it("frame-ancestors allowing Everywidth → embeddable, and CSP wins over XFO", () => {
    expect(verdict({ csp: ["frame-ancestors *"] })).toBe("embeddable");
    expect(
      verdict({ csp: ["frame-ancestors https://everywidth-xi.vercel.app"], xfo: "DENY" }),
    ).toBe("embeddable");
    expect(verdict({ csp: ["frame-ancestors https://*.vercel.app"] })).toBe("embeddable");
    expect(verdict({ csp: ["frame-ancestors https:"] })).toBe("embeddable");
  });

  it("multiple CSP policies must all allow framing", () => {
    expect(
      verdict({ csp: ["frame-ancestors *", "frame-ancestors 'none'"] }),
    ).toBe("blocked");
    expect(parseFrameAncestors(["frame-ancestors 'self' https://a.example"])).toEqual([
      ["'self'", "https://a.example"],
    ]);
  });
});

describe("checkEmbed orchestration", () => {
  const publicResolver: Resolver = async () => [{ address: "93.184.216.34", family: 4 }];

  it("returns blocked + screenshot recommendation for GitHub-like headers", async () => {
    const fetchHeaders: HeaderFetcher = async () => ({
      status: 200,
      headers: {
        "x-frame-options": "deny",
        "content-security-policy": "frame-ancestors 'none'",
      },
    });
    const result = await checkEmbed("https://github.com/", {
      resolve: publicResolver,
      fetchHeaders,
    });
    expect(result.verdict).toBe("blocked");
    expect(result.recommendedMode).toBe("screenshot");
    expect(result.xFrameOptions).toBe("deny");
    expect(result.frameAncestors).toBe("'none'");
  });

  it("re-validates redirect hops and refuses private targets", async () => {
    const fetchHeaders: HeaderFetcher = async () => ({
      status: 302,
      headers: { location: "http://169.254.169.254/latest/meta-data/" },
    });
    await expect(
      checkEmbed("https://example.com/", { resolve: publicResolver, fetchHeaders }),
    ).rejects.toMatchObject({ code: "private-address" });
  });

  it("follows public redirects to the final verdict", async () => {
    let calls = 0;
    const fetchHeaders: HeaderFetcher = async () => {
      calls += 1;
      return calls === 1
        ? { status: 301, headers: { location: "https://www.example.com/" } }
        : { status: 200, headers: {} };
    };
    const result = await checkEmbed("https://example.com/", {
      resolve: publicResolver,
      fetchHeaders,
    });
    expect(result.finalUrl).toBe("https://www.example.com/");
    expect(result.verdict).toBe("embeddable");
    expect(result.recommendedMode).toBe("live");
  });

  it("bot walls, errors and timeouts are unknown, never blocked", async () => {
    const wall: HeaderFetcher = async () => ({
      status: 403,
      headers: { "x-frame-options": "DENY" },
    });
    expect(
      (await checkEmbed("https://example.com/", { resolve: publicResolver, fetchHeaders: wall }))
        .verdict,
    ).toBe("unknown");

    const boom: HeaderFetcher = async () => {
      throw new Error("socket hang up");
    };
    expect(
      (await checkEmbed("https://example.com/", { resolve: publicResolver, fetchHeaders: boom }))
        .verdict,
    ).toBe("unknown");
  });

  it("caps redirect chains", async () => {
    const loop: HeaderFetcher = async () => ({
      status: 302,
      headers: { location: "https://example.com/loop" },
    });
    const result = await checkEmbed("https://example.com/", {
      resolve: publicResolver,
      fetchHeaders: loop,
      maxRedirects: 3,
    });
    expect(result.verdict).toBe("unknown");
  });
});
