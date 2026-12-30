import type { NormalizedDataset, ScoreContext, ScoreBreakdown } from "../types/index.js";
import { RELEVANCE_WEIGHTS as R } from "../config/scoringConfig.js";
import { features } from "./catalogFeatures.js";

export const norm = (s: string) =>
  s
    .normalize("NFKC")
    .toLowerCase()
    .replace(/(\d+)\s*킬로미터/g, "$1km")
    .replace(/(\d+)\s*미터/g, "$1m")
    .replace(/[^가-힣a-z0-9]/g, "");
const unique = <T>(a: T[]) => [...new Set(a)];
const districts = (
  "종로구 중구 용산구 성동구 광진구 동대문구 중랑구 성북구 강북구 도봉구 노원구 은평구 " +
  "서대문구 마포구 양천구 강서구 구로구 금천구 영등포구 동작구 관악구 서초구 강남구 송파구 강동구"
).split(" ");
const dimensions =
  /^(?:[0-9]+k?m|(?:자치구|행정동|법정동|시군구|격자|집계구|시간대|연도|월|일|권역)별?|구별|동별)$/;
const filler =
  /^(서울시?|서울특별시|자료|현재|라이브|즉시|지역|지도상|위치정보|위치|실시간|통계|분석.*|추천.*|제공.*|알림|관련|정보|요청|공공데이터|비교.*|조회.*|지금|현행|현황|대상|개수|현황표|이용|데이터|시간대|좌표|상태|바로|목록|api만?|openapi|기준|전체|적합한|최근.*|내역|발생|알고|어디.*|보고|시각화.*|받고|필요.*|궁금.*|보려.*|보여.*|찾.*|표시.*|추이.*|활용.*|결과|가능.*|관련된|설치|지도에|운영시간|입지.*|분포.*|숫자|건수|단위|종류|이력|이용량|기간별|여부|위치와|기반|정책|전후|유형|지도로|실적|대해|중심|열린데이터광장)$/;
// Alias groups are general concepts, not references to service IDs. Match the longest
// expression in a group and issue real catalog title tokens for candidate retrieval.
type Concept = [string, RegExp, string[], string];
const subjects: Concept[] = [
  ["분리수거", /분리수거|수거함|폐건전지|폐형광등/, ["수거함", "분리수거", "폐건전지", "폐형광등"], "환경"],
  ["자동심장충격기", /aed|자동심장충격기|제세동기/, ["자동심장충격기", "자동제세동기", "AED"], "보건"],
  ["건강검진", /건강검진|일반검진/, ["건강검진", "일반검진"], "보건"],
  ["침수", /침수|물에잠|수해흔적/, ["침수", "수해", "흔적도"], "안전"],
  ["임대차", /전세|월세|전월세|임대차/, ["전월세", "월세", "전세", "임대차"], "주택/건설"],
  ["쓰레기", /음식물쓰레기|음식물류폐기물/, ["음식물쓰레기", "음식물류폐기물"], "환경"],
  ["등록외국인", /등록외국인|외국인등록인구/, ["등록외국인", "외국인등록인구"], "인구/가구"],
  ["응급실", /응급실|응급의료센터/, ["응급실", "응급의료"], "보건"],
  ["키즈카페", /키즈카페/, ["키즈카페"], "복지"],
  ["생활인구", /생활인구/, ["생활인구"], "인구/가구"],
  ["생활이동", /생활이동/, ["생활이동"], "교통"],
  ["공공자전거", /따릉이|공공자전거|서울자전거/, ["공공자전거", "따릉이"], "교통"],
  ["지하철", /지하철|전철역|도시철도/, ["지하철", "도시철도", "전철역"], "교통"],
  ["주차장", /주차장|주차가능|주차공간|주차자리|빈주차/, ["주차장", "주차대수"], "교통"],
  ["상권", /상권|추정매출/, ["상권분석서비스", "상권", "추정매출"], "산업/경제"],
  ["그늘막", /그늘막|그늘맵/, ["그늘막", "폭염저감시설"], "안전"],
  ["무더위쉼터", /무더위쉼터|폭염쉼터|더위쉼터/, ["무더위쉼터", "폭염쉼터"], "안전"],
  [
    "대기환경",
    /대기환경|미세먼지|대기오염|공기질|pm10|pm25/,
    ["대기환경", "미세먼지", "대기오염", "공기질"],
    "환경",
  ],
  ["버스", /버스|시내버스/, ["버스"], "교통"],
  ["교통사고", /교통사고/, ["교통사고"], "안전"],
  ["전기차", /전기차|전기자동차/, ["전기차", "전기자동차"], "환경"],
  ["문화행사", /문화행사|축제|문화이벤트/, ["문화행사", "축제"], "문화/관광"],
  ["어린이집", /어린이집|보육시설/, ["어린이집", "보육시설"], "복지"],
  ["의료기관", /병원|의료기관|의원정보/, ["병원", "의료기관", "의원"], "보건"],
  ["공중화장실", /공중화장실|공공화장실|개방화장실/, ["공중화장실", "개방화장실"], "환경"],
  ["도서관", /도서관/, ["도서관"], "문화/관광"],
  ["공원", /공원/, ["공원"], "환경"],
  ["전통시장", /전통시장|재래시장/, ["전통시장", "재래시장"], "산업/경제"],
  ["아파트", /아파트|공동주택/, ["아파트", "공동주택"], "주택/건설"],
  ["강수량", /강수량|강우량/, ["강수량", "강우량"], "환경"],
  ["유동인구", /유동인구|길단위인구/, ["유동인구", "길단위인구", "생활인구"], "인구/가구"],
];
type Pattern = [string, RegExp, RegExp?];
const facets: Pattern[] = [
  ["폐건전지", /폐건전지|폐전지/],
  ["폐형광등", /폐형광등/],
  [
    "미이용 사유",
    /(?:다니지않|가지않|이용하지않|미이용).{0,12}(?:이유|사유)/,
    /(?:다니지않|가지않|이용하지않|미이용).{0,12}(?:이유|사유)/,
  ],
  ["면적당", /평당|면적당|면적.{0,6}당/, /평당|면적.{0,9}당/],
  ["충족률", /정원.{0,24}(비율|충족|실제|현원)|정원충족률/, /충족률|정원대비/],
  ["수검률", /검진.{0,25}(비율|수검률)|수검률/, /수검률|검진율/],
  ["과거 침수", /침수이력|침수흔적|과거.{0,30}침수/, /흔적|침수이력|침수피해/],
  ["충전량", /충전량|충전전력/],
  ["충전 시간", /충전.{0,7}(시작|종료|시간|시각)/, /충전(시작|종료)?시간/],
  ["임대료", /임대료/],
  ["보증금", /보증금/],
  ["대출", /대출|빌리는책/],
  ["무료", /무료/],
  ["오존", /오존/],
  ["일반건강검진", /일반건강검진/],
  ["유형별", /유형별|유형에따라/, /유형/],
  ["내국인", /내국인/, /내국인|내외국인/],
  ["장기외국인", /장기(?:체류)?외국인/],
  ["단기외국인", /단기(?:체류)?외국인/],
  ["외국인", /외국인/],
  ["관내이동", /관내이동/],
  ["대도시권", /대도시권/],
  ["출도착", /출도착|출발.{0,4}도착/],
  ["수단", /수단/],
  ["연령", /연령|나이대/],
  ["성별", /성별|남녀/, /성별|성연령|남녀/],
  ["직장인구", /직장인구|근무인구/],
  ["상주인구", /상주인구|거주인구/],
  ["길단위인구", /길단위인구/],
  ["매출", /매출|판매액/],
  ["점포", /점포|가게수|개폐업/],
  ["배후지", /배후지/],
  ["개폐업", /개폐업|개업|폐업/],
  ["거치율", /거치율/],
  ["관리번호", /관리번호/],
  ["운영시간", /운영시간|이용시간|영업시간/],
  ["정원", /이용정원|수용정원/, /정원/],
  ["운영일", /운영일/],
  ["국적", /국적/],
  ["대여가능", /대여가능|빌릴수|남은자전거|빌릴만|빌릴자전거/],
  ["대여소", /대여소/],
  ["주차가능", /주차가능|주차할수|빈자리|주차할자리|잔여주차/],
  ["시영", /시영주차/],
  ["엘리베이터", /엘리베이터|승강기/],
  ["승하차", /승하차|타고내리/, /승하차|승차.{0,5}하차/],
  ["인원", /인원|승객수|승객이몇|이용자수/, /인원|승객수|이용자수|인원수/],
  ["도착정보", /도착정보|열차도착|도착예정|언제도착/, /도착/],
  ["일괄", /전체역|모든역|일괄/],
  ["승차", /승차(?!장)/, /승하차|승차/],
  ["하차", /하차/, /승하차|하차/],
  ["열차위치", /열차위치/],
  ["대여이력", /대여이력|대여기록/],
  ["일별집계표", /일별집계표|일별집계/],
  ["미세먼지", /미세먼지|pm10|pm25/, /미세먼지|pm10|pm25/],
  ["도로변", /도로변/],
  ["정류소", /정류소|정류장/],
  ["노선", /노선/],
  ["교통량", /교통량/],
  ["요금", /요금|이용료/],
  ["충전", /충전/],
  ["사고", /사고/],
  ["혼잡도", /혼잡/],
  ["개방시간", /개방시간/],
  ["판매가격", /판매가격|판매가/],
  ["실거래", /실거래/],
  ["경로당", /경로당/],
  ["인허가", /인허가/],
  ["전월세", /전월세|전세|월세/],
  ["장애인", /장애인/],
  ["소아", /소아/],
  ["야간", /야간(?!인력|대책)|심야/],
];
const scale: Pattern[] = [
  ["지역별", /지역별/, /지역별|자치구별|행정동별|권역별/],
  ["행정동", /행정동/],
  ["법정동", /법정동/],
  [
    "자치구",
    /자치구|시군구/,
    /자치구|시군구|(?<!인|주|기|연|가|입|출|거주|출입|지|선거|행정|행정동|특|행정시|집계|시군)구별/,
  ],
  ["집계구", /집계구/],
  ["권역별", /권역별|권역단위/],
  ["상권별", /상권별|상권단위/, /상권별|상권단위|상권$/],
  ["역별", /역별|역마다/, /역별/],
  ["대여소별", /대여소별|대여소마다/, /대여소별|대여소운영현황/],
  ["요일별", /요일/],
  ["시간대별", /시간대별|시간별|시간단위|시간평균/],
  ["일별", /일별|일단위|일평균|날짜별/],
  ["월별", /월별|월단위|월평균/],
  ["연도별", /연도별|년도별|연도단위/, /연도별|년도별|연도단위|해당연도/],
  ["분기별", /분기별|분기단위/],
];
const purpose: Pattern[] = [
  [
    "입지·지도",
    /입지|지도(?!사|자|점검)|위치|어디에|설치장소/,
    /위치|주소|좌표|위도|경도|격자별|설치장소|영역|지점별|공간정보|흔적도/,
  ],
  ["주소", /주소/, /주소|지번/],
  ["좌표", /좌표|위경도/, /좌표|위도|경도/],
  [
    "이력·추이",
    /추이|시계열|추세|변화|이력|최근\d+일|전후|정책효과/,
    /이력|일별|시간대별|월별|연도별|분기별|기간별|시간평균|일평균|추이|추세|흔적도/,
  ],
  [
    "비교",
    /비교|대조/,
    /행정동|자치구|법정동|집계구|격자별|상권$|권역별|역별|대여소별|기간별|연도별|월별|분기별|일별/,
  ],
  ["실시간 조회", /지금|현재|실시간|바로볼/, /실시간/],
  ["전체 일괄 조회", /전체역|모든역|일괄/, /일괄|전체역/],
];
const scope = /행정동|법정동|집계구|자치구|시군구|동단위|구단위/;
const administrative = /행정동|자치구|법정동|집계구|시군구/;
const matches = (s: string, k: string) =>
  k === "지도" ? /지도(?!사|자|원|점검|단속|감독|교사)/.test(s) : s.includes(k);
function findSubjects(q: string) {
  return subjects.filter(([, test]) => test.test(q));
}
export function retrievalTerms(text: string) {
  const q = norm(text),
    sub = findSubjects(q);
  const narrow = facets.filter(([, test]) => test.test(q)).map(([s]) => s);
  return unique([...sub.map((x) => x[2][0]), ...narrow.slice(0, 3), ...sub.flatMap((x) => x[2])]);
}
export function parseIntent(ctx: ScoreContext) {
  const core = unique((ctx.coreKeywords ?? ctx.keywords).map(norm).filter(Boolean));
  const q = norm(ctx.ideaText ?? core.join(" "));
  const sub = findSubjects(q);
  const attrs = facets.filter(
    ([label, test]) =>
      test.test(q) &&
      !(label === "하차" && q.includes("승하차")) &&
      !(label === "외국인" && /(?:장기|단기)(?:체류)?외국인/.test(q)),
  );
  const use = purpose.filter(([, test]) => test.test(q));
  const dims = scale.filter(([k, test]) => test.test(q) && !(k === "역별" && /권역별|지역별|영역별/.test(q)));
  if (core.includes("구별") && !dims.some((x) => x[0] === "자치구"))
    dims.push(["자치구", /자치구|시군구|구별/]);
  if (core.includes("동별") && !dims.some((x) => x[0] === "행정동"))
    dims.push(["동별", /행정동|법정동|동별/]);
  const district = districts.filter((x) => q.includes(x) && !(x === "중구" && /집중구|중구분/.test(q)));
  const metres = unique(q.match(/\d+k?m(?!m)/g) ?? []);
  const grid = q.includes("격자") && (!administrative.test(q) || /격자별|격자단위|격자원자료/.test(q));
  const period = q.match(/최근\d+(?:일|개월|년)/)?.[0];
  const rt = ctx.realtimePreferred || /실시간|지금|현재/.test(q);
  const strict = /필수|반드시|원자료만|격자만|로만|표만|자료만|api만|만보여|만찾|만추천|만필요/.test(q);
  const explicit = norm(ctx.domainHint ?? "");
  const policies = [
    "교통",
    "교육",
    "일반행정",
    "보건",
    "안전",
    "인구/가구",
    "산업/경제",
    "도시관리",
    "주택/건설",
    "환경",
    "문화/관광",
    "복지",
  ].filter((p) => explicit.includes(norm(p)) || q.includes(norm(p) + "분야"));
  const policy = policies.length ? policies : unique(sub.map((x) => x[3]));
  const keys = core.filter(
    (k) => !districts.includes(k) && !dimensions.test(k) && !filler.test(k) && !/^\d+/.test(k),
  );
  const other = unique(ctx.keywords.map(norm)).filter(
    (k) =>
      k.length >= 2 &&
      !core.includes(k) &&
      !dimensions.test(k) &&
      !filler.test(k) &&
      !(q.includes("지도") && /지도(?:사|자|원|점검|단속|감독|교사)/.test(k)),
  );
  return {
    q,
    core,
    sub,
    attrs,
    use,
    dims,
    district,
    metres,
    grid,
    period,
    rt,
    strict,
    policy,
    explicit: policies.length > 0,
    keys,
    other,
    api: ctx.apiOnly || /api만|api필수|api로만/.test(q),
    file: /파일만|csv만/.test(q),
  };
}

type Indicators = NonNullable<ScoreBreakdown["indicators"]>;
const mean = (a: number[]) => a.reduce((s, k) => s + k, 0) / Math.max(1, a.length);
function ratio(s: string, k: string) {
  if (matches(s, k)) return 1;
  const stem = k.replace(/(?:마다|별로|별|에|가|만|인|수|이)$/, "");
  return stem.length >= 2 && matches(s, stem) ? 0.85 : 0;
}
function equalMetres(demand: string, title: string) {
  const toM = (v: string) => parseInt(v, 10) * (v.includes("km") ? 1000 : 1);
  return (title.match(/\d+k?m(?![a-z])/g) ?? []).some((v) => toM(v) === toM(demand));
}
export function relevance(
  d: NormalizedDataset,
  ctx: ScoreContext,
  intent: ReturnType<typeof parseIntent>,
  cycleRealtime: boolean,
) {
  const { q, sub, attrs, use, dims, district, metres, period, grid, rt, policy, other, keys } = intent;
  const title = norm(d.title),
    link = features[d.id];
  const cue = link?.[0] === title ? link[1] : "";
  const desc = norm(d.description) + " " + cue;
  const content = title + " " + desc;
  const area = scope.test(title);
  const gridEvidence = !area && /격자/.test(content);
  const live =
    cycleRealtime ||
    (!/비실시간|실시간아님|실시간아닌/.test(title) &&
      (/실시간/.test(title) || (/실시간/.test(desc) && !/평균|일별|월별|이력/.test(title))));
  const notes: string[] = [],
    evidence: string[] = [],
    confirmed: string[] = [],
    missing: string[] = [];
  const conditions: number[] = [];
  const check = (k: string, ok: boolean) => {
    (ok ? confirmed : missing).push(k);
    conditions.push(Number(ok));
  };
  for (const [k, r, pattern] of dims) {
    const inTitle = (pattern ?? r).test(k === "역별" ? title.replace(/(권|구|지|영)역별/g, "") : title);
    // Never infer spatial aggregation from generic notes on upstream data.
    const inDesc =
      (!administrative.test(k) || (!area && !gridEvidence)) &&
      k !== "상권별" &&
      (pattern ?? r).test(desc) &&
      !(k === "시간대별" && /일별집계|일평균|월평균/.test(title));
    check(k, inTitle || inDesc);
  }
  for (const k of district)
    check(k, matches(title, k) || matches(norm(d.provider), k) || cue.split(" ").includes(k));
  for (const k of metres) {
    const base = equalMetres(k, title);
    const reaggregated = area && !administrative.test(q);
    check(k + (reaggregated && base ? " 격자 제공" : ""), base && !reaggregated);
    if (base && area) notes.push("기준 격자를 행정구역으로 집계");
  }
  if (grid) check("격자 단위", gridEvidence);
  if (period) check(period, content.includes(period));
  const years = unique(q.match(/(?:19|20)\d{2}(?=년)/g) ?? []);
  if (years.length > 0) {
    const range = d.title.match(/((?:19|20)\d{2})년?\s*[~∼~-]\s*((?:19|20)\d{2})/);
    const covered = years.every((y) => (range ? y >= range[1] && y <= range[2] : title.includes(y)));
    check(years.join("~") + "년", covered);
  }
  const threshold = q.match(/(\d+)(?:회|번)이상/);
  if (threshold) check(threshold[1] + "회 이상", content.includes(threshold[1] + "회이상"));
  if (/파일|내려받/.test(q)) check("파일", /file/i.test(d._raw.srvType));
  if (rt) check("실시간", live);
  if (/서울전역|서울전체|서울시전체/.test(q))
    check("서울 전역", d.organization.type !== "district" && !districts.some((x) => title.includes(x)));
  if (/api/.test(q)) check("API", d.type === "API");
  if (/csv만/.test(q) && !/csv/i.test(d._raw.srvType)) return null;
  if ((intent.api && d.type !== "API") || (intent.file && d.type !== "FILE" && !/file/i.test(d._raw.srvType)))
    return null;
  // A district provider from a different district cannot satisfy this scope.
  if (district.length && d.organization.type === "district" && !district.some((k) => confirmed.includes(k)))
    return null;
  if (intent.strict && missing.length) return null;
  const anchor = sub.map(([name, re, words]) => {
    const strength =
      re.test(title) || words.includes(title)
        ? 1
        : words.some((k) => title.includes(k))
          ? 0.94
          : sub.length > 1 && re.test(desc)
            ? 0.8
            : 0;
    if (strength) evidence.push(name);
    return strength;
  });
  // A policy label, an administrative unit or a co-occurrence alone cannot establish the subject.
  const filtersOnly = !intent.core.length && !ctx.keywords.length;
  const dimensionOnly = !sub.length && !keys.length && conditions.length > 0;
  const focus = ctx.focus ?? [];
  const detail = focus.map(({ key, weight }) => {
    const strong = title.includes(key),
      supporting = !strong && desc.includes(key);
    if (strong || supporting) evidence.push(key + (strong ? "" : "(설명)"));
    return (strong ? 1 : supporting ? 0.83 : 0) * weight;
  });
  const specific =
    detail.reduce((a, b) => a + b, 0) /
    Math.max(
      1,
      focus.reduce((a, x) => a + x.weight, 0),
    );
  const hits = (sub.length || focus.length ? [] : keys).map((k) => {
    const w =
      ratio(title, k) ||
      (d.tags.some((t) => matches(norm(t), k))
        ? 0.5
        : matches(desc, k) || matches(norm(d.provider), k)
          ? 0.4
          : 0);
    if (w) evidence.push(k);
    return w;
  });
  let topic = sub.length
    ? mean(anchor)
    : focus.length
      ? specific
      : filtersOnly
        ? 0.5
        : dimensionOnly
          ? mean(conditions)
          : mean(hits);
  // A named subpopulation + an explicit metric can be stronger than a broad domain alias.
  // Require the population and metric in the title itself, never a category match alone.
  if (
    sub.length === 1 &&
    !topic &&
    focus.some((f) => f.key.length >= 4 && title.includes(f.key)) &&
    attrs.some(([, test, alt]) => (alt ?? test).test(title)) &&
    !intent.strict
  ) {
    topic = 0.88;
    notes.push("세부 대상과 측정 항목으로 주제 보완");
  }
  if (sub.length && !topic) return null;
  if (sub.length > 1 && anchor.includes(0)) {
    const absent = sub.filter((_, i) => !anchor[i]).map((x) => x[0]);
    missing.push(...absent);
    if (intent.strict || absent.some((k) => k === "자동심장충격기" || k === "침수" || k === "등록외국인"))
      return null;
  }
  if (focus.length && sub.length) topic *= 0.45 + 0.55 * specific;
  if (focus.length && specific === 0 && !sub.length) return null;

  if (
    !topic &&
    !sub.length &&
    !dimensionOnly &&
    (!ctx.ideaText || !keys.length || keys.some((k) => other.some((o) => k.includes(o) || o.includes(k))))
  ) {
    const expanded = other.find((k) => matches(title, k));
    if (expanded && !(q === "지도" && /지도(?:사|자|원|점검|단속|감독|교사)/.test(title))) {
      topic = 0.32;
      evidence.push("확장어 " + expanded);
    }
  }
  if (!topic) return null;
  if (!sub.length && !filtersOnly && keys.length && topic < 0.15) return null;
  if (focus.length && specific < 1) {
    const notFound = focus.filter(({ key }) => !content.includes(key)).map((x) => x.key);
    if (notFound.length) notes.push("세부어 미확인 " + notFound.join("·"));
  }
  const attr = attrs.map(([k, re, pattern]) => {
    const test = pattern ?? re;
    const identity =
      /^(?:내국인|외국인|장기외국인|단기외국인|대도시권|관내이동|직장인구|상주인구|길단위인구|시영|수단|출도착|점포|매출)$/.test(
        k,
      );
    const weight = test.test(title) ? 1 : !identity && test.test(desc) ? 0.9 : 0;
    if (weight) evidence.push(k + (weight === 1 ? "" : "(설명)"));
    else missing.push(k);
    return weight;
  });
  if (intent.strict && missing.length) return null;
  // Do not substitute projections for observed events, or attendance for an absence reason.
  if (missing.includes("과거 침수") && /예상|예측|전망/.test(title)) return null;
  if (missing.includes("미이용 사유")) return null;
  const requestedPeople = q.match(/장기(?:체류)?외국인|단기(?:체류)?외국인|내국인|외국인/g) ?? [];
  const inGroup = (s: string) => s.replace("체류", "");
  if (
    requestedPeople.length &&
    /내국인|외국인/.test(title) &&
    !requestedPeople.some((k) => inGroup(title).includes(inGroup(k)))
  )
    return null;
  const semantic = attr.length ? topic * (0.4 + 0.6 * mean(attr)) : topic;
  // When a dimension or a purpose was not requested, carry subject evidence
  // across its budget. Do not bias a generic question toward time series or maps.
  const unmetUnits = conditions.includes(0);
  const needsScale = conditions.length > 1 || /분석|지도|입지|비교|시간대별|일별|월별|전후/.test(q);
  // Testing feasibility of the requested operation is separate from matching
  // individual axes. E.g. a daily series alone cannot support an hourly profile.
  const purposeChecks = use.map(([k, request, test]) => {
    let ok = k === "실시간 조회" ? live : (test ?? request).test(title) || (test ?? request).test(desc);
    if (k === "입지·지도" && grid && area) ok = false;
    if (ok) confirmed.push(k);
    else missing.push(k);
    return Number(ok);
  });
  if (intent.strict && missing.length) return null;
  if (cue.match(/20\d{2}년기준/))
    notes.push("설명에 표시된 기준 시점 " + cue.match(/20\d{2}년기준/)![0].slice(0, 5));
  if (/전후|정책효과|인과/.test(q)) notes.push("정책 효과 판단에는 관측 기간과 비교군 확인 필요");
  const lag = cue.match(/(\d+)일전/);
  if (lag) notes.push("공식 설명에 " + lag[1] + "일 전 자료 안내");
  if (cue.match(/최근\d+(일|개월|년)/))
    notes.push("설명상 " + cue.match(/최근\d+(일|개월|년)/)![0] + " 범위 언급");
  const basePurpose = use.length ? mean(purposeChecks) : semantic;
  const constrained = needsScale && unmetUnits;
  const feasibility = constrained ? Math.min(basePurpose, 0.4) : basePurpose;
  if (constrained && feasibility < basePurpose)
    notes.push("요청한 단위·범위로 직접 활용하기 어려워 목적 점수 최대 6점");
  const brm = d.brm.primary,
    agreed = !!brm && policy.includes(brm);
  const policyFactor = !policy.length
    ? semantic
    : !brm
      ? intent.explicit
        ? 0.5
        : semantic
      : agreed
        ? d.brm.confidence === "high"
          ? 1
          : 0.75
        : intent.explicit
          ? 0.1
          : 0.55;
  const policyNote =
    !policy.length || !brm
      ? "분야 대조 보류"
      : (intent.explicit ? "지정 " : "추정 ") + policy.join("·") + " / 등록 " + brm;
  const specificity =
    (!/배후지/.test(q) && /배후지/.test(title) ? 0.86 : 1) *
    (!/일괄/.test(q) && !/전체역|모든역/.test(q) && /일괄/.test(title) ? 0.92 : 1);
  const indicators: Indicators = {
    meaning: Math.round(R.meaning * semantic * specificity),
    purpose: Math.round(R.purpose * feasibility),
    granularity: Math.round(R.granularity * (conditions.length ? mean(conditions) : semantic)),
    policy: Math.round(R.policy * policyFactor),
    duplication: 0,
    missing: unique(missing),
    confirmed: unique(confirmed),
    evidence: unique(evidence),
    notes: unique(notes),
  };
  const i = indicators;
  const score = i.meaning + i.purpose + i.granularity + i.policy;
  const reasons = [
    "의미 " + (i.evidence.join("·") || (filtersOnly ? "필터 검색" : "단위 검색")) + " (+" + i.meaning + ")",
    "활용 목적 " + (use.map((x) => x[0]).join("·") || "주제 기준") + " (+" + i.purpose + ")",
    "시공간·조건 " +
      (conditions.length
        ? "충족 " + conditions.reduce((a, b) => a + b, 0) + "/" + conditions.length
        : "주제 기준") +
      " (+" +
      i.granularity +
      ")",
    policyNote + " (+" + i.policy + ")",
  ];
  if (i.confirmed.length) reasons.push("확인 " + i.confirmed.join("·"));
  if (i.missing.length) reasons.push("미확인 " + i.missing.join("·"));
  if (ctx.orgFilterApplied) reasons.push("제공기관 필터 적용");
  return { score, reasons: reasons.concat(i.notes), indicators };
}
