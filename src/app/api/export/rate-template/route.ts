import { toCsv } from "@/lib/csv";
import { TEMPLATE_EXAMPLE, TEMPLATE_HEADERS } from "@/lib/rate-sheet";
import { getAuth } from "@/server/auth";

/** The rate-sheet layout that imports exactly, with no AI. */
export async function GET() {
  if (!(await getAuth())) return new Response("Sign in first", { status: 401 });
  return new Response(toCsv([[...TEMPLATE_HEADERS], [...TEMPLATE_EXAMPLE]]), {
    headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": 'attachment; filename="harborline-rate-template.csv"' },
  });
}
