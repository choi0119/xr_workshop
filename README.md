# 워크숍 안내 페이지 (Cloudflare Workers)

- public/ : 안내 페이지(index.html, img)
- src/worker.js : 페이지 제공 + 탑승 체크 API(/api/checkin)
- wrangler.jsonc : Worker 설정 (D1, 도메인 xrworkshop.glenn.kr)

## 배포
(D1 데이터베이스 workshop-checkin 은 생성 완료, ID 반영됨)
1. npx wrangler login   (이미 로그인되어 있으면 생략)
2. npx wrangler deploy

## 기록 확인 / 초기화
- 확인: npx wrangler d1 execute workshop-checkin --remote --command "SELECT * FROM checkin"
- 초기화(테스트 기록 삭제): npx wrangler d1 execute workshop-checkin --remote --command "DELETE FROM checkin"

## 틈만나면 비밀번호 입력 (배포 없이)
1. 최초 1회: Cloudflare 대시보드 > kcu-workshop > Settings > Variables and secrets > Add
   Type: Secret, Name: ADMIN_PIN, Value: 원하는 숫자 PIN
2. 페이지 03(부서별 워크숍 장소) > '관리자: 입실 비밀번호 입력'에서 PIN과 비밀번호 입력 후 저장

## 자동 배포
이 저장소의 main 브랜치에 커밋하면 Cloudflare Workers Builds가 자동으로 `npx wrangler deploy`를 실행합니다.

## 스테이징 → 운영 배포 절차
- `staging` 브랜치 커밋 → 스테이징 Worker(kcu-workshop-staging) 자동 배포 → https://xrworkshop-stg.glenn.kr 에서 검수
- 이상이 없으면 `staging`을 `main`에 병합 → 운영 Worker(kcu-workshop) 자동 배포 → https://xrworkshop.glenn.kr
- 스테이징은 별도 D1(workshop-checkin-staging)을 사용하므로 테스트 데이터가 운영에 섞이지 않습니다.
- 스테이징 관리자 PIN은 Worker(kcu-workshop-staging)의 Secret `ADMIN_PIN`으로 따로 설정합니다.
