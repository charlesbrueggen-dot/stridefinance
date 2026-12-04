// Past daily closing prices, for the Investments "portfolio value over time"
// graph: /api/stock-price?symbol=AAPL&history=5y → { points: [[unixSeconds, close], …] }.
// Lives in this file (not a new one) to stay under Vercel's function limit.
const HISTORY_RANGES = new Set(["1mo", "3mo", "6mo", "1y", "2y", "5y", "10y"]);

async function sendHistory(res, sym, range) {
  const r = await fetch(
    `https://query1.finance.yahoo.com/v8/finance/chart/${sym}?interval=1d&range=${range}`,
    { headers: { "User-Agent": "Mozilla/5.0" } }
  );
  if (!r.ok) return res.status(404).json({ error: "No history" });
  const json = await r.json();
  const result = json?.chart?.result?.[0];
  const ts = result?.timestamp || [];
  const closes = result?.indicators?.quote?.[0]?.close || [];
  const points = [];
  for (let i = 0; i < ts.length; i++) {
    if (typeof closes[i] === "number" && closes[i] > 0) points.push([ts[i], Math.round(closes[i] * 10000) / 10000]);
  }
  if (!points.length) return res.status(404).json({ error: "No history" });
  // Past prices don't change, so let browsers/CDN keep this for a few hours.
  res.setHeader("Cache-Control", "public, max-age=3600, s-maxage=21600");
  return res.status(200).json({ points });
}

export default async function handler(req, res) {
  const { symbol, history } = req.query;
  if (!symbol) return res.status(400).json({ error: "Symbol required" });

  const sym = encodeURIComponent(symbol.trim().toUpperCase());

  try {
    if (history) {
      if (!HISTORY_RANGES.has(history)) return res.status(400).json({ error: "Bad range" });
      return await sendHistory(res, sym, history);
    }

    // ── Primary: Yahoo Finance quoteSummary ──
    const summaryRes = await fetch(
      `https://query1.finance.yahoo.com/v10/finance/quoteSummary/${sym}?modules=price%2CassetProfile`,
      {
        headers: {
          "User-Agent": "Mozilla/5.0",
          Accept: "application/json",
        },
      }
    );

    if (summaryRes.ok) {
      const json = await summaryRes.json();
      const result = json?.quoteSummary?.result?.[0];
      const price = result?.price;
      const profile = result?.assetProfile;

      if (price) {
        return res.status(200).json({
          price: price.regularMarketPrice?.raw ?? null,
          name: price.longName || price.shortName || "",
          sector: profile?.sector || "",
          industry: profile?.industry || "",
          exchange: price.exchangeName || "",
          currency: price.currency || "USD",
          change: price.regularMarketChange?.raw ?? null,
          changePct: price.regularMarketChangePercent?.raw ?? null,
        });
      }
    }

    // ── Fallback: Yahoo Finance chart v8 ──
    const chartRes = await fetch(
      `https://query1.finance.yahoo.com/v8/finance/chart/${sym}?interval=1d&range=1d`,
      { headers: { "User-Agent": "Mozilla/5.0" } }
    );

    if (chartRes.ok) {
      const cjson = await chartRes.json();
      const meta = cjson?.chart?.result?.[0]?.meta;
      if (meta) {
        return res.status(200).json({
          price: meta.regularMarketPrice ?? null,
          name: meta.longName || meta.shortName || "",
          sector: "",
          industry: "",
          exchange: meta.exchangeName ?? "",
          currency: meta.currency ?? "USD",
          change: null,
          changePct: null,
        });
      }
    }

    return res.status(404).json({ error: "Symbol not found or market closed" });
  } catch (err) {
    console.error("API ERROR:", err);
    return res.status(500).json({ error: "Failed to fetch price", details: err.message });
  }
}
