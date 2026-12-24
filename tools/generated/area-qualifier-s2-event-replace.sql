-- 에어리어 예선 시즌2 대회 일정 교체 등록
-- 출처: https://digimoncard.co.kr/event/56034
-- 생성 이벤트: 1건 (단일 챔피언십 예선, 시즌1 형식 그대로)
-- id는 앱의 일정 추가 기능과 동일하게 DB 기본값을 사용합니다.
-- 같은 대회명의 기존 일정을 지운 뒤 다시 넣습니다.

begin;

delete from public.tournament_events
where title like '디지몬 카드 게임 월드 챔피언십 26-27 SEASON 2 에어리어 예선%';

insert into public.tournament_events
  (title, starts_at, ends_at, location, description, updated_at)
values
  ('디지몬 카드 게임 월드 챔피언십 26-27 SEASON 2 에어리어 예선', '2026-12-12T10:00:00+09:00', null, '서울 · 백범 김구 기념관 대회의실', '접수 개시 오전 9시 · 상위 4명 본선 진출 · 스트리밍 진행 https://digimoncard.co.kr/event/56034', now());

commit;
