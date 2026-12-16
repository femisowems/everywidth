import { describe, expect, it } from "vitest";
import { isLocalHost, normalizeUrl } from "../url";

describe("normalizeUrl", () => {
  it("adds https to bare domains", () => {
    expect(normalizeUrl("example.com/pricing")).toEqual({
      ok: true,
      url: "https://example.com/pricing",
      host: "example.com",
      isLocal: false,
    });
  });

  it("keeps explicit schemes", () => {
    const result = normalizeUrl("http://staging.example.com:8080/a?b=1");
    expect(result.ok && result.url).toBe("http://staging.example.com:8080/a?b=1");
  });

  it("treats localhost and dev ports as http", () => {
    expect(normalizeUrl("localhost:5173")).toMatchObject({
      ok: true,
      url: "http://localhost:5173/",
      isLocal: true,
    });
    expect(normalizeUrl("127.0.0.1:3000/dashboard")).toMatchObject({
      ok: true,
      url: "http://127.0.0.1:3000/dashboard",
      isLocal: true,
    });
    expect(normalizeUrl("192.168.1.20:4173")).toMatchObject({ ok: true, isLocal: true });
  });

  it("rejects empty, dangerous, and non-domain input with guidance", () => {
    expect(normalizeUrl("").ok).toBe(false);
    expect(normalizeUrl("javascript:alert(1)").ok).toBe(false);
    expect(normalizeUrl("data:text/html,hi").ok).toBe(false);
    expect(normalizeUrl("notadomain").ok).toBe(false);
    expect(normalizeUrl("ftp://example.com").ok).toBe(false);
  });
});

describe("isLocalHost", () => {
  it("recognizes loopback and private ranges", () => {
    expect(isLocalHost("localhost")).toBe(true);
    expect(isLocalHost("10.0.0.5")).toBe(true);
    expect(isLocalHost("172.16.0.9")).toBe(true);
    expect(isLocalHost("example.com")).toBe(false);
    expect(isLocalHost("8.8.8.8")).toBe(false);
  });
});
