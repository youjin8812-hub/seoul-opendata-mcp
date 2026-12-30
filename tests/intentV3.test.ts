import { describe, it, expect } from "vitest";
import { normalizeDataset } from "../src/parsers/normalizeDataset.js";
import { extractKeywords } from "../src/parsers/extractKeywords.js";
import { scoreAndRank, cycleScore } from "../src/ranking/scoreDataset.js";
import { catalogFocus } from "../src/ranking/catalogFocus.js";
import { buildVocabulary } from "../src/vocab/catalogVocabulary.js";
import { formatRecommendations } from "../src/formatters/textOutput.js";
import type { NormalizedDataset } from "../src/types/index.js";

function row(id: string, title: string, cat = "교통", chngLoadNm = "일간", srvType = "Api") {
  return normalizeDataset({
    infId: id,
    infNm: title,
    mngOrganName: "서울특별시",
    mngStationName: "데이터전략과",
    mapCateNm: cat,
    ditcNm: "서울시(본청)",
    cateNm: "공공데이터",
    linkDesc: "",
    linkInfo: "",
    managerName: "",
    managerPhone: "",
    chngLoadNm,
    dataLtNm: "2026-12-20",
    srvType,
    shortUrl: "https://data.seoul.go.kr/dataList/" + id + "/S/1/datasetView.do",
  });
}
function run(q: string, rows: NormalizedDataset[], domainHint?: string) {
  const k = extractKeywords(q);
  return scoreAndRank(rows, {
    ...k,
    ideaText: q,
    apiOnly: false,
    realtimePreferred: k.isRealtimeHinted,
    domainHint,
  });
}
const population = [
  row("OA-23016", "[내국인] 행정동별 서울 생활인구(250m)", "일반행정"),
  row("OA-22784", "[내국인] 서울 생활인구(250m)", "일반행정"),
];
describe("SOM v3 질문 해석", () => {
  it("상위 격자 크기와 제공 단위를 구별한다", () => {
    expect(run("250m 격자별 생활인구 원자료만", population).map((r) => r.serviceId)).toEqual(["OA-22784"]);
    expect(run("행정동별 내국인 생활인구 250m", population)[0].serviceId).toBe("OA-23016");
  });
  it("50m는 250m로 대체하지 않는다", () => expect(run("생활인구 50m 격자만", population)).toHaveLength(0));
  it("실시간 필수 조건이 있으면 일간 자료를 제외한다", () =>
    expect(run("실시간 내국인 생활인구 API만", population)).toHaveLength(0));
  it("공식 설명은 ID와 제목이 함께 맞을 때만 참조한다", () => {
    const a = run("생활인구 250m 격자만", [row("OA-22784", "기타 생활인구 250m")]);
    expect(a).toHaveLength(0);
  });
  it("갱신주기와 집계 단위를 분리한다", () => {
    const a = run("지하철 역별 시간대별 승하차 분석", [
      row("1", "지하철 역별 승하차", "교통", "시간별"),
      row("2", "지하철 역별 시간대별 승하차", "교통", "월간"),
    ]);
    expect(a[0].serviceId).toBe("2");
    expect(a[1].scoreBreakdown?.indicators?.missing).toContain("시간대별");
  });
  it("실시간 제목과 수시 갱신을 독립적으로 평가한다", () => {
    const a = run("지하철 실시간 도착정보만 보여줘", [
      row("a", "지하철 실시간 도착정보", "교통", "수시"),
      row("b", "지하철 도착정보", "교통", "수시"),
    ]);
    expect(a.map((r) => r.serviceId)).toEqual(["a"]);
    expect(cycleScore("년간")).toBe(2);
  });
  it("주제에 맞지 않는 최신 자료를 걸러낸다", () => {
    expect(run("따릉이 실시간 대여 가능 대수", [row("a", "지하철 실시간 도착정보")])).toEqual([]);
  });
  it("단기 외국인과 내국인은 혼합하지 않는다", () => {
    expect(run("단기 체류 외국인 생활인구", population)).toEqual([]);
  });
  it("동점인 다른 대상은 강제 감점하지 않는다", () => {
    const a = run(
      "생활인구 250m",
      ["내국인", "장기외국인", "단기외국인"].map((x, i) => row(String(i), "[" + x + "] 서울 생활인구(250m)")),
    );
    expect(new Set(a.map((r) => r.score)).size).toBe(1);
  });
  it("BRM 필드 대조는 검색 관련도 내에만 적용한다", () => {
    const a = run("지하철", [row("a", "지하철", "일반행정"), row("b", "지하철", "교통")], "교통");
    expect(a[0].serviceId).toBe("b");
    expect(a[0].scoreBreakdown!.qualityScore).toBe(a[1].scoreBreakdown!.qualityScore);
  });
  it("희소한 구체어를 검색할 수 있다", () => {
    const v = buildVocabulary([{ infNm: "공동주택 감량 포인트 음식물쓰레기", mapCateNm: "환경" }]);
    expect(catalogFocus(["공동주택", "음식물쓰레기"], ["공동주택"], v).map((x) => x.key)).toEqual([
      "음식물쓰레기",
    ]);
  });
  it("다른 서비스 ID는 보존하고 같은 제공기관과 제목은 한 번만 최대 8점 감점한다", () => {
    const a = run(
      "상권 매출",
      ["3", "2", "1"].map((i) => row(i, "상권 매출", "산업/경제")),
    );
    expect(a.map((r) => r.scoreBreakdown!.indicators!.duplication)).toEqual([0, 8, 8]);
    expect(a[0].score - a[1].score).toBe(8);
    expect(new Set(a.map((r) => r.serviceId)).size).toBe(3);
  });
  it("파일과 API를 명시적으로 구분한다", () => {
    expect(run("따릉이 API만", [row("f", "따릉이", "교통", "일간", "File")])).toHaveLength(0);
  });
  it("점수 산식과 기존 8열을 유지한다", () => {
    const rs = run("생활인구 250m", [...population, ...population]);
    for (const r of rs) {
      const b = r.scoreBreakdown!,
        i = b.indicators!;
      expect(i.meaning + i.purpose + i.policy + i.granularity - i.duplication).toBe(b.relevanceScore);
      expect(b.relevanceScore + b.qualityScore).toBe(r.score);
      expect(r.score).toBe(b.legacyScore);
    }
    const output = formatRecommendations({ ideaSummary: "인구", extractedKeywords: [], recommendations: rs });
    expect(
      output
        .split("\n")
        .find((t) => t.includes("데이터명") && t.includes("담당부서"))!
        .split("|"),
    ).toHaveLength(10);
  });
});
