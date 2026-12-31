export interface Viewer {
  select(id: string): Promise<void>;
  rotate(delta: number): void;
  reset(): void;
  dispose(): void;
}
export function createViewer(canvas: HTMLCanvasElement): Viewer;
