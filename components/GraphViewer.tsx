"use client";

import CytoscapeComponent from "react-cytoscapejs";
import { useEffect, useState } from "react";

export default function GraphViewer() {
  const [elements, setElements] = useState<any[]>([]);
  const [selectedNode, setSelectedNode] = useState<any>(null);

  useEffect(() => {
    async function loadGraph() {
      const res = await fetch("/api/graph");
      const graph = await res.json();

      if (!graph.nodes || !graph.edges) {
        console.error("Graph is empty or invalid", graph);
        return;
      }

      const cyNodes = graph.nodes.map((node: any) => ({
        data: {
          id: node.id,
          label: node.label,
          ...node.metadata,
        },
      }));

      const cyEdges = graph.edges.map((edge: any, index: number) => ({
        data: {
          id: `edge-${index}`,
          source: edge.source,
          target: edge.target,
          label: edge.label,
        },
      }));

      setElements([...cyNodes, ...cyEdges]);
    }

    loadGraph();
  }, []);

  return (
    <div style={{ height: "600px", width: "100%" }}>
      <CytoscapeComponent
        elements={elements}
        layout={{ name: "cose" }}
        style={{ width: "100%", height: "100%" }}
        cy={(cy) => {
          cy.on("tap", "node", (evt) => {
            setSelectedNode(evt.target.data());
          });
        }}
      />

      <div style={{ marginTop: "20px", padding: "10px", background: "#111", color: "#fff" }}>
        <h3>Node Details</h3>

        {selectedNode ? (
          <pre style={{ whiteSpace: "pre-wrap" }}>
            {JSON.stringify(selectedNode, null, 2)}
          </pre>
        ) : (
          <p>Tap a node to inspect its metadata.</p>
        )}
      </div>
    </div>
  );
}