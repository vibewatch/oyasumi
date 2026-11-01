import test from "node:test";
import assert from "node:assert/strict";
import { scaleMotionView } from "../src/lib/animation-view";

test("pointer-centered scaling preserves the same image coordinates even after panning and at zoom limits", () => {
  const view = { zoom: 1.5, x: 20, y: -10 };
  const center = { x: 320, y: 230 };
  const anchor = { x: 440, y: 275 };
  for (const requested of [0.01, 0.7, 2, 50]) {
    const next = scaleMotionView(view, requested, anchor, center);
    const shifted = {
      x: center.x + next.x - view.x,
      y: center.y + next.y - view.y,
    };
    assert.ok(next.zoom >= 0.25 && next.zoom <= 8);
    assert.ok(
      Math.abs(
        (anchor.x - shifted.x) / next.zoom - (anchor.x - center.x) / view.zoom,
      ) < 1e-10,
    );
    assert.ok(
      Math.abs(
        (anchor.y - shifted.y) / next.zoom - (anchor.y - center.y) / view.zoom,
      ) < 1e-10,
    );
  }
});
