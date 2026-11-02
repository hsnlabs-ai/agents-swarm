import React, { useEffect, useState } from "react";
import { HiveWorkspace } from "./components/HiveWorkspace";
import { getPreservedSearch, isSpatialPreviewLocation } from "./utils/routing";
import "./styles/hive.css";

const SpatialCanvasPreview = React.lazy(() =>
  import("./components/preview/SpatialCanvasPreview").then((mod) => ({
    default: mod.SpatialCanvasPreview,
  }))
);

export const App: React.FC = () => {
  const [showPreview, setShowPreview] = useState<boolean>(() =>
    isSpatialPreviewLocation(window.location)
  );

  useEffect(() => {
    const handlePopState = () => {
      setShowPreview(isSpatialPreviewLocation(window.location));
    };
    window.addEventListener("popstate", handlePopState);
    return () => window.removeEventListener("popstate", handlePopState);
  }, []);

  useEffect(() => {
    if (showPreview) {
      const targetUrl = `/preview/spatial${getPreservedSearch(window.location.search)}`;
      const currentUrl = `${window.location.pathname}${window.location.search}`;
      if (currentUrl !== targetUrl) {
        window.history.replaceState(null, "", targetUrl);
      }
      document.title = "Spatial Preview — Agents Swarm";
    }
  }, [showPreview]);

  if (showPreview) {
    return (
      <React.Suspense fallback={null}>
        <SpatialCanvasPreview
          onBackToProduction={() => {
            window.history.pushState(null, "", "/hive/queen");
            setShowPreview(false);
          }}
        />
      </React.Suspense>
    );
  }

  return <HiveWorkspace />;
};

export default App;
