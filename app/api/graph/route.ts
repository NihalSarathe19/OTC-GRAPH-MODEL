// app/api/graph/route.ts
import { NextResponse } from "next/server";
import { buildGraph } from "@/lib/graph";
import path from "path";

export async function GET() {
  try {
    const dbPath = path.join(process.cwd(), "data", "otc.db");
    const graph = await buildGraph(dbPath);

    return NextResponse.json(graph);
  } catch (err: any) {
    console.error("Graph build error:", err);
    return NextResponse.json({ error: err.message }, { status: 400 });
  }
}