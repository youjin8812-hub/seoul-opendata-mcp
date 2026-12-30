"""python scripts/catalog_features.py OA-1263.csv OA-23131.csv (CP949).
Store only whitelisted cues from each service introduction. No free text or contact columns.
"""
import csv,json,re,sys,unicodedata
from pathlib import Path
def records(path):
 with open(path,encoding='cp949',newline='',errors='replace') as source:
  table=csv.reader(source);next(table);yield from table
def norm(text):
 return re.sub(r'[^가-힣a-z0-9]','',unicodedata.normalize('NFKC',text).lower())
def signals(text):
 intro=re.split(r'※|제공 기준 변경|제공이 중단|이용조건|요청인자|문의처',text)[0][:330]
 t=norm(intro)
 labels="""자치구 행정동 법정동 서울시전체 역별 요일별 해당연도 시군구 년도별 지하철역 대출건수 연간 도서관
 충전량 충전시간 충전시작시간 충전종료시간 수검률 충족률 현원 정원 실거래 월세 전세 전월세 보증금 임대료 계약년도
 시계열 시간별 일별 대출 이용요금 무료 날짜 장소 시작일 종료일 요일 공간정보 엘리베이터 자동심장충격기 주차장 지하철
 종로구 중구 용산구 성동구 광진구 동대문구 중랑구 성북구 강북구 도봉구 노원구 은평구 서대문구 마포구 양천구 강서구 구로구 금천구 영등포구 동작구 관악구 서초구 강남구 송파구 강동구
 좌표 주소 위치 위도 경도 설치장소 지번 운영시간 영업시간 이용시간 관리번호 이용정원 운영일 배출량 수용인원 대출 성별 영업일 요일별 엘리베이터 승강기 거치율 대여가능 주차가능 거치대수 미세먼지 초미세먼지 오존 온도 습도 대기환경 강수량 풍속 교통량 승하차 혼잡도 일평균 시간평균 개폐업 폐업 프랜차이즈 추정매출 매출액 영업시간 이용건수 통행량 교통수단 지하철 주차요금 정류소 화장실 유동인구 직장인구 상주인구 생활인구 성별 연령별 연령대별 영업상태 개방시간 장애인 외국인 상권영역 시계열 추이 이용추이""".split()
 flags={k for k in labels if k in t}
 for key,rx in {'격자별':r'격자별|격자단위로|격자단위의','실시간':r'실시간(?!자료가아|정보가아|으로제공하지)','일별':r'일단위|일별|일자별','시간대별':r'시간대별|시간별|시간단위','월별':r'월별|월단위|년월','연도별':r'연도별|년도별|연도단위','분기별':r'분기별|분기단위','일괄':r'전체역|일괄조회','대여소별':r'대여소별','지점별':r'지점별|측정소별','권역별':r'권역별','이력':r'히스토리|이력|기간별|누적|날짜별','역별':r'역별\d|지하철역별|호선별역별'}.items():
  if re.search(rx,t):flags.add(key)
 if re.search('비실시간|실시간.{0,8}(아니|아님|없|않)',t):flags.discard('실시간')
 flags.update(re.findall(r'\d{1,3}회이상',t))
 for y in re.findall(r"(?:20|['’])([0-2]\d)년\s*기준", intro):flags.add("20"+y+"년기준")
 flags.update(re.findall(r'최근\d{1,3}(?:일|개월|년)',t))
 flags.update(re.findall(r'\d{1,3}일전',norm(text[:330])))
 return sorted(flags)
def main(a,b):
 live={r[0]:norm(r[1]) for r in records(a)}
 seen={}
 for r in records(b):
  if r[10].strip()=='서비스 중' and live.get(r[0])==norm(r[2]):seen[r[0]] = signals(r[3])
 data={k:[live[k]," ".join(v)] for k,v in sorted(seen.items()) if v}
 dest=Path(__file__).resolve().parents[1]/'src/ranking/catalogFeatures.ts'
 dest.write_text('// Seoul Open Data Plaza OA-1263 × OA-23131. Regenerate with scripts/catalog_features.py\nexport const features: Record<string, [string,string]> = '+json.dumps(data,ensure_ascii=False,indent=None).replace('], "','],\n"')+';\n',encoding='utf8')
 print(f'active {len(live)} · ID/title matched {len(seen)} · with cues {len(data)}')
if __name__=='__main__':main(*sys.argv[1:])
