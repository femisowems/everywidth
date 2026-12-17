import { describe, expect, it } from "vitest";
import { isAccountHost } from "../session";

describe("same-profile session pill hosts", () => {
  it("flags known account hosts and subdomains", () => {
    expect(isAccountHost("google.com")).toBe(true);
    expect(isAccountHost("www.google.com")).toBe(true);
    expect(isAccountHost("mail.google.com")).toBe(true);
    expect(isAccountHost("github.com")).toBe(true);
    expect(isAccountHost("www.netflix.com")).toBe(true);
    expect(isAccountHost("mybank.example.com")).toBe(true);
  });

  it("does not flag ordinary preview targets", () => {
    expect(isAccountHost("example.com")).toBe(false);
    expect(isAccountHost("starterdev.com")).toBe(false);
    expect(isAccountHost("wakewater.com")).toBe(false);
    expect(isAccountHost("localhost")).toBe(false);
    expect(isAccountHost("")).toBe(false);
    // Suffix lookalikes are not the account host.
    expect(isAccountHost("notgoogle.com")).toBe(false);
    expect(isAccountHost("google.com.evil.example")).toBe(false);
  });
});
