"use client";

import React, {
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
} from "react";
import cytoscape, {
  type Core,
  type StylesheetCSS,
  type ElementDefinition,
} from "cytoscape";

// Types
export type NodeType =
  | "order"
  | "delivery"
  | "invoice"
  | "payment"
  | "customer"
  | "product"
  | "address"
  | "order_item"
  | string;

export interface GraphNode {
  id: string;
  entityType: NodeType;
  label: string;
  metadata: Record<string, unknown>;
}

export interface GraphEdge {
  source: string;
  target: string;
  label: string;
}

export interface GraphResponse {
  nodes: GraphNode[];
  edges: GraphEdge[];
}

export interface QueryResponseBody {
  answer: string;
}

type ChatMessage = {
  question: string;
  answer: string;
};

// Node colors
const NODE_COLORS: Record<NodeType, string> = {
  customer: "#3b82f6",
  order: "#22c55e",
  order_item: "#16a34a",
  delivery: "#f97316",
  invoice: "#eab308",
  payment: "#8b5cf6",
  product: "#0ea5e9",
  address: "#6b7280",
};

// Extract node IDs safely from LLM answer
function extractNodeIdsFromAnswer(answer: string): string[] {
  const ids = new Set<string>();
  const regex =
    /\b(customer|order|order_item|delivery|invoice|payment|product|address):([A-Za-z0-9_\-]+)/g;
  let m: RegExpExecArray | null;
  while ((m = regex.exec(answer)) !== null) {
    ids.add(`${m[1]}:${m[2]}`);
  }
  return Array.from(ids);
}

export default function HomePage() {
  const [graph, setGraph] = useState<GraphResponse>({ nodes: [], edges: [] });
  const cyRef = useRef<Core | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [selectedNode, setSelectedNode] = useState<GraphNode | null>(null);
  const [hoveredNode, setHoveredNode] = useState<GraphNode | null>(null);
  const [question, setQuestion] = useState("");
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [loading, setLoading] = useState(false);
  const [highlightedIds, setHighlightedIds] = useState<string[]>([]);

  // Load full graph
  useEffect(() => {
    const loadGraph = async () => {
      try {
        const res = await fetch("/api/graph");
        if (!res.ok) throw new Error(`Graph API error: ${res.statusText}`);
        const data: GraphResponse = await res.json();
        setGraph({ nodes: data.nodes ?? [], edges: data.edges ?? [] });
      } catch (err) {
        console.error("Failed to load graph:", err);
      }
    };
    loadGraph();
  }, []);

  // Build Cytoscape elements safely
  const cyElements: cytoscape.ElementDefinition[] = useMemo(() => {
    const nodeElements: cytoscape.ElementDefinition[] = (graph.nodes ?? []).map(
      (n) => ({
        data: { id: n.id, label: n.label, entityType: n.entityType },
        classes: n.entityType,
      })
    );

    const validNodeIds = new Set(graph.nodes.map((n) => n.id));

    const edgeElements: cytoscape.ElementDefinition[] = (graph.edges ?? [])
      .filter((e) => validNodeIds.has(e.source) && validNodeIds.has(e.target))
      .map((e, idx) => ({
        data: {
          id: `${e.source}->${e.target}-${idx}`,
          source: e.source,
          target: e.target,
          label: e.label,
        },
        classes: "edge",
      }));

    return [...nodeElements, ...edgeElements];
  }, [graph]);

  // Cytoscape stylesheet
  const cyStylesheet = useMemo(
    () => [
      {
        selector: "node",
        style: {
          "background-color": "#64748b",
          label: "data(label)",
          "font-size": "10px",
          color: "#e5e7eb",
          "text-outline-width": 1,
          "text-outline-color": "#020617",
          "text-valign": "center",
          "text-halign": "center",
          width: "18px",
          height: "18px",
        },
      },
      ...Object.entries(NODE_COLORS).map(([type, color]) => ({
        selector: `node.${type}`,
        style: { "background-color": color },
      })),
      {
        selector: "edge",
        style: {
          width: 1,
          "line-color": "#4b5563",
          "target-arrow-color": "#4b5563",
          "target-arrow-shape": "triangle",
          "curve-style": "bezier",
        },
      },
      { selector: "node.highlighted", style: { "border-width": 3, "border-color": "#facc15", "background-color": "#fbbf24" } },
      { selector: "node.neighbor", style: { "border-width": 2, "border-color": "#7dd3fc" } },
    ],
    []
  );

  // Cytoscape initialization and updates
  useEffect(() => {
    if (!containerRef.current) return;

    const render = async () => {
      const elements: ElementDefinition[] = cyElements;
      const style = cyStylesheet as any;

      let cy = cyRef.current;

      if (!cy) {
        cy = cytoscape({
          container: containerRef.current!,
          elements,
          style,
          layout: { name: "cose", animate: false },
          wheelSensitivity: 0.3,
        });

        cyRef.current = cy;

        cy.on("tap", "node", (evt) => {
          const node = evt.target;
          const meta = graph.nodes.find((n) => n.id === node.id()) ?? null;
          setSelectedNode(meta);

          cy?.nodes().removeClass("neighbor");
          node.closedNeighborhood().nodes().addClass("neighbor");
        });

        cy.on("mouseover", "node", (evt) => {
          const node = evt.target;
          const meta = graph.nodes.find((n) => n.id === node.id()) ?? null;
          setHoveredNode(meta);
        });

        cy.on("mouseout", "node", () => setHoveredNode(null));
      } else {
        cy?.batch(() => {
          cy?.elements().remove();
          cy?.add(elements);
        });
        cy?.layout({ name: "cose", animate: false }).run();
      }

      if (!cy) return;

      // highlight selected IDs and neighbors
      cy.nodes().removeClass("highlighted");
      const validIds = new Set(cy.nodes().map((n) => n.id()));
      highlightedIds.forEach((id) => {
        if (validIds.has(id)) {
          const n = cy.getElementById(id);
          if (n && n.nonempty()) n.addClass("highlighted");
        }
      });
    };

    render();
  }, [cyElements, cyStylesheet, graph, highlightedIds]);


  // Chat submit
  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!question.trim()) return;

    setLoading(true);
    try {
      const res = await fetch("/api/query", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ question }),
      });
      const data: QueryResponseBody | { error: string } = await res.json();
      const answer = "answer" in data ? data.answer : data.error ?? "Unknown error";

      setMessages((prev) => [...prev, { question, answer }]);
      setQuestion("");

      const ids = extractNodeIdsFromAnswer(answer);
      if (ids.length) setHighlightedIds(ids);
    } catch (err) {
      console.error("Failed to query:", err);
      setMessages((prev) => [
        ...prev,
        { question, answer: "An error occurred while processing your question." },
      ]);
    } finally {
      setLoading(false);
    }
  };

  return (
    <main className="page">
      <section className="graph-panel">
        <h1 className="title">Order-to-Cash Graph Model</h1>
        <div
          className="graph-container"
          ref={containerRef}
          style={{ width: "100%", height: "600px", border: "1px solid #444" }}
        >
          {graph.nodes.length === 0 && <p>Graph is empty or loading...</p>}
        </div>

        <div className="node-details">
          <h2 className="section-title">Node Details</h2>
          {hoveredNode && <p className="muted">Hovering: {hoveredNode.label}</p>}
          {selectedNode ? (
            <div className="metadata">
              <p><strong>ID:</strong> {selectedNode.id}</p>
              <p><strong>Type:</strong> {selectedNode.entityType}</p>
              <p><strong>Label:</strong> {selectedNode.label}</p>
              <h3>Metadata</h3>
              <pre>{JSON.stringify(selectedNode.metadata, null, 2)}</pre>
            </div>
          ) : (
            <p className="muted">Tap a node to inspect its metadata.</p>
          )}
        </div>
      </section>

      <section className="chat-panel">
        <h1 className="title">Natural Language Query</h1>
        <form onSubmit={handleSubmit} className="chat-form">
          <input
            className="chat-input"
            placeholder="Ask about customers, orders, deliveries, invoices, payments..."
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            disabled={loading}
          />
          <button className="chat-button" type="submit" disabled={loading}>
            {loading ? "Thinking..." : "Send"}
          </button>
        </form>
        <div className="chat-messages">
          {messages.map((m, idx) => (
            <div key={idx} className="chat-message">
              <p><strong>Q:</strong> {m.question}</p>
              <p><strong>A:</strong> {m.answer}</p>
            </div>
          ))}
        </div>
      </section>
    </main>
  );
}