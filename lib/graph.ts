// lib/graph.ts
import path from "path";
import sqlite3 from "sqlite3";
import { open } from "sqlite";

export type NodeType =
  | "order"
  | "order_item"
  | "delivery"
  | "billing"
  | "journal"
  | "customer"
  | "product"
  | "plant"
  | "address"
  | "unknown";

export interface GraphNode {
  id: string;
  entityType: NodeType;
  label: string;
  metadata: Record<string, any>;
}

export interface GraphEdge {
  source: string;
  target: string;
  label: string;
}

export interface GraphData {
  nodes: GraphNode[];
  edges: GraphEdge[];
}

function safeId(kind: NodeType, key: string | number): string {
  return `${kind}:${String(key)}`;
}

function addNode(
  map: Map<string, GraphNode>,
  kind: NodeType,
  key: string | number,
  label: string,
  metadata: Record<string, any>
) {
  const id = safeId(kind, key);
  if (!map.has(id)) {
    map.set(id, {
      id,
      entityType: kind,
      label,
      metadata,
    });
  }
}

function addEdge(edges: GraphEdge[], source: string, target: string, label: string) {
  edges.push({ source, target, label });
}

async function tableExists(db: any, tableName: string): Promise<boolean> {
  const row = await db.get(
    "SELECT name FROM sqlite_master WHERE type='table' AND name = ?",
    [tableName]
  );
  return !!row;
}

export async function buildGraph(dbPath: string): Promise<GraphData> {
  const db = await open({ filename: dbPath, driver: sqlite3.Database });

  const nodes = new Map<string, GraphNode>();
  const edges: GraphEdge[] = [];

  if (await tableExists(db, "sales_order_headers")) {
    const orders = await db.all(`SELECT * FROM sales_order_headers`);
    for (const order of orders) {
      if (!order.salesOrder) continue;
      addNode(nodes, "order", order.salesOrder, `Order ${order.salesOrder}`, order);

      if (order.soldToParty) {
        addNode(nodes, "customer", order.soldToParty, `Customer ${order.soldToParty}`, {
          soldToParty: order.soldToParty,
        });
        addEdge(
          edges,
          safeId("customer", order.soldToParty),
          safeId("order", order.salesOrder),
          "customer->order"
        );
      }
    }
  }

  if (await tableExists(db, "sales_order_items")) {
    const items = await db.all(`SELECT * FROM sales_order_items`);
    for (const item of items) {
      if (!item.salesOrder || !item.salesOrderItem) continue;
      const orderItemKey = `${item.salesOrder}:${item.salesOrderItem}`;
      addNode(nodes, "order_item", orderItemKey, `OrderItem ${orderItemKey}`, item);
      addEdge(
        edges,
        safeId("order", item.salesOrder),
        safeId("order_item", orderItemKey),
        "order->order_item"
      );

      if (item.material) {
        addNode(nodes, "product", item.material, `Product ${item.material}`, {
          material: item.material,
        });
        addEdge(
          edges,
          safeId("order_item", orderItemKey),
          safeId("product", item.material),
          "order_item->product"
        );
      }
    }
  }

  if (await tableExists(db, "outbound_delivery_headers")) {
    const deliveries = await db.all(`SELECT * FROM outbound_delivery_headers`);
    for (const d of deliveries) {
      if (!d.deliveryDocument) continue;
      addNode(nodes, "delivery", d.deliveryDocument, `Delivery ${d.deliveryDocument}`, d);
    }

    if (await tableExists(db, "outbound_delivery_items")) {
      const dItems = await db.all(`SELECT * FROM outbound_delivery_items`);
      for (const item of dItems) {
        if (!item.deliveryDocument || !item.referenceSdDocument) continue;
        addEdge(
          edges,
          safeId("order", item.referenceSdDocument),
          safeId("delivery", item.deliveryDocument),
          "order->delivery"
        );
      }
    }
  }

  if (await tableExists(db, "billing_document_headers")) {
    const bills = await db.all(`SELECT * FROM billing_document_headers`);
    for (const b of bills) {
      if (!b.billingDocument) continue;
      addNode(nodes, "billing", b.billingDocument, `Billing ${b.billingDocument}`, b);

      if (b.soldToParty) {
        addNode(nodes, "customer", b.soldToParty, `Customer ${b.soldToParty}`, {
          soldToParty: b.soldToParty,
        });
        addEdge(
          edges,
          safeId("customer", b.soldToParty),
          safeId("billing", b.billingDocument),
          "customer->billing"
        );
      }
    }

    if (await tableExists(db, "billing_document_items")) {
      const billItems = await db.all(`SELECT * FROM billing_document_items`);
      for (const bi of billItems) {
        if (!bi.billingDocument || !bi.referenceSdDocument) continue;
        addEdge(
          edges,
          safeId("delivery", bi.referenceSdDocument),
          safeId("billing", bi.billingDocument),
          "delivery->billing"
        );
      }
    }
  }

  if (await tableExists(db, "journal_entry_items_accounts_receivable")) {
    const journals = await db.all(`SELECT * FROM journal_entry_items_accounts_receivable`);
    for (const j of journals) {
      if (!j.accountingDocument) continue;
      addNode(nodes, "journal", j.accountingDocument, `Journal ${j.accountingDocument}`, j);
      if (j.referenceDocument) {
        addEdge(
          edges,
          safeId("billing", j.referenceDocument),
          safeId("journal", j.accountingDocument),
          "billing->journal"
        );
      }
    }
  }

  await db.close();

  return {
    nodes: Array.from(nodes.values()),
    edges,
  };
}

export async function traverse(nodeId: string, depth: number): Promise<GraphData> {
  const graph = await buildGraph(path.join(process.cwd(), "data", "otc.db"));
  const selected = new Map<string, GraphNode>();
  const edgeSet = new Set<string>();
  const queue: Array<{ id: string; level: number }> = [{ id: nodeId, level: 0 }];

  while (queue.length > 0) {
    const { id, level } = queue.shift()!;
    if (level > depth) continue;

    const node = graph.nodes.find((n) => n.id === id);
    if (!node) continue;

    selected.set(id, node);

    for (const edge of graph.edges) {
      if (edge.source === id || edge.target === id) {
        edgeSet.add(JSON.stringify(edge));
        const neighborId = edge.source === id ? edge.target : edge.source;
        if (!selected.has(neighborId) && level + 1 <= depth) {
          queue.push({ id: neighborId, level: level + 1 });
        }
      }
    }
  }

  return {
    nodes: Array.from(selected.values()),
    edges: Array.from(edgeSet).map((s) => JSON.parse(s) as GraphEdge),
  };
}
