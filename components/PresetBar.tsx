"use client";

import { PRESETS } from "@/lib/devices";
import { useEverywidthStore } from "@/lib/store";
import { useToasts } from "./Toasts";

/** One-tap frame sets. Applying a preset is undoable. */
export function PresetBar() {
  const preset = useEverywidthStore((s) => s.preset);
  const applyPreset = useEverywidthStore((s) => s.applyPreset);
  const { toast } = useToasts();

  return (
    <div className="ctl-group">
      <span className="lbl" id="preset-label">
        Preset
      </span>
      <div className="chiprow" role="group" aria-labelledby="preset-label">
        {PRESETS.map((item) => (
          <button
            key={item.id}
            type="button"
            className="chip"
            aria-pressed={preset === item.id}
            title={item.description}
            onClick={() => {
              applyPreset(item.id);
              toast(`${item.label} loaded — ${item.specs.length} frames.`);
            }}
          >
            {item.label}
          </button>
        ))}
      </div>
    </div>
  );
}
