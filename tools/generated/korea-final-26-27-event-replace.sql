-- 월드 챔피언십 26-27 KOREA FINAL 대회 일정 교체 등록
-- 출처: https://digimoncard.co.kr/event/56086
-- 생성 이벤트: 1건 (한국 결승, 에어리어 예선 형식 그대로)
-- 공식 안내에 대회 시작 시각이 따로 없어(접수가 끝나는 대로 시작) 접수 개시 시각을 시작으로 넣습니다.
-- id는 앱의 일정 추가 기능과 동일하게 DB 기본값을 사용합니다.
-- 같은 대회명의 기존 일정을 지운 뒤 다시 넣습니다.

begin;

delete from public.tournament_events
where title = '디지몬 카드 게임 월드 챔피언십 26-27 KOREA FINAL';

insert into public.tournament_events
  (title, starts_at, ends_at, location, description, updated_at)
values
  ('디지몬 카드 게임 월드 챔피언십 26-27 KOREA FINAL', '2027-01-30T09:00:00+09:00', null, '서울 · 백범 김구 기념관 대회의실', '접수 개시 오전 9시, 오전 10시 전까지 도착 · 진출권 보유자 32강 토너먼트 · 스트리밍 진행 https://digimoncard.co.kr/event/56086', now());

commit;
