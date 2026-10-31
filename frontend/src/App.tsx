import React, { useState } from "react";
import { HiveWorkspace } from "./components/HiveWorkspace";
import { SpatialCanvasPreview } from "./components/preview/SpatialCanvasPreview";
import "./styles/hive.css";

export const App: React.FC = () => {
  const [showPreview, setShowPreview] = useState<boolean>(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get("view") === "production") return false;
    return true;
  });

  if (showPreview) {
    return (
      <SpatialCanvasPreview
        onBackToProduction={() => setShowPreview(false)}
      />
    );
  }

  return (
    <div style={{ position: "relative" }}>
      <HiveWorkspace />
      <button
        type="button"
        onClick={() => setShowPreview(true)}
        style={{
          position: "fixed",
          bottom: 18,
          right: 18,
          zIndex: 9999,
          background: "#007a53",
          color: "#ffffff",
          border: "none",
          borderRadius: 999,
          padding: "10px 16px",
          fontWeight: 700,
          fontSize: 12.5,
          cursor: "pointer",
          boxShadow: "0 8px 24px rgba(0, 122, 83, 0.28)",
        }}
      >
        Abrir Protótipo Pixel Art (3 Propostas)
      </button>
    </div>
  );
};

export default App;
