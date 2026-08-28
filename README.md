# 포즈핏 스튜디오

웹캠이나 사진 속 사람의 **관절을 인식해서 옷을 입혀 보는** 브라우저 앱.
빌드 도구 없이 ES 모듈만 쓰므로 정적 서버만 있으면 바로 돌아간다.

### ▶ 바로 써 보기 — **https://mslopgk.github.io/posefit-studio/**

https 로 열리므로 웹캠도 바로 동작한다. 설치·서버·회원가입 없이 브라우저만 있으면 된다.
모든 추론은 접속한 기기 안에서 돌고 영상·사진은 어디로도 전송되지 않는다.

## 실행 (로컬 개발)

```bash
python tools/serve.py            # http://localhost:8777
python tools/serve.py --host 0.0.0.0   # 같은 네트워크의 다른 기기에도 공개
```

`python -m http.server` 로도 열리지만, 그건 캐시를 끄지 않아서 JS 를 고친 뒤에도
브라우저가 옛 파일을 실행하는 일이 생긴다. 개발 중에는 `tools/serve.py` 를 쓸 것.

> **웹캠은 보안 컨텍스트에서만 열린다.** `localhost` 는 괜찮지만 다른 기기에서
> `http://<IP>:8777` 로 접속하면 브라우저가 카메라를 막는다. 원격에서도 웹캠을
> 쓰려면 https 가 필요하다 (예: `cloudflared tunnel --url http://localhost:8777`).
> 원격 접속자는 카메라 없이 **샘플 사진 / 내 사진 업로드**로 사용할 수 있다.

## 무엇을 할 수 있나

| 기능 | 설명 |
|---|---|
| 입력 | 웹캠 실시간 · 번들 샘플 사진 5장 · 내 사진 업로드 |
| 의상 (실사) | 생성된 고스트 마네킹 의상 8세트를 몸에 정합 |
| 의상 (도식) | 캔버스로 직접 그리는 의상 — 상의 6 / 하의 6 / 원피스 3 / 액세서리 4 |
| 원단 | 무지 · 데님 · 스트라이프 · 체크 · 니트 · 도트, 색 15종 + 직접 선택 |
| 배경 | 원본 · 스튜디오 · 그라디언트 · 단색 · 블러 · 격자 (인물 세그멘테이션으로 오려냄) |
| 인식 정밀도 | 빠름 / 표준 / 정밀 (관절 33점) · **얼굴+손** (553점: 몸 33 + 얼굴 478 + 손 42) |
| 그 밖 | 관절·뼈대 오버레이, 몸통 기준선, 옷 여유(핏) 조절, 웹캠 좌우 반전, PNG 저장 |

모든 추론은 브라우저 안에서 돌고 영상·사진은 어디로도 전송되지 않는다.

## 구조

```
index.html
styles/app.css              디자인 토큰 + 레이아웃 (다크 단일 테마, 액센트 앰버 1종)
src/
  main.js                   오케스트레이션: 소스 → 추론 → 배경 → 의상 → 스켈레톤
  state.js                  설정 스토어 (localStorage 저장, 리스너 격리)
  pose.js                   MediaPipe 래퍼. PoseLandmarker / HolisticLandmarker 를
                            {pose, face, handL, handR, mask} 로 정규화
  sources.js                웹캠 / 샘플 / 업로드를 같은 인터페이스로
  ui/panel.js               옵션 패널을 스키마에서 생성. 옷 버튼은 실제 렌더러로
                            마네킹에 입혀 본 미리보기라 결과와 어긋나지 않는다
  render/
    geom.js                 벡터 · 리본 경로 · Catmull-Rom 스무딩 · 색 유틸
    frame.js                랜드마크 33점 → "옷을 걸 수 있는 몸 좌표계"
    mannequin.js            미리보기용 가상 인물 랜드마크
    skeleton.js             뼈대 / 얼굴 메시 / 손가락 오버레이
    background.js           세그멘테이션 마스크로 배경 교체
    patterns.js             원단 패턴 타일 (몸 기울기에 맞춰 회전)
    outfitImage.js          실사 의상: 앵커 3점 → 몸 3점 아핀 정합
    garments/               도식 의상. cloth.js 가 재봉 도구, 나머지는 옷 정의
tools/
  serve.py                  캐시 없는 개발 서버
  prep-outfits.py           그린스크린 제거 + 앵커 추출 + 매니페스트 생성
test/geom.test.mjs          좌표 계산 단위 테스트 (node --test)
```

### 좌표 단위 규칙

옷 치수는 **가로 = 보정 어깨폭(`gw`), 세로 = 몸통 길이(`torsoH`), 치마 길이 = 다리 길이(`legLen`)**
를 단위로 쓴다. 가로·세로를 한 값으로 묶으면 어깨가 좁은 사람이나 상체가 긴 사람에서
옷이 튀기 때문이다. MediaPipe 어깨 랜드마크는 삼각근 바깥선보다 안쪽에 찍히므로
`WIDTH_CAL`(1.4) 로 보정한 뒤 쓴다.

## 테스트

**단위 테스트** — 좌표 계산(리본 폭, 체인 자르기·재샘플, 몸 좌표계, 색 변환)은
전부 순수 함수로 빼서 node 에서 검증한다.

```bash
node --test test/geom.test.mjs      # 19개
```

**시각 테스트** — 조합 38가지를 실제 렌더 경로(`src/render/scene.js`)로 한 번에
그려서 눈으로 확인한다. 앱과 같은 함수를 호출하므로 테스트 화면과 실제 화면이
어긋날 수 없다.

```bash
python tools/serve.py --allow-snapshot
# http://localhost:8777/test/visual.html 접속
```

- 실사 의상 8세트 / 자세 5종 / 배경 6종 / 도식 의상 8조합 / 관절 오버레이 2종
- 각 칸에 `OK`·`FALLBACK`·`NO POSE`·`NO MASK`·`THROW` 배지가 붙고 상단에 집계가 나온다
- `ARMS`·`LEGS` 배지는 실패가 아니라 "이 자세는 실사 정합이 어긋난다"는 경고다
- `--allow-snapshot` 을 주면 전체를 한 장으로 합성해 `test/snapshots/visual-sheet.png` 로
  저장한다. 파일을 쓰는 기능이라 기본은 꺼져 있고, 프록시·터널을 거친 요청은 거부한다.

## 의상 세트를 새로 만들려면

1. 그린스크린 위의 고스트 마네킹 전신 의상 이미지를 만들어 `assets/outfits/raw/<id>.png` 로 둔다.
   (이 저장소의 8세트는 Higgsfield GPT Image 2 로 생성했다 — 프롬프트 형태는
   `tools/prep-outfits.py` 상단 주석과 아래 참고)
2. `tools/prep-outfits.py` 의 `META` 에 항목을 추가한다.
   - `hemLeg` — 밑단이 골반에서 다리 길이의 몇 배 지점인지 (0.98 = 발목, 0.62 = 무릎 아래)
   - `shoulderSpan` — 이미지 어깨 앵커 폭을 몸의 `gw` 몇 배로 보낼지 (소매 끝단 포함 폭이라 옷마다 다름)
3. `python tools/prep-outfits.py` 실행. 키잉·크롭·앵커 추출·매니페스트가 한 번에 된다.

생성 프롬프트의 핵심은 세 가지다. **ghost mannequin / invisible body** (사람·머리·손 없이
옷만), **strict front view, symmetrical, sleeves hanging down** (아핀 정합이 가능한 자세),
**flat uniform chroma green #00B140, no shadow, no floor** (키잉이 깨끗해야 함).

## 한계

- 실사 의상은 아핀 변환이라 **팔·다리를 따라 휘지 않는다.** 서 있는 자세에서 가장 잘 맞고,
  팔을 크게 올리거나 다리를 벌리면 어긋난다 (화면 아래 HUD 가 알려 준다).
  그런 자세에서는 관절을 따라가는 **도식 의상** 모드가 낫다.
- 얼굴+손 모드의 손 인식은 손이 화면에서 작으면 실패한다. 전신 사진보다
  상반신 웹캠에서 잘 잡힌다.
- 사람 한 명만 인식한다.

라이선스·출처는 [CREDITS.md](CREDITS.md).
