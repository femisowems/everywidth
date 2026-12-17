"use client";

import { useEffect, useMemo, useState } from "react";
import { DEVICES } from "@/lib/devices";
import { useEverywidthStore } from "@/lib/store";
import type { DeviceKind } from "@/lib/types";
import { useToasts } from "./Toasts";

const KIND_LABELS: Record<DeviceKind, string> = {
  phone: "Phones",
  tablet: "Tablets",
  laptop: "Laptops",
  desktop: "Desktops",
  custom: "Custom",
};

/** Searchable device catalogue; adding a device is undoable. */
export function DeviceLibrary() {
  const frames = useEverywidthStore((s) => s.frames);
  const addFrame = useEverywidthStore((s) => s.addFrame);
  const { toast } = useToasts();
  const [query, setQuery] = useState("");
  // Collapsed on phones so devices stay in the first viewport; the
  // library sits below the canvas there and opens on tap.
  const [open, setOpen] = useState(true);
  useEffect(() => {
    if (window.matchMedia("(max-width: 760px)").matches) setOpen(false);
  }, []);

  const counts = useMemo(() => {
    const map = new Map<string, number>();
    for (const frame of frames) {
      if ("d" in frame.spec) map.set(frame.spec.d, (map.get(frame.spec.d) ?? 0) + 1);
    }
    return map;
  }, [frames]);

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return DEVICES;
    return DEVICES.filter(
      (device) =>
        device.name.toLowerCase().includes(q) ||
        device.kind.includes(q) ||
        String(device.w).includes(q),
    );
  }, [query]);

  const groups = useMemo(() => {
    const order: DeviceKind[] = ["phone", "tablet", "laptop", "desktop"];
    return order
      .map((kind) => ({ kind, devices: visible.filter((d) => d.kind === kind) }))
      .filter((group) => group.devices.length > 0);
  }, [visible]);

  return (
    <section className="card" aria-label="Device library">
      <details
        className="library-details"
        open={open}
        onToggle={(event) => setOpen(event.currentTarget.open)}
      >
        <summary>
          <h2 style={{ fontSize: "1.05rem" }}>Device library — add devices</h2>
        </summary>
      <p className="sub" style={{ fontSize: "0.88rem" }}>
        Start simple with desktop + phone; add devices here when you need more widths.{" "}
        {DEVICES.length} viewports at exact CSS sizes — duplicates allowed.
      </p>
      <div className="field">
        <label htmlFor="device-search">Search devices</label>
        <input
          id="device-search"
          type="search"
          placeholder="iPhone, tablet, 390…"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
      </div>
      <div className="library-list">
        {groups.length === 0 && <p className="sub">No devices match “{query}”.</p>}
        {groups.map((group) => (
          <div key={group.kind} className="library-group-items">
            <p className="library-group">{KIND_LABELS[group.kind]}</p>
            {group.devices.map((device) => {
              const onCanvas = counts.get(device.id ?? "") ?? 0;
              return (
                <button
                  key={device.id}
                  type="button"
                  className="library-item"
                  aria-label={`Add ${device.name}, ${device.w} by ${device.h} CSS pixels, to canvas`}
                  onClick={() => {
                    if (!device.id) return;
                    addFrame({ d: device.id });
                    toast(`${device.name} added — ${device.w} × ${device.h} CSS px.`);
                  }}
                >
                  <span>
                    {device.name}
                    {onCanvas > 0 ? <small> · on canvas ×{onCanvas}</small> : null}
                  </span>
                  <small className="mono">
                    {device.w}×{device.h}
                  </small>
                </button>
              );
            })}
          </div>
        ))}
      </div>
      </details>
    </section>
  );
}
