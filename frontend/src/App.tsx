import React, { useState } from "react";
import { HiveWorkspace } from "./components/HiveWorkspace";
import { SpatialCanvasPreview } from "./components/preview/SpatialCanvasPreview";
import "./styles/hive.css";

export const App: React.FC = () => {
  const [showPreview, setShowPreview] = useState<boolean>(() => {
    const params = new URLSearchParams(window.location.search);
    return params.get("preview") === "spatial";
  });

  if (showPreview) {
    return (
      <SpatialCanvasPreview
        onBackToProduction={() => setShowPreview(false)}
      />
    );
  }

  return <HiveWorkspace />;
};

export default App;
