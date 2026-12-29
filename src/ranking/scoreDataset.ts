/** SOM v2. The two visible subtotals add up to the integer used for ranking. */
import type { NormalizedDataset, Recommendation, ScoreBreakdown, ScoreContext } from "../types/index.js";
import { RELEVANCE_WEIGHTS as R, QUALITY_WEIGHTS as Q } from "../config/scoringConfig.js";

const normalize = (s: string) => s.normalize("NFKC").toLowerCase()
  .replace(/(\d+)\s*킬로미터/g, "$1km").replace(/(\d+)\s*미터/g, "$1m")
  .replace(/[^가-힣a-z0-9]/g, "");
const terms = (ks: string[]) => [...new Set(ks.map(normalize).filter(Boolean))];
const districts = new Set(("종로구 중구 용산구 성동구 광진구 동대문구 중랑구 성북구 강북구 도봉구 노원구 은평구 " +
  "서대문구 마포구 양천구 강서구 구로구 금천구 영등포구 동작구 관악구 서초구 강남구 송파구 강동구").split(" "));
const units = /^(?:[0-9]+k?m|(?:자치구|행정동|법정동|시군구|격자|시간대|연도|월|일)별?|구별|동별)$/;
const generic = new Set(("서울 서울시 서울특별시 공공데이터 지역 지도 위치 지도상 위치정보 좌표 알림 분석 비교 통계 정보 조회 " +
  "자료 현황 현행 실시간 현재 바로 즉시 라이브 live 상태 데이터 목록 대상 제공 이용 파일 api openapi").split(" "));
const isCondition = (s: string) => districts.has(s) || units.test(s);
const meaningful = (s: string) => !generic.has(s) && !isCondition(s);

function contains(text: string, kw: string): boolean {
  if (kw === "지도") return text.replace(/지도(?:사|자|원|점검|단속|감독|교사)/g, "").includes(kw);
  if (/^\d+k?m$/.test(kw)) return new RegExp("(^|[^0-9])" + kw + "(?![a-z])").test(text);
  if (kw === "구별") return /자치구별|시군구별/.test(text);
  if (kw === "동별") return /행정동별|법정동별/.test(text);
  return text.includes(kw);
}

export function cycleScore(cycle: string): number {
  const c = normalize(cycle);
  if (/비실시간|주기없|미확인|미정|없음|불명|비정기/.test(c)) return 0;
  if (/실시간|realtime/.test(c)) return Q.updateCycle;
  if (/매일|일별|일간|일일|일1회|daily|시간별|시간마다|분마다/.test(c)) return 6;
  if (/주간|매주|주별|주1회|weekly/.test(c)) return 5;
  if (/월간|매월|월별|월1회|monthly/.test(c)) return 4;
  if (/분기|반기|quarter/.test(c)) return 3;
  if (/연간|매년|연별|연1회|년1회|annual|yearly|수시/.test(c)) return 2;
  return 0;
}

// DATA_LT_NM is a date in Seoul. Missing, impossible and future dates earn no freshness.
function freshness(date: string): number {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return 0;
  const t = Date.parse(date);
  if (!Number.isFinite(t) || new Date(t).toISOString().slice(0,10) !== date) return 0;
  const days = Math.floor((Date.now() + 9 * 3600000 - t) / 86400000);
  if (days < 0) return 0;
  return days <= 30 ? Q.recency : days <= 90 ? 7 : days <= 180 ? 6 :
    days <= 365 ? 5 : days <= 730 ? 3 : 1;
}

function relevance(d: NormalizedDataset, ctx: ScoreContext) {
  const core = terms(ctx.coreKeywords ?? ctx.keywords);
  const all = terms(ctx.keywords);
  const target = core.filter(meaningful);
  const constraints = core.filter(isCondition);
  const title = normalize(d.title);
  const tag = [...d.tags, d.brm.primary ?? ""].map(normalize);
  const desc = normalize(d.description);
  const provider = normalize(d.provider);
  // Generic presentation words and dimensions alone cannot admit an off-topic row.
  const topics = target.length || constraints.length ? target : core;
  const other = all.filter(k => !core.includes(k) && meaningful(k) &&
    !(core.includes("지도") && /지도(?:사|자|원|점검|단속|감독|교사)/.test(k)));
  const evidence = (k: string) => contains(title, k) ? 1 :
    tag.some(t => contains(t, k)) ? 0.55 :
    contains(desc, k) || contains(provider, k) ? 0.35 : 0;
  const hits = topics.filter(k => evidence(k) > 0);
  const expanded = other.filter(k => evidence(k) > 0);
  const coverage = topics.reduce((s,k) => s + evidence(k), 0) / Math.max(1, topics.length);
  const matches = constraints.filter(k => contains(title, k) || (districts.has(k) && provider.includes(k)));
  const rt = ctx.realtimePreferred;
  const matched = matches.length + Number(rt && cycleScore(d.updateCycle) === Q.updateCycle);
  const count = constraints.length + Number(rt);
  const filterOnly = !all.length && !core.length;
  const dimensionOnly = !topics.length && constraints.length > 0;
  // Some catalog expansions are co-occurrences. Do not let them replace a
  // direct topic when a generic term matched an unrelated title.
  const ambiguousMap = core.includes("지도") && /지도(?:사|자|원|점검|단속|감독|교사)/.test(title) && !hits.length;
  const valid = !ambiguousMap && (filterOnly || hits.length > 0 || expanded.length > 0 ||
    (dimensionOnly && matches.length > 0));
  // When there is no condition the same 10 points follow subject coverage.
  // Expansion gets one bounded vote, never extra points per generated word.
  const fraction = filterOnly ? 0.5 : dimensionOnly ? matches.length / constraints.length :
    coverage > 0 ? coverage : Math.max(0, ...expanded.map(evidence)) * 0.36;
  const topic = Math.round(R.topic * fraction);
  const conditions = Math.round(R.conditions * (count ? matched / count : fraction));
  const phrase = topics.join("");
  const exact = title.replace(/^서울(?:특별시|시)?/, "") === phrase || title === phrase;
  const titleHits = topics.filter(k => contains(title,k));
  const precision = !titleHits.length ? 0 : exact ? R.titlePrecision :
    titleHits.length < topics.length ? 3 : title.includes(phrase) ? 8 : 6;
  const evidenceText = hits.length ? "원문 일치 " + hits.join("·") :
    dimensionOnly ? "공간·집계 단위 검색" : filterOnly ? "필터 검색" : "확장어 일치 " + expanded.slice(0,3).join("·");
  const requested = [...constraints, ...(rt ? ["실시간"] : [])];
  const confirmed = [...matches, ...(rt && cycleScore(d.updateCycle) === Q.updateCycle ? ["실시간"] : [])];
  const missing = requested.filter(k => !confirmed.includes(k));
  const conditionText = count ? "조건 일치 " + (confirmed.join("·") || "없음") +
    (missing.length ? ", 미확인 " + missing.join("·") : "") : "주제 충족도";
  const reasons = [evidenceText + " (+" + topic + ")", "제목 일치도 (+" + precision + ")",
    conditionText + " (+" + conditions + ")"];
  if (ctx.orgFilterApplied) reasons.push("제공기관 필터 적용");
  return {valid, score:topic + precision + conditions, reasons};
}

function quality(d: NormalizedDataset) {
  const raw = d._raw;
  const format = d.type === "API" ? Q.formatAvailability : d.type === "FILE" ? 7 :
    /(?:^|,)\s*sheet\s*(?:,|$)/i.test(raw.srvType) ? 5 : 0;
  const cycle = cycleScore(d.updateCycle);
  const recent = freshness(d.lastUpdated);
  const metadata = Math.min(Q.metadata,
    (d.provider.trim() && d.provider !== "미상" ? 1 : 0) +
    (raw.mngStationName?.trim() ? 2 : 0) +
    (/^https?:\/\/data\.seoul\.go\.kr\/dataList\//i.test(raw.shortUrl ?? "") ? 2 : 0));
  return { score:format + cycle + recent + metadata,
    reasons:["제공 형식 (+" + format + ")", "갱신주기 (+" + cycle + ")",
      "최신성 (+" + recent + ")", "기관·부서·원문 (+" + metadata + ")"] };
}

function breakdown(r: ReturnType<typeof relevance>, q: ReturnType<typeof quality>, legacyScore: number): ScoreBreakdown {
  return {legacyScore, relevanceScore:r.score, qualityScore:q.score,
    relevanceReasons:r.reasons, qualityReasons:q.reasons};
}

/** Compatibility for external callers that supply a previous score for comparison. */
export function computeScoreBreakdown(d: NormalizedDataset, legacyScore: number, ctx: ScoreContext): ScoreBreakdown {
  return breakdown(relevance(d,ctx), quality(d), legacyScore);
}

export function scoreAndRank(datasets: NormalizedDataset[], ctx: ScoreContext): Recommendation[] {
  const result: Recommendation[] = [];
  for (const d of datasets) {
    if (ctx.apiOnly && d.type !== "API") continue;
    const r = relevance(d,ctx);
    if (!r.valid) continue;
    const q = quality(d);
    const score = r.score + q.score;
    result.push({
      title:d.title, provider:d.provider, type:d.type, updateCycle:d.updateCycle,
      reason:[...r.reasons,...q.reasons].join(" · "), score, detailUrl:d.detailUrl,
      brm:d.brm, organization:d.organization, scoreBreakdown:breakdown(r,q,score),
      lastUpdated:d.lastUpdated || undefined, department:d._raw.mngStationName?.trim() || undefined,
    });
  }
  return result.sort((a,b) => b.score - a.score ||
    b.scoreBreakdown!.relevanceScore - a.scoreBreakdown!.relevanceScore ||
    (b.lastUpdated ?? "").localeCompare(a.lastUpdated ?? "") ||
    a.detailUrl.localeCompare(b.detailUrl) || a.title.localeCompare(b.title,"ko"));
}
