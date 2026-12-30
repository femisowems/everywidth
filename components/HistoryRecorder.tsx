"use client";

import { useEffect, useRef } from "react";
import {
  isHistoryPaused,
  previewDedupeKey,
  pruneHistory,
  recordPreview,
  recordSetup,
  setupDedupeKey,
} from "@/lib/history";
import { toWorkspaceData, useEverywidthStore } from "@/lib/store";

/**
 * Records previews and setups into local history as the workspace
 * changes: debounced (1.5s of calm), deduped by content key in
 * lib/history.ts, and pause-aware — the paused flag is re-read at
 * record time, so toggling pause stops even an already-debounced
 * write. The restored session on load is the baseline, not a new
 * history entry; only changes after it are recorded.
 */
export function HistoryRecorder() {
  const baselineRef = useRef<{ preview: string; setup: string } | null>(null);

  useEffect(() => {
    let timer: number | undefined;
    // Let hydration/restore settle before taking the baseline, so a
    // reload does not re-record the session it just restored.
    const baselineTimer = window.setTimeout(() => {
      const data = toWorkspaceData(useEverywidthStore.getState());
      baselineRef.current = {
        preview: previewDedupeKey(data),
        setup: setupDedupeKey(data),
      };
      void pruneHistory();
    }, 2000);

    const unsubscribe = useEverywidthStore.subscribe((state) => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        const data = toWorkspaceData(state);
        const preview = previewDedupeKey(data);
        const setup = setupDedupeKey(data);
        const baseline = baselineRef.current;
        if (!baseline) return;
        if (isHistoryPaused()) {
          // Forget paused-period changes entirely: unpausing later
          // must not retro-record what was previewed while paused.
          baseline.preview = preview;
          baseline.setup = setup;
          return;
        }
        if (preview !== baseline.preview) {
          baseline.preview = preview;
          void recordPreview(data);
        }
        if (setup !== baseline.setup) {
          baseline.setup = setup;
          void recordSetup(data);
        }
      }, 1500);
    });

    return () => {
      window.clearTimeout(timer);
      window.clearTimeout(baselineTimer);
      unsubscribe();
    };
  }, []);

  return null;
}
