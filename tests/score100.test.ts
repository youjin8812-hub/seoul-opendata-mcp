import { describe, it, expect } from "vitest";
import { extractKeywords } from "../src/parsers/extractKeywords.js";
import { normalizeDataset } from "../src/parsers/normalizeDataset.js";
import { scoreAndRank, cycleScore } from "../src/ranking/scoreDataset.js";
import { formatRecommendations } from "../src/formatters/textOutput.js";
import { RELEVANCE_MAX, QUALITY_MAX } from "../src/config/scoringConfig.js";
const today = new Date().toISOString().slice(0,10);
function item(infNm: string, chngLoadNm = "일간", srvType = "Api", dataLtNm = today) {
  return normalizeDataset({
    infId: "OA-1", infNm, cateNm: "", ditcNm: "서울시(본청)", mapCateNm: "",
    mngOrganName: "서울특별시", mngStationName: "데이터전략과", linkDesc: "", linkInfo: "",
    managerName: "", managerPhone: "", chngLoadNm, dataLtNm, srvType,
    shortUrl: "https://data.seoul.go.kr/dataList/OA-1/S/1/datasetView.do",
  });
}
function context(input: string) {
  const k = extractKeywords(input);
  return {...k, apiOnly:false, realtimePreferred:k.isRealtimeHinted};
}
describe("SOM 100점", () => {
  it("실시간 조건을 만족하면 총점은 최대 100이며 관련도와 활용도 합과 같다", () => {
    const ctx = context("실시간 주차장");
    expect(RELEVANCE_MAX + QUALITY_MAX).toBe(100);
    const [top] = scoreAndRank([item("주차장", "실시간")],ctx);
    expect(top.score).toBe(100);
    expect(top.scoreBreakdown!.relevanceScore).toBe(70);
    expect(top.scoreBreakdown!.qualityScore).toBe(30);
    expect(formatRecommendations({ideaSummary:"주차장",extractedKeywords:ctx.keywords,recommendations:[top]})).toContain("100/100");
  });
  it("일간·주기없음·실시간을 구분하고 현황만으로 실시간을 요구하지 않는다", () => {
    expect(cycleScore("일간")).toBe(6);
    expect(cycleScore("주기없음")).toBe(0);
    expect(cycleScore("실시간")).toBe(7);
    expect(context("생활인구 현황").realtimePreferred).toBe(false);
    expect(scoreAndRank([item("주차장")],context("실시간 주차장"))[0].score).toBe(89);
  });
  it("서울시·인구 등 흔한 음절을 지역으로 보지 않고 자치구와 주제를 구분한다", () => {
    const rows = scoreAndRank([item("서울시 중구 생활인구"),item("서울시 마포구 어린이집"),item("마포구 생활인구")],context("마포구 생활인구"));
    expect(rows.map(x=>x.title)).toEqual(["마포구 생활인구","서울시 중구 생활인구"]);
    expect(rows[0].score-rows[1].score).toBe(10);
  });
  it("다른 해상도와 단위만 일치한 데이터를 구분한다", () => {
    const rows = scoreAndRank([item("생활인구 1250m"),item("생활인구 (250m)"),item("교통 250m")],context("생활인구 250 미터"));
    expect(rows.map(x=>x.title)).toEqual(["생활인구 (250m)","생활인구 1250m"]);
    expect(rows[0].score-rows[1].score).toBe(10);
    expect(rows[1].reason).toContain("미확인 250m");
  });
  it("지도와 도로를 보존하고 장례지도사는 지도 검색에서 제외한다", () => {
    const ctx = context("지도");
    expect(ctx.coreKeywords).toContain("지도");
    expect(context("자전거도로").coreKeywords).toContain("자전거도로");
    ctx.keywords.push("장례지도사","장례");
    expect(scoreAndRank([item("장례지도사 교육기관"),item("도시지도")],ctx).map(x=>x.title)).toEqual(["도시지도"]);
  });
  it("원문과 일치하는 자료가 형식·갱신이 유리한 유사어 자료보다 앞선다", () => {
    const rows = scoreAndRank([item("무더위쉼터","실시간"),item("그늘막 위치","연간","File","")],context("그늘막"));
    expect(rows[0].title).toBe("그늘막 위치");
  });
  it("동점이면 입력 순서에 따라 점수와 순위가 달라지지 않는다", () => {
    const rows=[item("생활인구 동별"),item("생활인구 구별")];
    expect(scoreAndRank(rows,context("생활인구"))).toEqual(scoreAndRank([...rows].reverse(),context("생활인구")));
  });
  it("어떤 조합에서도 범위·합산·정수 조건을 만족하고 미래 날짜에 최신성 점수를 주지 않는다", () => {
    for (const query of ["생활인구","250m 생활인구","실시간 생활인구","행정동별 생활인구 250m",""]) {
      for (const cycle of ["실시간","일간","월간","분기","연간","주기없음"]) {
        for (const type of ["Api","File","Sheet",""]) {
          for (const date of [today,"2999-12-01","2026-02-30",""]) {
            const [r] = scoreAndRank([item("행정동별 생활인구 250m",cycle,type,date)],context(query));
            expect(r.score).toBe(r.scoreBreakdown!.relevanceScore + r.scoreBreakdown!.qualityScore);
            expect(r.score).toBeGreaterThanOrEqual(0);
            expect(r.score).toBeLessThanOrEqual(100);
            expect(Number.isInteger(r.score)).toBe(true);
            if (date !== today) expect(r.reason).toContain("최신성 (+0)");
          }
        }
      }
    }
  });
});
