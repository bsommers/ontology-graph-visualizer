import { useCallback } from "react";
import { VisualizerShell } from "./ui/VisualizerShell";

export function App() {
  const createRenderer = useCallback(async () => {
    const { OntologySceneRenderer } = await import(
      "./scene/OntologySceneRenderer"
    );
    return new OntologySceneRenderer();
  }, []);

  return <VisualizerShell createRenderer={createRenderer} />;
}
