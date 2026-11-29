import Image from "next/image";

export const dynamic = "force-dynamic";

type SharedOrder = {
  type: "order";
  reference: string;
  status: string;
  totalMinor: number;
  currency: string;
  items: Array<{ name: string; quantity: number }>;
};

type SharedTicket = {
  type: "ticket";
  reference: string;
  subject: string;
  status: string;
  priority: string;
  resolution?: string | null;
};

function label(value: string) {
  return value.replaceAll("_", " ").replace(/\b\w/g, (character) => character.toUpperCase());
}

export default async function SharedStatusPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const apiBaseUrl = String(process.env.API_BASE_URL || "").replace(/\/$/, "");
  const response = apiBaseUrl
    ? await fetch(`${apiBaseUrl}/share/${encodeURIComponent(token)}`, { cache: "no-store" })
    : null;
  const data = response?.ok ? await response.json() as SharedOrder | SharedTicket : null;

  return (
    <main className="min-h-screen bg-[#07090d] px-4 py-10 text-white">
      <section className="mx-auto max-w-lg overflow-hidden rounded-3xl border border-white/10 bg-[#11141a] shadow-2xl">
        <header className="flex items-center gap-3 border-b border-white/10 px-6 py-5">
          <Image src="/sonrat-logo.png" alt="Sonrat" width={40} height={40} className="rounded-xl" />
          <div>
            <p className="text-sm font-semibold">Secure customer update</p>
            <p className="text-xs text-white/50">Live information from the business</p>
          </div>
        </header>
        {!data ? (
          <div className="px-6 py-14 text-center">
            <h1 className="text-xl font-semibold">This link is unavailable</h1>
            <p className="mt-2 text-sm text-white/55">It may have expired. Ask the business for a new WhatsApp update.</p>
          </div>
        ) : (
          <div className="space-y-6 px-6 py-7">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.18em] text-emerald-400">{data.type === "order" ? "Order tracking" : "Support ticket"}</p>
              <h1 className="mt-2 text-2xl font-bold">{data.reference}</h1>
              <span className="mt-3 inline-flex rounded-full border border-emerald-400/25 bg-emerald-400/10 px-3 py-1 text-sm font-semibold text-emerald-300">{label(data.status)}</span>
            </div>
            {data.type === "order" ? (
              <>
                <div className="space-y-3 rounded-2xl bg-white/[0.04] p-4">
                  {data.items.map((item, index) => <div key={`${item.name}-${index}`} className="flex justify-between gap-4 text-sm"><span className="text-white/75">{item.name}</span><span className="font-semibold">× {item.quantity}</span></div>)}
                </div>
                <div className="flex items-center justify-between border-t border-white/10 pt-5"><span className="text-sm text-white/55">Order total</span><span className="text-xl font-bold">{new Intl.NumberFormat("en-IN", { style: "currency", currency: data.currency }).format(data.totalMinor / 100)}</span></div>
              </>
            ) : (
              <div className="space-y-4 rounded-2xl bg-white/[0.04] p-4 text-sm">
                <div><p className="text-white/45">Subject</p><p className="mt-1 font-medium">{data.subject}</p></div>
                <div><p className="text-white/45">Priority</p><p className="mt-1 font-medium">{label(data.priority)}</p></div>
                {data.resolution ? <div><p className="text-white/45">Resolution</p><p className="mt-1 font-medium">{data.resolution}</p></div> : null}
              </div>
            )}
            <p className="text-center text-xs text-white/35">This secure link contains no login credentials or payment information.</p>
          </div>
        )}
      </section>
    </main>
  );
}
