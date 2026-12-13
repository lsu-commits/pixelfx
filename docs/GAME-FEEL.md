# 타격감(Game Feel) 파이프라인: 커스텀 이펙트 → 타이밍 검증 → 엔진·로블록스·유튜브 출력

pixelfx 위에 얹은 작업 흐름입니다. 모든 숫자는 이펙트 파일 안의 `act`(데이터)에 있고, 엔진·로블록스·영상 출력이 같은 숫자를 읽습니다.

## 1. 커스텀 이펙트 (코드 기반)

| id | 내용 | 조절 파라미터 (`--opts`) |
|---|---|---|
| `melee/thunder-cleave` | 크게 당겼다가 내리치는 전기 참격. 흰 히어로 프레임 2장, 번개가 타깃 발밑에 접지 | `palette`, `sparks`, `radius`(궤적 반경 px), `arc`(휘두르는 각도°), `tilt`(궤적 평면 기울기°), `bolts` |
| `impacts/power-punch` | 주먹 피니셔. 충격파 링 + 속도선 + 스파크 | `palette`, `radius`(충격파 반경 px), `aim`(타격 방향°, -30 어퍼컷 / +30 내려찍기), `lines` |

공통 예약 옵션: `angle`(이펙트 전체 회전, 라디안), `flip`(좌우 반전), `seed`, `light`(발광 세기).

```bash
# 같은 코드, 다른 상황: 불 속성 + 더 큰 반경 + 더 넓은 각도
node tools/render.mjs melee/thunder-cleave --gif --opts '{"palette":["#2a0c10","#5c1414","#a3241a","#e0481c","#ff8a2a","#ffc23d","#fff0a0","#ffffff"],"radius":56,"arc":220,"tilt":35}'
# 사이버 어퍼컷
node tools/render.mjs impacts/power-punch --gif --opts '{"palette":["#041418","#08303a","#0c5260","#108088","#18b4b0","#4ce8d8","#b4fff0","#ffffff"],"radius":32,"aim":-35}'
```

`src/core/color.js`의 `PAL`(fire, ice, electric, volt, poison, holy, shadow, neon, cyber …)을 그대로 palette로 넣어도 됩니다.

## 2. 타격감 3요소 (act의 `hits`)

```js
hits: [{ t: 0.06, stop: 0.14, shake: 0.22, amp: 3, push: 4, skin: "shock" }]
//        적중시각  히트스톱   흔들림 시간 세기px  넉백   피격 색
```

- **준비 동작(wind-up)**: `poses`의 음수 시간 키. 타격 반대 방향으로 당기고, 정점에서 한 박자 멈춤(`-0.1` 키).
- **히트스톱** `stop: 0.14` = 60fps 기준 8프레임, 30fps 기준 4프레임.
- **화면 흔들림** `shake ≥ stop`: 멈춘 동안에도 화면이 떨려야 "렉"이 아니라 "충격"으로 읽힘.
- **넉백** `push`: 음수면 시전자 쪽으로 끌어당김(띄우기·잡기).

## 3. 타이밍 검증

```bash
node tools/check.mjs melee/thunder-cleave      # 원본 검사: 캔버스 이탈, 시드, 성능, 포즈 오류 (멈춤 0.3s 초과 경고)
node tools/feel.mjs melee/thunder-cleave       # 추가 검사: 렉처럼 느껴지는지
node tools/feel.mjs melee impacts moves        # 카테고리 전체
node tools/feel.mjs melee/thunder-cleave --json   # 다른 엔진용 기계판독 출력
```

`feel.mjs` 규칙: 멈춤 0.03–0.20s(0.20 초과 경고, 0.30 초과 실패) · 0.06s 이상 멈춤은 shake가 멈춤보다 길어야 함 · amp ≤ 4px · 무거운 멈춤엔 넉백 · 첫 적중까지 준비 시간 ≥ 0.15s이고 멈춤보다 길어야 함 · 0.5초 안의 멈춤 합 ≤ 0.30s(콤보 끊김 방지) · 전체 중 멈춘 비율 ≤ 25%.

## 4. 엔진용 스프라이트 시트

```bash
node tools/render.mjs melee/thunder-cleave --sheet    # 투명 PNG + Aseprite JSON (Godot/Unity/Phaser 임포터 호환)
node tools/act.mjs melee/thunder-cleave --sheet       # 캐릭터·타깃까지 구운 전체 연출 시트
```

JSON의 `meta.pixelfx.act`에 `windup`, `hits[].freeze/shake/amp/push`가 들어있어 Unity·Godot 코드가 그대로 읽을 수 있습니다.

## 5. 로블록스

```bash
node tools/roblox.mjs melee/thunder-cleave impacts/power-punch     # 이펙트만 (내 캐릭터가 연기)
node tools/roblox.mjs impacts/power-punch --act                    # 연출 전체를 구운 버전 (컷신/썸네일)
node tools/roblox.mjs melee/thunder-cleave --name InfernoCleave --opts '{"palette":[...]}'
```

결과물 `roblox/out/<Name>.png`는 로블록스 이미지 한도(1024×1024)에 맞춰 집니다(넘으면 프레임을 솎고 fps를 낮춤). `<Name>.luau`에는 프레임 격자와 타이밍이 들어 있습니다.

1. PNG를 Creator Hub에 업로드 → `.luau`의 `image = "rbxassetid://…"`에 ID 입력.
2. `roblox/SpriteFlipbook.luau`, `roblox/HitFeel.luau`, 이펙트 `.luau`를 ReplicatedStorage에 넣기.
3. LocalScript:

```lua
local HitFeel = require(ReplicatedStorage.HitFeel)
local fx = require(ReplicatedStorage.FX.ThunderCleave)
local track = animator:LoadAnimation(swingAnim)
HitFeel.attack(fx, {
	tracks = { track },          -- 히트스톱 동안 애니메이션 정지
	anchor = targetRoot,         -- 이펙트가 재생될 위치
	onHit = function(hit) hitRemote:FireServer(target, hit.push) end,
})
track:Play()  -- 애니메이션 적중 프레임을 fx.windup + fx.hits[1].t 초에 맞추기
```

4. 서버 Script: `HitFeel.knockback(targetModel, attackerRoot.Position, push)` (NPC는 서버, 플레이어 대상은 그 플레이어 클라이언트가 물리 소유자).

`HitFeel.SHAKE_STUDS_PER_PX`, `PUSH_SPEED_PER_UNIT`, `MAX_FREEZE`(기본 0.2s 안전 상한)로 게임에 맞게 조절하세요.

## 6. 유튜브 영상

```bash
node tools/youtube.mjs melee/thunder-cleave                 # 1920x1080 mp4, 히트스톱·흔들림 포함
node tools/youtube.mjs impacts/power-punch --shorts         # 1080x1920 쇼츠
node tools/youtube.mjs melee/thunder-cleave --green         # 크로마키용 그린스크린
node tools/youtube.mjs impacts/power-punch --alpha --fx-only   # 투명 ProRes 4444 .mov: 내 영상 위에 이펙트만 합성
node tools/youtube.mjs melee/thunder-cleave --slowmo 4      # 4배 슬로 리플레이 (타격감 해설용)
```

정수배 최근접 확대로 도트가 흐려지지 않으며, 결과는 `records/youtube/`에 저장됩니다.
