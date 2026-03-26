// lib/llm.ts
import { getDB } from "./db";
import { traverse, type GraphNode, type GraphEdge } from "./graph";

// ---------- Types ----------
export type LlmIntent =
  | "top_products_by_invoice_count"
  | "trace_invoice_flow"
  | "unknown";

export interface LlmPlan {
  intent: LlmIntent;
  invoiceId?: string;
}

export interface QueryGraphLlmInput {
  question: string;
}

export interface QueryGraphLlmOutput {
  question: string;
  answer: string;
  intent: LlmIntent;
  rows?: Record<string, unknown>[];
  graphFragment?: { nodes: GraphNode[]; edges: GraphEdge[] };
  rejected?: boolean;
}

// ---------- Guardrails ----------

const DOMAIN_KEYWORDS = [
  "order", "sales order", "delivery", "invoice", "billing document",
  "payment", "customer", "product", "material", "journal entry",
  "accounts receivable", "order-to-cash", "o2c",
];

const UNRELATED_KEYWORDS = [
  "poem","story","song","joke","essay","movie","game","politics","celebrity","weather","sports","news",
];

function passesGuardrail(question: string) {
  const q = question.toLowerCase();
  if (UNRELATED_KEYWORDS.some((w) => q.includes(w))) return { ok: false, reason: "Only dataset-related questions allowed." };
  if (q.trim().length < 5) return { ok: false, reason: "Query too short." };
  if (!DOMAIN_KEYWORDS.some((w) => q.includes(w))) return { ok: false, reason: "Only dataset-related questions allowed." };
  return { ok: true };
}

// ---------- Intent classification via OpenRouter ----------

async function classifyIntent(question: string): Promise<LlmPlan> {
  const prompt = `
You are an OTC graph assistant. Determine intent from question.
Intents:
1. top_products_by_invoice_count
2. trace_invoice_flow
3. unknown
Return JSON like: { "intent": "trace_invoice_flow", "invoiceId": "optional" }
Question: "${question}"
`.trim();

  const res = await fetch("https://openrouter.ai/api/v1/chat/completions", {
    method: "POST",
    headers: {
      "Authorization": `Bearer ${process.env.OPENROUTER_API_KEY}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model: "or-mini",
      messages: [{ role: "user", content: prompt }],
      temperature: 0,
    }),
  });

  const data = await res.json();
  const content = data.choices?.[0]?.message?.content ?? "{}";

  try {
    const parsed = JSON.parse(content);
    if (
      parsed.intent === "top_products_by_invoice_count" ||
      parsed.intent === "trace_invoice_flow"
    ) {
      return { intent: parsed.intent, invoiceId: parsed.invoiceId };
    }
  } catch {
    // ignore parse error
  }

  return { intent: "unknown" };
}

// ---------- Main exported function ----------

export async function queryGraphLLM(question: string): Promise<QueryGraphLlmOutput> {
  const guard = passesGuardrail(question);
  if (!guard.ok) return { question, intent: "unknown", rejected: true, answer: guard.reason ?? "Question rejected by guardrail." };

  let plan: LlmPlan;
  try { plan = await classifyIntent(question); } 
  catch { return { question, intent: "unknown", answer: "LLM error" }; }

  switch(plan.intent) {
    case "top_products_by_invoice_count": return await answerTopProductsByInvoiceCount(question);
    case "trace_invoice_flow": return await answerTraceInvoiceFlow(question, plan);
    default: return { question, intent: "unknown", answer: "Intent unknown." };
  }
}

// ---------- Intent handlers ----------

async function answerTopProductsByInvoiceCount(question: string): Promise<QueryGraphLlmOutput> {
  const db = await getDB();
  const rows = await db.all(`
    SELECT p.id AS product_id, p.name AS product_name, COUNT(DISTINCT i.id) AS invoice_count
    FROM products p
    JOIN order_items oi ON oi.product_id = p.id
    JOIN orders o ON o.id = oi.order_id
    JOIN invoices i ON i.order_id = o.id
    GROUP BY p.id, p.name
    ORDER BY invoice_count DESC
    LIMIT 10;
  `);

  if (!rows.length) return { question, intent: "top_products_by_invoice_count", rows: [], answer: "No products linked to invoices found." };

  const answer = rows.map((r,i)=>`${i+1}. ${r.product_name??r.product_id} – ${r.invoice_count} invoice(s)`).join("\n");
  return { question, intent: "top_products_by_invoice_count", rows, answer };
}

async function answerTraceInvoiceFlow(question: string, plan: LlmPlan): Promise<QueryGraphLlmOutput> {
  let invoiceId = plan.invoiceId ?? question.match(/invoice\s*([0-9A-Za-z]+)/i)?.[1];
  if (!invoiceId) return { question, intent: "trace_invoice_flow", answer: "Invoice ID not detected." };

  const nodeId = `invoice:${invoiceId}`;
  const fragment = await traverse(nodeId, 2);

  if (!fragment.nodes.length) return { question, intent: "trace_invoice_flow", graphFragment: fragment, answer: `Invoice ${invoiceId} not found.` };

  const center = fragment.nodes.find(n=>n.id===nodeId)!;
  const lines: string[] = [`Traced invoice ${invoiceId} node "${center.label}"`];

  const buckets: Record<string, GraphNode[]> = {};
  for (const edge of fragment.edges) {
    const s = typeof edge.source==="string"?edge.source:(edge.source as any).id;
    const t = typeof edge.target==="string"?edge.target:(edge.target as any).id;
    const neighborId = s===nodeId?t:t===nodeId?s:null;
    if(!neighborId) continue;
    const neighbor = fragment.nodes.find(n=>n.id===neighborId);
    if(!neighbor) continue;
    const neighborType = neighbor.entityType ?? "unknown";
    if(!buckets[neighborType]) buckets[neighborType]=[];
    if(!buckets[neighborType].some(n=>n.id===neighbor.id)) buckets[neighborType].push(neighbor);
  }

  for (const type of ["order","delivery","payment","journal_entry","customer"]) {
    if(buckets[type]?.length) lines.push(`• Related ${type}(s): ${buckets[type].map(n=>n.label).join(", ")}`);
  }

  if(lines.length===1) lines.push("No directly connected nodes found within two hops.");

  return { question, intent: "trace_invoice_flow", graphFragment: fragment, answer: lines.join("\n") };
}