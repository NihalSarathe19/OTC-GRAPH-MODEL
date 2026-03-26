declare module "react-cytoscapejs" {
  import React from "react";
  import type cytoscape from "cytoscape";

  export interface CytoscapeProps {
    elements: cytoscape.ElementDefinition[];
    stylesheet?: cytoscape.StylesheetCSS[] | cytoscape.Stylesheet[];
    layout?: cytoscape.LayoutOptions;
    style?: React.CSSProperties;
    cy?: (cy: cytoscape.Core) => void;
    className?: string;
    zoom?: number;
    pan?: { x: number; y: number };
    minZoom?: number;
    maxZoom?: number;
    userZoomingEnabled?: boolean;
    userPanningEnabled?: boolean;
    boxSelectionEnabled?: boolean;
    autounselectify?: boolean;
  }

  const CytoscapeComponent: React.ComponentType<CytoscapeProps>;
  export default CytoscapeComponent;
}
