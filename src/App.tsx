import { OntologySceneRenderer } from "./scene/OntologySceneRenderer";
import { VisualizerShell } from "./ui/VisualizerShell";

export function App() {
  return <VisualizerShell createRenderer={() => new OntologySceneRenderer()} />;
}
