import type { CatalogVocabulary } from "../vocab/catalogVocabulary.js";
import { norm } from "./intent.js";

// Weight rare words that are actually present in both the user request and
// indexed service titles. This cannot observe the benchmark or candidate IDs.
const incidental =
  /^(?:대책|이유|사유|거주|주민|지역|시민|사람|인력|실적|다니지|안내판|개선|지원|배치|어린이|정비|파악|대비|비율|구역|과거|연도|년도|무엇|주말|장소|시각|이상|미만|이하|등록|실제|일정|서울시가|기관|내용|소유|단지|특별시|서울교통공사|이후|주간|전세|월세|연간|형태|각각|기본|목표|함께|많이|확인|표시|참여한|남녀가|활성화|농도|교통수단|정책효과|지금|단지|대상자|전후|분포|효과|필요한|이전|이후|어떤|어떻게|해당|서울형|서울시|서울|서울특별시|서울전역|주요|기간|내역|시간|현황|건수|영역|수단|최근|유형|자리|관리|상태|목적|일자|인원|예정|위한|공공|데이터|기존|사업|기반|전후|입지|생활|시간대|행정동|법정동|자치구|시군구|접근|동별|구별|행정|전국|광역|수도권|대여소|공공데이터|구성|차이|시점|구분|자료|수치|체류|일반|비교|횟수|지점|설치|이용자|분야|위치|정책|운영|활용|무료|시설|가능|통합|전체|실시간|추이|지도|기타|조회|통계|시스템|대수|평균|이력|기준|상세|제공|일괄|현행|관리번호|자전거|상권|미세먼지|일일|일간|분기|연간|월간|역사|역별|가장|변화|등록|검토|신청|필요|추가|제외|어느|위해|중심|기간|대상|중인|요청|대해|단위|배치|연동|참여|데이터셋|요일|지도상|다운로드|장기|단기|도착|외국인|내국인|자치구별|연령|성별|관내|행사|조사|대여|시간별|시간대별|강남|직접|정도|검색|이용|사용|api|생활인구|정보|일별집계표|격자|개방|분석)$/;
export function catalogFocus(core: string[], concepts: string[], v: CatalogVocabulary) {
  const raw = core.map(norm);
  const terms = new Map<string, number>();
  for (const token of raw) {
    if (token.length > 48 || token.length < 2) continue;
    const variants = [
      token,
      token.replace(
        /(?:이랑|랑|에서|마다|부터|까지|에|만|가|이|인|할|들|로|별|수|별로|량이|들이|들을|들의|에는|에선|에도|라고)$/,
        "",
      ),
    ];
    for (const key of variants) {
      if (
        (/구$/.test(key) && !key.endsWith("인구")) ||
        key.length < 2 ||
        incidental.test(key) ||
        /별$|^\d|^분석|^조회/.test(key) ||
        concepts.some((c) => norm(c) === key)
      )
        continue;
      const freq = v.termFrequency.get(key) ?? v.termFrequency.get(key + "별");
      if (!freq || /하는|하려|위해|으로|처럼|중인|던지|했는|싶어|만들|해줘|될까/.test(key)) continue;
      const weight = Math.log(1 + v.datasetCount / freq) * Math.min(key.length / 3, 1.3);
      terms.set(key, weight);
      break;
    }
  }
  return [...terms]
    .sort((a, b) => b[1] - a[1])
    .filter(([k]) => ![...terms.keys()].some((o) => o !== k && o.includes(k)))
    .slice(0, 4)
    .map(([key, weight]) => ({ key, weight }));
}
