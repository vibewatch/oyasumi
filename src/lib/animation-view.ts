export interface MotionView {
  zoom: number;
  x: number;
  y: number;
}
export interface ViewPoint {
  x: number;
  y: number;
}
export const defaultMotionView: MotionView = { zoom: 1, x: 0, y: 0 };

export function scaleMotionView(
  view: MotionView,
  zoom: number,
  anchor: ViewPoint,
  origin: ViewPoint,
): MotionView {
  const next = Math.max(0.25, Math.min(8, zoom));
  const ratio = next / view.zoom;
  return {
    zoom: next,
    x: view.x - (anchor.x - origin.x) * (ratio - 1),
    y: view.y - (anchor.y - origin.y) * (ratio - 1),
  };
}
