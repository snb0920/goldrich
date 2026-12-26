# 골드리치 분석기

## 파일 구성

- `index.html`: 페이지 구조
- `style.css`: 화면 디자인
- `app.js`: 데이터 관리, 통계, 예측
- `data/`: 라운드별 원본 CSV (당첨번호 원본은 이 폴더에만 보관)
- `build.py`: CSV 검증 및 배포용 합본 CSV 생성
- `.github/workflows/pages.yml`: 자동 배포

## 기존 저장소 업데이트

기존 Goldrich Pages 저장소라면 `index.html`, `build.py`, `README.md`를 교체하고 `app.js`, `style.css`를 추가하세요.
기존 `data/`와 `.github/workflows/pages.yml`은 그대로 유지합니다.
다섯 소스 파일을 한 번에 커밋하면 GitHub Actions가 자동 배포합니다.

## 처음 배포

저장소의 main 브랜치에 모든 소스 파일을 업로드합니다.
Settings → Pages → Source에서 GitHub Actions를 선택하고 Actions 탭에서 Goldrich Pages를 실행합니다.

## 라운드 추가

`data/`에 `goldrich_round10.csv` 같은 새 파일 하나를 올리고 커밋하면 자동 검증 및 배포가 진행됩니다.
CSV 형식: `round,rank,number`.
동일 라운드를 수정할 때는 기존 CSV 파일을 교체합니다.
다른 파일과 같은 라운드 내용이 충돌하면 빌드를 중단하여 잘못된 데이터를 게시하지 않습니다.
기존 1~9라운드 파일은 보관하세요.

## 로컬 개발

프로젝트 폴더에서 다음을 실행합니다.

```sh
python build.py
python -m http.server 8000 --directory dist
```

브라우저에서 http://localhost:8000 을 엽니다.
소스 파일을 수정한 후 `python build.py`를 다시 실행하고 브라우저를 새로고침합니다.
HTML 파일을 더블클릭하면 브라우저의 로컬 파일 접근 정책 때문에 자동 CSV 로딩이 차단될 수 있습니다.
