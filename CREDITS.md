# 샘플 사진 출처

앱에 포함된 샘플 인물 사진은 모두 위키미디어 커먼즈의 자유 라이선스 이미지이며,
포즈 인식 테스트를 위해 크기 조정/크롭만 했습니다. 앱 화면 하단에도 같은 정보가 표시됩니다.

| 파일 | 원본 | 저작자 | 라이선스 |
|---|---|---|---|
| `assets/samples/studio-standing.jpg` | [Lucas Oliveira Miranda.jpg](https://commons.wikimedia.org/wiki/File:Lucas_Oliveira_Miranda.jpg) | Hagataeu | CC BY-SA 4.0 |
| `assets/samples/park-standing.jpg` | [Murtazo Qarshiboyev.jpg](https://commons.wikimedia.org/wiki/File:Murtazo_Qarshiboyev.jpg) | Visola Karshibayeva | CC0 |
| `assets/samples/outdoor-lean.jpg` | [Aardra Padmakumar.jpg](https://commons.wikimedia.org/wiki/File:Aardra_Padmakumar.jpg) | Aitmedia | CC BY-SA 4.0 |
| `assets/samples/arms-up.jpg` | [Ama Ampofo.jpg](https://commons.wikimedia.org/wiki/File:Ama_Ampofo.jpg) | Mr.man622 | CC BY-SA 4.0 |
| `assets/samples/dress-pose.jpg` | [Siuzanna-77.jpg](https://commons.wikimedia.org/wiki/File:Siuzanna-77.jpg) | Iglidan16 | CC BY-SA 4.0 |

CC BY-SA 4.0 이미지를 다른 곳에 다시 쓸 때는 저작자 표시와 동일 라이선스 조건을 지켜야 합니다.

# 폰트

- `assets/fonts/PretendardVariable.woff2` — [Pretendard](https://github.com/orioncactus/pretendard) v1.3.9,
  SIL Open Font License 1.1, © 2021 Kil Hyung-jin. 라이선스 전문은
  [`assets/fonts/Pretendard-OFL.txt`](assets/fonts/Pretendard-OFL.txt) 에 함께 배포합니다.

# 라이브러리 (CDN 런타임 로드)

- [@mediapipe/tasks-vision](https://www.npmjs.com/package/@mediapipe/tasks-vision) 1.0.1 — Apache License 2.0
- Pose Landmarker 모델 (`pose_landmarker_lite/full/heavy.task`) — Google, Apache License 2.0

# 의상 세트 이미지

`assets/outfits/*.webp` 8세트는 이 프로젝트를 위해 **Higgsfield GPT Image 2** 로 생성했습니다
(고스트 마네킹 · 그린스크린 · 2:3 · 2k). 원본은 `assets/outfits/raw/*.png`,
그린 제거와 앵커 추출은 `tools/prep-outfits.py` 가 합니다.

| 파일 | 구성 |
|---|---|
| `white-tee-jeans` | 화이트 크루넥 티 + 인디고 청바지 + 가죽 벨트 |
| `gray-hoodie-jogger` | 오버사이즈 그레이 후디 + 블랙 조거 |
| `navy-blazer-slacks` | 네이비 블레이저 + 화이트 셔츠 + 차콜 슬랙스 |
| `trench-knit-denim` | 베이지 트렌치 + 크림 니트 + 라이트 와이드 데님 |
| `hanbok` | 옥색 저고리(동정·고름) + 다홍 치마 |
| `black-dress` | 블랙 A라인 미디 원피스 + 벨트 |
| `linen-summer` | 라이트블루 리넨 셔츠 + 화이트 탱크 + 베이지 치노 반바지 |
| `burgundy-tracksuit` | 버건디 트랙자켓 + 트랙팬츠 |
