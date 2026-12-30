/** SOM v3. Each subtotal is an integer. Candidate diversity only subtracts. */
import type { NormalizedDataset, Recommendation, ScoreBreakdown, ScoreContext } from "../types/index.js";
import { DUPLICATION_MAX, QUALITY_WEIGHTS as Q } from "../config/scoringConfig.js";
import { norm as normalize, parseIntent, relevance } from "./intent.js";
export function cycleScore(cycle: string): number {
  const c = normalize(cycle);
  if (/비실시간|주기없|미확인|미정|없음|불명|비정기/.test(c)) return 0;
  if (/실시간|realtime/.test(c)) return Q.updateCycle;
  if (/매일|일별|일간|일일|일1회|daily|시간별|시간마다|분마다/.test(c)) return 6;
  if (/주간|매주|주별|주1회|weekly/.test(c)) return 5;
  if (/월간|매월|월별|월1회|monthly/.test(c)) return 4;
  if (/분기|반기|quarter/.test(c)) return 3;
  if (/연간|년간|매년|연별|연1회|년1회|annual|yearly|수시/.test(c)) return 2;
  return 0;
}

// DATA_LT_NM is a date in Seoul. Missing, impossible and future dates earn no freshness.
function freshness(date: string): number {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return 0;
  const t = Date.parse(date);
  if (!Number.isFinite(t) || new Date(t).toISOString().slice(0, 10) !== date) return 0;
  const days = Math.floor((Date.now() + 9 * 3600000 - t) / 86400000);
  if (days < 0) return 0;
  return days <= 30 ? Q.recency : days <= 90 ? 7 : days <= 180 ? 6 : days <= 365 ? 5 : days <= 730 ? 3 : 1;
}

function quality(d: NormalizedDataset) {
  const raw = d._raw;
  const format =
    d.type === "API"
      ? Q.formatAvailability
      : d.type === "FILE"
        ? 7
        : /(?:^|,)\s*sheet\s*(?:,|$)/i.test(raw.srvType)
          ? 5
          : 0;
  const cycle = cycleScore(d.updateCycle);
  const recent = freshness(d.lastUpdated);
  const metadata = Math.min(
    Q.metadata,
    (d.provider.trim() && d.provider !== "미상" ? 1 : 0) +
      (raw.mngStationName?.trim() ? 2 : 0) +
      (/^https?:\/\/data\.seoul\.go\.kr\/dataList\//i.test(raw.shortUrl ?? "") ? 2 : 0),
  );
  return {
    score: format + cycle + recent + metadata,
    reasons: [
      "제공 형식 (+" + format + ")",
      "갱신주기 (+" + cycle + ")",
      "최신성 (+" + recent + ")",
      "기관·부서·원문 (+" + metadata + ")",
    ],
  };
}

type Match = NonNullable<ReturnType<typeof relevance>>;
function breakdown(r: Match | null, q: ReturnType<typeof quality>, legacyScore: number): ScoreBreakdown {
  return {
    legacyScore,
    relevanceScore: r?.score ?? 0,
    qualityScore: q.score,
    indicators: r?.indicators,
    relevanceReasons: r?.reasons ?? ["요청 조건 미충족"],
    qualityReasons: q.reasons,
  };
}
export function computeScoreBreakdown(
  d: NormalizedDataset,
  legacyScore: number,
  ctx: ScoreContext,
): ScoreBreakdown {
  return breakdown(
    relevance(d, ctx, parseIntent(ctx), cycleScore(d.updateCycle) === Q.updateCycle),
    quality(d),
    legacyScore,
  );
}
const compare = (a: Recommendation, b: Recommendation) =>
  b.score - a.score ||
  b.scoreBreakdown!.relevanceScore - a.scoreBreakdown!.relevanceScore ||
  (b.lastUpdated ?? "").localeCompare(a.lastUpdated ?? "") ||
  a.detailUrl.localeCompare(b.detailUrl) ||
  a.title.localeCompare(b.title, "ko") ||
  a.provider.localeCompare(b.provider);
function signature(r: Recommendation) {
  const name = normalize(r.title)
    .replace(/^서울(?:특별시|시)?/, "")
    .replace(/(?:정보|자료|데이터|현황)$/, "");
  const grams = new Set(Array.from({ length: Math.max(0, name.length - 1) }, (_, i) => name.slice(i, i + 2)));
  const axes = name.match(
    /장기외국인|단기외국인|외국인|내국인|행정동|자치구|법정동|시간대별|일별|월별|연도별|추정매출|상주인구|직장인구|점포|대도시권|관내이동|[0-9]+[a-z가-힣]?/g,
  );
  return { name, grams, axes: axes?.join(",") ?? "", provider: r.provider };
}
type Signature = ReturnType<typeof signature>;
function overlap(a: Signature, b: Signature) {
  if (a.provider !== b.provider || a.axes !== b.axes) return 0;
  if (a.name && a.name === b.name) return DUPLICATION_MAX;
  if (Math.min(a.grams.size, b.grams.size) < 6) return 0;
  let both = 0;
  for (const word of a.grams) if (b.grams.has(word)) both++;
  const dice = (2 * both) / (a.grams.size + b.grams.size);
  return dice >= 0.92 ? 5 : dice >= 0.84 ? 3 : 0;
}
// Greedy reranking. The maximum previous overlap changes monotonically,
// so adjusted scores never increase and no second sort is necessary.
function diversify(rows: Recommendation[], n: number) {
  const pool = rows.map((item) => ({ item, key: signature(item), loss: 0 }));
  const out: Recommendation[] = [];
  while (pool.length && out.length < n) {
    let best = 0;
    for (let k = 1; k < pool.length; k++) {
      const a = pool[k],
        b = pool[best];
      const diff = a.item.score - a.loss - (b.item.score - b.loss);
      if (diff > 0 || (diff === 0 && a.loss < b.loss)) best = k;
    }
    const { item, loss, key } = pool.splice(best, 1)[0];
    const b = item.scoreBreakdown!;
    const cut = Math.min(loss, b.relevanceScore);
    if (cut) {
      b.indicators!.duplication = cut;
      b.relevanceScore -= cut;
      item.score -= cut;
      b.legacyScore = item.score;
      b.relevanceReasons.push("동일 기관의 유사 제목 중복 조정 (-" + cut + ")");
      item.reason = [...b.relevanceReasons, ...b.qualityReasons].join(" · ");
    }
    out.push(item);
    for (const next of pool)
      next.loss = Math.max(
        next.loss,
        Math.min(next.item.scoreBreakdown!.relevanceScore, overlap(key, next.key)),
      );
  }
  return out;
}
export function scoreAndRank(datasets: NormalizedDataset[], ctx: ScoreContext): Recommendation[] {
  const result: Recommendation[] = [];
  const intent = parseIntent(ctx);
  for (const d of datasets) {
    const r = relevance(d, ctx, intent, cycleScore(d.updateCycle) === Q.updateCycle);
    if (!r) continue;
    const q = quality(d);
    const score = r.score + q.score;
    result.push({
      serviceId: d._raw.infId || undefined,
      title: d.title,
      provider: d.provider,
      type: d.type,
      updateCycle: d.updateCycle,
      reason: [...r.reasons, ...q.reasons].join(" · "),
      score,
      detailUrl: d.detailUrl,
      brm: d.brm,
      organization: d.organization,
      scoreBreakdown: breakdown(r, q, score),
      lastUpdated: d.lastUpdated || undefined,
      department: d._raw.mngStationName?.trim() || undefined,
    });
  }
  return diversify(result.sort(compare), ctx.limit ?? result.length);
}
