import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const read = (path: string) => readFileSync(new URL(`../../${path}`, import.meta.url), "utf8");

/**
 * Regression coverage for the mobile "plain banner" report: the Device
 * library summary hid its native marker with nothing in its place, and
 * every flex <summary> in the workspace dropped the browser's
 * disclosure triangle the same way. Each collapsible must carry a
 * visible chevron that rotates when open and a 44px tap target.
 */
describe("disclosure affordance", () => {
  it("device library is a button with expanded/controls, count and hint", () => {
    const source = read("components/DeviceLibrary.tsx");
    expect(source).toContain('className="library-toggle"');
    expect(source).toContain("aria-expanded={open}");
    expect(source).toContain('aria-controls="device-library-panel"');
    expect(source).toContain('id="device-library-panel"');
    expect(source).toContain("devices · {frames.length} open · tap to");
    expect(source).toContain("library-chevron");
    expect(source).not.toContain("library-details");
  });

  it("every workspace summary gets a rotating chevron and 44px target", () => {
    const css = read("app/globals.css");
    for (const cls of [
      "router-options",
      "dc-why",
      "dc-options",
      "capture-details",
      "capture-export-details",
      "share-why",
      "editor-list",
    ]) {
      expect(css).toContain(`.${cls} > summary`);
      expect(css).toContain(`.${cls}[open] > summary::after`);
    }
    expect(css).toContain("min-height: 44px");
    expect(css).toContain("transform: rotate(225deg)");
    // Library chevron rotates off the button's expanded state.
    expect(css).toContain(
      '.library-toggle[aria-expanded="true"] .library-chevron { transform: rotate(180deg); }',
    );
    // Capture menu chevron rotates too; Why? is a full-size tap target.
    expect(css).toContain(
      '.capture-button[aria-expanded="true"] .capture-chevron { transform: rotate(180deg); }',
    );
    expect(css).toMatch(/\.why-btn \{[^}]*min-height: 44px/);
  });
});
