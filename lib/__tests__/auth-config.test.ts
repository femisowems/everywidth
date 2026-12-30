import { describe, expect, it } from "vitest";
import { googleCallbackURL, isAuthConfigured, readAuthConfig } from "@/lib/auth-config";

const fullEnv = {
  DATABASE_URL: "postgresql://user:pass@ep-example-pooler.neon.tech/db?sslmode=require",
  BETTER_AUTH_SECRET: "x".repeat(48),
  BETTER_AUTH_URL: "https://everywidth.starterdev.com",
  GOOGLE_CLIENT_ID: "client-id.apps.googleusercontent.com",
  GOOGLE_CLIENT_SECRET: "secret",
};

describe("auth config gating", () => {
  it("no env means unconfigured with every variable named", () => {
    const config = readAuthConfig({});
    expect(config.configured).toBe(false);
    expect(config.missing).toEqual([
      "DATABASE_URL",
      "BETTER_AUTH_SECRET",
      "BETTER_AUTH_URL",
      "GOOGLE_CLIENT_ID",
      "GOOGLE_CLIENT_SECRET",
    ]);
    expect(isAuthConfigured({})).toBe(false);
  });

  it("full env configures, base URL normalized to origin", () => {
    const config = readAuthConfig({
      ...fullEnv,
      BETTER_AUTH_URL: "https://everywidth.starterdev.com/",
    });
    expect(config.configured).toBe(true);
    expect(config.baseURL).toBe("https://everywidth.starterdev.com");
  });

  it("partial or weak config fails closed", () => {
    expect(readAuthConfig({ ...fullEnv, GOOGLE_CLIENT_SECRET: "" }).missing).toEqual([
      "GOOGLE_CLIENT_SECRET",
    ]);
    expect(
      readAuthConfig({ ...fullEnv, BETTER_AUTH_SECRET: "short" }).configured,
    ).toBe(false);
    expect(
      readAuthConfig({ ...fullEnv, DATABASE_URL: "mysql://localhost/db" }).configured,
    ).toBe(false);
  });

  it("http base URL only for localhost development", () => {
    expect(
      readAuthConfig({ ...fullEnv, BETTER_AUTH_URL: "http://localhost:3000" })
        .configured,
    ).toBe(true);
    expect(
      readAuthConfig({ ...fullEnv, BETTER_AUTH_URL: "http://everywidth.example.com" })
        .configured,
    ).toBe(false);
  });

  it("callback URL is the Better Auth Google route", () => {
    expect(googleCallbackURL("https://everywidth.starterdev.com")).toBe(
      "https://everywidth.starterdev.com/api/auth/callback/google",
    );
  });
});
