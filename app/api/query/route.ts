// app/api/query/route.ts
import { NextResponse } from "next/server";
import sqlite3 from "sqlite3";
import { open } from "sqlite";
import path from "path";

const UNRELATED = [
  "poem",
  "story",
  "song",
  "joke",
  "essay",
  "movie",
  "game",
  "politics",
  "celebrity",
  "weather",
  "sports",
  "news",
];

function isDomainQuery(question: string) {
  const q = question.toLowerCase();
  if (UNRELATED.some((w) => q.includes(w))) return false;
  return /order|invoice|billing|delivery|product|customer|payment|journal/.test(q);
}

function findBillingId(question: string): string | null {
  const match = question.match(/\b(\d{5,12})\b/);
  return match ? String(match[1]) : null;
}

export async function POST(req: Request) {
  const { question } = await req.json();

  if (!question || String(question).trim() === "") {
    return NextResponse.json({ answer: "Please enter a question." });
  }

  const lower = String(question).toLowerCase();

  if (!isDomainQuery(lower)) {
    return NextResponse.json({
      answer:
        "This system is designed to answer questions related to the provided dataset only.",
    });
  }

  const db = await open({
    filename: path.join(process.cwd(), "data", "otc.db"),
    driver: sqlite3.Database,
  });

  try {
    if (/highest.*billing.*products|products.*highest.*billing/.test(lower)) {
      const rows = await db.all(
        "SELECT p.material AS productId, " +
          "COALESCE(pd.description, p.material, 'unknown') AS productName, " +
          "COUNT(DISTINCT b.billingDocument) AS billingCount " +
          "FROM products p " +
          "LEFT JOIN billing_document_items bi ON bi.material = p.material " +
          "LEFT JOIN billing_document_headers b ON b.billingDocument = bi.billingDocument " +
          "LEFT JOIN product_descriptions pd ON pd.material = p.material " +
          "GROUP BY p.material " +
          "ORDER BY billingCount DESC " +
          "LIMIT 10"
      );

      if (!rows.length) {
        return NextResponse.json({
          answer: "No matching products/billing documents found in this dataset.",
        });
      }

      const answer = rows
        .map((r: any, idx: number) =>
          (idx + 1) + ". " + r.productName + " (" + r.productId + ") - " + r.billingCount + " billing doc(s)"
        )
        .join("\n");

      return NextResponse.json({ answer });
    }

    if (/trace.*billing document|trace.*invoice|trace.*billing/.test(lower)) {
      const billingId = findBillingId(question);
      if (!billingId) {
        return NextResponse.json({
          answer:
            "Please provide a billing document ID (e.g., 90504248) in your query to trace the flow.",
        });
      }

      const billingDoc = await db.get(
        `SELECT * FROM billing_document_headers WHERE billingDocument = ?`,
        [billingId]
      );
      if (!billingDoc) {
        return NextResponse.json({ answer: "Billing document " + billingId + " not found." });
      }

      const billingItems = await db.all(
        `SELECT * FROM billing_document_items WHERE billingDocument = ?`,
        [billingId]
      );

      const deliveryRefs = Array.from(
        new Set(billingItems.map((bi: any) => bi.referenceSdDocument).filter(Boolean))
      );

      let deliveries: any[] = [];
      if (deliveryRefs.length > 0) {
        deliveries = await db.all(
          `SELECT * FROM outbound_delivery_headers WHERE deliveryDocument IN (${deliveryRefs
            .map(() => "?")
            .join(",")})`,
          deliveryRefs
        );
      }

      const orderRefs = new Set<string>();
      if (deliveryRefs.length > 0) {
        const deliveryItems = await db.all(
          `SELECT * FROM outbound_delivery_items WHERE deliveryDocument IN (${deliveryRefs
            .map(() => "?")
            .join(",")})`,
          deliveryRefs
        );
        deliveryItems.forEach((d: any) => {
          if (d.referenceSdDocument) orderRefs.add(d.referenceSdDocument);
        });
      }

      const orders = orderRefs.size
        ? await db.all(
            `SELECT * FROM sales_order_headers WHERE salesOrder IN (${Array.from(orderRefs)
              .map(() => "?")
              .join(",")})`,
            Array.from(orderRefs)
          )
        : [];

      const journalEntries = await db.all(
        `SELECT * FROM journal_entry_items_accounts_receivable WHERE referenceDocument = ?`,
        [billingId]
      );

      const pieces = [
        "Billing document " + billingId + " found.",
        "Deliveries associated with this billing: " + (deliveryRefs.join(", ") || "none") + ".",
        "Orders related via delivery: " + (Array.from(orderRefs).join(", ") || "none") + ".",
        "Journal entries for this billing: " + (journalEntries.map((j: any) => j.accountingDocument).join(", ") || "none") + ".",
      ];

      return NextResponse.json({ answer: pieces.join(" "), details: { billingDoc, deliveries, orders, journalEntries } });
    }

    if (/broken|incomplete/.test(lower)) {
      const deliveredNotBilled = await db.all(
        `SELECT so.salesOrder AS salesOrder,
          COUNT(DISTINCT odi.deliveryDocument) AS deliveryCount,
          COUNT(DISTINCT bdi.billingDocument) AS billingCount
          FROM sales_order_headers so
          LEFT JOIN outbound_delivery_items odi ON odi.referenceSdDocument = so.salesOrder
          LEFT JOIN billing_document_items bdi ON bdi.referenceSdDocument = odi.deliveryDocument
          GROUP BY so.salesOrder
          HAVING deliveryCount > 0 AND billingCount = 0`
      );

      const billedWithoutDelivery = await db.all(
        `SELECT b.billingDocument AS billingDocument,
          COUNT(DISTINCT bdi.referenceSdDocument) AS deliveryRefCount
          FROM billing_document_headers b
          LEFT JOIN billing_document_items bdi ON bdi.billingDocument = b.billingDocument
          LEFT JOIN outbound_delivery_headers odh ON odh.deliveryDocument = bdi.referenceSdDocument
          WHERE odh.deliveryDocument IS NULL
          GROUP BY b.billingDocument`
      );

      const billedWithoutJournal = await db.all(
        `SELECT b.billingDocument AS billingDocument
          FROM billing_document_headers b
          LEFT JOIN journal_entry_items_accounts_receivable j ON j.referenceDocument = b.billingDocument
          WHERE j.referenceDocument IS NULL`
      );

      const pieces = [];
      pieces.push(
        `Delivered but not billed sales orders: ${deliveredNotBilled.length}`
      );
      pieces.push(
        `Billing documents without delivery refs: ${billedWithoutDelivery.length}`
      );
      pieces.push(`Billing documents without journal entries: ${billedWithoutJournal.length}`);

      return NextResponse.json({
        answer: pieces.join(" "),
        details: {
          deliveredNotBilled,
          billedWithoutDelivery,
          billedWithoutJournal,
        },
      });
    }

    // Fallback domain table query
    if (lower.includes("order")) {
      const rows = await db.all("SELECT * FROM sales_order_headers LIMIT 20");
      const count = rows?.length || 0;
      return NextResponse.json({
        answer: "Found " + count + " sales orders in the system.",
      });
    }
    if (lower.includes("invoice") || lower.includes("billing")) {
      const rows = await db.all("SELECT * FROM billing_document_headers LIMIT 20");
      const count = rows?.length || 0;
      return NextResponse.json({
        answer: "Found " + count + " billing documents in the system.",
      });
    }
    if (lower.includes("product")) {
      const rows = await db.all("SELECT * FROM products LIMIT 20");
      const count = rows?.length || 0;
      return NextResponse.json({
        answer: "Found " + count + " products in the catalog.",
      });
    }
    if (lower.includes("customer")) {
      const rows = await db.all("SELECT * FROM business_partners LIMIT 20");
      const count = rows?.length || 0;
      return NextResponse.json({
        answer: "Found " + count + " customers in the system.",
      });
    }

    return NextResponse.json({ answer: "Could not map the question to a supported dataset operation." });
  } catch (err: any) {
    return NextResponse.json({ answer: "Query failed: " + err.message });
  } finally {
    await db.close();
  }
}
