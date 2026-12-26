# 架構文件

> 狀態：草稿 v0.7（2026-11-03）。v0.2（2026-10-12）依 Hoshi 第一輪審查修改；v0.3 把 §4.3、§4.4 換成 v3 引擎 C3 步驟的傷害引擎，§12、§14 加上模擬的行為與效能檢查；v0.4 加上 C5 的無人機與砲台（§4.6）；v0.5 加上 C4 的引擎（§4.7），改寫 §4.3 的 tick 順序與 §12 的效能閘門；v0.6 加上 C6 的天賦網內容管線；v0.7 依 C9（Electron 與 steamworks.js 的技術檢查）改寫 §7 的平台介面，§8 加上 Steam 版的存檔檔案，重寫 §11（殼、bridge、overlay、Auto-Cloud 與 2026-11-03 Windows 的檢查結果），§14 加上 Steam 版的指令與 CI 的守門。

## 1. 技術選型

| 項目 | 選擇 | 備註 |
| --- | --- | --- |
| 語言 | TypeScript（`strict` ＋ `noUncheckedIndexedAccess`） | |
| 打包 | Vite | 網頁版與 Electron renderer 共用 |
| 渲染 | PixiJS v8 | 幾何圖形、粒子、BitmapText 傷害數字 |
| 選單／HUD | DOM 疊在 canvas 上，先不用框架 | 文字清晰、i18n 容易；UI 變複雜再評估 Preact |
| 資料驗證 | zod | 載入時與測試時驗證資料檔與存檔 |
| 測試 | Vitest | 模擬核心、資料驗證、存檔遷移 |
| 程式風格 | ESLint（flat config）＋ Prettier | |
| CLI 執行 | tsx ＋ Node `worker_threads` | 平衡模擬器平行跑 |
| Steam 版 | Electron ＋ steamworks.js | M2 技術驗證 |
| 套件管理 | npm | 單一 package，不用 monorepo |

全部免費、不需要伺服器。唯一雲端服務是 Firebase 免費方案（Spark，沒有綁信用卡，額度用完只會寫入失敗，不會被收費）。

## 2. 目錄結構

```
src/
  core/        Num、數字格式化、seeded RNG、內容摘要、數學工具（純 TS）
  data/        天賦、敵人、波次、昇華的資料檔與 zod schema（純 TS）
    web/       v3 天賦網的內容型別、zod schema、節點 ID 文法、範圍、組網、時鐘佈局、內容驗證、快照與測試 fixture，和 M1 天賦網分開
    fusion/    v3 的融合產生器、覆寫、校準紀錄與係數範圍
    characters/  v3 的四個角色，一個角色一個檔
    outer/     v3 的外盤，一塊外盤一個檔
  sim/         一局的模擬：狀態、系統、固定 timestep（純 TS）
  meta/        局外進度：資源、天賦配點、轉生、昇華（純 TS）
    web/       v3 天賦網的角色進度、價格、購買規則、路徑、外盤揭露與角色局的 build、結算
  save/        存檔：M1 的入口（版本 1）、存檔 v2 的資料層、載入、序列化與版本遷移（純 TS）
  platform/    平台介面與各平台實作（web、steam、portal）
  render/      PixiJS：實體外觀、粒子、傷害數字、鏡頭、展示模式
  ui/          DOM：主選單、結算、天賦網外框、設定、HUD
    web/       v3 天賦網的產生文字、融合名稱、預覽卡、天賦網 SVG 與文字檢查
  i18n/        en.json、zh-TW.json，v3 天賦網的 web.en.json、web.zh-TW.json，型別化的 key
  app/         啟動、場景切換、遊戲主迴圈、平台注入
    replay/    回放（`?replay=`）：用遊戲的 renderer 畫一局 seeded 的局，給融合牆、選角卡、PR GIF 與畫面時間量測
    enemies/   敵人展示格（`?enemies`）：每種 v3 敵人與每個菁英詞綴站成一格，給檢查外形與初次登場橫幅（§10.6）
tools/
  balance/     平衡模擬器 CLI 與 build 策略
    v3/        v3 天賦網的角色工作階段（`--character`）：配點策略、局間的迴圈與 v3 的 CSV；檢查的量測與單一種類的測試波
      checks/  impl §4 的平衡檢查（`npm run checks`）：檢查的計畫與評估、pass／FAIL 報告
  content/     v3 內容的工具：天賦網快照（`npm run snapshots`）
  save/        存檔 fixture 的產生腳本（`npx tsx tools/save/<腳本>.ts --write`，`--check` 只比對）
electron/      main process、preload、steamworks 橋接
tests/         跨模組測試、存檔 fixture
viewer.html    開發用天賦網檢視器（`npm run dev` 的 /viewer.html，不進 build）
clips.html     開發用融合片段牆（`npm run dev` 的 /clips.html，不進 build；§10.5）
```

**純度邊界**：`core`、`data`、`sim`、`meta`、`save` 用獨立的 `tsconfig.sim.json` 編譯，`lib` 不含 DOM，所以碰到 `window`、`document` 會直接型別錯誤。ESLint 再加 `no-restricted-imports`（禁止 import `pixi.js`、`src/render`、`src/ui`、`src/platform`、`src/app` 與 Node 內建模組，資料夾本身與裡面的檔案都擋）、`no-restricted-properties`（禁止 `Math.random`、`Date.now`、`performance.now`）與 `no-restricted-syntax`（禁止動態 `import()`、讀取現在時間的 `new Date()`）。`tsc` 有 `skipLibCheck`，擋不住 `pixi.js` 這類套件，所以 `tests/purity-lint.test.ts` 用探針原始碼確認這些規則一直有效。

## 3. 資料流

```mermaid
flowchart LR
  D[data/*.ts<br/>zod 驗證] --> M[meta<br/>天賦配點、資源、轉生]
  M -->|StatBlock + RuleSpec + 起始波次 + seed| S[sim<br/>一局模擬]
  I[InputFrame<br/>滑鼠或機器人] --> S
  S -->|SimEvents| R[render<br/>PixiJS]
  S -->|RunResult| M
  M --> SV[save] --> P[platform.storage]
  S -->|摘要| A[platform.analytics]
  S -.headless.-> B[tools/balance<br/>CSV]
```

- `meta` 把天賦網與昇華編譯成一個 `StatBlock`（屬性的最終值，加上帶標籤、範圍或條件的修正、觸發與轉換，§4.4）和一組 `RuleSpec`（keystone 規則與參數），連同起始波次交給 `sim` 開一局。v3 的角色局另外帶 `RunConfig.character`（`CharacterRun`：角色 ID 與帶來源、係數的規則 `SourcedRule`，§4.8），這時 `RunConfig.rules` 是空的、招牌攻擊是那個角色的；M1 的局不帶。v3 這一側在 `src/meta/web`：`webBuild` 依 `web.nodes` 的順序收集擁有的節點（招牌攻擊節點除外），沒有縮放的修正把階數併成一筆（`flat`、`increased` 乘上階數，`more` 是 (1 + 值)^階數 − 1），有縮放的照階數重複；觸發與轉換照階數重複（只有在清波當下執行的觸發，也就是只放利息的 waveCleared 觸發（`runsAtClear`），不論階數只放一次，放在第 1 階的位置；B4 的 lead 裁決 23a，§4.4.8 的利息；M1 的 `collectExtras` 也一樣）、發射器只算一次，融合盤的觸發與規則帶那條融合的係數，規則每條只放一次、不照階數重複。`webRunConfig` 把它包成 `RunConfig`，連同開局時錢包的碎片（`WebRun.walletShards` → `RunConfig.walletShards`，就是 `settleWebRun` 結算時讀的那個錢包；C6b.3，lead 的 G3；沒加權，E17 的 `walletWeight` 只在 `sim` 裡給 `shardsHeld` 用，§4.4.5），`webStartWave` 讀這輪轉生的最遠波次（`cycleBest`），一局結束走 `settleWebRun`（同一個 `settleRun`，另外更新歷來最遠波次 `bestWave`；E17 起這局的利息池 `RunResult.interestShards` 和這局的碎片一起加進錢包，§4.4.8 的利息）。跳波補償由 `meta` 在結算時依期望掉落計算，`sim` 只回報有沒有清掉起始波次。
- v3 的購買規則也在 `src/meta/web`：`canBuy` 依十二列的順序回傳第一個不通過的理由（`BUY_REASONS`），`buy` 把價格從錢包移到 `spent`。要碎片的節點各走三條成長曲線之一（`PRICE_CURVE_OF`；★ 只收核心、昇華節點只收迴響），買幾次的總價是封閉式，和購買順序無關，所以 `refundNode`、`refundPreview` 與 `legalize` 退回的都是兩個封閉式的差（最多退到 `spent`），`refundAll` 整筆退回 `spent`。外盤揭露（`revealedOuters`）由歷來最遠波次算出來，不另外存。角色與帳號的進度（`CharacterProgress`、`AccountProgress`）是不可變的值。角色的進度 C8 起存進存檔 v2：`src/save/profile.ts` 讀寫，`src/app/profileStore.ts` 的 `ProfileStore` 存到槽位（§8）；帳號的進度不另外存，由存檔裡的奇點旗標算出（`src/save/account.ts` 的 `accountProgress`）。
- 價格倍率（E17，★守財奴，gd:503「天賦節點價格 +50%」）：節點可以帶 `priceFactor`（`WebNode.priceFactor`，用 `src/data/templates.ts` 的 `priceFactor(spec, 1.5)` 寫；V1 只收大於 1 的有限值，見下）。角色擁有帶倍率的節點時，那個角色的網上每個節點下一級的碎片價格是曲線價格 × F，F 是那個角色擁有、帶倍率的節點的倍率乘積（`boardCounts` 照網的順序乘出 `BoardCounts.priceFactor`，一個擁有的節點算一次；沒有就不放這個欄位，`priceOf` 也就不乘，所以沒有倍率的網和以前一模一樣）。核心與迴響不乘；帶倍率的節點自己在擁有之前照原價（×1），★ 本來就不收碎片。`buy` 把乘過的價格記進 `spent`。退點照 Hoshi 2026-11-06 對第 25 項的回答「照原價退」：`canonicalCost` 不乘倍率，所以 `refundNode`、`refundPreview` 與 `legalize` 退回的是沒乘倍率的兩個封閉式的差（最多退到 `spent`），倍率多收的部分留在 `spent`，`refundAll` 才連同其他一起退回；退掉帶倍率的節點本身只退它自己的價格（★ 是 3 核心），之後的價格回到沒有它的倍率。倍率必須大於 1（lead 裁決 25c）：退點退的是沒乘倍率的價格，倍率小於 1 時買了再退會退得比付的多，反覆買退就把 `spent` 變成錢包裡的碎片；等於 1 什麼都不做。要做打折的節點得記下每一級實際付了多少（存檔欄位），那是另一個裁決。讀下一次購買價格的地方都經過 `priceOf`：`canBuy` 用它算好的 `boardCounts`，`nextPrice` 重新數一次，其他地方都呼叫這兩個：`buy`、`planPath` 與 `buyPath`、`invest.ts` 的審計購買（`auditBuy`：錢包先補上 `nextPrice`，再 `canBuy`、`buy`）、`buyable.ts`、`sample.ts`、回放的 build（`src/app/replay/build.ts` 的 `auditPurchase`）、平衡模擬器的拜訪與策略（`tools/balance/v3/visit.ts` 的 `check` 與 `buy`、`strategies.ts` 的 `cheapestOf`、`savesForShards` 與每碎片收益、`session.ts` 的中心 ★ 價格）、`tools/balance/v3/checks/boards.ts`、`tools/save/fixtureV2.ts`，以及天賦網面板的節點說明（`src/ui/v3/model.ts` 的 `planClick`、`nodeTip` 與碎片不足時的價格）。退點的預覽（`refundPreview`：說明裡的「右鍵退點，返還 …」與槽位列）和存檔的守恆檢查（`src/save/testing.ts` 的 `conservationIssues`）讀不乘倍率的 `canonicalCost`。存檔格式不變：倍率是內容，`CharacterProgress` 沒有新欄位，倍率多收的部分只是 `spent` 裡較大的數字，載入時的 `legalize` 不會退它（合法的配點什麼都不掉）。節點說明在最後多一行「擁有時：天賦節點的碎片價格 +50%（退點只退原價，多付的在全部洗點時退回）」（`web.priceFactor`，倍率減 1 寫成帶正負號的百分比，1.25 是 +25%；括號裡說明退點怎麼算，免得退得比付的少看起來像 bug，lead 裁決 25d），手寫說明旁邊也照樣產生，手寫說明不必引用它。
- `sim` 每個 tick 產出 `SimEvents`（擊中、暴擊、點燃、連鎖、死亡、掉落）。`render` 只讀狀態和事件，不改狀態。
- 一局結束時 `sim` 回傳 `RunResult`（最遠波次、各類與各來源的傷害統計、掉落、E17 的利息池、計數器），`meta` 結算資源後存檔。
- 平衡模擬器直接呼叫 `meta` 與 `sim`，不載入 `render`、`ui`、`platform`。

## 4. 模擬核心

### 4.1 固定 timestep

- 固定 60 tick／秒（`dt = 1/60`）。瀏覽器用累加器迴圈，畫面以兩個 tick 之間插值。
- 遊戲加速（2x）就是每個畫面多跑幾個 tick，不改 `dt`。
- headless 時不等待，直接連續跑 tick。

### 4.2 可決定性

- 保證範圍：**同一個 build、同一個 seed、同一串 `InputFrame`，結果一致**。不保證跨版本或跨 JS 引擎，所以不做重播檔。
- RNG：自寫的 sfc32（約 20 行），每個子系統一條獨立的 stream（`spawn`、`split`、`combat`、`drops`、`trigger`、`effects`、`affixes`），由主 seed 衍生。改掉落邏輯不會讓生怪順序跟著變，調數值時比較曲線才有意義。觸發的機率在派發時從 `trigger` 擲，效果造成的擊中從 `effects` 擲，所以加一個觸發不會改變 `combat` 的序列。分裂子怪的位置走 `split`：分裂的次數與時機取決於戰鬥，如果共用 `spawn`，改傷害就會讓後面每一波的生怪跟著變。菁英的詞綴只從 `affixes` 抽（C7.6，每個詞綴一個數字），增殖子怪的角度和分裂一樣走 `split`，所以改詞綴表不會動到生怪或分裂的序列。
- 實體用遞增整數 ID；只迭代陣列與 `Map`（插入順序固定），不依賴物件 key 的列舉順序。

### 4.3 狀態與系統

- 不用 ECS 框架。實體是物件陣列＋物件池（避免 GC 抖動）。附近目標查詢走均勻空間格（`src/sim/grid.ts`，`docs/v3/implementation-plan-v3.md` §2.3）：格子 128，場地 15 × 9 格外多一圈，更遠的夾到最外圈；每 tick 敵人移動後重建（計數排序寫進 typed array，實際排序延到當 tick 第一次查詢，沒有查詢的 tick 不花成本；敵人少於 128 隻時不排序，查詢直接線性掃描，實測比較快）。投射物選目標、連鎖、瘟疫擴散都查格子，結果和原本的線性掃描完全一樣：同距離取陣列裡較前面（ID 較小）的；同一 tick 後來才加入的敵人（分裂子怪）每次查詢另外線性掃；死掉的留在格子裡、查詢時跳過。`push` 效果推動了敵人時當場再重建一次（`src/sim/effects/execute.ts`），同一 tick 之後的查詢就在新的格子找到它們；排序一樣延到下一次查詢，所以推動之後只有第一個查詢排序，後面的查詢共用那次排序；沒有推動任何敵人的 `push` 不重建；E15 的 `pull` 也一樣，拉動了敵人才當場重建，沒拉動就不重建。這刻意和 impl §2.15 的「同一 tick 裡被熱浪推開的敵人，下一 tick 才更新格子」不同（C4 設計 D27）：格子的每個查詢都要和線性掃描的結果相同，而從 rebuild 之後的第一個查詢到下一次 rebuild，來源裡的實體不能移動（`src/sim/grid.ts` 開頭的約定）；等到下一 tick 才更新，推動之後的查詢就會在舊的格子找被推過的敵人。重建是延後的，推動之後真的有查詢才多花一次排序。
- 每個 tick 依序跑系統，每個系統一個檔案（`src/sim/systems/`，2026-10 從 `simulation.ts` 拆出，行為不變；順序在 `simulation.ts` 的 `step()`）：`input → spawn（含 waveStart 觸發）→ enemyAI（只在 v3 局：再生、衝刺者、寶藏怪、射手與召喚者，走完名單之後是敵人子彈，見下面的敵人 AI）→ movement（冰冷減速、凍結、流血的移動計數、地面區域的減速、E2 神經毒的毒層減速；v3 的敵人走敵人 AI 留下的步長）→ grid（重建空間格）→ globals（C6b.3：縮放讀持有碎片或光環內敵人數的局，以及 E2 用到 `targetIs` 條件的局，寫這個 tick 的值，見 §4.4.8 的每 tick 變數）→ contact（荊棘、角色的防禦、heroHit、contact 觸發、生命回復）→ emitters（保留連擊層數或有增益效果的局先跑連擊步驟，見 §4.4.8 的連擊；接著跑到期的延遲重複攻擊（C6b.4，§4.7.10）；再來是招牌攻擊與授予的攻擊，之後是規則模組的 tick hook）→ drones（無人機與砲台，§4.6）→ projectiles（命中、連鎖、熔岩彈落地、擊殺當下結算）→ segments（線段）→ zones（地面區域）→ ailments（持續傷害、ailmentTick 觸發）→ effects（到期的 periodic 觸發，再跑佇列裡的效果）→ death（派發待處理的擊殺觸發、壓縮陣列）→ waveControl（記錄清掉的波次，每個發一次 waveCleared，E17 的利息在這裡當場付）→ runEnd`。emitters 到 effects 只在角色活著時跑。C4 加的細節：
  - contact：處理的敵人數在進入時固定（荊棘殺死的敵人分裂出的子怪下一 tick 才碰到）。每隻依 ID 先吃每個荊棘發射器的一擊；被荊棘殺死的只派發 contact，活著的才經過 `damagePlayer` 扣生命（接觸傷害在 v3 局先乘上敵人紀錄 `Enemy.v3` 的 `contactMult`：C7.6 的狂暴在半血以下是 2，其他敵人都是 1，M1 的局沒有紀錄、不乘；`damagePlayer` 見下面的角色的防禦），再漏怪、（C6b.2）保留連擊層數的局把層數減半、發 heroHit 與 contact。所有接觸結算完，角色還活著就回復生命，最後寫這個 tick 的 `playerLifeFrac`（§4.7.8）。C7b 的兩個接觸掛鉤在原本那個 `enemy.v3 !== null` 判斷裡（`touchV3`），M1 的敵人不多任何判斷：吃完荊棘還活著的 v3 敵人，`DASHING` 而且 `dashRepel > 0` 時走拒馬，否則是 Boss 而且 `bossHoldSec > 0` 時走荊棘纏繞，兩者都在接觸當下發 contact、不扣生命、不漏怪；被纏住的 Boss 不再進接觸判斷（見下面敵人 AI 的拒馬與荊棘纏繞）。
  - emitters：依 `ctx.emitters` 的編譯順序，第 0 個是招牌攻擊（volley、lob、fan 或 arc；蜂巢的 swarm 是 `drone` 種類，在 drones 階段跑），之後是授予的 strike、aura、orbit，依 `compileBuild` 去重後的順序，不依種類分組；`EMITTER_STEPS` 是 `null` 的種類（thorns、segment、drone）由自己的階段跑。招牌攻擊每次計數的攻擊之後，接著跑等它的重複攻擊（§4.7.10）。
  - projectiles：M1 齊射的追蹤投射物與投射物池的子彈依 ID 合併成一個順序：直線子彈的碰撞（含冰錐扇一輪的主要命中與連鎖）、追蹤子彈的抵達、熔岩彈落地（擊中 → 主要命中的連鎖 → `explosion` 事件 → explode → 火地）。最後壓縮投射物池；齊射的投射物照舊到 death 才壓縮。副彈會分裂的局（◆子母彈或分裂的階，E10b），壓縮之後再依擊中順序射出這個階段記下的分裂子彈（`spawnSplits`，§4.7.8）。
  - segments 與 zones 在 projectiles 之後、ailments 之前，命中都當下結算。`src/sim/systems/segments.test.ts` 用同一個 tick 的熔岩彈落地、線段判定與區域脈衝確認事件順序是 explosion → 線段的 pulse → 區域的 pulse。
  - 擊殺照舊當下結算（§4.4.8），步驟 2 之後多了 2b（toSplitChildren，§4.7.12）；待處理擊殺帶著 detonate 要的剩餘值（§4.7.11）。v3 局的洋蔥在兩個致死判斷先打碎一層外殼，還有外殼時不算擊殺（見下面的洋蔥，C7.7）。
  - 各步驟在傷害引擎裡做什麼見 §4.4 與 §4.7，無人機見 §4.6，敵人 AI 與敵人子彈見下面的敵人 AI（C7.4a、C7.4b）。
- **角色的防禦**（C7.2，C7 設計 §2.2，`src/sim/systems/contact.ts`）：三個不分範圍的屬性 `contactDamageTaken`（基礎 1，接觸傷害的倍率）、`lifeRegen`（基礎 0，每秒回復最大生命的比例）、`extraLives`（基礎 0，每局能復活幾次，只算整數部分），加上效果 `shield {lifePct, capPct?}`：護盾增加 `lifePct` × 最大生命，總量最多 `capPct` × 最大生命（沒寫就沒有上限），已經超過上限的護盾維持原樣（◆波次護盾寫 `{lifePct: 0.2, capPct: 0.2}`，每波補回 20%，不會累加）。護盾記在 `PlayerState.shield`（從 0 開始）。waveStart 的護盾在 effects 階段才執行，所以從下一個 tick 起才擋傷害。
  - `ctx.sys.defence`（`PlayerDefence`：`contactTaken` = `max(0, contactDamageTaken)`、`regenPerTick` = `max(0, lifeRegen × maxLife × DT)`、`livesLeft`）由 `createPlayerDefence(values, maxLife, hasShieldEffect)` 建立，`maxLife` 是 `flags.maxLife` 套用之後的值。下限 0 照 lead 對 C7.2 的裁定（C7.4b 加上）：加總超過 −100 % 的 increased 修正不會讓接觸回血，負的 `lifeRegen` 不會扣血。三個屬性都在基礎值、編譯後的 build 任何地方都沒有 `shield` 效果時是 `null`，所以 M1 的局一定是 `null`。
  - `damagePlayer(ctx, enemyId, type, amount, cause, bulletId)` 的 `cause` 是 `CONTACT`（0：接觸，`bulletId` 是 −1）或 `BULLET`（1：射手的子彈 `bulletId`，C7.4b，見下面的敵人 AI），兩種都有兩條路。**快速路徑**（`defence === null`）就是原本的幾行：生命減 `amount`（最少 0）、記進表（接觸是 `ctx.taken[type]`，子彈是 `ctx.sys.bullets.takenBy[type]`）、生命歸 0 時設 `killedBy`、發 `playerHit`（子彈發 `bulletHit`）。`removeEnemy` 不發事件，所以 `playerHit` 移到它前面，事件的順序與數值都和 M1 一樣；M1 每次漏怪多兩次判斷（`enemy.v3` 與 `defence`）與一次函式呼叫，C7.4b 再多兩個參數與兩次 `cause` 的判斷（選表、選事件），每 tick 多一次回復的判斷。
  - **完整路徑**依序：乘 `contactTaken`（只有接觸）；護盾吸收 `min(shield, 傷害)`，有吸收才發 `shieldAbsorbed {amount, shieldLeft}`；剩下的扣生命；記錄（`hits` +1、`damage` 加剩下的，致命一擊照樣全額）；生命歸 0 而且還有 `livesLeft` 時，`livesLeft` −1、生命回到 `REVIVE_LIFE_FRAC`（0.5）× 最大生命，不設 `killedBy`，runEnd 看到的角色是活的，否則生命歸 0 才設 `killedBy`；接著發 `playerHit`（子彈是 `bulletHit`；`damage` 是剩下的，`lifeLeft` 是復活之前的生命，致命一擊是 0），有復活再發 `revive {lifeLeft, livesLeft}`。被護盾全部吸收的接觸照樣漏怪，發一個 `damage` 為 0 的 `playerHit`，所以 `leaks` 還是等於 `playerHit` 的數量；`damageTaken` 是穿過 `contactTaken` 與護盾、到達生命的傷害（致命一擊照樣全額）。
  - **回復**在所有接觸之後、`playerLifeFrac` 之前，只在 `defence !== null` 而且生命 > 0 時跑：`life = min(maxLife, life + regenPerTick)`。沒有復活次數的死亡那個 tick 不回復，生命留在 0 給 runEnd。
  - **子彈**（C7.4b）照樣經過護盾、扣生命、`killedBy` 與復活，只是不乘 `contactTaken`（`contactDamageTaken` 只管接觸），記在 `ctx.sys.bullets.takenBy`，發 `bulletHit {bulletId, enemyId, enemy, damage, lifeLeft}`（全部被護盾吸收也發，`damage` 是 0）。子彈不是漏怪：不算進 `leaks`、`damageTaken` 與 `damageTakenBy`，不設 `rec.leaked`，也不移除射手。`RunResult.bulletTakenBy` 在 `damageTakenBy` 旁邊：依射手的種類記打中的子彈數與到達生命的傷害，每個種類都有（M1 的局全是 0），是 runEnd 時從 `takenBy` 複製的新物件。
- **敵人上限**（C7.5，C7 設計 §2.3，`src/sim/systems/spawn.ts`）：v3 局同時最多存活 `data.waves.v3.enemyCap` 隻（v3 的波次表是 400，初始值），開局時讀一次，放在 `ctx.sys.enemyAi.cap`；沒有 `v3` 區塊的表（M1、測試與壓力測試的表）是 `Infinity`，執行的就是原本的程式。
  - 存活數 `aliveCount(ctx)` 是 `ctx.open` 每個波次紀錄的 `alive` 加總：`addEnemy` 加一、`removeEnemy` 減一，活著的敵人所屬的波次一定還開著，所以 tick 裡任何時候都準確。
  - spawn 階段的 `releaseEnemies` 每個 tick 算一次空位（上限減存活數），照 `ctx.open` 的順序（舊的波次先）、波次裡照佇列順序放出到期的敵人，每放一隻空位減一。空位用完時，那個波次與之後每個開著的波次到期但還沒放出的敵人（`[max(released, delayed), due)`）記進 `enemyCapDelayed`，再把 `WaveRecord.delayed` 設成 `due`，所以每隻不管等多久只記一次。等著的敵人真正放出時才抽生成角度，生成 stream 的抽取照放出的順序。
  - 敵人生成的敵人（C7.5 的分裂子怪、C7.4b 的召喚、C7.6 的增殖與 C7.7 的洋蔥噴出）先抽角度，再經過 `spawnOrSkip(ctx, def, rec, ux, uy, dist, origin?)`：存活數已經到上限就不生，`enemySpawnsSkipped` 加一（L4）。所以 stream 的位置不看場上有多少敵人，「存活 ≤ 上限」是不變量。
  - 還有敵人沒放出的波次（`released < queue.length`）不算清掉；波次計時照樣開下一波，不會卡住；`checkRunEnd` 的 `waveCap` 結束要等每個開著的波次都清掉。
  - M1 多付的成本：`releaseEnemies` 每 tick 一次 `cap === Infinity` 的判斷、每放一隻一次比較與一次遞減（`Infinity` 減一還是 `Infinity`），會分裂的敵人每次 `split` 一次判斷，之後是原本的迴圈。
- **護盾與堅甲**（C7.3，C7 設計 §2.4，`src/sim/combat/defend.ts`）：v3 局的敵人在紀錄（`Enemy.v3`）裡帶 `defence`（`SHIELDED` 1、`ARMOURED` 2）與 `blockPct`：盾兵的 `shield` 行為給 `SHIELDED` 與它的 `blockBelowPct`（0.15），其他種類都是 0 與 0；`ARMOURED` 是 C7.6 的堅甲，生成時從抽到的詞綴加上（見下面的菁英詞綴）。
  - 位置：`hitWithPayload` 與 `hitPulse` 在受傷倍率與 `modifyDamage` hook 之後、`applyHitDamage` 之前，多一個判斷 `enemy.v3 !== null && enemy.v3.defence !== 0`。M1 的敵人沒有紀錄，每次擊中只多這一次判斷，判斷之後的路和原本逐句相同。過了判斷才讀 `bypassOf`：酬載的 `bypass` 位元（`coinHit` 的 `ignoreShield`、`ignoreArmour`：`IGNORE_SHIELD` 1、`IGNORE_ARMOUR` 2），加上這次擊中暴擊之後那一列的 `ignoreShield`、`ignoreArmour` 大於 0 的位元；所以帶 `[crit]` 的破甲只在暴擊時無視堅甲，帶 `[chain]` 的破盾電弧只在連鎖跳無視護盾。
  - `defend` 的規則：沒有轉換的擊中是一段，有轉換的是 `ctx.hitParts` 的各段，每段乘 `amount / parts.total`（受傷倍率與 hook 對每段一樣；`parts.total` 是 0 時，hook 給的傷害全算第一段，和統計一樣）。持續傷害種類的段（轉成燃燒、毒、流血的）兩種防禦都不管。護盾：擊中種類的段嚴格小於 `blockPct × 最大生命` 就變成 0，在堅甲之前判斷（L8）；堅甲：通過的擊中段 × `ARMOUR_TAKEN`（0.5）。有轉換的擊中把每段落下的值寫回 `parts.amount` 與 `parts.total`，統計照落下的值逐段記。全部擋下（回傳 `null`）要三個條件同時成立：護盾生效（有 `SHIELDED`、沒有 `IGNORE_SHIELD`）、沒有持續傷害種類的段、每段都落下 0（R2）；所以 0 傷害的擊中種類擊中打在生效的護盾上也是全部擋下（§2.4 的邊界情形）。只有堅甲永遠不會全部擋下：沒有護盾或護盾被無視時，0 傷害的擊中落下 0，和打在沒有防禦的敵人身上一樣，有 `hit` 事件與觸發、照常施加擲中的異常狀態，沒有 `hitBlocked`。帶持續傷害種類的擊中（沒有轉換的燃燒、毒、流血種類擊中，或有持續傷害段的轉換擊中）打在護盾上也不算全部擋下，落下多少就是多少，0 也一樣。部分擋下的轉換擊中照樣造成落下的傷害、照常施加異常狀態。暴擊用乘過暴擊倍率的值比，連鎖的每一跳各自判斷，荊棘、碎裂與無人機的擊中一樣會被防禦；燃燒、毒、流血的每一步（`dealDot`）不經過 `defend`（gd:53）。
  - `blockedHit`：全部擋下的擊中不扣血、不記統計、不發 `hit` 事件、不更新 `maxHit`、不派發 hit／crit 觸發與 `onHit`；脈衝的擊中也不算進脈衝的統計，不跑安靜派發。它設 `hitMark`（連鎖不會跳回這隻），不是脈衝的擊中發 `hitBlocked {targetId, x, y, amount, crit}`（`amount` 是受傷倍率與 hook 之後的傷害）。點燃擲中的燃燒照樣施加（`applyHitBurn`，脈衝裡經過 `applyPulseBurn`；L1）；毒與流血只在該異常狀態自己那一列（暴擊時是暴擊的列）的 `ailmentOnBlock` 大於 0 時施加，所以帶 `[poison]` 的滲透只讓毒過去；感電與冰冷一律不施加。擲骰都在防禦之前，也不多擲，所以酬載的 stream 位置和落下的擊中一樣；觸發的 stream 不一樣：擋下的擊中不派發 hit／crit 觸發，機率小於 1 的觸發就少擲一次。
  - 回傳值（R1）：`hitWithPayload` 與 `hitPulse` 只在跑了 `blockedHit` 時回傳 `false`，其他路徑都回傳 `true`：M1 的擊中、沒有防禦的敵人、落下或部分擋下的擊中、致死的擊中。擊中之後加的四個感電先看回傳值，全部擋下就不加：`jumpHit` 的 `shockOnHit`、`chainBolt` 第一下的 `shockStacks`、落雷對目標的 `shockStacks`、線段每一下的 `shockStacks`。不變的有三處：被擋下的連鎖跳照樣發 `raiseChainJump`（跳已經發生，連鎖從被擋下、已設 `hitMark` 的敵人繼續）；區域脈衝迴圈在 `hitPulse` 之後的區域條款（異常條款、冰冷、緩速、標記）屬於區域、不屬於它的擊中，倍率 0 沒有擊中時也套用，所以脈衝擊中被擋下的護盾敵人照樣吃到；其他呼叫者都不看回傳值，包括落雷的範圍擊中、`aura.ts` 與無人機。
  - 三個 scoped stat 都是基礎 0、格式 number：`ignoreShield`、`ignoreArmour`、`ailmentOnBlock`。C7.6 在 `defend` 裡加了元素護盾（`WARDED` 與它的計數器）與守護（見下面的菁英詞綴）；C7b 的集火在裡面合併門檻（下一項）。
  - **集火**（C7b，C7 設計 §2.10，gd:491「0.2 秒內打中同一隻的多發合併計算護盾門檻」，lead 的 W8）：不分範圍的屬性 `shieldPoolSec`（基礎 0，B3 寫 0.2），窗口是 `ctx.sys.enemyAi.poolTicks` = `round(shieldPoolSec × 60)`（12 tick；不大於 0 時是 −1，關閉）。敵人紀錄多 `poolStart`（−Infinity）與 `poolSum`（0），在紀錄唯一的字面值裡，所以每份紀錄都有。護盾生效時，每個不是持續傷害種類的段：到達時離 `poolStart` 不超過窗口就把它的值（護盾比的值，堅甲之前，L8）加進 `poolSum`，否則從自己重新開始（`poolStart = now`、`poolSum` = 它的值）；護盾比的是 `poolSum`。所以合計到門檻的那段落下，之前擋下的照樣擋下；落下不重設池子，窗口裡之後的段也落下。有轉換的擊中依段的順序加；持續傷害種類的段不進池子。`landedPart` 保持純函式，多收一個 `compared`（段自己的值，或池子的合計）。護盾被無視（`IGNORE_SHIELD`）或沒有護盾時不碰池子。判斷只在護盾生效的路上，M1 的敵人沒有紀錄，不多付。
- **敵人 AI**（C7.4a、C7.4b，C7 設計 §2.5、§2.6，`src/sim/systems/enemyAi.ts`、`bullets.ts`）：v3 局（`ctx.sys.enemyAi.enabled`，`step` 建立時讀一次）每個 tick 在 `releaseEnemies` 之後、movement 之前跑一次 `stepEnemyAi`，所以看得到這個 tick 放出的敵人，而且在這個 tick 的任何擊中之前。它只抽召喚的角度（`split` stream，見下面的召喚）。
  - **名單**：`ctx.sys.enemyAi.list` 是每個 tick 有事要做的敵人：紀錄有 AI 行為（`ai` 不是 `AI_NONE`：衝刺者、寶藏怪、射手與召喚者）、`regen > 0`（再生者與 C7.6 的再生菁英）或帶 C7.6 的狂暴。三個條件在 `addEnemy` 裡一次判斷、只接一次，所以同時帶再生與狂暴的菁英在名單裡只有一筆。`addEnemy` 在生成的最後把牠接到尾端，敵人 ID 遞增，所以名單照 ID 排序。步驟先把 `chargeStartCount` 歸 0，再照名單走一遍，同時就地壓縮掉死掉的（被殺、漏怪或逃走），所以死掉的敵人不會行動；走的途中加入的（有事要做的召喚子怪）接在留下的後面，順序不變。C7b 的荊棘纏繞在接觸階段把被定住的 Boss 依 ID 插進名單（下面的荊棘纏繞）。
  - **凍結**（`frozenUntil > now`）：計時暫停（`stateUntil` 與 `nextAct` 各加 1；還沒上膛的 `nextAct` 是 `Infinity`，加 1 還是 `Infinity`），不做行為，但照樣回血；沒凍結的先回血、再做行為。C7 設計 §2.5 的步驟 (a) 寫凍結的直接跳到下一個，和同一節的邊界情形「凍結時照樣回血，凍結生機減少它」矛盾；照 lead 的 W4 以邊界情形為準（gd:125 用凍結生機對付再生者，不是靠凍結）。
  - **回血**（gd:692）：`regen` 是紀錄從 `regen` 行為讀的每秒比例（再生者 0.08；C7.6 的再生菁英在生成時讀同一份資料裡再生者的比例）。帶著燃燒時不回（gd:53；和 `targetHas: 'burn'` 同一個判斷，燃燒記錄與分桶環都算）；否則 `r = max(0, regen × enemyRegen)`、`hp = min(maxHp, hp + maxHp × (r × DT))`（Num）。`enemyRegen` 在 `regenRow` 讀：中心、不帶標籤的那一列（`table.row(rowKey(0, 0))`，v3 局開局時建一次，M1 的局是 −1），`ev.target` 是回血的敵人、`ev.chainJump` 是 0，所以帶 `when` 條件的 more 修正相乘（凍結生機 −0.8、凍瘡 −0.6、抗凝 −1）；倍率是負的時候 `max(0, …)` 讓它不會倒扣。
  - **衝刺者**（gd:693）：走到 `chargeDist`（420）以內就停下蓄力（`CHARGING | STOPPED`、步長 0、`stateUntil = now + round(chargeSec × 60)`，0.6 秒是 36 tick），發 `dasherCharge`，記進 `chargeStarts`（C7/F25：存的是這個 tick 開始蓄力的衝刺者，C5b 的攔截守衛在同一個 tick 的 drones 階段讀）；蓄力沒凍結的時間過完就衝刺（`DASHING`，取代前兩個位元），步長是 `baseStep × dashMult`（4 倍），發 `dasherDash`，一直衝到接觸（和其他敵人一樣漏怪；C7b 的拒馬見下一項）或死掉。減速在 movement 照樣縮放衝刺；推開不改狀態，所以被推開的衝刺者從比較遠的地方衝過來。
  - **拒馬**（C7b，C7 設計 §2.10，gd:468，lead 的 W3，`contact.ts` 的 `repel`）：不分範圍的屬性 `dashRepel`（基礎 0，B4 寫 80；`ctx.sys.enemyAi.dashRepel`）。接觸時吃完荊棘還活著、狀態是 `DASHING` 的 v3 敵人：先發 contact 觸發（條件看到接觸當下的牠），再 `dist += dashRepel`、位置照方向重算、狀態回到 0（走進）、步長回到 `baseStep`，重建格子（和推開效果一樣，這個 tick 之後的查詢看得到新位置）；不經過 `damagePlayer`、不漏怪、不移除、不減半連擊層數、不發 heroHit。`stateUntil` 不動，下一次蓄力自己會設，所以牠走回 `chargeDist` 以內就再蓄力、再衝刺。荊棘的 ×3 是資料：B4 在荊棘的酬載寫 `damage more 2` 加 `when: [{ targetState: 'dashing' }]`；荊棘在接觸時打，衝刺者那時還是 `DASHING`，條件成立。C7.4a 的交接寫拒馬讀 `targetState` 的 `STOPPED`，和程式不符：`STOPPED` 只在蓄力時帶（`CHARGING | STOPPED`），衝刺時被 `DASHING` 取代。被荊棘打死的照舊只發 contact；`dashRepel` 是 0 時照舊漏怪。
  - **荊棘纏繞**（C7b，gd:467，lead 的 W4，`contact.ts` 的 `entangle` 與 `stepHold`）：不分範圍的屬性 `bossHoldSec`（基礎 0，B4 寫 1），`ctx.sys.enemyAi.holdTicks` = `round(bossHoldSec × 60)`（不大於 0 時是 −1，關閉）。接觸時吃完荊棘還活著的 Boss（`EnemyDef.boss`，有紀錄；拒馬先判斷）發一次 contact 觸發，然後被定住：狀態只剩 `ENTANGLED`（32，取代原本的位元；不叫 HELD，那是持有異常狀態的名字）、步長 0、`stateUntil = now + holdTicks`，不移除；不在名單裡就用二分搜尋依 ID 插進名單。定住的期間接觸判斷跳過牠；敵人 AI 步驟在回血與狂暴之後改跑 `stepHold`、不跑行為：每 `HOLD_ROUND_TICKS`（15）tick 一輪荊棘（和接觸時同樣的荊棘擊中），接觸在 t 時輪次是 t、t + 15、t + 30、t + 45，t + 60 沒有；到 `stateUntil`（t + 60）而角色活著時，經過 `damagePlayer` 扣接觸傷害（× `contactMult`），再照接觸的尾巴漏怪（`leak`：`rec.leaked`、移除、保留連擊層數的局減半、heroHit，然後 `releaseAilments`），不發第二次 contact。定住時被殺的不扣生命、不漏怪、沒有 heroHit。凍結照凍結分支把 `stateUntil` 加 1、不跑 `stepHold`，所以輪次與放開都往後延。每輪與放開之前重建格子（上一個 tick 的壓縮讓它過期，擊中與 heroHit 的觸發會查）。
  - **寶藏怪**（gd:691，C7/F11）：走到 `orbitDist`（480）以內就繞著角色轉（`ORBITING`），繞 `orbitSec`（8 秒）沒凍結的時間：每個 tick 步長 0，方向 `(ux, uy)` 轉 `baseStep × (1 − enemySlow) / orbitDist` 弧度（`orbitTurn`，`enemyRecord.ts`），距離不變，所以流血的移動計數由它自己記（轉角是 0 的 tick 不記）；被推到 `orbitDist + STOP_SLACK`（4）以外時，那個 tick 改成走回來、不轉。時間到了就逃走（`FLEEING`）：`escapeDist` 用 `spawn.ts` 生成距離的公式 `min((半寬 + 半徑) / |ux|, (半高 + 半徑) / |uy|)`，步長是 `−baseStep × fleeMult`（負的，movement 讓牠往外走，`dist !== before` 照樣記流血），`dist ≥ escapeDist` 時 `removeEnemy`、`releaseAilments`、發 `treasureEscaped {enemyId, x, y}`。逃走不是擊殺（沒有掉落、`kills` 與觸發）也不是漏怪（不扣生命、不設 `rec.leaked`）；`removeEnemy` 照樣把波次紀錄的 `alive` 減一，所以清波與 C7.5 的存活數都對。逃走之前被殺的照樣全額掉落（def 的 `dropMult` 20 與 1 個核心）。
  - **射手與召喚者**（gd:694、gd:695，C7.4b）：走到 `stopDist`（射手 300、召喚者 480）以內就停下（`STOPPED`、步長 0）。紀錄的計時 `nextAct` 只在第一次到達時上膛，是 `now + periodTicks(1 / periodSec)`（射手 2 秒是 120 tick，召喚者 3 秒是 180 tick）；之後再到達不重設，走回來的路上照樣在算（lead 的 Y4 對「到達時」與「照樣計時」的讀法）。站著而且 `now ≥ nextAct` 時行動一次：射手開一槍（`fireBullet`），召喚者召喚一次（`summon`）；接著 `nextAct` 加一個週期，加完還是 ≤ `now`（走回來超過一個週期）就改成 `now` 加一個週期，所以一個 tick 最多行動一次，也不會補做。被推到 `stopDist + STOP_SLACK` 以外時離開 `STOPPED`、用 `baseStep` 走回來，路上不行動，回到 `stopDist` 以內的那個 tick 到期就行動（和寶藏怪的圈一樣走回來；衝刺者被推開不改狀態）。死掉的在走名單時就壓縮掉，所以到期之前被殺的射手不開槍。站位上 `targetState: 'stopped'` 成立，流血照站著算（步長 0）。
  - **被拉進來的**（E15 的 `pull`，lead 裁決 18；AI 本身沒有改）：拉動只改 `dist` 與位置，不碰狀態與計時，下一個 tick 的 AI 從新的位置接著做。射手與召喚者被拉到 `stopDist` 以內：站著的照樣站著；走過來時被拉的在下一個 tick 停下，那是牠第一次到達，所以計時在那時上膛（已經上膛的不重設）；之後在落點站定、照計時行動，子彈與召喚都從落點出發。衝刺者照原來的狀態走：還沒蓄力的從落點走（落點在 `chargeDist` 以內就在下一個 tick 蓄力），蓄力中的在落點蓄完再衝，衝刺中的從落點接著衝。寶藏怪：繞圈中的被拉進 `orbitDist` 以內照樣繞（每 tick 轉的角度一樣是 `baseStep × (1 − enemySlow) / orbitDist`，所以在落點的圈上走得比較慢），時間到了從落點逃走；走過來時被拉的，下一個 tick 開始繞圈；逃走中的被拉回來就從落點再逃一次：寶藏怪的逃走步長是 −`baseStep` × `fleeMult`（每 tick 5），從 160 逃到最遠的 `escapeDist`（斜角方向約 1,120.5）要 194 tick（約 3.23 秒），比引力的 4 秒短，所以沒被減速或凍結時牠逃得掉，不會被引力一直留在場上；逃走步長照樣乘 `1 − enemySlow`，斜角方向減速約 20%、正上下方向約 67% 就 4 秒內逃不出去，還是最遠的那隻就會再被拉回來。沒有卡住、瞬移或跑出場地（`pull.test.ts` 釘住這幾種）。
  - **召喚**（`summon`）：一次 `count` 隻（2 隻三角形）。每隻先在 `split` stream 抽角度（所以 stream 的位置不看場上有多少敵人，和分裂的子怪一樣；這是 C7.4b 唯一多的抽取，只在 v3 局），放在召喚者的邊緣（位置加上那個方向 × 召喚者的半徑，和 `split` 的子怪一樣），再經過 `spawnOrSkip(ctx, def, summoner.rec, ux, uy, dist, EXTRA_ORIGIN)`：存活數到上限就不生、`enemySpawnsSkipped` 加一，計時照樣往前。`EXTRA_ORIGIN`（`enemyRecord.ts`，凍結的常數）讓子怪是那個種類本來的血量、半徑與掉落（三個倍率都是 1、沒有詞綴），`extra` 是 true，不在 `composeWave` 的數量裡；子怪屬於召喚者的波次與波次紀錄（`wave`、`rec`），所以 `rec.alive` 算牠們：召喚者死了而子怪還活著時那一波不算清掉，`waveCap` 的結束也等牠們（設計的意圖）。子怪照上面名單的規則（有 AI 行為或回血）才加入名單。發 `summoned {enemyId, count}`，`count` 是真的生出來的數量（被上限跳過的不算，全部跳過是 0）。
  - **敵人子彈**（`src/sim/systems/bullets.ts`）：`fireBullet` 從射手站的位置朝角色（固定在場地中央）直線射一顆，每 tick 飛 `bulletSpeed × DT`（200 是 3.33 px），傷害是 `bulletDamage`（3），發 `bulletFired {bulletId, enemyId, x, y}`。`stepEnemyAi` 走完名單之後，池裡有子彈（`ctx.sys.bullets.count !== 0`）才跑 `stepBullets`：照 ID 走每一顆（含這個 tick 剛開的），先判斷再飛。離角色 `PLAYER_RADIUS + BULLET_RADIUS`（30 + 6 = 36）以內就打中：角色活著才經過 `damagePlayer`（`BULLET`，見上面的角色的防禦），再發 heroHit（不發 contact），子彈消失；角色已經死了就直接消失。所以一次齊射中途復活時，後面的子彈打的是復活之後的生命。沒打中的先把位置存成 `prevX`、`prevY` 再飛，所以距離 d 開的槍在 `ceil((d − 36) / 步長)` tick 之後打中。它在 movement 與 contact 之前：子彈比這個 tick 的任何接觸先打到；子彈打死角色時，這個 tick 不再有接觸（`resolveContacts` 只在生命 > 0 時結算）、不回復，同一個 tick 的 `checkRunEnd` 就結束這局，`killedBy` 是射手的種類。heroHit 的選擇器會查格子，上一個 tick 的壓縮讓格子過期，所以第一次發 heroHit 之前先 `rebuildGrid`。子彈只測角色：敵人、無人機與召喚物都擋不到；射手只瞄角色，不瞄召喚物；射手死了牠的子彈照樣飛。
  - **子彈池**（`ctx.sys.bullets`，`BulletPool`，`systemState.ts` 的 `createBulletPool(ENEMY_IDS)`）：structure-of-arrays 的 typed array：`id`、`x`、`y`、`prevX`、`prevY`（`BulletViewState`：`SimState.bullets` 是同一個物件，`SimState.bulletCount` 是在飛的數量，給 render 與工具讀），加上 `vx`、`vy`、`damage`、`owner`（射手的 ID）、`ownerType`（種類在 `ENEMY_IDS` 的序號）與 `takenBy`（上面的角色的防禦）。第 0 到 `count − 1` 格照 ID 排序，`stepBullets` 把留下的往前移（不拿最後一格補洞）。沒有上限也沒有計數器（C7/F15），不丟子彈：滿了就加倍（`growBullets`，第一次 16 格），換掉每個陣列、物件不變，所以讀的人每個 tick 從 `SimState.bullets` 重新拿陣列。沒有射手的局（每個 M1 的局）從不開槍：陣列長度是 0，`stepBullets` 不跑。三個事件：`bulletFired`、`bulletHit` 與 `summoned`。
  - **子彈掛鉤**（C7b，C7 設計 §2.10，lead 的 W5–W7，`bullets.ts`）：四個不分範圍的屬性，基礎都是 0：`bulletDodgeSec` 與 `bulletDodgeCombo`（節奏閃避，gd:423，B4 寫 3 與 15，兩個都大於 0 才開）、`orbitBlocksBullets`（攔截軌道，gd:456，大於 0 就開）、`reflectBullets`（反射，gd:466，大於 0 就開）。開局時讀進子彈池（`reflect`；`blockers` 是開了攔截軌道時 build 的所有環繞發射器，否則是空的）與角色的防禦（`dodgeCombo`，閃避關閉時是 `Infinity`；`dodgeTicks`；`dodgeReadyAt`，從 0 開始；兩個閃避屬性也加進 `createPlayerDefence` 的 `null` 條件），`stepBullets` 在迴圈之前取一次。只在有子彈在飛時才跑，M1 的局不多付。兩個事件：`bulletDodged` 與 `bulletBlocked`（`{bulletId, enemyId, enemy}`）。
    - 到角色（36 以內）而角色活著時的順序：反射 → 閃避 → `damagePlayer`。反射：子彈標記 `reflected`，不造成任何傷害、不花閃避、不記 `takenBy`、沒有 `bulletHit`、不減半、沒有 heroHit，這個 tick 就開始往回飛。閃避：連擊層數 ≥ `bulletDodgeCombo` 而且 `now ≥ dodgeReadyAt` 時子彈消失、發 `bulletDodged`，`dodgeReadyAt = now + round(bulletDodgeSec × 60)`（180）；一樣不扣生命、不吃護盾、不記、不減半、沒有 heroHit，護盾能全部吸收的子彈也照樣閃掉（閃避在前）。`compileBuild` 在 `bulletDodgeCombo > 0` 時設 `flags.combo`（C6b.2 設它的地方），所以沒有疊層數的來源時層數也照樣記。
    - 攔截軌道：還沒到角色、沒被反射的子彈碰到任一環繞發射器的任一顆球（◆雙軌的第二環也算）就消失、發 `bulletBlocked`，不扣生命、不減半、沒有 heroHit。球的位置是這個 tick 的：`stepBullets` 在 emitters 階段之前，所以用 `runOrbit` 稍後在同一個 tick 給它的位置，在迴圈裡直接算（第 o／n 顆的角度 `2π × revPerSec × now / 60 + 2π × o / n`，在那一環的 `radius` 上）；距離 ≤ `orbRadius + BULLET_RADIUS`（12 + 6）就算碰到，和球碰敵人用兩個半徑相加一樣。`bulletHooks.test.ts` 在同一個 tick 比對這裡與 `runOrbit` 的位置。
    - 反射的子彈不再測角色與球：每 tick 依射手的 ID 找射手（`enemyOf`：`ctx.enemies` 照 ID 排序，二分搜尋，每顆每 tick O(log n)；槽位會移動、射手在陣列的位置會被壓縮改變，所以不用槽位），朝射手現在的位置用自己的速率飛，射手在一步以內就抵達：射手活著時吃 build 第一個荊棘酬載的一擊（和接觸時荊棘的 `hitWithPayload` 同一個呼叫），沒有荊棘發射器就什麼都不吃。射手已經死了或離場的，在發現的那個 tick 消失，不發事件。`reflected` 是子彈池的一個陣列：`fireBullet` 設 0，`moveSlot` 與 `growBullets` 照樣搬。
  - **流血與熔岩彈的預判**（C7.4b 補上 C7.4a 留下的兩個讀者）：`bleedRemaining`（§4.7.11）照下一個 tick 會不會記流血的移動來判斷：活著、減速小於 1，而且有步長（走進、衝刺、逃走、走回站位或圈上）或在圈上的轉角大於 0（`orbitTurn`）；站位上的射手與召喚者、蓄力的衝刺者、速度 0 的寶藏怪、凍結或完全減速的算靜止（之前逃走的負步長被讀成靜止）。熔岩彈的預判（`lead`，§4.7.4）對站在圈上的寶藏怪保持距離、方向轉 `flightTicks × orbitTurn`（飛行途中繞圈結束不模擬；之前當成站著不動），其他照舊沿直線走，逃走的往外。
  - **排程**：`treasuresDue(wave, rules, rate)` = N(wave) − N(wave − 1)，N(w) 在 `fromWave` 之前是 0，之後是 `floor((w − fromWave) × rate / every + 1e-9) + 1`（1e-9 讓十進位是整數的乘積不會少算一個），`rate` 是 `treasureRate`（寶藏嗅覺）。`startWave` 在 v3 局把到期的寶藏怪接在佇列尾端、洗牌之前，所以牠們和波次的其他敵人一起洗、一起受上限延後；牠們不在 `composeWave` 的數量裡，紀錄的 `extra` 是 true。洗牌照樣從 `spawn` stream 抽，佇列變長就多抽，這是 C7.4a 唯一多的抽取，而且只在 v3 局。
  - **掉落**：`killEnemy` 對有紀錄的敵人把碎片與期望核心數乘上紀錄的 `dropScale`（tough 的種類是 `toughDropMult`（菁英賞金），再乘生成來源的 `dropScale`），在核心取整與擲骰之前。跳波補償（`expectedWaveDrops`，`src/meta/settle.ts`）把 tough 與 Boss 種類的掉落單位乘上 `toughDropMult`；M1 的 build 是 1，乘 1 結果完全相同。
  - 三個屬性都是基礎 1、格式 percent：scoped 的 `enemyRegen`（修正只能帶 `when` 與 `scaling`，驗證擋掉 `tags`、`notTags` 與 `scope`）、`toughDropMult`、`treasureRate`。兩個條件（§4.4.8）：`targetState: 'dashing' | 'stopped'`（條件碼 7，讀 `target.v3` 的狀態位元；M1 的敵人沒有紀錄，永遠不成立）與 `targetFrostAtLeast: a`（條件碼 8，a 在 (0, 1]，`frostMeter(target, now) ≥ a`，凍結的一般敵人算 1），都能寫在修正與有目標的觸發。三個事件：`dasherCharge`、`dasherDash`（`enemyId`）與 `treasureEscaped`。
  - C7.6 在最前面加了冰霜的判斷與兩個詞綴名單的壓縮，狂暴在名單的迴圈裡跟著回血跑，再生菁英的回血也走這裡的回血、讀 `regenRow`（見下面的菁英詞綴）。C7b 的拒馬的 ×3 讀 `targetState: 'dashing'`（上面的拒馬）；之後的提交：C5b 的攔截守衛讀 `chargeStarts`。
  - M1 多付的成本：每 tick 一次判斷（`step` 建立時讀進的 `enabled`）、每次開波一次、每次生成一次 `v3 !== null`（名單）、每次擊殺一次 `v3 !== null`。movement 的流血計數從 `dist < before` 改成 `dist !== before`：M1 的敵人在 movement 裡的步長是 `speed × DT ≥ 0` 乘上 `1 − enemySlow`（0 到 1），距離只會變小或不變，所以兩個比較在 M1 逐位元相同。C7.4b 在 M1 多付的：每次漏怪兩個參數與兩次 `cause` 的判斷（上面的角色的防禦）、每局開局一個空的子彈池、結束時複製一次 `bulletTakenBy`；`bleedRemaining` 與熔岩彈的預判多讀 `v3`，M1 的敵人沒有紀錄、步長 ≥ 0，兩個讀者在 M1 逐位元相同。
- **菁英詞綴**（C7.6，C7 設計 §2.7，`src/data/affixes.ts`、`src/sim/systems/affixes.ts`）：八個詞綴（`AFFIX_IDS`，gd:707-714 的順序：迅捷、堅甲、再生、守護、增殖、狂暴、元素護盾、冰霜）記成敵人紀錄的 `affixes` 位元（第 i 位是 `AFFIX_IDS[i]`），所以一隻敵人的詞綴是一個數字，模擬、平衡檢查與畫面讀同一個順序。
  - **抽取**：`addEnemy` 的 v3 分支裡，菁英（`def.tough && !def.boss`，所以 Boss 與洋蔥不抽）而且生成來源沒給位元（`origin.affixes` 是 −1 或沒有來源）時，數量是 `affixCount(rec.wave, data.waves.v3.affixes)`（表裡 `fromWave ≤ 波次` 最大的 `count`；v3 的表是第 5 波 1 個、第 25 波 2 個、第 60 波 3 個，菁英波是 5、15、25…，所以第一隻 2 個詞綴的在第 25 波、3 個的在第 65 波），再用 `pickAffixes` 在 `affixes` stream 上做部分 Fisher–Yates（`int(8 − i)`，i 從 0 到 count−1），抽出不重複、均勻的詞綴，一次抽剛好 count 個數字（C7/F21）。數量看的是那隻敵人所屬的波次，所以被上限延後的菁英放出時還是抽原本那一波的；繼承位元的增殖子怪不抽，M1 的局與詞綴表是空的 fixture 一次都不抽。
  - **狀態**：`ctx.sys.affixes`（`AffixState`，`createAffixState(rng, guardBlockPct)`）有詞綴的 `rng`、`guardians` 與 `frostElites` 兩個名單、`frostFactor`（從 1 開始）與 `guardBlockPct`（開局讀資料裡盾兵的 `blockBelowPct`）。帶守護或冰霜的敵人在 `addEnemy` 的最後接到名單尾端（照敵人 ID 排序），敵人 AI 步驟的開頭就地壓縮掉死掉的，順序不變。
  - **生成時就定案的**：迅捷把 `baseStep` 與這一隻的步長乘 `SWIFT_MULT`（2）；堅甲加上 `ARMOURED`（擋傷害的規則是 C7.3 的 `defend`，燃燒照 gd:53 不受影響）；再生把 `regen` 設成再生者的每秒比例；元素護盾加上 `WARDED`，`wardLeft` 是 `WARD_BREAK_PCT`（0.3）× 最大生命；守護與冰霜進名單。
  - **守護**（`guarded`）：`defend` 的判斷在 C7.3 的 `enemy.v3 !== null` 裡面多看 `guardians.length !== 0`；名單不空時掃一遍，有別的活守護在 `GUARD_RADIUS`（160，含等於）以內，這一次擊中就當成有護盾、門檻用 `guardBlockPct`（不寫進紀錄，所以只影響這一下）。守護不會護自己；同一個 tick 裡先被殺的守護已經不是活的，當場就不再護（名單要到下一個步驟才壓縮）。
  - **增殖**（`multiply`）：`killEnemy` 在 `split` 之後生 `MULTIPLY_COUNT`（2）隻同種敵人，角度在 `split` stream 抽、放在親代的邊緣，再經過 `spawnOrSkip`（上限跳過的記進 `enemySpawnsSkipped`，L4）；生成來源是 `{hpScale: 0.25, radiusScale: 0.7, dropScale: 0.25, extra: true, affixes: 親代的位元去掉增殖}`，所以子怪帶著親代其他詞綴的生成效果、不會再增殖，也不在 `composeWave` 的數量裡。牠們排在分裂子怪之後，所以擊殺步驟 2b 的 `toSplitChildren` 轉移照樣給得到。
  - **狂暴**：名單的迴圈裡每個 tick 讀一次生命（凍結的照樣讀，它沒有計時）：`hp < BERSERK_BELOW`（0.5）× 最大生命時 `contactMult` 與步長（沒停下時）都是 `BERSERK_MULT`（2）倍，回到半血以上就還原，所以被治療或回血回去的菁英會失去狂暴。
  - **元素護盾**（lead 對 L2 的讀法 A）：帶 `WARDED` 時八個異常狀態入口各把施加的量乘 `WARD_AILMENT_MULT`（0.25）：`addBurn`、`addBurnIfStronger`（比較用的也是乘過的值，之後交給 `addBurn` 原樣的 dps，所以只乘一次）、`addToRing`、`moveRings`（受方的 `f`，所以擴散是打在護盾上的那隻變弱、來源的層數不變）、`raiseBleedRings`（E9 血河在大出血下的擴散，一樣是受方的 `f`；層數照搬）、`addBleed`（比較之前）、`addFrost`，以及 `takenMult`（只縮感電那一項：凍結那一項與感電的層數都不變，所以讀層數的條件與縮放看到的和別人一樣）。護盾不擋傷害：`defend` 把每次擊中落下的量從 `wardLeft` 扣掉（全部擋下扣 0），到 0 或更低就清掉 `WARDED` 並發一個 `wardBroken {targetId}`，之後不再發第二次。打破護盾的那一下自己施加的異常狀態在扣血之後才跑，所以不被縮。
  - **冰霜**：敵人 AI 步驟的開頭取一次因子——還活著的冰霜菁英有任何一隻離角色 `FROST_RANGE`（300，含等於）以內就是 `FROST_CADENCE`（0.75），幾隻都一樣（不疊加），都不在就是正好 1。因子變了才跑 `refreshCadence`，把每個發射器的 `em.cadence` 寫成因子：照 `cadence` 計數攻擊的招牌攻擊（volley、lob、fan、arc）與無人機、砲台（衝刺與回程的速度、停靠時間、撞擊冷卻，§4.6）因此變慢；光環的脈衝相位、落雷的計時與環繞的冷卻是固定週期、不讀 `cadence`，照自己的速度跑（lead 的 L5）。一局的發射器都在 `createRunContext` 建好，它把每個 `cadence` 設成 0 層時的連擊因子（沒有固定的 per-instance `attackSpeed` 時就是 1）；之後只有 `refreshCadence` 寫 `cadence`。C6b.2 起 `cadence` 是三個因子依序的乘積：`frostFactor` × 這個發射器的連擊因子 × 它的增益因子（`ctx.sys.combo` 的 `comboFactor` 與 `buffFactor`，§4.4.8 的連擊），任何一個變了就重寫一遍；另外兩個都是 1 時就是正好 `frostFactor`。
  - 常數都在 `src/sim/systems/affixes.ts`（C7 設計 §1.8）；紀錄、生成與異常狀態入口共用的四個（`SWIFT_MULT`、`WARD_BREAK_PCT`、`WARD_AILMENT_MULT` 與 `WARDED`）宣告在循環外的 `enemyRecord.ts`、由 `affixes.ts` re-export，不然 `spawn.ts` 與異常狀態模組會和它形成循環（§4.7.15）。一個事件 `wardBroken`，八個 i18n key `affix.<id>.name`；畫面（C7.8）從 `affixes` 讀符號、從 `WARDED` 讀護盾外殼、聽 `wardBroken`。
  - M1 多付的成本：七個入口與 `takenMult` 各一次 `enemy.v3 !== null` 的判斷（每次施加一次，不是每個 tick；`takenMult` 只在敵人感電或凍結時讀），`defend` 的判斷在 C7.3 的 `v3 !== null` 裡面，冰霜的判斷與兩個名單的壓縮在 C7.4a 的 `enabled` 裡面，增殖共用 C7.4a 每次擊殺的 `v3 !== null`，另外每次擊殺多一次區域變數的判斷（`death.ts` 的 `multiplies !== 0`，在 v3 分支外，M1 的擊殺也跑），抽取只在 v3 分支。
- **洋蔥**（C7.7，C7 設計 §2.8，`src/sim/systems/onion.ts`；gd:722「三層外殼，每打碎一層噴出一波三角」）：v3 局帶 `layers` 行為的種類（洋蔥：3 層，每層噴出 12 隻三角形）。
  - **生成**：`addEnemy` 的 v3 分支把 `hpMult` 除以層數，`maxHp = hp = (hpMult / layers) × stdHp` 是一層的血量；資料的 `hpMult`（28）是全部的層，`waveHp` 與掉落照舊讀它。其他種類除以 1，血量逐位元不變。紀錄多一個 `layersLeft`，生成時是層數，其他種類是 0。
  - **兩個致死判斷**：會致死的扣血只有兩處，擊中的 `applyHitDamage`（`src/sim/combat/hit.ts`）與持續傷害一步的 `dealDot`（`src/sim/systems/ailments.ts`）。每條擊中的路徑都走到前者：招牌攻擊與授予的攻擊、連鎖、荊棘、效果的擊中、碎冰、金幣、無人機的撞擊，以及光環、線段與地面區域的脈衝（`hitPulse`）；燃燒、毒與流血的每一步走後者（回血只往上加、不致死）。**B 的內容不可以在別處寫 `enemy.hp`**，不然那裡的傷害會越過外殼直接殺死洋蔥。`hp ≤ 0` 而且 `v3 !== null && layersLeft > 0` 時兩處都先呼叫 `onionBreak`：`layersLeft` 減一；`burst.count` 隻 `burst.enemy` 各在 `split` stream 先抽角度，放在洋蔥的邊緣（和分裂的子怪一樣），再經過 `spawnOrSkip`，屬於洋蔥的波次、生成來源是 `EXTRA_ORIGIN`（`extra`、沒有詞綴），超過上限的照 L4 跳過並記進 `enemySpawnsSkipped`，外殼照樣打碎；然後發 `onionLayer {enemyId, layersLeft, x, y}`，排在這次傷害自己的 `hit`、`burnTick` 或 `dotTick` 事件（脈衝的擊中沒有 `hit` 事件）與噴出的 `enemySpawned` 之後。
  - **還有外殼**（`onionBreak` 回傳 true）：`hp = maxHp`，超出這層的傷害丟掉（L6：一次致死的傷害只打碎一層），不設 `killDepth`、`killKind`，不派發帶 KILLED 的擊中，不呼叫 `killEnemy`。擊中的 `hit` 事件與統計照樣是全額，`hitWithPayload` 接著當成沒打死的擊中：點燃、持續傷害、冰霜與不帶 KILLED 的派發；`dealDot` 回傳 false，所以這一步接著跑下一種持續傷害與 ailmentTick 觸發。燃燒、毒、流血、冰霜與感電都留在洋蔥身上。荊棘打碎外殼時洋蔥還活著，同一次接觸照樣漏怪。
  - **最後一層**（回傳 false）：一樣噴出，再照一般的擊殺結算，掉落只在這裡付一次（16 倍、3 個核心，乘 `toughDropMult`）。噴出時洋蔥還算存活，所以在上限邊緣它佔掉一隻子怪的位置（C7.5 的交接）。
  - **找目標**：`doomed` 在提早回傳之後多一個判斷，`layersLeft > 1` 時回傳 false，所以燃燒中的洋蔥到最後一層之前照樣被當目標。
  - **校準**（`src/meta/web/calibrate.ts`）：`EnemyFate` 多 `layers` 與 `layersLeft`（洋蔥以外都是 1 與 1），由 `fateOf` 從定義與紀錄讀；被殺的損失是 `layers × maxHp`，其他是打碎的層 `(layers − layersLeft) × maxHp` 加上目前這層的 `maxHp − hp`（夾在 0 到 `maxHp`）。噴出的三角形是 `extra`，不記下場。greedy 的 `probeFrom`（`tools/balance/v3/visit.ts`）用同一個 `fateOf`。
  - Boss 輪替照舊在資料裡（`['onion']`，C7/F13）。`onion.ts` 的 value import 只有 `spawn.ts` 與 `enemyRecord.ts`（另有 `context.ts` 與 `data/types.ts` 的型別），在每個循環之外（§4.7.15）。
  - M1 多付的成本：兩個致死判斷各一次 `enemy.v3 !== null`（只在致死時，不是每次擊中），`doomed` 過了提早回傳之後一次。
- 傷害引擎在 `src/sim/` 的子資料夾：`build/`（`compileBuild`、ModTable、來源、條件與縮放、`size.ts` 的 `sizeOf`／`countOf`：攻擊、效果與區域建立的每個範圍半徑經過 `sizeOf` 讀，巨大化的四種數量經過 `countOf` 讀，見 §4.4.5 的範圍與數量（E1，C4 設計 D29））、`rules/`（招牌攻擊與它們的形態、規則模組）、`emitters/`（發射器：`volley`、`lob`、`fan`、`arc`、`strike`、`aura`、`orbit`、`drone`；酬載與共用型別在 `types.ts`）、`combat/`（命中、線性連鎖 `chain.ts`、一般連鎖 `policy.ts`、轉換）、`ailments/`（燃燒記錄、分桶環、流血、感電、冰冷、剩餘值 `remaining.ts`）、`effects/`（觸發派發、目標選擇器 `select.ts`、效果佇列與執行、中心事件、事件旗標 `flags.ts`）、`systems/`（tick 的各階段，加上 `context.ts` 的 `RunContext`、`systemState.ts` 的 `ctx.sys`、投射物池 `shots.ts`、敵人子彈 `bullets.ts`）。直接放在 `src/sim/` 的：`caps.ts`（所有規格上限，§4.7.1）、`grid.ts`（空間格）、`targeting.ts`（投射物選目標）、`types.ts`（事件、計數器、`SimState`）、`simulation.ts`、`testing.ts`（測試與工具共用的 fixture）。熱路徑不配置記憶體：每筆傷害最多新增一個自己的 `SimEvent`（擊殺、分裂與洋蔥打碎外殼另外發的事件不算；區域、線段與光環的擊中每次脈衝合成一個 `pulse` 事件）；分桶環、效果佇列、投射物池、區域池、無人機池與敵人子彈池是 typed array 物件池（敵人子彈池沒有上限，滿了才加倍），命中、擊殺、中心事件、條件與選擇器的輸入各用一個重複使用的暫存物件。

### 4.4 屬性、修正與傷害引擎

v3 引擎的第一段（`docs/v3/implementation-plan-v3.md` §2.1、§2.5–§2.7，實作步驟 C3）。所有傷害走同一套：屬性與修正（4.4.1）依傷害的標籤（4.4.2）與來源（4.4.4）查 ModTable（4.4.3）；規則模組（4.4.5）在開局時改屬性、加修正與觸發；命中（4.4.6）、異常狀態（4.4.7）、觸發與效果（4.4.8）、轉換（4.4.9）共用同一份 ModTable 與同一套統計。M1 的內容在 C3 的每一步都要讓行為指紋（§12）逐行相同；只有兩個量過的行為修改重新記錄了基準：修掉有上限的燃燒被換掉時重複計算的一段（Hoshi 接受 dot-greedy 到第 20 波的時間 +6.4%），以及無盡烈焰改用分桶環（只動到合成 build）。

#### 4.4.1 修正與 StatBlock

```ts
type Modifier = {
  stat: StatId;                  // 'damage' | 'critChance' | 'chainCount' | ...
  kind: 'flat' | 'increased' | 'more';
  value: number;
  // 下面五個只能用在 SCOPED_STATS
  tags?: DamageTag[];            // 全部都要有（4.4.2）
  notTags?: DamageTag[];         // 一個都不能有
  scope?: SourceSelector;        // 傷害來源（4.4.4）
  when?: TargetCondition[];      // 每筆傷害當下判斷，全部成立才算
  scaling?: ScalingSpec;         // 「每有 X，得到 Y」
};
```

- 最終值 = `(base + Σflat) × (1 + Σincreased) × Π(1 + more)`。
- **scoped stat**（`SCOPED_STATS`）的值隨每筆傷害變：傷害倍率、暴擊率、暴擊倍率、點燃／中毒／流血／感電機率、五個 `*Always`、`frostOnHit`，C7.3 的 `ignoreShield`、`ignoreArmour`、`ailmentOnBlock`（§4.3 的護盾與堅甲），C7.4a 的 `enemyRegen`（§4.3 的敵人 AI：在中心不帶標籤的列讀，修正只能帶 `when` 與 `scaling`），以及 C6b.2 的 `attackSpeed`（第 18 個）。只有它們的修正可以帶 `tags`、`notTags`、`scope`、`when`、`scaling`；其他屬性（連鎖數、持續時間…）一局只有一個值。`attackSpeed` 不帶標籤、範圍、條件與縮放的修正照舊只進 `values`（攻擊間隔），不進 `scoped`；帶了的（`attackSpeedIssues`，資料驗證與 `addModifier` 都用它）只能是不帶 `when` 的 `more`、縮放只能是 `comboStacks`，它們在列裡的值從 1 起算（`rowValues`），是符合的發射器 `cadence` 上的因子（連擊因子，§4.4.8 的連擊）。平坦傷害不能帶標籤，留在 `values.damage`。
- `StatBlock = { base, values, scoped, triggers, conversions }`（`src/data/stats.ts`）：`values` 是不帶標籤、範圍與條件的修正合出的最終值（和 M1 一樣）；scoped stat 的所有修正（含不帶標籤的）另外依資料順序放進 `scoped`；`triggers`、`conversions` 也依資料順序收集，各帶節點換算出的來源（`sourceOfNode`）。`meta` 用 `statBlockFor` 產生，測試與工具用 `makeStats`。
- `*Always` 在擲骰**之後**把結果改成成功（例：灼熱暴擊 = `igniteAlways flat 1 [crit]` 加 `damage more −0.5 [hit] notTags [crit]`），所以 RNG 的消耗和改成資料之前一樣。
- 縮放：貢獻 `c = min(cap, value × g(x))`，`g` 是線性、`log10(1 + x)` 或 `x^exponent`，`every` 會先把 x 取整步再套任何一種；flat 與 increased 加上 c，more 乘 `1 + c`。`powFactor` 是倍率，沒有 `1 +`：只能用在 value 1 的 more（`exponent > 0`，`cap` 省略或 ≥ 1），直接乘 `min(cap, max(1, x)^exponent)`；這四條是 `powFactorIssues`（`src/data/stats.ts`），資料驗證與規則模組的 `addModifier` 都用它（C6b.3，R15）。`per` 是 `shardsHeld`、曲線是 `pow` 或 `powFactor` 的縮放，指數在編譯時乘上 E17 的 `shardExponent` 屬性（★守財奴，§4.4.5），其他縮放不乘。變數（`SCALING_VARS`）：連鎖第幾跳、目標的燃燒／毒／感電層數、目標的冰冷量表、目標和角色的距離、失去的生命比例、C6b.2 的連擊層數（`comboStacks`），以及 C6b.3 的持有碎片（`shardsHeld`：開局帶的錢包 `RunConfig.walletShards` 乘 E17 的 `walletWeight` 屬性，加上這局撿到、沒被 `spendShards` 花掉的 `SimState.shards`）與光環內的敵人數（`enemiesInAura`：build 的光環這時脈衝會打到的活敵人數，沒有光環發射器就是 0），以及 C5.9 的場上臨時召喚物數（`minionCount`：無人機池裡還活著的臨時列，§4.6.9）。最後四個是一局的變數，不需要目標，估算讀 0。
- **能寫成資料的就寫成資料**：M1 的橋接 notable 與灼熱暴擊是修正（帶標籤的機率、`*Always`、縮放、`notTags`），瘟疫是觸發（4.4.8）；只有真的改規則的才寫成規則模組（4.4.5）。

#### 4.4.2 傷害標籤

17 個標籤（`src/data/tags.ts`），M1 的四個 bit 不變：hit 1、crit 2、burn 4、chain 8。

| 組 | 標籤 | 規則 |
| --- | --- | --- |
| 類型 | hit、burn、poison、bleed | 每筆傷害剛好一個 |
| 元素 | cold、lightning | 只跟 hit 一起出現 |
| 修飾 | crit | |
| 擁有者（傳遞） | minion、aura、orbit、zone、strike、thorns、trigger | 誰放的 |
| 幾何（傳遞） | projectile、chain、area | 怎麼送到 |

衍生的傷害這樣組標籤：

- **連鎖跳**（`jumpMask`）：`hit | chain | (主要命中 & (擁有者 | 元素))`，那一跳暴擊時再加 crit。跳躍不帶主要命中的幾何標籤：M1 的主要命中是 `hit|projectile`，跳是 `hit|chain`。
- **異常狀態**（`ailmentMask`）：`種類 | (施加者 & 擁有者) | (暴擊施加 ? crit : 0)`。持續傷害記得「誰放的」，不記得「怎麼送到」，所以連鎖跳點燃的燃燒就是普通的 `burn|crit`，和 M1 一樣。
- **效果造成的擊中**：`hit | trigger | 幾何 | 元素`，所以 `[hit]` 修正（瘟疫的代價、過載）也作用在效果的擊中。唯一的例外是內建的碎裂：`hit|area|cold`，沒有 `trigger`。
- **轉換**（`convertMask`）：轉成持續傷害種類時換掉類型與元素；轉成元素時換掉元素、保留 hit。傳遞標籤與 crit 都留著（4.4.9）。

#### 4.4.3 ModTable：用到才算的修正表

`src/sim/build/modTable.ts`。17 個標籤有 131,072 種組合，再乘上來源，不能像 M1 的 `damageMult` 全部先算。

- 一列（row）的 key 是 `tags | (來源 << 17)`。第一次用到才算，算完快取到這局結束（天賦在局中不變）。一列存每個 scoped stat 的值（structure of arrays）。
- 修正「符合」一列：`tags` 全部在 key 裡、`notTags` 一個都不在、`scope` 選到 key 的來源。
- 固定的累加順序，讓傷害列和 M1 的 `damageMult[mask]`、機率列和 M1 的橋接算式逐位元相同：
  1. `v = base + Σ不帶標籤的 flat`（資料順序），再依資料順序加上符合的帶標籤 flat；
  2. increased：所有符合的依資料順序相加，帶標籤與不帶標籤的交錯；
  3. more：依同樣順序相乘 `(1 + value)`；
  4. 傷害列只存 `(1 + Σinc) × Πmore`（平坦傷害在 `values.damage`，一筆傷害 = `values.damage` × 它的傷害列）；其他屬性 = `v × (1 + inc) × more`，再乘規則模組的 `postScale`、加 `postOffset`（`scaleStat`、`offsetStat`）。傷害列沒有 v，所以這兩個對 `'damage'` 會丟錯，傷害倍率要用 `addModifier`。
- 有 `when` 或 `scaling` 的修正是動態項：列只記下符合的動態項，`statAt`（`src/sim/build/eval.ts`）在每筆傷害當下，於靜態部分之後加上條件成立的項。輸入是重複使用的 `EvalInput { now, target, chainJump, playerLifeFrac, comboStacks, shardsHeld, enemiesInAura, highestHpId, minionCount }`；`comboStacks` 在層數每次變動時寫入（`systems/combo.ts`），所以一筆傷害讀到的是它當下的層數；`shardsHeld`、`enemiesInAura`、E2 的 `highestHpId` 與 C5.9 的 `minionCount` 每個 tick 在 globals 步驟寫一次（§4.4.8 的每 tick 變數）。估算（天賦網的說明、平衡工具）用沒有目標、一局的變數都是 0 的輸入，條件一律不成立。
- `compileBuild`（`src/sim/build/compile.ts`）在開局時把 `StatBlock`、`RuleSpec` 與招牌攻擊編成一局要讀的 `CompiledBuild`：最終屬性、ModTable（節點的修正在前、規則加的在後）、來源表、旗標、hook、發射器、觸發、效果與轉換。來源表與列會在局中長大，所以每局都重新編譯；UI 與工具可以自己編一份做估算，但不能拿去開局。
- 命中不查雜湊表：每個酬載（4.4.6）有 10 個列的快取槽（擊中、連鎖跳、三種持續傷害，各分暴擊與否），第一次用到才查。

#### 4.4.4 傷害來源與歸屬

`src/data/sources.ts`、`src/sim/build/sources.ts`。impl §2.1 的「來源和標籤分開存」。

- 來源 ID 以盤為單位：`center`、`hub`、`asc`、`outer.<外盤>`、`fusion.<角色>.<外盤>`。節點 ID 用 `sourceOfNode` 換算，M1 的節點全部算 `center`。每局一張來源表，第 0 個固定是 `center`，最多 64 個（key 裡的 6 bit）。
- 修正的 `scope` 選來源：一個類別（`center|outer|fusion|hub|asc`）或一個確切的 ID。例：融合精通 `more .04 scope 'fusion.<c>.<o>'`、外盤 ★ 的 `scope 'outer.<o>'`。
- 異常狀態的跳傷歸屬（`ailmentCredit`）：① 施加者是融合 → 那條融合；② 種類屬於角色自己的流派 → `center`；③ 其他 → 那個種類的外盤（燃燒 fire、毒 poison、流血 bleed、感電 lightning、冰冷 ice）。M1 沒有角色，所有種類都算 `center`；角色局依角色的流派設定（`ownAilments`，§4.8）。持續傷害讀歸屬後那個來源的列。
- 連鎖跳：酬載的 `jumpSource`（預設是酬載自己的來源）決定第 1 跳起的列與統計；跳躍施加的異常狀態仍以酬載的來源當施加者。角色局裡，非雷角色（熔核、霜晶、蜂巢）的中心酬載的跳躍算 `outer.lightning`（`jumpCredit`，§4.8）。
- 每筆傷害都依來源累計（`RunResult.damageBySource`，用 `num.ts` 的 `add` 加）。中心主體性、鏡像融合與結算的傷害組成都讀它（C10）。

#### 4.4.5 規則模組

`src/sim/rules/`。**keystone 不寫成腳本**：資料檔只能引用程式裡列舉的 `RuleSpec`（型別化參數，zod 擋掉打錯的 ID），每個 id 對應一個模組（`RULE_MODULES`，mapped type 強制每個 id 都有模組）。修正或觸發寫得出來的，就寫成資料（4.4.1）。

- `compileBuild` 每局對每個 id 呼叫一次模組的 `compile`，帶著這個 id 的所有實例（依節點順序，合併方式照 M1：取最小、相乘或相加）。模組透過 `BuildCompiler` 改 build：`scaleStat`／`offsetStat`（在所有修正之後乘或加，ModTable 的列一起）、`addModifier`（接在節點的修正後面；`addedModifierIssue` 依序擋掉不是 scoped stat 的、平坦傷害、傷害以外不帶標籤、範圍與縮放的（這些要用 `scaleStat`／`offsetStat`），再過 `attackSpeedIssues` 與 C6b.3 的 `powFactorIssues`（R15），不合格就在編譯時丟錯）、`flags`（全局開關）、`signature()`（招牌攻擊的參數）、`addTrigger`／`addEffect`、`hook()`。
- Hook：`tick`（每 tick，發射器之後）、`onAttack`（每次攻擊，只能讓這次攻擊必定暴擊）、`onHit`、`modifyDamage`（命中與持續傷害的每一步，在受傷倍率之後）、`onKill`（擊殺當下，轉移觸發之後、移除之前）、`onCenterEvent`、`onChainEnd`（三相雷自己的每次放電，連鎖有跳躍擊中時一次，在連鎖之後、攻擊結束之前；見下一條）。
- **連鎖的最後一跳**（E13，gd:529 雷火「引信」的「最後一跳引爆目標剩餘燃燒的 50%」，B4 的 lead ruling 8 與 Y1–Y7）：`Hooks.onChainEnd(ctx, ev: ChainEndScratch)`，`ChainEndScratch` 是 `{ target, x, y, depth, origin, flags }`，每局一個物件（`ctx.sys.chain.end`，放在連鎖的系統狀態裡，不加 RunContext 的成員），每次呼叫前重填。它可以直接當 `ModuleEvent` 傳給 `enqueueModuleEffect`，排進去的效果以最後一隻敵人為目標。
  - 目標：`chainGeneral`（`src/sim/combat/policy.ts`）照擊中順序的最後一次跳躍擊中的敵人。層的跳躍、分岔、回彈（被回彈的那隻自己）與跳電的額外跳躍都算，防禦全部擋下的也算（R1）；被 `CHAIN_HIT_CAP` 或 `EXTRA_JUMP_CAP` 拒絕的跳躍沒有擊中，永遠不是目標。它記在自己的變數裡，額外跳躍的起點 `last` 照舊（回彈不移動它）。`chainGeneral` 回傳這隻敵人，沒有跳躍擊中時回傳 `null`；它的其他呼叫者（chainBolt、落雷、`chainAttack`）不理會回傳值。目標是死是活照呼叫當下（最後一跳打死牠時是死的），`x`、`y` 是牠呼叫時的位置。
  - 時機：`fireDischarge`（`src/sim/emitters/arc.ts`）在 `chainGeneral` 之後、`endAttack` 之前呼叫，每次放電一次（六線圈的兩個目標共用一條連鎖，所以也是一次），而且只在連鎖有跳躍擊中、酬載的旗標 `(flags & (SIGNATURE | REPEAT)) === SIGNATURE`（第 8 條：招牌自己的放電，不含重複攻擊）時。`depth`、`origin` 是這次放電收到的，`flags` 是酬載的 `Payload.flags`。chainBolt、落雷與 `chainAttack` 的連鎖都不呼叫。hook 排進去的效果在連鎖的擊中排進去的效果之後（先進先出），在同一 tick 的效果階段跑（那一 tick 的 `EFFECTS_PER_TICK` 用完時延到之後的 tick）：在下一個 tick 的放電之前，但同一 tick 到期的第二次放電在它之前。
  - 成本：沒有 `onChainEnd` hook 的 build 每次放電只多一次長度判斷（先判斷長度）；`chainGeneral` 每次跳躍擊中多寫一次變數；每局開始時多建一個物件（`ChainState.end`）。沒有新的節點資料、`RULE_ID`、`RuleSpec`、效果種類、觸發事件或條件：B4 把引信寫成用這個 hook 的規則模組，每跳的燃燒寫成 `{ hitIs: 'signature' }` 加 `{ hitIs: 'chainJump' }` 的擊中觸發（`signatureOnly`，所以區域與光環的脈衝保持安靜）。
  - 死掉的最後一隻（Y6）：燃燒是紀錄時（沒有 `burnRings`），死者的紀錄不會清掉，hook 呼叫時 `burnLeft`／`remainingOf` 還讀得到牠的燃燒；`burnRings` 下，擊殺時 `releaseAilments` 已經把環還回池子，讀到 0。對死掉的目標排進去的 detonate：值是 ZERO 時什麼都不打、也不消耗；給了值時，沒有半徑的 detonate 一樣不打（沒有活的目標），有半徑時半徑內每隻活著的敵人各吃 `fraction × 值 × damage`（`damage` 預設 1，再乘各自的受傷倍率）。
  - **GOLDEN-C4**：`chainEnd`（三相雷 3 跳的連鎖、30% 跳電、1 次回彈、C4.9 的重複攻擊觸發，加上記在 `fusion.lightning.fire` 的引信 TestModule，第 12 波起）。它的覆蓋（每個 seed 自己的攻擊、重複攻擊的放電、呼叫數與每次呼叫的目標是層的跳躍、回彈或額外跳躍、死活與是否燃燒、引爆的次數與總傷害）由同一檔的一個測試釘住。
- 一個模組實例是一個觸發：第一次 `hook()` 拿到一個觸發編號，所有 hook 共用。Hook 要造成傷害或施加異常狀態，只能把自己編譯的效果排進佇列（`enqueueModuleEffect`，`src/sim/rules/api.ts`），所以深度、第 3 條與每 tick 的預算（4.4.8）對它們一樣有效。
- M1 的四個模組：
  - `steadyAim`：關掉隨機暴擊（含靜電聚焦的每跳暴擊率）；每第 N 發（`counts: 'shot'`）或每第 N 次攻擊的每一發（`'attack'`）必定暴擊；`scaleStat('critMultiplier', …)`。
  - `eternalFlame`：`flags.burnRings`（燃燒改用分桶環，沒有層數上限）；`scaleStat('burnDuration', …)`。
  - `overload`：`scaleStat('chainCount', …)`、`offsetStat('chainRetention', −…)`；有 `chainMore` 時加 `more [chain, hit]`（4.4.10）。
  - `glassCannon`：`addModifier(more +1)`（不帶標籤；×2 是 2 的次方，結果和原本完全一樣）、最大生命 1、碎裂的倍率 `flags.shatterMult` 也 ×2。
- E2 的 `poisonSlow`（神經毒，gd:389「每 5 層毒減速 2%，最多 40%」，C4 設計 §11 的 B1 列、I7，lead 的 H3）：`RuleSpec {id: 'poisonSlow', stacksPer, slowPer, max}`，初始值 5、0.02、0.4；驗證 `stacksPer` 是 ≥ 1 的整數，`slowPer` 與 `max` 在 (0, 1]。模組只寫三個 `BuildFlags`：`poisonSlowStacks`、`poisonSlowPer`、`poisonSlowMax`（初始值都是 0，0 是關）。一個 build 有兩個實例時，和火山、連環爆、稜鏡、六線圈一樣用第一個實例的數字（`compileBuild` 對每個 id 只呼叫一次模組，帶著依節點順序的所有實例）。減速本身由 `enemySlow` 算（§4.4.7 的冰冷）。
- **範圍與數量**（E1，C4 設計 D29、Hoshi 的 Q2 (A)；`src/sim/build/size.ts`、`src/sim/rules/gigantism.ts`）：
  - 屬性 `areaSize`（範圍）與 `bombRadius`（爆炸半徑）是不分範圍的倍率，基礎 1、格式 percent，節點用 increased 加（more 也行），和 `treasureRate` 一樣只走不分範圍屬性的一般驗證。兩者都只在編譯時讀，不經過 ModTable。
  - C5.9 的 `droneSpeed`（無人機速度，機隊的「無人機傷害、速度」，gd:478）接在 E3 的 `spreadRadius` 後面（`STAT_IDS` 61 個），同樣是不分範圍的倍率、基礎 1、格式 percent、只走一般驗證。它只在無人機池排位時讀一次，取 `max(0, droneSpeed)`，乘每個無人機發射器（授予與 swarm）與每個 `spawnDrone` 效果的步長（`stepBase`）；停靠時間、冷卻、砲台與子彈都不乘。它不是範圍，不經過 `sizeOf`（§4.6.9）。
  - E4 的 `summonDuration`（召喚物存在時間，女王的◆蜂王漿，gd:199）接在 `droneSpeed` 後面（`STAT_IDS` 62 個），同樣是不分範圍的倍率、基礎 1、格式 percent、只走一般驗證。它只在無人機池排位時讀一次，取 `max(0, summonDuration)`，乘每個 `spawnDrone` 列的壽命（§4.6.8、§4.6.11）；固定的列、區域、子彈與停靠時間都不乘。
  - E10a 的 `barragePierce`（小彈穿透，彈幕外盤的分裂，gd:490）接在 `summonDuration` 後面（`STAT_IDS` 63 個），和 `barrageCount` 一樣是不分範圍的數量、基礎 0、格式 number、只走一般驗證，用 flat 加。它只在 `compileBuild` 讀一次：副彈的每發小彈打 `max(0, floor(barragePierce)) + 1` 隻（§4.7.8）。
  - E10b 的 `barrageSplit`（小彈分裂機率，彈幕外盤的分裂，gd:490、A19）接在 `barragePierce` 後面（`STAT_IDS` 64 個），不分範圍、基礎 0、格式 percent、只走一般驗證，用 flat 加。它只在 `compileBuild` 讀一次：有 `BuildFlags.barrage.split` 參數時，副彈的分裂機率是 `min(1, split.chance + max(0, barrageSplit))`；參數是 `null` 時分裂的階單獨起作用，機率 `min(1, max(0, barrageSplit))`，分成 `DEFAULT_SPLIT_COUNT`（3，gd:490）× countMult 發；機率不大於 0 時不分裂（§4.7.8）。
  - E14 的 `comboCap`（連擊層數上限，連擊外盤動能的「層數上限」，gd:419、gd:421）接在 `barrageSplit` 後面（`STAT_IDS` 65 個），不分範圍、基礎 20（等於 `DEFAULT_COMBO_CAP`，`combo.test.ts` 釘住兩者相等）、格式 number、只走一般驗證（帶 `tags`、`notTags` 或 `scope` 的在載入與 `computeStatBlock` 都擋掉），用 flat 加。它只在 `compileBuild` 讀一次，在規則模組之前（見 §4.4.8 的連擊），從不在命中時讀。
  - E15 的 `orbitSpeed`（環繞球轉速，光環外盤環繞分支的「轉速」，gd:456）接在 `comboCap` 後面（`STAT_IDS` 66 個），不分範圍、基礎 1、格式 percent（只決定 flat 值的寫法，例如 flat +0.15 寫成 +15%；`ranked('orbitSpeed', 0.15, 3)` 是 increased，和旁邊 increased 型的倍率一樣寫成「每級環繞球轉速提高 15%（2/3：+30%）」）、只走一般驗證（帶 `tags`、`notTags` 或 `scope` 的在載入與 `computeStatBlock` 都擋掉，模組的 `addModifier` 也擋）。它只在 `compileBuild` 讀一次，在所有規則模組之後（模組的 `offsetStat`／`scaleStat` 也算進去）：每個環繞發射器的 `OrbitSpec.revPerSec` = `ORBIT_DEFAULTS.revPerSec` × `orbitSpeed`，夾在 [0, `ORBIT_MAX_REV_PER_SEC`]（`orbitRevPerSec`，`src/sim/build/compile.ts`；不大於 0 與 NaN 是 0，環停著不轉），執行時不再讀；基礎 1 編出來的發射器和之前一模一樣。
  - E16 的 `thornsArea`（荊棘範圍，荊棘外盤尖刺分支的「荊棘範圍」，gd:466；B4 的 lead 裁決 21）接在 `orbitSpeed` 後面（`STAT_IDS` 67 個），不分範圍、基礎 1、格式 percent（和 `bombRadius` 一樣；`ranked('thornsArea', 0.15, 3)` 寫成「每級荊棘範圍提高 15%（2/3：+30%）」，en 是 "15% increased Thorns area per rank (2/3: +30%)"）、只走一般驗證（帶 `tags`、`notTags` 或 `scope` 的在載入與 `computeStatBlock` 都擋掉，模組的 `addModifier` 也擋，訊息和 `orbitSpeed` 的一樣）。它只在 `compileBuild` 讀一次，在所有規則模組之後：`BuildFlags.thornsFactor` = `thornsArea`（大於 0 時），否則是 0（NaN 也是 0；整局的 NaN 照樣被 `createSimulation` 的「Stat thornsArea is not finite」擋掉）。它乘兩種東西，每種只乘一次：
    - 標籤含 `thorns` 的每個已編譯效果的半徑（◆尖刺新星的 nova、荊棘外盤融合酬載的 nova（`place` 保留標籤）、模組 `addEffect` 加的），在 `sizedEffect` 的同一個 pass、同一個積裡：`r × areaFactor`（擴散的再 × `spreadFactor`）× `thornsFactor`；這個 pass 現在在三個倍率任一個不是 1 時跑。
    - 帶 `thorns` 標籤的落雷（`StrikeGrant.tags`，刺蝟的）：選擇器的 `range` 是距離，只乘 `thornsFactor`、不乘 `areaFactor`（`strikeSelector`，`effects/select.ts`；有 `spread` 標記時是 `range × spreadFactor × thornsFactor` 一個積，從照寫的 range 算），`radius` 是範圍，`sizeOf(radius) × thornsFactor`（`emitters/strike.ts` 的 `strikeRadius`）。
    其他都不乘：沒有 `thorns` 標籤的效果與落雷、觸發的選擇器 `range`、接觸荊棘（沒有半徑）、拒馬的 `dashRepel`、荊棘纏繞的定身。執行時才讀半徑的三處對帶 `thorns` 的效果用同一個積（`sizedRadius`，`effects/execute.ts`）：explode 與 nova 的 `burst` 事件（◆尖刺新星在 1.3 時擊中到 195，事件的半徑也是 195；畫面只在熔核的局畫這個圈）與 `groundZone` 的區域。節點文字照寫的數字引用（寫 150、200，不乘荊棘範圍），`describeBuild` 與估算只讀招牌攻擊。`thornsArea` 是 1 的局 `thornsFactor` 是 1，效果、觸發、發射器與選擇器都和之前逐位元相同（`build/thornsArea.test.ts` 對 d45dd0b 自己的編譯釘住）。
  - E17 的 `walletWeight`（錢包碎片權重，貪婪外盤◆金庫的「錢包碎片算 1.5 倍」，gd:500，lead 裁決 G1）接在 `thornsArea` 後面（`STAT_IDS` 68 個），不分範圍、基礎 1、格式 percent（權重以 1 為基準，◆金庫的 `flat('walletWeight', 0.5)` 寫成「+50% Wallet weight」／「錢包碎片權重 +50%」，和旁邊的倍率一樣）、只走一般驗證（帶 `tags`、`notTags` 或 `scope` 的在載入與 `computeStatBlock` 都擋掉，模組的 `addModifier` 也擋），用 flat 加。它在 `createSimulation` 提出錢包的地方讀一次，在所有規則模組之後（模組的 `offsetStat`／`scaleStat` 也算進去）：globals 步驟加進 `shardsHeld` 的錢包是 `weighWallet(walletShards, walletWeight)`（`src/sim/systems/globals.ts`），權重 > 0 時是 `walletShards × walletWeight`（`Num`），不大於 0 與 NaN 時是 0；權重是 1 時錢包原樣傳下去、不做乘法，所以沒有這個屬性的局逐位元不變。只有 `shardsHeld` 看得到權重：`RunConfig.walletShards`、`WebRun.walletShards`、`settleWebRun`、結果畫面的錢包與 meta 的錢包都沒加權，這局自己的碎片（`SimState.shards`）只算一次。說明與估算的 `shardsHeld` 讀 0（沒有錢包），所以不用加權。
  - E17 的 `interestRate`（利率，貪婪外盤利息的「每波結束拿本局碎片的一部分當利息」，gd:501，lead 裁決 G3）與 `bonusWaveInterest`（獎勵波利息倍率，◆獎勵波的「每 10 波的利息 ×3」）接在 `walletWeight` 後面（`STAT_IDS` 70 個），都和 `walletWeight` 一樣不分範圍（帶 `tags`、`notTags`、`scope`、`when` 或 `scaling` 的在載入與 `computeStatBlock` 都擋掉，模組的 `addModifier` 也擋）、用 flat 加；基礎分別是 0 與 1。格式都是 percent：利率是碎片的比例（`flat('interestRate', 0.01)` 寫成「+1% Interest rate」／「利率 +1%」），倍率以 1 為基準（◆獎勵波的 `flat('bonusWaveInterest', 2)` 是 ×3，寫成「+200% Bonus wave interest」／「獎勵波利息倍率 +200%」，和 `walletWeight` 一樣）。注意 `ranked()` 預設是 increased：`ranked('interestRate', 0.01, 3)` 第 2 級寫成「1% increased Interest rate per rank (2/3: +2%)」／「每級利率提高 1%（2/3：+2%）」，但基礎 0 的 increased 乘出來還是 0，利息的級數要寫 `ranked('interestRate', 0.01, 3, 'flat')`（「+1% Interest rate per rank (2/3: +2%)」／「每級利率 +1%（2/3：+2%）」）。兩個都由 `compileBuild` 的屬性值讀（模組的 `offsetStat`／`scaleStat` 也算進去），付利息時讀，不大於 0 與 NaN 時當 0；沒有利息效果的局從不讀。
  - E17 的 `shardExponent`（持有碎片指數倍率，貪婪外盤★守財奴的「持有碎片加成的指數 ×1.5」，gd:503，lead 裁決 G2）接在 `bonusWaveInterest` 後面（`STAT_IDS` 71 個），不分範圍、基礎 1、格式 percent（倍率以 1 為基準，flat 0.5 寫成 +50%、不寫 +0.5；★守財奴的 `more('shardExponent', 0.5)` 寫成「50% more Held-shards exponent」／「持有碎片指數總增 50%」）、只走一般驗證（帶 `tags`、`notTags`、`scope`、`when` 或 `scaling` 的在載入與 `computeStatBlock` 都擋掉，`compileBuild` 與模組的 `addModifier` 也擋），用 more 乘。它只在 `compileBuild` 讀一次，在規則模組之前，和 `comboCap` 一樣（模組的 `offsetStat`／`scaleStat` 改得到屬性值，改不到指數）：e = `heldExponent(shardExponent)`（有限且大於 0 時是屬性值，否則是 1：指數 0 會把加成關掉，沒有節點要這樣；`src/sim/build/eval.ts`），`compileMods` 把 e 交給每個縮放的 `compileScaling`，`per` 是 `shardsHeld`、曲線是 `pow` 或 `powFactor` 的指數編成 `exponent × e`（錢包的 0.06 在 1.5 下正好是 0.09；存款的每一份各乘一次，build 的（貪婪融合 payload 的持有碎片加成也算：gd:503 沒有限定來源，lead 裁決 25a）與模組 `addModifier` 加的都算）；e 是 1 時就是規格自己的指數、不做乘法，所以沒有這個屬性的 build 逐位元不變。其他變數、`linear` 與 `log10` 曲線、`every` 與 `cap` 都不動（`powFactor` 一樣存 cap − 1，所以有上限的加成會更早碰到上限）。乘法只在編譯時做一次，命中、tick 與擊殺都不多付。說明與估算經過 `compileBuild`，也拿到乘過的指數，但它們的 `shardsHeld` 讀 0，`max(1, 0)^e − 1 = 0`，看不出差別；節點文字照寫的指數引用（寫 0.06，不乘）。★守財奴的另一半「天賦節點價格 +50%」是 meta 的價格，不是這個屬性：E17e 的節點欄位 `WebNode.priceFactor`（寫成 `priceFactor(keystone(…, { modifiers: [more('shardExponent', 0.5)] }), 1.5)`），擁有時那個角色每個節點下一級的碎片價格 × 1.5，退點照原價（§3；Hoshi 2026-11-06 的回答，lead 裁決 25）。
  - `sizeOf(build, r) = r × BuildFlags.areaFactor`。`compileBuild` 在規則模組與 TestModule 之後算一次 `areaFactor = max(0, values.areaSize) × BuildFlags.sizeFactor`（巨大化的 `sizeMult`，沒有是 1），同時把每個已編譯效果的半徑乘一次（`sizedEffect`：explode、nova、push、applyAilment 與 addFrost 的半徑、spreadAilment 的擴散、detonate、groundZone 的 `radiusSq`），碎裂效果的半徑在建立時經過 `sizeOf`；執行器直接讀乘好的值。執行時經過 `sizeOf` 的：光環的範圍、落雷的範圍、無人機的濺射、C5.9 加農砲的砲台爆炸半徑（排位時一次）、熔岩彈（§4.7.4 的 `lobRadius`）、`groundZone` 的區域、explode 與 nova 的 `burst` 事件、`ctx.shatterRadius`、凍結清單的 `FREEZE_LIST_RADIUS`。每個半徑只乘一次：編譯時乘過的，執行時不再經過 `sizeOf`。不是範圍、不縮放的：連鎖與跳的距離、環繞的環與球的半徑、停靠點與砲座的半徑、選目標與集火的距離、接觸距離、敵人的半徑、斬擊線的長與寬、敵人與詞綴的範圍。沒有範圍倍率的局 `areaFactor` 是 1，`r × 1` 逐位元等於 `r`，所以 M1 與之前的每一局都不動。
  - 巨大化（`gigantism`，`RuleSpec { id: 'gigantism'; sizeMult }`，初始值 2，取第一個實例的）設 `BuildFlags.sizeFactor`（× `sizeMult`）與 `BuildFlags.halveCounts`，不改任何屬性。`sizeFactor` 乘進 `areaFactor`，也乘直線子彈的擊中半徑（`systems/shots.ts` 的 `pathHits` 讀 `ShotPool.radius` 的唯一一處；現在產生的子彈都是 0，也就是點）；追蹤子彈與齊射的投射物沒有自己的擊中半徑，抵達看目標的半徑。
  - `countOf(build, n)` 在 `halveCounts` 時是 `max(1, floor(n / 2))`（n 小於 1 時是 0：沒有連鎖的局不會多一跳，只有砲台的授予不會多一架無人機），否則就是 n。四種數量各只在一個地方讀：`ctx.projectileCount`（招牌攻擊與規則的偏移之後，所以熔岩彈是 −1 之後再減半：raw 5 → 2、4 → 1、3 → 1、2 → 1；齊射、熔岩彈、冰錐扇的冰錐與砲台每次的發數都讀它，巨大化之下沒有小數，`rollCount` 不擲骰）、`ctx.chainCount`（連鎖跳數，三相雷的 +2 之後；C5.9 特斯拉塔加給砲台子彈的跳數 `turretChains` 也是連鎖跳數，排位時經過 `countOf` 一次），以及每個無人機發射器排位時的無人機數（`droneLayout`，swarm 的與每個授予的，先乘 C5.9 蟲海的 `droneCountMult` 再減半）。砲台的數量、環繞的球（`count + floor(orbitCount)`）、`projectiles` 效果的發數、落雷與 chainBolt 的跳數都不減半。
  - 擴散距離（E3，gd:62 熔核中心盤擴散分支的「爆炸半徑、擴散距離」、gd:376 火外盤野火分支的「擴散距離、燃燒傷害」）：屬性 `spreadRadius`（擴散距離）和 `areaSize` 一樣是不分範圍的倍率，基礎 1、格式 percent，接在 `bombRadius` 之後，只走不分範圍屬性的一般驗證、只在編譯時讀。`compileBuild` 在算 `areaFactor` 的同一處算一次 `BuildFlags.spreadFactor = max(0, values.spreadRadius)`：負的屬性是不擴散，不會變成平方後為正的負半徑。它乘三種距離，每種只乘一次：
    - 每個 `spreadAilment` 的半徑（把燃燒、毒或流血傳出去一律是擴散：瘟疫的 250、火毒的 90、E9 血河的 60），以及節點資料標了 `spread: true` 的 `applyAilment` 半徑（火星的「點燃 90 內最近的 2 隻」寫成帶 `radius: 90`、`maxTargets: 2`、`order: 'nearest'` 的標記效果）。擴散也是範圍，所以半徑是 `r × areaFactor × spreadFactor`，一個積，在同一個 `sizedEffect` 裡算（`effects/types.ts`：擴散的效果倍率是 `areaFactor × spreadFactor`，其他的是 `areaFactor`）；這個 pass 現在在兩個倍率任一個不是 1 時跑。
    - 節點資料標了 `spread: true` 的目標選擇器 `range`：選目標的距離不是範圍（上面不縮放的清單），所以只乘 `spreadFactor`。`compileSelector` 把標記的 range 照寫的值記在 `CompiledSelector.spreadRange`（沒標記是 −1），`spreadSelector`（`effects/select.ts`）從它算 `rangeSq`；觸發的選擇器在同一個 pass 裡換（只在 `spreadFactor` 不是 1 時），落雷的 `target` 在 `createRunContext` 建發射器時換。
    - 規則模組自己的擴散距離：`spreadOf(build, r) = r × spreadFactor`（`build/size.ts`），在 hook 裡用到時讀（給 B1 的燎原「60 內」）。它是距離，不乘範圍；模組的擴散若是範圍，另外經過 `sizeOf`。
    其他都不乘：explode、nova、groundZone（焦痕的火地是範圍，吃 `areaSize`）、連鎖、線段、熔岩彈、沒標記的選擇器與 `applyAilment`。`spread` 只能是 `true`，只能標在有 `radius` 的 `applyAilment` 與有 `range` 的選擇器（觸發的 `target` 與落雷的 `target`）上；標在其他地方（`spreadAilment` 本來就擴散、沒有 `radius` 或 `range` 的、其他效果）或不是 `true` 的，由 `validate.ts` 回報並指出位置，schema 的嚴格物件多一個選用欄位。描述照寫的數字引用（寫 90，不寫 90 × 擴散距離），和 `areaSize` 一樣，`spread` 本身沒有玩家看得到的文字。沒有擴散距離的局 `spreadFactor` 是 1：選擇器不換，效果只在 `areaFactor` 不是 1 時乘，M1 在編譯時只多一次 `max` 與一次比較，每 tick 不多做事。
- 招牌攻擊也是模組（`SIGNATURES`；M1 只有 `m1Volley`），產生第 0 個發射器。

#### 4.4.6 命中

`src/sim/combat/`、`src/sim/emitters/`。

- 每個發射器（`EmitterSpec`）每局有一個酬載（`Payload`）：基礎傷害（`values.damage × damagePct`）、標籤、來源、`jumpSource`、RNG stream（發射器用 `combat`，效果用 `effects`）、旗標（招牌攻擊帶 `SIGNATURE`）、`canCrit`、傷害模式與列的快取槽。M1 的齊射是第 0 個發射器，主要命中 `hit|projectile`。
- 發射器、連鎖跳與效果都走同一個 `hitWithPayload`，順序固定：
  1. 暴擊：擲暴擊率，或必定暴擊（steadyAim 的節奏、`critAlways`）；`canCrit` 為 false 時整個跳過（碎裂）。
  2. 異常狀態依序擲：點燃、中毒、流血、感電；機率 0 不擲。
  3. 傷害：`基礎 × 暴擊倍率 × 連鎖保留 × 列的傷害倍率`（有轉換時分段，4.4.9）。傷害模式 `prescaled` 不乘列（C4 的引爆），`pctMaxHp` 是碎裂（4.4.7）。
  4. 目標感電或凍結時 × 受傷倍率；有 `modifyDamage` hook 時依序套用。v3 局的敵人有護盾或堅甲時再經過 `defend`（§4.3 的護盾與堅甲），全部擋下的命中交給 `blockedHit`、回傳 `false`，不走 5、6。
  5. 扣血、統計、事件。致死的命中：先派發 hit／crit 觸發與 `onHit`（帶 `KILLED`，條件看到的是被打中那一刻的目標），再進擊殺；v3 局的洋蔥還有外殼時，致死的命中只打碎一層，當成沒打死的擊中繼續（§4.3 的洋蔥）。
  6. 沒死：施加擲中的異常狀態（每次成功施加都派發 `ailmentApplied`）與 `frostOnHit`，最後才派發 hit／crit 觸發與 `onHit`，所以條件看得到剛施加的狀態。
- 派發只排佇列、只擲 `trigger` stream，所以命中不會重入。
- 連鎖（`combat/chain.ts`）是 M1 的迴圈：跳數由 `chainCount` 擲出，從上一個命中點找最近、這次攻擊還沒打過的敵人，每跳保留 `chainRetention`。
- 每筆傷害（含持續傷害的每一步）只新增一個自己的 `SimEvent`（擊殺、分裂與洋蔥打碎外殼另外發的 `enemyKilled`、`enemySpawned`、`onionLayer` 不算）；hook、觸發、動態項與轉換的清單是空的時候都走快速路徑。

#### 4.4.7 異常狀態

`src/sim/ailments/`、`src/sim/systems/ailments.ts`。

- 持續傷害每 15 tick（0.25 秒）結算一步，第 k 步涵蓋 tick (15(k−1), 15k]。每隻活著的敵人依 ID 順序：燃燒 → 毒 → 流血，每種一筆傷害（感電或凍結時 × 受傷倍率，再過 `modifyDamage` hook），然後是牠的 `ailmentTick` 觸發。
- **快照與即時 hook**：施加當下就用施加者那一列算好每秒傷害（`基礎 × burnDamage 等 × 異常狀態列的傷害倍率`），列裡的 `when`／`scaling` 也在那時判斷，之後不再變。要每一步重算的寫成 `modifyDamage` hook：它在每一步收到那一步的種類、目標與歸屬來源。異常狀態的列讀第 0 跳（狀態不記得怎麼送到），所以「每跳」的縮放不會影響持續傷害。
- **有上限的燃燒**（M1 與沒有無盡烈焰的 build）：沿用 M1 的每層記錄（`ailments/records.ts`），滿了換掉最弱的一層；被換掉的那層在這個 tick 已經結算過的部分不再計入（C3.7b 的修正）。每層記錄帶深度、來源類別與歸屬。
- **分桶環**（毒，以及無盡烈焰下的燃燒、大出血下的流血；`ailments/rings.ts`）：
  - 每隻敵人每種狀態、每個來源類別（中心、外盤、融合）最多一個環；融合的環算給第一個施加的融合。
  - 一個環 64 桶，一桶一步：存那一步速率的變化、頭尾不滿一步的傷害、在那一步結束的層數；表頭存目前速率、剩餘傷害、層數與最後一步。施加 O(1)、每一步 O(1)，**和層數無關**。超過 63 步（15.75–16 秒）的持續時間截到那裡。
  - 擴散（瘟疫）搬每一桶的速率與傷害 × 比例；層數搬最晚結束的 floor(比例 × 活著的層數) 層。只有「當下這一步」那一份是近似，誤差最多一步。擴散標了 `fill` 時（瘟疫、火毒），每隻敵人只收到「補到和死者一樣多」的份：剩餘傷害與層數各自算缺口，已經一樣多的不收，也不算進事件的 `targets`（`fillRings`）。有上限的燃燒記錄不看 `fill`，層數上限已經擋住。
  - 環放在 typed array 物件池，取出時清空；最後一步、死亡與漏怪時歸還。
- **流血**：每隻敵人只留最強的一個（剩餘傷害較多的才取代；被取代的已累積部分留到下一步）。移動中的 tick ×3（`flags.bleedMoveMult`），靜止 × `bleedStationaryMult`（基礎 1）。大出血的 8 層模式見下面（C7b）。
  - **大出血的環**（C7b，C7 設計 §2.10，C3 設計 A11，lead 的 W2）：模組設 `flags.bleedRings`（基礎 false）與 `flags.bleedMaxStacks`（`BLEED_RING_MAX_STACKS`，8，只在 `bleedRings` 時讀；大出血另外把 `bleedMoveMult` 設 1）。照無盡烈焰的燃燒環：流血改放在環的 `RING_BLEED` = 6..8（中心、外盤、融合），和毒一樣，最強一個的欄位不動。環陣列的長度依局而定：有 `bleedRings` 的局是 `RING_SLOTS_BLEED`（9），其他局照舊 `RING_SLOTS`（6）；`spawn.ts` 的字面值與 `releaseAilments` 都用這一局的長度，所以 M1 的局配置與迴圈都和原本一樣。
  - 上限：活著的層數從三個流血環的表頭讀（`liveBleedStacks`：還有層沒結束的環算它的層數，層數算到它們最後一步，和毒一樣；全部結束的環算 0），不加 `Enemy` 欄位。施加時活著的層數 ≥ `bleedMaxStacks` 就拒絕（不發 `ailmentApplied`），以下的照空位施加；`ailmentApplied` 的 `stacks` 是施加之後的層數。
  - 一步：在毒之後，三個環那一步的總和 × `(bleedStationaryMult × (15 − m) + bleedMoveMult × m) / 15`，m 是那一步裡牠移動的 tick 數（沿用 `Enemy.bleedMovedTicks`：movement 與寶藏怪的轉圈在牠有一層跨過這個 tick 時記一次，`countBleedRingMove`；這一步結算時歸 0）。兩個倍率相等時（大出血的 ×1）和逐 tick 的算法完全相同。
  - 這個模式裡流血的讀者與寫者都經過環：施加（`applyBleed`，擊中的 `applyDots` 與效果的 `applyStacks` 都走它）、一步（`stepBleedRings`）、剩餘與吸收（`remainingOf`、`consumeAilment`，C4.10 的引爆；剩餘用現在的移動或靜止倍率）、`doomed`、`targetHas: 'bleed'` 與擊殺的 `heldFlags`（多收 `ctx`）、死亡與漏怪的 `releaseAilments`。搬移流血的路徑只有 E9 的血河（`raiseBleedRings`，見下一條）；瘟疫只搬燃燒與毒。M1 多付的：施加、毒那一步、`doomed`（有環的敵人）、引爆與吸收流血、`targetHas` 與擊殺的 `heldFlags`（最強一個沒有流血時）各一次旗標判斷；減速或流血的移動迴圈裡，每隻沒有最強一個流血在移動的敵人每 tick 一次；生成時一次選長度。
  - **血河的流血擴散**（E9，gd:402「每 0.5 秒，流血的敵人讓身後（離中央更遠的一側）60 內的敵人也流血」，lead 的 S1–S7）：`spreadAilment` 多一個 `ailment: 'bleed'` 成員（`radius`、`effect`、`behind`、`maxTargets`、`order`）。`behind` 只有這個成員有：schema 只在它上面收，沒經過 schema 的資料帶在燃燒或毒的擴散上由 `validate.ts` 回報；`maxTargets` 的檢查和毒的一樣。執行器呼叫 `ailments/apply.ts` 的 `spreadBleed`：
    - 事件那隻敵人在效果執行時沒有活著的流血（沒有大出血時是最強一個的 `bleedUntil > now`，大出血下是 `liveBleedStacks > 0`）就什麼都不搬、不發事件。否則查一次 `within()`（半徑是擴散距離，× `spreadRadius` × `areaSize`），候選依 `within()` 的順序（ID 順序），去掉自己；`behind` 只留 `Enemy.dist` 嚴格大於牠的（兩邊都讀效果執行當下的值：這個 tick 移動之後的，被效果預算延到下一 tick 的就是那個 tick 的）；然後才數 `maxTargets`（`order: 'nearest'` 時取 `orderNearest` 的最近幾隻）。拒收的也佔 `maxTargets` 的名額，和毒的擴散一樣（毒的每隻都收）。
    - 沒有大出血：每隻候選拿到一份 `bleedDps × effect`、到來源自己的 `bleedUntil`、歸屬來源的 `bleedSource` 的流血，深度是佇列項目的深度，經過 `addBleed`：只有剩餘傷害比較少的才被取代（gd:395「同一隻只算最強的一個」），元素護盾在 `addBleed` 裡乘。
    - 大出血（`bleedRings`）：目標層數是 min(來源活著的層數, `bleedMaxStacks`)；候選已經有這麼多層就不拿。否則依環的順序（中心、外盤、融合）從來源每個活著的流血環搬 k 層（k = min(n, 還差的層數)，n 是照 `RingPool.spread` 數活層的方式數出的那個環的層數；不在持續傷害那一步的 tick，正在走的那一步裡較早結束的層也算，和 `liveBleedStacks` 一樣），用 `RingPool.spread` 的比例 k/n：剩餘傷害的 k/n（每層的傷害是來源每層的 × `effect`）、最晚結束的 k 層、同一個結束、同一個來源類別（`raiseBleedRings`；新的環拿搬過去那個環的歸屬，受方已有的環保留自己的；元素護盾乘在受方的比例上）。所以受方最多升到來源的層數，不會超過。`applyBleed` 要一個環沒有的每秒傷害，又會把每層拉到同一個結束；`moveRings` 會寫毒的 `poisonStacks` 與 `poisonRingEnd`，所以兩個都不用。`ailmentTick` 在持續傷害那一步之後跑；同一個 tick 在那一步之前的擴散（當場執行的擊殺轉移）也一樣精確：n 照 `RingPool.spread` 數活層的方式數（`RingPool.liveCount`，在那一步結束的層不算），所以每一層都是整層連同它的傷害搬過去。留下的只有一點：目標層數（來源的 `liveBleedStacks`）和受方自己的層數都還算著在那一步結束的層，所以那一步之後，受方的層數可能比來源撐過那一步的層數多，最多多出來源在那一步結束的層數。反過來，受方自己在那一步結束的層也佔著它還差的層數，所以它可能比那一步之後的擴散給的少，最多少它自己在那一步結束的層數；佔滿時它什麼都不拿、不算進 `targets`、深度不變（持續傷害那一步裡的擊殺擴散，只有 ID 排在死者後面、還沒走那一步的敵人會遇到）。
    - 來源的流血完整不動。拷貝不發 `ailmentApplied`（和燃燒、毒的擴散一樣）；來源有活著的流血的每次執行發一個 `ailmentSpread { ailment: 'bleed', enemyId, x, y, radius, targets }`，`targets` 是真的拿到的隻數（可以是 0）。渲染器只對 `ailment === 'poison'` 畫毒的綠環；血河的紅色軌跡是 B3 的。
    - 觸發是 B3 的資料：`{ on: 'ailmentTick', when: [{ ailment: 'bleed' }], every: 0.5, do: [{ kind: 'spreadAilment', ailment: 'bleed', radius: 60, behind: true }] }`，放在 `outer.bleed`（非流血角色身上的流血歸 outer.bleed，impl §2.1）。ailmentTick 的 `ailment: 'bleed'` 條件在大出血下也看環（`holdsAnyBleed`），所以只有環的敵人也會觸發。它走一般的深度上限：命中的流血（深度 0）傳出去是 1，再傳是 2、3，深度 3 的那隻觸發時被擋（`triggerDepthCapped`），一條鏈最多 3 跳；放在當場執行的擊殺觸發上則和瘟疫一樣不受深度上限。沒有流血擴散的 build 每 tick、每次擊中都不多做事；有的話每次執行一次 `within()`。
- **感電**：層數有上限、共用一個計時器，本身不造成傷害。所有讀層數的地方都經過 `activeShockStacks`，過期就是 0。
- **受傷倍率** = `1 + frozenDamageTaken·[凍結中] + shockEffect·感電層數`（相加），命中與持續傷害都乘；沒有感電也沒有凍結時不算。
- **冰冷、凍結、碎裂**（`ailments/frost.ts`）：
  - 每隻敵人一個 0–1 的冰冷量表（命中的 `frostOnHit`、`addFrost` 效果）。量表會減速，上限 `frostSlowCap`（一般 30%，Boss 少 0.15，也就是 15%）。
  - 減速（`enemySlow`）：凍結中是 1（整步不走）；否則取冰冷量表的減速、全局減速（`globalSlow`）、地面區域的減速與 E2 的毒層減速裡最大的一個，不相加（fork E2/F1 的預設）。毒層減速（神經毒，§4.4.5 的 `poisonSlow`，lead 的 H4）只在 `BuildFlags.poisonSlowPer > 0` 的局算：`min(max, slowPer × floor(livePoisonStacks / stacksPer))`，初始值下 4 層 0、5 層 2%、99 層 38%、100 層以上 40%；Boss 吃全額，和區域減速一樣，不套冰冷的 Boss 上限差（fork E2/F2 的預設）。毒在哪個 tick 結束，那個 tick 起就不再減速（`livePoisonStacks` 看 `poisonRingEnd`）。movement 的快速路徑多判斷一次 `poisonSlowPer !== 0`，有這條規則的局走減速路徑；減速路徑裡每隻敵人多判斷 `poisonRingEnd > now`（守著它的旗標是每局不變的常數，每次呼叫 `moveSlowedOrBleeding` 讀一次），沒有任何減速的敵人照樣走完整步。其他讀 `enemySlow` 的地方：寶藏怪的 `orbitTurn`（`enemyAi.ts`）、熔岩彈的預判 `lead`（`lob.ts`）與 `remaining.ts` 的 `bleedRemaining`，都經過 `enemySlow` 拿到這一項。沒有這條規則的局（每個 M1 的局）每 tick 在 movement 的快速路徑多判斷一次 `poisonSlowPer !== 0`，每次呼叫 `enemySlow` 多判斷一次 `poisonSlowPer > 0`，結果逐位元不變。
  - 一般敵人滿了凍結 `freezeDuration`（1.2 秒），之後 180 tick 不再累積；Boss 不凍結，滿了量表歸零、鎖 252 tick（4.2 秒）。兩者都發出 `freeze` 中心事件（任何冰冷來源都算）。融合類的凍結酬載在任何連續 60 tick 內最多 8 次；超過時照樣凍結、其他監聽照跑，只記次數。
  - 凍結中死亡會碎裂：對 `shatterRadius`（90）內的其他敵人造成死者最大生命 × `shatterDamage`（15%），標籤 `hit|area|cold`，不會暴擊，歸屬是凍住牠的那個冰冷的來源。碎裂是固定編號 0 的觸發（`SHATTER_TRIGGER`），所以被碎裂殺死的敵人不會再碎裂，E6 的 ◆連鎖碎裂例外（下面）。
  - 碎裂只吃有界的加成：中心或融合範圍的 `when`／`scaling` 動態項，加上玻璃大砲的 ×2（`flags.shatterMult`）；不吃不帶標籤的 more（強化∞）、靜態的範圍加成（融合精通），也不吃外盤、樞紐、昇華範圍的加成。這樣「%最大生命」的傷害不會被 build 的幾百倍再放大（game-design-v3 強化∞ 的註腳）。
  - **霜晶中心盤的引擎**（E6，lead 的 F1–F7）：gd:105 的 ◆連鎖碎裂、gd:106 的 ◆粉碎、gd:526 冰火「熱震」的「解凍」與 gd:527 冰雷「超導」的冰冷 ×1.5（B5 的霜蝕 gd:119 之後沿用 Boss 那一項）。節點資料、`RULE_IDS`、規則模組與節點文字都是內容批次 B3 的；這個 commit 只加四個 `BuildFlags` 與一個效果，測試用 TestModule 代替模組。全部在初始值、沒有 `thaw` 時，每一局（含 M1 的每一局）逐位元不變。
    - **連鎖碎裂**（`BuildFlags.shatterChain`，初始值 false，lead 的 F1）：被碎裂的傷害殺死的敵人（擊殺的 origin 是 `SHATTER_TRIGGER`），不管有沒有凍結，都照凍結中的死者記一次碎裂（`recordPendingKills`，`effects/dispatch.ts`）：值是牠的最大生命，`shatterDamage` 與 `shatterRadius` 照用，發 `shatter` 事件，`shatter` 觸發也照跑。歸屬是殺死牠的那次碎裂的來源（沒有凍結的死者的 `frostApplier` 是舊的；凍結中的死者也一樣歸給那次碎裂，D5），讀效果階段正在跑的項目 `ctx.effectEntry`：碎裂傷害造成的擊殺只發生在碎裂執行器的擊中裡，碎裂從不 inline，也沒有資料或模組能寫出它的效果。連鎖的那一筆 origin 記 −1，讓規則 3 放它在自己的擊殺上觸發；深度照每一筆待處理擊殺記死者的 `killDepth`（殺死牠的碎裂的深度），所以它的傷害再深一層，MAX_DEPTH（3）照樣結束連鎖：深度 0 的擊殺之後，第一次碎裂與兩次連鎖碎裂造成傷害，第三次連鎖在派發時被擋下（`triggerDepthCapped`）。沒有這個旗標時，碎裂殺死的敵人照舊不碎裂。
    - **粉碎**（`BuildFlags.frozenNoSplit`，初始值 false，lead 的 F2）：死亡時凍結中（`frozenUntil > now`）的敵人不分裂：`split`（`systems/spawn.ts`）讀到 `splitInto` 之後直接回傳空的範圍，不從 `splitRng` 抽任何東西；`killEnemy` 呼叫它時還沒有任何東西能結束凍結（D1）。增殖的子代照樣出現（`multiply` 在 `split` 之後），`splitTransfers` 照樣作用在有的子代上。
    - **解凍**（效果 `{kind: 'thaw'}`，`ThawSpec`，沒有數字、不吃係數，lead 的 F3）：事件的敵人（或選擇器挑的）活著、凍結中、不是 Boss 時，凍結在 now 結束（`frozenUntil = now`），冰冷免疫從解凍開始（`frostLockUntil = now + frostImmuneTicks`，lead 對 A10 的裁定）；量表和自然解凍時一樣是 0（凍結時歸零，鎖住期間不累積）。不在凍結、死了或是 Boss（從不凍結）都不做事（`thawEnemy`，`ailments/frost.ts`）。不發任何事件，不算凍結也不算碎裂；解凍後、再凍結前死掉的敵人不碎裂。讀凍結的地方（移動、敵人 AI 的計時暫停、受傷倍率、條件、擊殺的碎裂與粉碎、畫面的冰色）都直接讀 `frozenUntil`，畫面在下一幀的 `holdsFrozen` 就看到解凍（`render/enemies.ts`），不需要通知誰。驗證：在沒有活的敵人的事件（`ENEMYLESS_EVENTS`、kill、diedWithAilment、shatter、contact）上沒有選擇器時擋下，`'player'` 選擇器也擋，訊息照 chainBolt 的寫法。它和沒有半徑的 `addFrost` 一樣只作用在目標身上（`CompiledEffect.fanout`），所以中心事件的清單上每隻各一次（D2）。
    - **冰冷增益**（`BuildFlags.frostGainShocked`、`frostGainBoss`，初始值 0，lead 的 F4）：`addFrost` 在元素護盾的 × `WARD_AILMENT_MULT` 之前把量乘上 `1 + (感電中 ? frostGainShocked : 0) + (Boss ? frostGainBoss : 0)`，所以命中、地面區域、`addFrost` 效果的冰冷都吃（A11）。感電用 `holdsShock`（`shockUntil > now` 時的層數 > 0）。`compileBuild` 在模組之後檢查兩個都是有限且 ≥ 0，錯誤訊息帶欄位與值；所以兩個相加是 0 就是都沒有，只有不是 0 時才讀感電。×0.25 是 2 的次方，先乘或後乘結果完全相同。
    - **成本**：碎裂造成的擊殺在 `recordPendingKills` 多一次判斷與一次旗標讀取，其他擊殺的判斷次數不變（都只在會凍結的 build）；`split` 每次能分裂的死亡多一次旗標判斷（M1 的五角也付）；`addFrost` 多一次判斷（只在有冰冷的 build）；`thaw` 只在有它的 build 跑。
    - **形狀**：`BuildFlags` 多 4 個（42），`EffectSpec` 的聯集多 1 個（`ThawSpec`，21 種），`COEF_FIELDS`、`COEF_FORMAT`、`EFFECT_TEXT`、執行器表與兩個 zod 聯集各多 1 項，en 與 zh-TW 各多 1 個 i18n 鍵（`web.effect.thaw`）；`RunContext` 的自有屬性、`ctx.sys`、`COUNTER_IDS`、`SimEvent` 的聯集、`Enemy` 的鍵與 `CompiledBuild` 的成員都不變。
    - **GOLDEN-C4**：四個都在 M1 的齊射上用 `frostOnHit`（沒有用 iceFan）：`shatterChain`（`shatterDamage` 1.5、`shatterRadius` 180，fixture 的第 12 波起；每次碎裂都找得到死者，連鎖碎裂裡有很多沒有凍結的死者，最多兩代，第三代被擋下）、`frozenNoSplit`（v3 波次的第 8 波起，五角從第 1 波起、每波一隻帶 3 個詞綴的菁英；凍結中死亡的五角沒有碎片、其他的 3 個，兩個 seed 都有一隻凍結中死亡的增殖六角留下 2 隻子代）、`thaw`（點燃 0.3，冰火的 ailmentApplied 燃燒觸發在 `targetHas: 'frozen'` 時解凍；每次解凍都在點燃時、鎖到解凍後 180 tick，鎖住期間的擊中不累積冰冷，解凍後死掉的不碎裂）與 `frostGain`（`frostOnHit` 0.125、感電 0.5，兩個增益都是 0.5，fixture 的第 10 波起，有 Boss；只挨一次擊中的 tick 的冰冷是 ×1、感電或 Boss ×1.5、感電的 Boss ×2）。覆蓋由同一檔的四個測試釘住。
- **「燒得死嗎」**（`doomed`，找目標用）：`hp ≤ 燃燒記錄剩餘 + Σ環的剩餘（大出血下含流血環，不加權） + 流血剩餘`；沒有環與流血時就是 M1 的算式。v3 局的洋蔥還有不只一層外殼時一律是 false（§4.3 的洋蔥）。

#### 4.4.8 觸發與效果

`src/data/triggers.ts`（詞彙）、`src/sim/effects/`。這裡說明 impl §2.6 的安全規則 1–8 落在哪裡，以及三個刻意的例外。

- `TriggerSpec = { on, every?, when?, do }`。
  - 已接上的事件（`WIRED_EVENTS`，驗證擋掉其他的）：hit、crit、kill、diedWithAilment、nthAttack、waveStart、periodic、heroHit、contact、ailmentApplied、ailmentTick、freeze、shatter，C4 的 explode 與 chainJump（§4.7.5），C5 的 droneImpact（§4.6），C5.7 的 droneExpire（§4.6.8），E17 的 waveCleared（下面的利息）。
  - 效果：`applyAilment`、`spreadAilment`、`explode`、`nova`、`push`、`addFrost`、`heal`、`gainShards`；C4 加了 `groundZone`、`repeatAttack`、`detonate`、`projectiles`、`slashLine`、`coinHit`、`chainBolt`（§4.7）；C7.2 加了 `shield`（§4.3）；C6b.2 加了 `comboStack` 與 `buff`（下面的連擊）；C5.7 加了 `spawnDrone`（§4.6.8）；E6 加了 `thaw`（§4.4.7 的冰冷）；E9 讓 `spreadAilment` 也能搬流血（§4.4.7 的血河）；E15 加了 `pull`（下面的拉）；E17 加了 `spendShards`（下面的花費）與 `interest`（下面的利息）。
  - **拉**（`pull {to: 'auraEdge' | 數字}`，E15，gd:455 光環外盤的◆引力，lead 裁決 V1）：和 `push` 不同，它只動這次效果的目標（`liveTarget`，事件的敵人或觸發選擇器選的那隻，像沒有半徑的 `addFrost`），不動半徑內的每一隻；沒有選擇器時，中心事件（explode、freeze）的清單照樣每隻扇出一次。R 是 `'auraEdge'` 時的光環邊緣 `auraReach(build)`（`src/sim/build/size.ts`：`sizeOf(build, auraRadius)`，乘上範圍倍率，和脈衝與 `inAura` 的範圍同一個函式；build 沒有光環發射器也一樣），或數字本身（場地單位，不乘範圍倍率）。目標比 R 遠才拉：落點是 R，或 R − εR、R − 2εR… 裡第一個讓位置通過脈衝與 `inAura` 那條含等號平方比較（dx² + dy² ≤ R²）的距離（`landing`；只用 `(ux, uy)` × R 的話，約 44% 的方位會差一個 ulp 落在外面），位置照 `push` 從 `(ux, uy)` 與落點算；已經在 R 以內的不動（`dist = min(dist, R)`），Boss（`Enemy.boss`）不管資料選了什麼都不動，死掉的或沒有目標時什麼都不做。拉動了才重建格子，同一 tick 之後的效果在新位置找到牠。不抽 RNG、不發事件（畫面要等 E19）。驗證：數字要有限且 ≥ 0；要有活著的敵人（和 `thaw` 同一條規則）：periodic、waveStart、heroHit、droneExpire、kill、diedWithAilment、shatter 與 contact 的事件本身沒有活著的敵人，要用觸發選擇器（`target {pick}`，收選擇器的事件才能用），`pick: 'player'` 擋掉。它沒有係數欄位，`ruleNumbers` 不引用距離（和 `push` 一樣是文字），所以手寫描述只要引用觸發自己的數字（例如引力的 4 秒）。
  - **花費**（`spendShards {fraction, liveTarget?}`，E17，gd:500 ◆撒幣的「每枚花本局碎片 0.1%」與 gd:502 ◆買斷的「每次花本局碎片 0.2%」，lead 裁決 27、G2、G5）：從這局的碎片拿走 `SimState.shards × fraction`（`Num`，不取整，和 `gainShards` 一樣），加進新的計數 `SimState.shardsSpent`（`Num`，開局 0，在 `SimState` 裡和 `shards` 並列；不在 `RunResult` 裡：網頁 fuzz（`src/meta/web/fuzz.ts`）與 `fuzzSummons`（`src/sim/testing.ts`）的報告雜湊整個 `RunResult`，多一個欄位每個 build 的雜湊都會變；指紋、GOLDEN 與 GOLDEN-C4 只雜湊 `projectResult`（GOLDEN-C4 另加 `damageBySource` 與計數器））；錢包不是這局的，從不被花。`fraction` 要有限而且在 (0, 1]（`spendShardsIssues`，`src/data/triggers.ts`；資料在驗證擋，規則模組加的效果由 `compileEffect` 再擋一次，照 lead 裁決 R8 的 chainBolt），所以剩下的從不低於 0，fraction 1 正好花光、剩 0，0 碎片時什麼都不變。它不需要目標，所以和 `comboStack` 一樣每個觸發事件（`TRIGGER_EVENTS`）都能用，有沒有選擇器都可以；不扇出（中心事件的清單只花一次）、不抽 RNG、不發事件，融合的係數從不縮放成本（`COEF_FIELDS.spendShards` 是空的）。同一次觸發的效果照 `do` 的順序執行，所以寫在 coinHit 或 execute 前面的花費先做，同一個 `do` 的兩次花費第二次花第一次剩下的；但 `shardsHeld` 一個 tick 只在 globals 步驟（4b）寫一次，效果在步驟 11 執行，所以同一個 `do` 裡花費後面的金幣讀的是這個 tick 4b 寫的值（花費之前，也在這個 tick 的擊殺之前），花費到下一個 tick 的 4b 才算進 `shardsHeld`；被預算延到之後 tick 的效果讀它執行那個 tick 4b 的值。execute 殺死目標，不讀 `shardsHeld`。什麼時候付（lead 裁決 G5）：沒有 `liveTarget` 的花費在每次觸發都付，不管後面的金幣或處決找不找得到活目標（擊中本身就致命，或目標在效果階段之前已死，也照付）；`liveTarget: true` 的花費只在它執行時事件的敵人（或選擇器挑的）還活著才付（`execute.ts` 的 `liveTarget`），和同一個 `do` 後面的 coinHit、execute 找目標用的是同一個判定，所以花費跟著金幣或處決一起付（execute 另外跳過 Boss）；只有一個 tick 的效果預算（`EFFECTS_PER_TICK`）剛好在花費和後面的效果之間用完時，後面的效果延到下一個 tick，目標可能先死，這時花了卻沒有金幣或處決。帶 `liveTarget` 的花費和 coinHit 能用的情境一樣：在沒有敵人的事件（`ENEMYLESS_EVENTS`：waveStart、periodic、heroHit、droneExpire）上要有目標選擇器，所以 waveStart 不能用；它只能是 true 或省略（和 `seat` 一樣），編譯時不再擋（用錯情境只是永遠不付，不會破壞任何不變量）。`ruleNumbers` 把 fraction 寫成不取整的百分比（0.001 是 `0.1%`），手寫描述要引用它；生成的效果句是「spend 0.1% of this run's shards」／「花本局碎片 0.1%」，帶 `liveTarget` 的是「spend 0.1% of this run's shards if the target still lives」／「目標還活著才花本局碎片 0.1%」。
  - **利息**（事件 `waveCleared` 與效果 `interest {rateStep?, rateMax?}`，E17，gd:501 利息的「每波結束拿本局碎片的一部分當利息，每次觸發利率提高 0.5 個百分點，最多 10%（初始值）」、◆複利的「利息也算進持有碎片加成」與◆獎勵波的「每 10 波的利息 ×3」，Hoshi 的第 23 項的預設、B4 的 lead 裁決 23a 與 24、lead 裁決 G1–G5）：
    - 事件：waveControl 步驟（13）每清掉一筆波次紀錄就發一次 `waveCleared`，照 `open` 的順序（開始的順序；重疊的波次與上限波各一次，同一個 tick 清掉兩波就發兩次），在角色身上、沒有敵人、深度 0，值是那一波的波次（`fireWaveCleared`，`src/sim/effects/dispatch.ts`；`SimEvent` 的 `waveCleared` 照舊先推）。它是沒有目標的事件（`TARGETLESS_EVENTS`，所以也在 `ENEMYLESS_EVENTS`）：條件和 waveStart 一樣只收 `chance`、`cooldownSec` 與 `comboAtLeast`；不收觸發選擇器（它在 death 步驟壓縮之後才發，格子已經過了最後一次查詢，§4.3 的格子約定），所以需要敵人的效果在這裡和 waveStart 一樣用不了。沒有 waveCleared 觸發的 build 每清掉一波只多一次空清單判斷。
    - 什麼時候付：只放 `interest` 效果的 waveCleared 觸發（`runsAtClear`，`src/data/triggers.ts`；`CompiledTrigger.inline`）在清波的當下經過 inline entry 執行，和擊殺的轉移觸發在擊殺當下執行一樣（深度 1，閘門照 `fireOne`），所以這局最後清掉的一波（上限波，或角色死掉那個 tick 清掉的）在 runEnd 的結束判斷之前就付了；其他效果的 waveCleared 觸發照常進佇列，在下一個 tick 的 effects 執行（這局的最後一個 tick 就不會執行）。
    - 每次付：`rate = min(rateMax, interestRate + n × rateStep)`，n 是之前付過的次數（`SimState.interestPayouts`，每次付 +1，付 0 也算）；`base = SimState.shards`，`BuildFlags.interestHeld` 時再加上利息池；`paid = base × (rate × m)`（`Num`，不取整），m 在波次是 `BONUS_WAVE_EVERY`（10）的倍數時是 `bonusWaveInterest`（`rate × m` 只在獎勵波才乘），其他波是 1。`interestRate`、`bonusWaveInterest` 不大於 0（NaN 也算）時當 0，所以從不付負的。預設 `INTEREST_RATE_STEP` 0.005、`INTEREST_RATE_MAX` 0.10（初始值，`src/data/triggers.ts`）。付進新的利息池 `SimState.interestShards`（`Num`，開局 0，在 `SimState` 裡和 `shards`、`shardsSpent` 並列），從不進 `SimState.shards`；不抽 RNG、不發事件、不扇出，融合的係數不縮放它（`COEF_FIELDS.interest` 是空的；觸發的機率照常乘係數，但模板融合只把酬載放在中心事件上，那裡驗證不收利息）。
    - 級數（B4 的 lead 裁決 23a）：利息的級數提高 `interestRate`（gd:501「利息（利率）」），利息觸發每波只付一次：在清波當下執行的觸發（`runsAtClear`）在 `webBuild`（`src/meta/web/build.ts`）與 M1 的 `collectExtras`（`src/meta/stats.ts`）不論節點的階數只放一次，放在第 1 階的位置；其他觸發照舊每階一份，逐位元不變。說明文字也不替它加「（每級各一次）」（`web.rank.each`，`src/ui/web/text.ts`）。所以一個 4 級的節點帶 flat 的 `interestRate` 與利息觸發，買到第 3 級時每波付一次，起始利率是第 3 級的（3 × 每級），n 每波加 1，不是 3。
    - ◆複利：`BuildFlags.interestHeld`（初始值 false），由規則模組寫；設了時 globals 步驟的 `shardsHeld` 是加權的錢包 + `SimState.shards` + 利息池，利息的 base 也加上利息池（上面）。沒設時 `shardsHeld` 照舊，逐位元不變（`stepGlobals` 的 `pool` 是 false）。還沒有 `RULE_ID`、模組或資料寫它（B4 做）。
    - 結算（lead 裁決 G5）：`RunResult.interestShards` 是這局結束時的利息池；`settleRun` 把 `result.shards + result.interestShards` 加進錢包，`settleUnfinishedRun` 加 `progress.shards + progress.interestShards`，`settleWebRun` 走 `settleRun`；`Settlement` 多一個 `interestFromRun`（`shardsFromRun` 照舊是這局自己的碎片）。v3 結果畫面在利息池大於 0 時多一行「Interest」／「利息」（`resultRows`，`src/ui/v3/resultRows.ts`，由 `src/ui/v3/result.ts` 畫出），錢包那行是結算後的錢包，已經含利息。存檔格式不變：錢包本來就是一個 `Num`，一局的狀態不存檔。平衡模擬器的 v3 session 的 `earned` 也加上利息（`settlementEarned`），CSV 的 `shardsFromRun` 欄照舊是這局自己的碎片。網頁 fuzz 與 `fuzzSummons` 雜湊整個 `RunResult`，多一個欄位每個 build 的雜湊都變（E17 的 `shardsSpent` 因此沒放進 `RunResult`；利息池要結算，所以要放）；指紋與 GOLDEN 只雜湊 `projectResult`，GOLDEN-C4 另加 `damageBySource` 與計數器，三者都不含利息池，所以不動（只有 ◆複利 的局經過 `shardsHeld` 影響傷害）。
    - 驗證：`interest` 只能用在 waveCleared，而且那個觸發的 `do` 只能有利息效果（可以有好幾個，各自付一次、各自加 n），`rateStep` 要有限且 ≥ 0、`rateMax` 要有限且在 (0, 1]（`interestIssues`；資料在驗證擋，規則模組的觸發不經驗證，所以 `compileTrigger` 擋放錯地方的、`compileEffect` 再擋欄位，模組的 `addEffect` 不收利息）。`ruleNumbers` 把 `rateStep` 寫成百分點（0.5，或 0.5%）、`rateMax` 寫成百分比（10%），省略時是預設值。生成的句子是「At the end of each wave: earn interest on this run's shards, the rate rising 0.5 percentage points each time, at most 10%」／「每波結束時：拿本局碎片的一部分當利息，每次利率提高 0.5 個百分點，最多 10%」；起始利率是 `interestRate` 自己的那一行。
    - **形狀**：`TRIGGER_EVENTS` 多 1 個（18），`EffectSpec` 的聯集多 1 個（`InterestSpec`，24 種），`BuildFlags` 多 1 個（`interestHeld`，46），`STAT_IDS` 多 2 個（70），`web.en.json` 與 `web.zh-TW.json` 各多 2 個 key（536 → 538），`en.json` 與 `zh-TW.json` 各多 3 個（399 → 402）。
  - 條件：目標帶著的狀態、種類、血量、層數，C7.4a 的行為狀態（`targetState`：衝刺中、停下來）與冰冷門檻（`targetFrostAtLeast`；兩個都見 §4.3 的敵人 AI），E2 的 `targetIs`（`TARGET_IS_PICKS`，目前只有 `highestHp`：目標是這個 tick 生命最高的敵人，條件碼 9，見下面的每 tick 變數；和其他目標條件一樣能用在修正與有目標的觸發，沒有目標或不在一局裡（`ctx` 是 null）一律不成立，lead 的 H1），機率、冷卻、`hitIs`、`victimHas`、`killedBy`、`ailment`，E15 的 `inAura`（`{inAura: true}`，只有 true：目標的中心在光環的範圍內，也就是 `dx² + dy² ≤ r²`，r 是 build 依面積係數縮放過的 `auraRadius`（`sizeOf`），和脈衝打得到的範圍是同一個函式（`src/sim/build/size.ts` 的 `auraReachSq`）、同樣含邊界（lead 的 19、W2）；檢查的當下讀目標的位置；只在有光環發射器（任何來源，模組 `addEmitter` 的也算，`BuildFlags.hasAura`，`compileBuild` 在最後依發射器設定，模組寫的值會被蓋掉）的一局成立，沒有光環時不論 `auraRadius` 多大都不成立；`ctx` 是 null（估算、說明）一律不成立；條件碼 11，沒有運算元；和 `inZone` 一樣能用在修正與有目標的觸發（`CONDITION_CONTEXTS` 和 `inZone` 的相同），沒有目標的事件驗證會擋；帶它的修正是條件修正，走擊中列的動態路徑（`evalDynamic`），每次讀到那一列時多一次距離判斷；驗證擋 `false` 與同一個物件裡的其他 key，`compileCondition` 也擋 `false`；說明寫「光環內」，是描述敵人的條件（`ENEMY_CONDITIONS`），所以◆弱化寫成「傷害提高 20%（對光環內的敵人）」），E14 的 `comboAtLeast`（`number | 'full'`：這一局的連擊層數（`ctx.sys.combo.stacks`）在檢查觸發時至少是這個整數（事件發生的當下；擊殺延後的觸發，也就是不是轉移的 kill、diedWithAilment 與 shatter 觸發，在那個 tick 的 death 步驟才檢查，那之前同一個 tick 加的層也算進去），`'full'` 是至少 `BuildFlags.comboFull`，見下面的滿層；條件碼 10，`a` 是層數，`'full'` 是 −1；只能用在觸發，所有事件都可以（`CONDITION_CONTEXTS` 是 `TRIGGER_EVENTS`），修正不行：`Modifier.when` 的 schema 只收目標條件，驗證對修正的條件查 `CONDITION_CONTEXTS` 的 `'modifier'`，`compileCondition` 沒有事件時丟錯；數字要是 ≥ 1 的整數，驗證與 `compileCondition` 都擋；它不需要目標，`conditionsMet` 在目標是 null 的那一支先判斷它，有目標時是 switch 的一個 case，所以沒有這個條件的 build 在有目標的事件上不多做事；`ctx` 是 null 一律不成立，估算與說明從不判斷觸發的條件；nthAttack 的觸發看到的是那次攻擊自己加的層之後的層數（`countAttack` 先加層再發事件），所以填滿連擊的那一次攻擊如果正好是第 5 的倍數次（從 0 層起的第 20 次），◆爆發就在那一次觸發；第 5 次的計數從開局算起，沒滿層的攻擊也算，lead 的 Z3、Z4）；每個條件能用在哪些事件由 `CONDITION_CONTEXTS` 規定。
  - 每種效果、條件值與縮放變數都和執行它的程式在同一個 commit 加入，並用 mapped type 的登錄表強制，所以資料寫不出模擬還不會跑的東西。
- **連擊**（C6b.2，`src/sim/systems/combo.ts`，gd §4.5）：層數放在 `ctx.sys.combo`（`ComboState`）。只有 `BuildFlags.combo` 為真的局保留層數：`compileBuild` 在規則模組之後，有任何修正縮放在 `comboStacks`、任何 `comboStack` 效果（模組加的也算）、設了 `comboEcho`（殘影，見下）、`bulletDodgeCombo` 大於 0（節奏閃避）或任何觸發（模組 `addTrigger` 的也算）帶 E14 的 `comboAtLeast` 條件時設它，讀層數的模組可以自己設；其他局在每次計數的攻擊（任何發射器的）、每個 tick、每次角色被打各多一次布林判斷，結果逐位元不變（lead 的 K1）。`BuildFlags` 的初始值：`comboCap` 20、`comboIdleTicks` 60、`comboIdleKeep` 0、`comboHitKeep` 0.5（★無盡連擊是 `comboCap` Infinity、`comboHitKeep` 0；◆慣性是 `comboIdleKeep` 0.75）。E14 起 `compileBuild` 在算好屬性之後、招牌攻擊與規則模組之前寫一次 `comboCap = max(1, floor(values.comboCap))`（lead 的 Z2），所以模組寫的值（★無盡連擊的 Infinity 或別的）蓋過它；屬性在基礎 20 時旗標就是原本的 20，編出來的 build 和以前逐位元相同。模組用 `scaleStat`／`offsetStat` 改 `comboCap` 碰不到旗標，要改上限就直接寫 `flags.comboCap`。
  - 招牌攻擊（發射器 0）每次計數的攻擊（`countAttack`）+1 層；重複攻擊不計數、授予的發射器的攻擊是它自己的，都不加。`comboStack {stacks}`（1–20 的整數）加它的層數。兩者都停在上限。
  - 連擊步驟在 emitters 階段開頭（`step()` 的 6，角色活著時）：招牌攻擊這個 tick 沒有目標可選就把閒置數 +1，有就歸 0；閒置數每到 `comboIdleTicks` 的倍數，層數留下 `floor(層數 × comboIdleKeep)`，`comboIdleKeep` 大於 0 時至少留 1 層（◆慣性的「不會歸零」）。有沒有目標用招牌攻擊自己的選法判斷：volley、fan、arc、密集彈與砲台只要有活著的敵人；遠投的下一發與沒有砲台的蜂群要場地內的活敵人。
  - 角色被打（漏怪，以及射手的子彈）在發 heroHit 之前留下 `floor(層數 × comboHitKeep)`；全部被護盾吸收的也算，因為它照樣發 heroHit。
  - **滿層**（C6b.4，lead 的 E2）：`BuildFlags.comboFull`，層數 ≥ `comboFull` 就是滿層（殘影、◆爆發讀它）。`compileBuild` 在規則模組之後決定：模組自己設的值不動；沒設就用 `comboCap`，`comboCap` 不是有限值時（★無盡連擊拿掉上限）用 `DEFAULT_COMBO_CAP`（20）。所以 E14 的屬性是 25、沒有模組時滿層是 25（Hoshi 的第 13 項的預設「滿層跟著上限」）；★之下是 20。
  - **殘影**（C6b.4，lead 的 E3，引擎開關）：`BuildFlags.comboEcho` 是 `null` 或 `{delaySec, damagePct}`（`delaySec` 為正且有限、`damagePct` 在 (0, 1]，否則 `compileBuild` 丟錯）。只有設了它的局在開局建殘影的酬載與延遲（`ctx.sys.repeat.echo`）：酬載和 `repeatAttack` 的一樣由 `repeatPayload` 建，`baseDamage × damagePct`、`effects` stream、`SIGNATURE | REPEAT`；熔岩彈的火區同比例，`ALWAYS_IGNITES | REPEAT`；延遲是 `round(delaySec × 60)` tick，至少 1（0.3 秒是 18）。招牌攻擊每次計數的攻擊在加層之後，層數 ≥ `comboFull` 就排一筆殘影進延遲的重複攻擊（§4.7.10），深度 0、origin −1（和攻擊自己的命中一樣）；到期時照 `REPEAT_STEPS` 跑，那時才選目標，層數在那之前掉了也照樣發。殘影是重複攻擊：不計攻擊、不加層、不再排殘影、不推進 nthAttack、不跑 onAttack hook、不跑等下一次攻擊的重複攻擊，命中帶 `REPEAT`（第 7 條）。設了 `comboEcho` 的局，`compileBuild` 也設 `BuildFlags.combo`（殘影讀層數判斷滿層），所以模組只設 `comboEcho` 就夠。還沒有規則模組、`RULE_ID`、文字或資料寫它（B4 做）；測試用 `src/sim/testing.ts` 的 `afterimageModule` 設它。
  - 層數每次變動都寫進 `EvalInput.comboStacks`，並重算 `scaled` 裡的發射器（擊中列有縮放在層數上的 `attackSpeed` 動態項）的連擊因子：它酬載的擊中列（`SLOT_HIT`）的 `attackSpeed` 欄。開局時只有 `CompiledBuild.mods` 裡有 `attackSpeed` 修正的 build 才填這些列，其他 build 的列照舊在第一次用到時才填。
  - `buff {stat: 'attackSpeed', more, durationSec, tags?}`（`more` > −1、`durationSec` > 0，都要有限；`stat` 目前只有 `attackSpeed`）：在 effects 階段觸發，從下一個 emitters 階段起 `round(durationSec × 60)` 個 tick，把讀 `cadence` 的發射器中酬載帶著全部 `tags`（沒有 `tags` 就是全部）的 `cadence` 乘 `1 + more`。還在持續時再觸發只把結束時間往後移、不再乘；不同的增益效果相乘。連擊步驟結束到期的增益；沒有增益在跑時不看。保留層數或有增益效果的局才跑連擊步驟（`ComboState.ticks`，開局固定）。
  - 讀 `cadence` 的發射器（`readsCadence`）：volley、lob、fan、arc 與無人機（含砲台）；荊棘、線段、落雷、光環與環繞不讀，所以連擊與增益都不動它們的週期。整個步驟不抽 RNG、只讀這一局的狀態，所以是確定性的。
- **每 tick 變數**（C6b.3，`src/sim/systems/globals.ts`，C6 設計 §7.4、lead 的 G2）：`shardsHeld` 與 `enemiesInAura`（§4.4.1 的縮放）一個 tick 算一次，寫進 `EvalInput`。`BuildFlags.shardsHeld`、`BuildFlags.enemiesInAura`（初始值都是 false）由 `compileBuild` 在規則模組之後設：有任何修正（模組加的也算）縮放在那個變數上就設，讀它的模組也可以自己設。C5.9 的 `minionCount`（lead 的 P7）照同一套：`BuildFlags.minionCount` 的設法一樣，設了的局 globals 步驟數一次無人機池裡的臨時列（`DRONE_KIND_SPIRIT`，`until > now`；固定的無人機與砲台從不算），寫進 `EvalInput.minionCount`。無人機階段（6b）不生成列（生成在步驟 11 的效果），離開的列在階段結束才壓縮掉，所以這個數整個 tick 都成立；步驟 11 生成的列從下一個 tick 起才算。
  - globals 步驟在 grid 之後、contact 之前，也就是第一個會擊中的階段（荊棘）之前，角色死了也照跑：`shardsHeld` 是 `toNumber(weighWallet(walletShards, walletWeight) + SimState.shards)`（錢包在開局加權一次，§4.4.5 的 `walletWeight`），◆複利（`BuildFlags.interestHeld`，上面的利息）的局再加上利息池 `SimState.interestShards`；`enemiesInAura` 只在 build 有光環發射器時算，是 `grid.countWithin(角色, sizeOf(auraRadius)²)`，和光環脈衝（`aura.ts` 的 `pulseReachSq`）同一個判定：中心距離 ≤ 半徑（含等於）、只算活的、不看敵人的體型，所以剛好是那時脈衝會打到的敵人。
  - 這個 tick 的每筆傷害讀的都是步驟寫的值：擊殺的碎片下一個 tick 才讀到，`spendShards` 花掉的與付進利息池的也是；在步驟之前的 enemyAI（再生的縮放）讀上一個 tick 的值，和 `playerLifeFrac` 一樣。連擊層數不在這裡，照舊在變動時寫。
  - 最高生命的敵人（E2，C4 設計 §11 的 B1 列、F16 的「每 tick 一次 O(n) 掃描」，lead 的 H2）：`BuildFlags.highestHp`（初始值 false）由 `compileBuild` 在規則模組之後設：編譯好的修正（資料的與模組 `addModifier` 的）的 `when`、或觸發（資料的與模組 `addTrigger` 的）的條件裡有 `targetIs` 就設，模組也可以自己設。設了的局，globals 步驟掃一次 `ctx.enemies`：只看活的、所有種類（含 Boss）、不看距離也不排除誰，用 `gt` 比 `hp`，同樣多時取前面的（和選擇器 `select.ts` 的 `highestHp` 一樣），把 ID 寫進 `EvalInput.highestHpId`（沒有活的敵人是 0）；條件比的是 `target.id`。一局裡 ID 從不重用（只有 `spawn.ts` 的 `addEnemy` 拿 `ctx.nextEnemyId++`），所以步驟之後死掉的敵人到下一個 tick 之前不會讓任何敵人成立；步驟之後生成或分裂的敵人、這個 tick 裡血量變了的敵人，都照步驟的快照判斷到下一個 tick。stage 2b 在步驟之前擊中的 C7b hook（荊棘纏繞的回合、反射的回程）與敵人 AI 的回血讀上一個 tick 的值，第 1 個 tick 是 0。值放在 `EvalInput` 而不是 `ctx.sys`，因為每 tick 變數本來就在這裡（`RunContext` 維持 125 個自有屬性）。
  - 四個旗標都是 false 的局（每個 M1 的局）每個 tick 多一次布林判斷（`createSimulation` 開局讀一次，四個旗標併成同一個判斷），`EvalInput` 的四個值留在 0，結果逐位元不變。步驟不抽 RNG、只讀這一局的狀態，所以是確定性的。
- **擊殺碎片**（C6b.3，gd §4.12 與 gd:571 貪婪的「擊殺碎片 +1%」，lead 的 G4）：`TriggerSpec.killShards`（(0, 1]；驗證擋掉 0、負數、大於 1、NaN 與 Infinity）讓這個觸發的效果直接造成的擊殺掉落 ×(1 + killShards)。`killEnemy` 依 `origin` 讀 `CompiledTrigger.killShards`（沒寫是 0），在 `dropScale` 之後、加進 `SimState.shards`、發擊殺事件與記待處理擊殺之前乘，所以擊殺事件、`SimState.shards` 與擊殺觸發的 `gainShards` 看到的都是加過的值。發射器的擊中與持續傷害的擊殺 origin 是 −1，不加，這個觸發施加的燃燒燒死的也不加；別的觸發的擊殺照它自己的 `killShards`。M1 的擊殺多一次 `origin >= 0` 的判斷，觸發的擊殺多乘一次 1（結果不變）。外盤酬載的 `killShards`（`OuterPayload`）記在 `FusionTemplate` 裡、算進摘要，產生器把它複製到模板融合核心的每個觸發（覆寫的 `triggers` 與 `addTriggers` 也算，觸發自己寫了的保留）；說明文字在觸發的效果後面加一句（`web.trigger.killShards`）。
- **金山的光圈**（E17，gd:504 貪婪門檻的金山「光圈內擊殺的敵人多掉 50% 碎片」，B4 gap map 的 E10 (e)，lead 的 G1–G4）：授予 `{kind: 'goldRing', radius, dropPct}`（`GoldRingGrant`，§4.7.8）讓中心在角色 `radius` 以內死掉的敵人掉落 ×(1 + dropPct)。`killEnemy` 在 `killShards` 之後、加進 `SimState.shards`、發擊殺事件與記待處理擊殺之前，讀 `BuildFlags.goldRing`（`{radiusSq, mult}`，沒有授予是 `null`）：不是 `null` 而且死者的中心（`removeEnemy` 之後讀的 `x`、`y`，也就是牠死的位置，不是 `prevX`、`prevY` 或 `dist`）到角色的距離平方 ≤ `radiusSq`（含等於）就 `mul(shards, mult)`。所以順序是 `dropMult × shardsPerStd × shardGain`、× `dropScale`（v3 的敵人）、×(1 + killShards)、× `mult`，擊殺事件、`SimState.shards` 與擊殺觸發的 `gainShards` 看到的都是乘過的值；核心不變。不看誰殺的：發射器的擊中、任何深度的觸發、持續傷害、無人機、荊棘、處決、金幣都一樣，分裂子怪與寶藏怪也和其他敵人一樣。半徑照寫（場地單位），不乘範圍倍率、巨大化或 `thornsArea`，也不看持有的碎片（Hoshi 的第 26 項維持預設；以後要讓光圈隨持有的碎片長大，是 `radius` 旁邊的新欄位，不是改這個）。沒有授予的 build 每次擊殺多一次 `null` 判斷，每個 tick、每次擊中都不多做事，掉落逐位元不變（乘 1 本來也不變，`goldRing.test.ts` 對 edc7023 的 `killEnemy` 原樣釘住）。光圈不讀 `shardsHeld`：它的係數和錢包、存款的指數與 `walletWeight` 都無關；多掉的碎片和其他掉落一樣加進 `SimState.shards`，所以下一個 tick 起算進持有的碎片。和貪婪酬載的 `killShards` 0.01 是兩個依序相乘的係數。
- 觸發依編譯順序編號：0 是碎裂，接著是 build 的資料觸發，再來是規則模組（一個實例一個編號）。
- **派發**（`fire`／`fireOne`）依序檢查：深度、自己的傷害（第 3 條）、招牌攻擊（第 8 條）、nthAttack 計數、冷卻、條件、chainJump 每次攻擊的上限與目標選擇器（C4，§4.7.5、§4.7.9），最後在 `trigger` stream 擲機率。通過就把效果排進佇列，深度 +1、origin = 這個觸發。
- **第 1、4 條**（佇列與預算）：先進先出的 typed array 環。效果在 tick 的 effects 階段執行，每 tick 最多 2,000 個，剩下的照順序留到下一 tick，記在 `effectBudgetTicks`、`effectsDeferred` 與 `effectBudgetStreakMax`；執行中新排的接在尾端。
- **第 2 條**（深度）：發射器的命中是深度 0；深度 3 以上的事件不派發觸發（記在 `triggerDepthCapped`），深度 3 的效果照樣執行。
- **第 3 條**：觸發造成的直接傷害帶它的編號（origin），不會再觸發它自己；A→B→A 可以，到深度 3 為止。
- **第 5 條**：觸發的機率只從 `trigger` stream 擲，效果裡的擲骰只從 `effects` 擲；同一個 tick 的待處理擊殺依（死者 ID、觸發編號）排序。
- **第 6 條**：效果造成的傷害帶效果的深度與 origin。持續傷害的規則：每隻敵人記住施加在牠身上的所有狀態裡最小的深度（`ailDepth`，只降不升），持續傷害的事件與擊殺帶這個深度、**不帶 origin**。所以持續傷害造成的擊殺不受第 3 條限制，但受第 2 條限制。後果（設計 §12 Q2，決定保留）：焚屍爆炸點燃（助燃）的燃燒之後燒死目標，會再觸發焚屍，到深度 3 為止；爆炸本身的直接擊殺仍被第 3 條擋住（直到連環焚燒）。因此**助燃一定要掛在焚屍爆炸的同一個酬載上（同一個觸發編號）**，不能寫成另一個觸發。
- **第 7 條**（重複攻擊不計數）：計數與發射分開（`countAttack`、`fireAttack`）；重複攻擊不計數，也不會再觸發重複攻擊（§4.7.10）。
- **第 8 條**：中心事件（`emitCenterEvent`）只有帶 `SIGNATURE`、不帶 `REPEAT` 的才派發（§4.7.5）；凍結例外，任何冰冷都算，但深度照算。`hitIs: 'signature'` 的觸發也只吃招牌攻擊。
- **擊殺的順序**（`killEnemy`，`src/sim/systems/death.ts`）：
  1. 轉移觸發（效果全是 `spreadAilment` 的 kill／diedWithAilment 觸發，例：瘟疫）**當場**執行，然後是 `onKill` hook；死者這時還帶著所有狀態。
  2. 移除、掉落（觸發的效果直接造成的擊殺再乘那個觸發的 `1 + killShards`，見上面的擊殺碎片；死在金山光圈內的再乘光圈的 `mult`，見上面的金山的光圈）、擊殺事件、分裂子怪。
  3. 其他擊殺觸發記成待處理擊殺，快照死者帶著的狀態、死因與致命一擊的旗標；碎裂另外快照死者的最大生命與冰冷的歸屬。tick 的 death 步驟依（死者 ID、觸發編號）派發，效果下一 tick 執行。
  4. 歸還分桶環。
- **三個刻意的例外**：
  - **轉移觸發當場執行**，是第 1 條的窄例外。轉移不造成傷害、不擲骰、不殺怪，所以不會當場遞迴；當場執行才讀得到死者的狀態（不需要保留屍體），分裂子怪也和 M1 一樣不會被擴散到。驗證擋掉把轉移和其他效果混在一起的擊殺觸發（拆成兩個）。
  - **轉移觸發不受第 2 條的深度上限**（Hoshi 2026-10-14 決定）：任何深度的擊殺都會擴散，和 M1 的瘟疫一樣。擴散出去的層數深度 = 擊殺深度 + 1（最多 3），被它們殺死的敵人對其他觸發照樣受深度限制。單一條轉移鏈靠每次擴散的比例 < 1 變弱（C6 的驗證保證 `effect × coef < 1`），但一次傳給很多隻時總量仍會倍增；層數沒有上限的擴散（無盡烈焰下的瘟疫、火毒的毒）靠 `fill` 收斂，鏈上任何一隻都不會超過最早那隻身上的量。
  - **佇列硬上限 65,536**：超過時丟掉最新的，記在 `effectsDropped`。這違反第 4 條「不丟」，是為了不讓失控的 build 吃光記憶體；平衡工具與模糊測試把任何一次丟棄當成失敗。
- **驗證**（`src/data/validate.ts`）另外擋掉：
  - 沒接上的事件；事件不適用的條件；`chance`、`cooldownSec` 重複。
  - `every`：nthAttack 要正整數、periodic 要 > 0 秒、ailmentTick 要 0.25 秒的正整數倍，其他事件不能帶。
  - ailmentApplied 與 ailmentTick 要剛好一個 `ailment` 條件（ailmentTick 的要是持續傷害種類），否則會對每次施加、每隻敵人都觸發。
  - `gainShards` 只能用在 kill 與 diedWithAilment（它讀死者的掉落）。
  - `interest` 只能用在 waveCleared、而且那個觸發只放利息效果；`rateStep` 要有限且 ≥ 0，`rateMax` 要有限且在 (0, 1]（E17，上面的利息）。waveCleared 和 waveStart 一樣不收觸發選擇器。
  - `spendShards` 的 `fraction` 要有限而且在 (0, 1]（擋掉 0、負數、大於 1、NaN 與 Infinity）；任何事件都能用。`liveTarget` 只能是 true 或省略，帶它的和 coinHit 一樣：在沒有敵人的事件上沒有目標選擇器就擋（G5）。
  - 需要事件目標的效果（沒有半徑的 `applyAilment`、`addFrost`，以及 `spreadAilment`）：沒有目標的事件（waveStart、periodic、heroHit、waveCleared）不行；contact 不行（效果執行時那隻敵人已經漏掉或死了）；kill、diedWithAilment、shatter 上 `applyAilment`、`addFrost` 要有半徑，這三個事件裡 `spreadAilment` 只能用在 kill 與 diedWithAilment（它當場執行），shatter 上不能用。

#### 4.4.9 轉換

`src/sim/combat/convert.ts`。impl §2.7「在修正之前套用」的字面讀法。

- 只有擊中（類型是 hit）會轉換。一列有轉換時，命中的基礎傷害分段：沒被轉走的比例留在原本的列；每條轉換的比例用換過標籤的列（`convertMask`，同一個來源），乘那一列自己的傷害倍率。轉換合計超過 1 時依比例縮到 1（驗證另外擋掉單一節點合計超過 1）。
- 轉過去的部分保留傳遞標籤、crit 與來源：蜂巢無人機傷害轉成毒的那一段仍帶 `minion`，中心盤的「無人機傷害 +%」照樣有效。轉成持續傷害種類的那一段不再是 hit，所以過載的 `more [chain, hit]`、瘟疫的 `[hit]` 代價都不影響它。
- 各段是同一次命中：扣一次血、一個擊中事件，統計依各段的類型分開記（轉成毒的算毒）。轉出來的部分是即時傷害，不施加異常狀態；異常狀態仍由命中自己用自己的列擲骰。
- 另一種讀法（轉出來的部分變成一次異常狀態的施加，對致死毒素這種疊層 build 比較好）留給 Hoshi 在 B2 用原型決定（設計 §12 O1）；要換只改 `convert.ts`。
- 待辦：估算值還沒算轉換，延到 C6／B2。天賦頁的 `describeBuild`、決定傷害數字與震動大小的 `typicalHit`，以及平衡模擬器的 `effectiveHit`、`attackDamage`、`crowdDps`，命中只讀招牌攻擊那四列（`signatureRows`：命中、命中暴擊、連鎖跳躍、跳躍暴擊）的倍率，燃燒只讀中心的燃燒列（`describeBuild` 讀燃燒，平衡模擬器讀燃燒與燃燒暴擊），都不照轉換分段。M1 沒有轉換，所以平衡探針不受影響；有轉換的天賦進來時（B2）要一起補上。

#### 4.4.10 過載的決定

一個 `overload` 模組同時給 M1、雷塔中心 ★ 與雷外盤 ★ 用。倍率是型別化參數 `chainMore`，有設定時編成 `{stat: 'damage', kind: 'more', value: chainMore, tags: ['chain', 'hit']}`，兩個標籤都要有。

- **M1 的內容不變**：節點保留 `moreDmg(3.5, 'hit')` 與 `{id: 'overload', chainCountMultiplier: 2, retentionPenalty: 0.2}`，不帶 `chainMore`。M1 每一次命中（主要命中與連鎖跳，暴擊與否）都 ×4.5，燃燒不受影響，也就是第 3 輪調出來的「只加擊中」。
- 把 M1 的標籤改成 `chain`，主要命中（投射物，不是連鎖）就失去加成，量出來過不了平衡門檻（C3 開始前的 HEAD，seed 1–3 × 12 × 60 分鐘，chain-greedy，兩位審查者重現）：

| 指標 | `'hit'`（現在） | `'chain'` |
| --- | --- | --- |
| F@20 | 24 | 21 |
| F@40 | 34 | 30 |
| F@60 | 38 | 35 |
| 到第 30 波的分鐘 | 27.1 | 36.7（T2 對齊 1.44，FAIL） |
| 前線附近的菁英被擊殺 | 94% | 17%（T7 FAIL） |
| 流派倍率 D | 6.25 | 1.79 |

- **v3 的兩個 ★** 帶 `chainMore: 3.5`、不帶傷害修正。雷塔的三相雷每一下都是 `hit|chain|lightning`（電弧本身就是連鎖，第一個目標也是），所以 ★ 乘整個招牌攻擊，和 M1 同級；熔核、霜晶、蜂巢只有連鎖送到的擊中（導電的跳、chainBolt、雷鳴…）×4.5，熔岩彈、冰錐與無人機不受影響。要求 `hit` 也把燃燒（狀態只保留擁有者標籤）與轉換出來的持續傷害排除在外。B4 用 `keystones.ts` 把 3.5 校到 +4…+6 波。
- C6 的驗證：外盤 ★ 上每個值 > 0 的傷害修正（含規則參數編出來的）都要帶那塊外盤的流派標籤（`ARCHETYPE_TAGS`）或 `scope: 'outer.<o>'`；代價（值 < 0）與中心、樞紐、融合、M1 的節點不受限。規則在 C3 已經寫好並用測試資料驗過，C6 對內容開啟。

### 4.5 輸入

```ts
type InputFrame = { cursor: Vec2 | null; activate: boolean };
type ControlMode = 'auto';
```

- 操作模式定為全自動（GDD 2.3），`sim` 目前不讀 `InputFrame`。介面保留，之後如果要加局中操作，不必改模擬核心的呼叫方式。

### 4.6 無人機與砲台

v3 引擎 C5 步驟的召喚物（`docs/v3/implementation-plan-v3.md` §2.9，C5 設計 D1–D25）：蜂巢的招牌攻擊 `swarm`，以及任何角色從召喚外盤拿到的無人機發射器（`{kind: 'drone'}` 授予，`src/data/emitters.ts` 的 `DroneGrant`）。CLAUDE.md 的限制寫死在模擬裡：召喚物沒有生命、不尋路、不被敵人瞄準、不碰撞；砲台就是不動的無人機。

#### 4.6.1 池、排位與上限

- **池**（`ctx.sys.drones`，`DronePool`，`src/sim/systems/systemState.ts`）：所有無人機與砲台放在同一個 structure-of-arrays 的池，一格（slot）一列：位置與上一 tick 的位置、停靠點（砲台是砲座）、種類、模式、目標、下次能找目標的 tick、這趟剩下的撞擊次數、停靠剩下的時間、砲台的累加器，以及同一隻敵人的冷卻記憶（每格 `DRONE_MEMORY` = 4 筆，敵人 ID 與到期 tick）。每個發射器另有一份數字：`stepBase`、`dockTicks`、`coolTicks`、`impacts`、`splashSq`、`turretPayload`；整個池另有兩個 C5.9 的數字：`turretSplashSq`（加農砲的爆炸半徑平方）與 `turretJumps`（特斯拉塔的跳數，§4.6.9）。E4 每格多記 `roleDamage` 與 `roleSpeed`（角色的傷害與速度係數，沒有角色是 1），檢視多一欄 `size`（畫的體型），整個池另有 `leader` 與 `followMult`（蜂后，§4.6.11）。`createRunContext` 先用 `droneLayout`（`src/sim/emitters/drone.ts`）排好每一列，再用 `createDronePool` 建池，每局都是新的陣列。`SimState.drones` 共用這些陣列、`droneCount` 是格數（和投射物池、地面區域的檢視一樣），所以停靠中的無人機從 tick 0 就看得到。M1 沒有無人機發射器，每個陣列長度都是 0。C5.7 每格多記 `until`、`spec`、`depth`、`origin`（§4.6.8），FL 再多記飛行方向 `hx`、`hy`（§4.6.10）；建置有 `spawnDrone` 效果時，每格陣列配到這局的上限格數，否則正好是排好的列數。
- **排位**：依發射器順序，每個發射器先排無人機、再排砲台；ID 從 1 起依列的順序編；局中只有 `spawnDrone` 會新增列（C5.7），接在最後、ID 繼續往上，離開的列在階段結束時穩定壓縮掉（§4.6.8），所以格的順序一直是 ID 順序。第 k 架無人機（共 D 架）停在角色周圍半徑 43、角度 2πk/D，第一次找目標在 tick `1 + (10k mod 30)`，所以起飛錯開。第 j 座砲台（共 T 座）坐在砲座：授予的半徑是 90（`DRONE_DEFAULTS.turretRadius`），swarm 的讀 `SwarmParams.turretRadius`（初始值 90，E4 的前哨是 220，角度不變）；同一個發射器有無人機時角度是 π/D + 2πj/T（D 是 T 的倍數時，每座砲台的角度都在兩架無人機正中間，例如 swarm 的 3＋1 與 `hive` 的 20＋4），只有砲台時是 2πj/T（D = 0 時 π/D 是 Infinity，位置會變成 NaN）。位置只在開局算一次，每 tick 不跑三角函數。
- **數字從哪來**：招牌攻擊（第 0 個發射器）的數量、速度、停靠、冷卻、每趟撞擊次數、濺射半徑與砲台的傷害比例全部讀 `SwarmParams`（`CompiledBuild.signature.swarm`，規則模組可以就地改），這些不讀發射器 spec；授予的讀 `DRONE_DEFAULTS` 加上授予自己的數量與傷害比例。撞擊的傷害比例兩者都是發射器 spec 的 `damagePct`，和其他發射器一樣由 `emitterPayload` 讀（swarm 的寫在 `src/sim/rules/swarm.ts`，授予沒寫時用 `DRONE_DEFAULTS` 的）；停靠點的半徑與砲台的射速（`TURRET_RATE`）兩者都讀 `DRONE_DEFAULTS`，砲座的半徑只有授予讀它（swarm 的見上）。E4 的角色與體型也只在 `SwarmParams`（§4.6.11）。濺射半徑經過 `sizeOf`（範圍與巨大化的 ×2）；每個發射器的無人機數在排位時先乘 `BuildFlags.droneCountMult`（蟲海，C5.9）、再經過 `countOf` 一次（巨大化減半），砲台數兩者都不乘；步長乘 `droneSpeed`（§4.6.9）。
- **上限**：`SUMMON_CAP` = 24（`src/sim/caps.ts`）算所有的格，無人機與砲台都算（C5.7 的臨時列也算，§4.6.8）。排位到上限就拒絕之後的列，記在計數器 `summonCapped`。單一授予超過 24 格是資料驗證的錯誤；`compileBuild` 在 swarm 的 drones + turrets < 1 時丟錯（只有規則模組或 TestModule 寫得出來），E4 起也檢查它的角色、砲座半徑與體型（§4.6.11）。唯一能改上限的是測試用的 `TestModule.summonCap`：一局取 24 與各 TestModule 的最大值，所以只能調高；`RunConfig` 沒有這個欄位，內容碰不到。

#### 4.6.2 階段：`stepDrones`

`src/sim/systems/drones.ts`，`step()` 的 6b：`if (ctx.sys.drones.count !== 0) stepDrones(ctx)`，在發射器與 tick hook 之後、投射物之前。無人機看到這個 tick 的空間格與 tick hook 寫的 `em.cadence`；砲台這個 tick 射出的子彈這個 tick 就移動。M1 每 tick 只多一次讀取與比較。每格依 ID 順序走一次；除了擊中本身的傷害事件（§4.3：每筆傷害一個 `SimEvent`），只多配置 `impact` 與 `turretFire` 事件（C5.7 的臨時列另有 `droneExpire`，E5 的蜂潮另有 `droneSurge`）。E5 起階段一開始先跑守衛與蜂潮（§4.6.12）。C5.7 起每格先檢查 `now >= until[s]`（固定列永遠不成立），再在讀發射器之前依種類分支；臨時列見 §4.6.8。

- **攻擊頻率** `m = attackSpeed / BASE_ATTACK_SPEED × em.cadence`，每 tick 讀；m 乘移動速度，除停靠時間與冷卻。`!(m > 0)` 時（含 NaN）無人機這一格這個 tick 什麼都不做，所以位置與計時不會變成 NaN；砲台不看 m（§4.6.3）。
- **一趟**：停靠（DOCKED）到停靠時間結束、時鐘允許時找目標（`pickNearest`，2026-12-13 起；之前是 `pickOuter`），找到就衝刺（DASH），同一個 tick 開始移動。每 tick 朝目標中心直線走一步（`stepBase × m`，再乘這格的 `roleSpeed`，回程也一樣，E4），步長碰到目標邊緣就算抵達（和追蹤子彈同一條規則，任何 m 都不會穿過），貼到目標中心撞擊（`dash` 算好濺射與倍率後呼叫的 `impact`；`impactAt` 只剩測試用）。目標還活著就留在牠身上，冷卻結束再撞；這趟的撞擊用完就飛回停靠點（RETURN）。目標死了或被推出場地就失去目標：死了的，這格釋放牠的冷卻記憶（`forget`）並立刻重找，不看時鐘（Hoshi 2026-12-13：不讓無人機停著等）；被推出場地的還活著、記憶留著，時鐘允許時重找，否則原地懸停（HOVER）；找不到目標就回家。進入 DASH 一律經過 `engage`，一次寫好 `target`、`targetId` 與 `mode`。
- **找目標的時鐘**：每格每 `PICK_TICKS`（30 tick）最多照時鐘找一次，不隨 m 縮放（impl §2.9「每 0.5 秒才重新找一次」）。不看時鐘的只有：目標死了時的立刻重找（2026-12-13）、蜂潮與守衛的蓄力開始（§4.6.11）。
- **冷卻記憶**：一筆在 `memUntil > now` 時有效。冷卻是 `clamp(ceil(coolTicks / m), 1, 90)` tick。寫入時覆蓋同一隻敵人的那筆，否則覆蓋到期最早的那筆，不是 FIFO。目標死在這格身上、這格失去牠時，那筆立刻到期（`forget`，`memUntil` 改成 0）。所以有效的記錄除了現在的目標，只剩這格離開時還活著的敵人（一趟的最後一個目標、被推出場地的、蟲海換下一隻之前的），而離開活目標之後的下一次找目標一定照時鐘、30 tick 才一次：90 tick 內最多 3 筆，4 筆一定夠，被覆蓋的那筆一定已經到期，不管 m 中途怎麼變。
- **找目標**：2026-12-13 起無人機用 `pickNearest`（Hoshi：每架打離自己最近的敵人，不再全部去追離角色最遠的那幾隻），和臨時列的 `'nearest'` 同一個函式（§4.6.8 的瞄準），同樣跳過場地外、冷卻記憶裡與有人在追的敵人。`pickOuter` 留給守衛環內的第二層（`guardPick`）與 `'outer'` 的臨時列：從 `ctx.enemies` 尾端往前掃一次，取離角色最遠（`Enemy.dist`）、中心在場地內、不在自己冷卻記憶裡、沒有其他無人機在追的活敵人，同距離取 ID 小的；距離比目前最好的近就先跳過，其他檢查只在可能更好的候選上做。一個都沒有時，才從其他衝刺中的無人機的目標（最多 `SUMMON_CAP` − 1 個，同樣跳過死的、中心在場地外的與自己冷卻記憶裡的）裡挑最遠的。不看 `doomed`、不讀寫 `Enemy.inbound`，追擊的標記是池自己的 `mode` 與 `target`。
- **和 impl §2.3 的不同**：impl §2.3 把「無人機找目標」列為空間格的使用者，但「離角色最遠」不是格子能回答的半徑查詢，所以 `pickOuter` 是線性掃描，和遠投的 `aimFar` 一樣；`pickNearest` 也是線性掃描（要跳過冷卻記憶與在追的敵人）。砲台找目標、撞擊的濺射仍然查格子。
- **撞擊**（`impact`）是一次攻擊，順序照熔岩彈落地：招牌攻擊先 `countAttack` 與 `nextShotSteady` → `beginAttack` → 用 `grid.within` 列出目標中心濺射半徑內的活敵人（先列再打，所以擊殺分裂出來的子怪不在清單裡）→ 依 ID 順序各打一次（scale 是這格的 `roleDamage`，蜂后的跟隨加成再乘 `followMult`，E4；連鎖的跳不乘），目標是主要命中（招牌攻擊才帶 `PRIMARY`）並計入這次攻擊的連鎖預算 → 招牌攻擊的連鎖 → `impact` 事件 → `droneImpact` 中心事件（沒有清單，值是飛行方向的角度，§4.6.10）→ `endAttack` → 招牌攻擊後面等著的重複攻擊。

#### 4.6.3 砲台

C5 設計 D11。砲台是 `DRONE_KIND_TURRET`、模式 FIXED 的格，坐在砲座不動，開火照 M1 的齊射，只是從砲座射（`turretStep`）：

- **累加器**：每 tick 加 `em.cadence`，到 `em.interval`（無人機發射器的 `emitterInterval` 是砲台的週期：每秒 `TURRET_RATE` = 2 次 × 攻速 / 4）就開火。沒有目標時停在「準備好」、不累積（`acc = interval − cadence`），敵人出現的那個 tick 就開火。攻速 ≤ 0 時週期是 Infinity，永遠不開火。
- **目標與數量**：第一個目標用 `pickTargetInGrid`（從砲座找最近值得打的，`focused` 的菁英與 Boss 優先，都沒有就最近的活敵人；C5.9 的鎖定信標把集火條件換成 `toughFocus`，任何距離的菁英與 Boss，§4.6.9）。招牌砲台在擲數量之前 `countAttack`。數量照 `rollCount` 擲，但寫在迴圈裡（小數部分是多一發的機率、整數不擲，同一條 stream）：swarm 的 `offsetStat('projectileCount', -1)` 讓招牌砲台基礎是 1 發，授予的砲台在 M1 上是 2 發。E4 的集火指令（`summonHighestHp`）在這些之前判斷：這次開火的第一發與之後每一發都打 `pickHighestHp` 的敵人，集火條件不參與；它找不到時照沒有目標處理（§4.6.10）。
- **之後幾發**用 `turretAccept`（`shootable` 且這次開火還沒選過），**沒有** M1 齊射讓 `focused` 敵人多吃幾發的例外：砲台的子彈不設 `volleyMark`、不加 `inbound`，所以聚焦的菁英每次開火只吃一發，除非沒有別的目標、走最近活敵人的後備。`focused` 量的是敵人到角色的距離，所以離砲台最遠約 `FOCUS_RANGE` 加砲座半徑（890，前哨的 220 是 1,020）的菁英也可能算聚焦。砲台找目標沒有射程：最後的後備是任何距離的最近活敵人，場地外的也算。
- **子彈**是投射物池的追蹤子彈（`spawnShot`，`MOTION_HOMING`，`owner` = 發射器編號），和 M1 齊射的投射物、其他池子彈一起受 `PROJECTILE_CAP`（512）限制。`turretFire` 事件的 `count` 是這次開火嘗試的發數，被上限拒絕的也算（`projectilesCapped` 另外記）。
- **`turretPayload`**（`src/sim/emitters/types.ts`，在 `emitterPayload` 旁邊）：標籤 `hit|minion|projectile`；傷害比例在第 0 個發射器讀 `SwarmParams.turretDamagePct`（0.8），授予讀它自己的；連鎖策略和 `emitterPayload` 一樣只給第 0 個發射器。來源與 `rollsAilments` 跟著發射器，所以燃燒的歸屬不用另外登記。
- **抵達**（`stepHoming`，`src/sim/systems/shots.ts`）：`owner ≥ 0`（砲台的子彈）走 `turretArrival`：酬載帶 `SIGNATURE` 時 `chainAttack`（主要命中加連鎖，和 M1 投射物抵達一樣），授予的砲台是一般擊中（C5.9 的加農砲與特斯拉塔見 §4.6.9）；`owner` −1 的效果子彈照舊是一般擊中。目標死了就改找子彈附近最近的敵人。

#### 4.6.4 規則與 stream

- **一次攻擊**（C5 設計 D12）：招牌攻擊的每次撞擊是一次攻擊、一發；每次砲台開火是一次攻擊，每顆子彈一發（被上限拒絕的也算）。攻擊序號在第 0 個發射器的無人機與砲台之間共用，所以 `steadyAim` 的節奏、nthAttack 與重複攻擊看到的是同一串攻擊。授予的無人機與砲台不計數。
- **第 7 條**：swarm 的重複攻擊（`REPEAT_STEPS.swarm = swarmRepeat`）是一次沒有無人機的撞擊：從角色找最遠的敵人（`pickOuterFromCenter`，`pickOuter` 少了記憶與追擊的判斷），用重複攻擊的酬載（`REPEAT`）跑 `impactAt` 的本體 `impact`（E4 起直接呼叫，scale 1，所以角色與跟隨加成都到不了它），不計攻擊、不算一發，`impact` 事件的 `droneId` 是 −1。砲台開火後等著的重複攻擊也是這樣的撞擊，不是第二次開火。
- **第 8 條**：`droneImpact` 只在招牌攻擊自己的撞擊派發；授予（旗標 0）與重複攻擊（`REPEAT`）的撞擊不派發：FL 起 `impact` 在呼叫 `emitCenterEvent` 之前自己做它開頭同樣的檢查（加上有沒有觸發或 hook 在聽），擋掉的撞擊不呼叫、也不算飛行方向的角度（§4.6.10）。
- **Stream**：排位、移動、找目標與濺射查詢都不擲骰。擊中照酬載的 stream 擲：撞擊、濺射、連鎖與砲台子彈是 `combat`，重複攻擊是 `effects`；砲台的數量也擲在酬載的 `combat`。

#### 4.6.5 暫存緩衝的擁有者

C4 設計 §4.0 的規則不變，C5 加了這幾列（C5 設計 §4.0）。效果不會巢狀執行，所以 'now' 的重複攻擊只從 `runEffectQueue` 跑，不會在無人機的迴圈裡跑。

| 緩衝 | 唯一的寫入者 | 迭代中 | 迭代中寫得到的 |
| --- | --- | --- | --- |
| `ctx.sys.drones.splash` | 無人機的撞擊（`dash`；`impactAt` 同樣）、重複攻擊的 `swarmRepeat` 與臨時列的 `spiritImpact`（§4.6.8），都經過 `impact`：任何擊中之前先用 `grid.within` 填好；C5.9 起還有砲台子彈抵達的 `turretArrival`（步驟 7，不在無人機階段，與撞擊不重疊），同樣先填好才打；E5 起還有蜂潮的 `densest`（發動的 tick、階段開頭、任何撞擊之前，只數不打） | 撞擊的擊中迴圈；臨時列的狀態項在撞擊之後再讀一次（`applyStacks` 只排佇列，不寫它） | `spreadTargets`、`centerEvents.freezeTargets`、`centerScratch.list`（C4 的第 2 條）。`chainFrom` 在迴圈之後；重複攻擊的 `impact` 只在迴圈結束後寫 `splash`（撞擊結尾的 drain，或 `runEffectQueue` 的 'now'） |
| `ctx.sys.drones.picked`、`pickedCount` | `turretStep`：每次開火歸零，每顆子彈一筆 | `pickTargetInGrid` 裡的 `turretAccept`（這次開火之後幾發的目標） | 沒有。迴圈裡只跑 `nextShotSteady`、`spawnShot`（不打任何東西）與找目標；`countAttack` 在迴圈前，重複攻擊的 drain 在迴圈後 |
| `ctx.centerScratch.list` | 多了 `impact`：擊中迴圈之後、`emitCenterEvent` 之前設 `listCount = 0`；不寫 `radius`（只有帶清單時才讀） | 同 C4 | 同 C4 |

冷卻記憶（`memId`、`memUntil`）、追擊標記（`mode`、`target`）與飛行方向（`hx`、`hy`，§4.6.10）不是緩衝，是每格自己的狀態，只有那一格自己的步驟會寫（壓縮時的 `moveRow` 與 `spawnRows` 接上新列除外）；`pickOuter` 與 `pickOuterFromCenter` 不寫 `ctx.enemies`。

**依賴：敵人物件從不重用。** 一格的 `target[s]` 會跨 tick 留著（衝刺中、坐在冷卻中的目標上，或回程中，回到停靠點才清掉），同一個 tick 前面的格也可能殺死後面那格的目標。這只靠一件事保證安全：`addEnemy`（`src/sim/systems/spawn.ts`）每次生怪（含分裂子怪）都建新物件，`compact`（`src/sim/systems/death.ts`）只依 `alive` 過濾，所以留著的目標不是活的，就是讀到 `alive === false`；投射物池的追蹤子彈也靠同一件事。**之後如果把敵人改成物件池，無人機也要一起改。**

#### 4.6.6 畫面

`src/render/drones.ts`、`src/render/poolShots.ts`，只讀狀態與事件。`DroneLayer` 在蜂巢（`?hive` 原型的蜂巢構造體 `RendererOptions.construct`，或蜂巢角色的局）與其他角色有召喚物的局建立；`PoolShotLayer` 另外在每個 v3 角色的局建立（V2，見下）：

- `DroneLayer`：無人機是同一張烘焙風箏貼圖的 sprite，在最後兩個 tick 的位置之間插值，機頭朝移動方向；每架最近 14 個 tick 的路徑是一道發光線加光霧，畫在 renderer 的光尾裡（§10.1）；被衝刺的敵人身上有蜂巢綠的角括號。砲台是砲座上的方形底座加一根砲管：`TurretTracks` 依 ID 記每根砲管的角度與後座，開火時對準 `turretFire` 瞄準的敵人、之後跟著牠轉。
- `PoolShotLayer`：投射物池的追蹤子彈（砲台的，也有效果的）畫成發光的小彈頭加光尾（§10.1）。池不記上一個位置，所以 `ShotTrails` 依子彈 ID 自己記最近 5 個 tick 的位置，陣列依 `PROJECTILE_CAP` 一次配置好；模擬不為了畫面寫速度。蜂巢與召喚物的局照舊是蜂巢綠；其他角色的局（V2）依子彈的元素或來源的外觀上色（`src/render/effectLooks.ts`，例如熔核的餘燼彈），讀 §4.7.3 的 `ShotPoolState.payload`。
- 撞擊在 `src/render/rings.ts` 有自己的環樣式與上限，滿了換掉最舊的撞擊環，不會擠掉衝擊波或瘟疫的火環。
- 圖層：無人機與砲台在角色之上、投射物之下；池子彈在投射物之上、連鎖閃電之下。
- 體型（E4）：每架無人機的風箏照它那一列的 `DroneViewState.size` 以中心縮放（1 就是原樣），尾跡寬度不變；風箏的縮放是 `ParticleContainer` 的靜態屬性（`vertex: false`），任何一隻的體型變了才重傳。臨時列仍是 `SPIRIT_SCALE`。模擬從不讀 `size`。
- 臨時列（C5.7，`DRONE_KIND_SPIRIT`）：無人機的風箏與尾跡縮到 0.6（`SPIRIT_SCALE`），畫在砲台上面自己的 `spirit-kites` 圖層，樣式和無人機一樣（B1 再換）；`DroneTracks` 也記牠，離開池之後丟掉牠的軌跡。`dockedFraction` 與 `chasedTargets` 仍只讀無人機，所以臨時列不畫角括號；`droneExpire` 事件目前不畫任何東西。

#### 4.6.7 檢查與工具

- **模糊測試**（`src/sim/summonFuzz.test.ts`，在 `npm run check` 裡，約 2 秒）：用專案自己的 seeded RNG 從固定 seed 抽 20 個 build（產生器 `summonFuzzBuilds` 在 `src/sim/testing.ts`，測試與工具共用）：swarm 的數量由 TestModule 設定（只有無人機、只有砲台、兩者都有）；M1 加上無人機授予（含只有砲台與 0 格的授予）；超過上限的總數；TestModule 調高或調低的 `summonCap`；塞滿 `PROJECTILE_CAP` 與 `CHAIN_HIT_CAP` 的 build；以及會走到召喚物路徑的屬性（暴擊、連鎖、投射物數、攻速 0 到 64、異常狀態機率、`droneImpact` 觸發、重複攻擊、變動的 `cadence`、連鎖策略）。每個 build 從第 1 與第 30 波各跑 600 tick、跑兩次，每個 tick 檢查：敵人的血量與位置、每一格（含砲台）的位置沒有 NaN 或 Infinity；`droneCount` 不超過這局的上限；池子彈數、以及池子彈加 M1 齊射投射物的總數都不超過 `PROJECTILE_CAP`（512）；`chainHitsPeak` 不超過 32；開局排了 min(要求的格數, 上限) 格、`summonCapped` 等於被拒絕的格數；兩次的事件與結果雜湊相同。自我測試種下 NaN、Infinity、超過上限、拋出例外與跨局殘留的狀態，同一套檢查一定要抓到，乾淨的一局一定要通過。
- **`npx tsx tools/balance/fuzzSummons.ts --builds 100`**：同一個產生器，100 個 build × 60 秒，兩個起始波次、各跑兩次。報告印出局數、tick、實際耗時、各類失敗的次數、最大的 `droneCount` 與它的上限、`summonCapped` 總數、最多的池子彈與 `projectilesCapped`、最大的 `chainHitsPeak`，以及撞擊、砲台開火與擊殺數（證明 build 沒有閒著）；任何失敗都以非 0 結束，並寫出 build、seed 與起始波次（`summonFuzzBuilds(i + 1)[i]` 重建第 i 個 build）。
- **bench 的 `hive` 場景**：`normal` 的 3 分鐘一局，招牌攻擊換成 swarm，由 TestModule 塞滿 24 格（20 架無人機＋4 座砲台），再加一個計算 `droneImpact` 的 `onCenterEvent` hook，讓監聽的路徑也跑。它不是壓力家族（真實遊戲資料、`normal` 的 build 與起始波次，沒有存活數區間）。`--check` 和其他場景一樣比它對 `normal` 的比值（`tools/balance/bench.baseline.json`），另外印出它的中位數對 impl §6 一局 3 分鐘模擬 50 ms 的預算與這局的召喚物工作量；超過 50 ms 只印出，不算失敗。
- **bench 的 `stress` v4、`stressBase` 與 `--share`**（C5.6）：`stress` 是 v4＝v3 加上 `outer.summon` 的無人機授予，24 架無人機＋8 座砲台，由只帶 `summonCap` 的 TestModule 把上限調到 32；授予刻意不經資料驗證（驗證限每個授予 24 格，有測試確認它會被拒絕）。m = 2（Q3（A））由第 1 tick 設定 `cadence` 的 tick hook 給出；撞擊與砲台的傷害比例 d、t 調到 seed 1 的平均存活數和 v3 差在 ±3 以內。`stressBase` 是原封不動的 v3，放在自己的鍵，由 `tools/balance/` 裡兩個 JSON 快照（seed 1 的設定與工作量）釘住；`--check` 同時計時兩者時印出 `stress − stressBase`。`npm run bench -- --share` 是 STRESS 的閘門：3 個子程序依序各跑 2 輪暖身與 7 輪量測（共 21 輪），每輪 v4、`stressBase`、`normal` 各一次、順序輪換；閘門是每輪 v4 ÷ `normal` 的中位數對 Q4 的上限（`STRESS_TOTAL_LIMIT`），占比（v4 − `stressBase`）÷ `normal` 對 0.5、`stressBase` 對 C4 的 3.5 都只印出；各輪 `normal` 的中位數要 ≤ 25 ms（超過最多重跑 3 次），總和在上限 3 % 以內就再跑兩次、取三次的中位數；少於 3 個程序或 20 輪不算閘門，不會以 0 結束。它也計時只印出的 `hiveStress`（壓力場地上的 swarm 塞滿 24 格、連鎖 2、m = 2，每次撞擊留下螢火那樣 2 秒、半徑 80 的脈衝區；不在 `SCENARIO_IDS` 與 `CHECK_ENTRIES` 裡）。C5.6 之後的 C4 commit 不跑 `--share`，改用 `--check --scenario stress` 與 `--scenario stressBase` 的中位數比值設閘。
- **`npx tsx tools/balance/hiveFrontier.ts`**：從 `?hive` 的預設存檔，swarm 與 M1 各跑 2 個 `balanced` 策略、10 分鐘的平衡 session，印出前線波次、到第 20／30 波的分鐘與兩邊平均前線的差距。Q5（A）的規則：swarm 的前線比 M1 低超過 5 波，就做只調 swarm 數字（撞擊與砲台的傷害比例、速度、停靠）的調整 commit（C5.R）。

#### 4.6.8 臨時召喚物（C5.7）

C5 設計 §8.2 的 C5.7、CD13、S8、S18、S20，impl §2.9 的 `expiresAt`。第一批使用者是 B1 的火靈「爆靈」與召喚外盤模板的「4 秒小無人機」；B2 的分巢、繁衍，B3 的冰晶哨（有時間的砲台）與 B4 的電蜂之後用同一套列。

- **效果** `spawnDrone`（`SpawnDroneSpec`，`src/data/triggers.ts`）：在事件位置（或選擇器選到的敵人、角色）生出 `count`（預設 1）列，各活 `max(1, round(lifeSec × 60 × summonDuration))` tick（E4 的蜂王漿：`summonDuration` 在排位時讀一次 `max(0, ·)`，先乘再四捨五入，存在 `SpawnSpecs.lifeTicks`，執行器只讀表，§4.6.11）。欄位：`lifeSec`（必填，> 0）、`damagePct`（必填，≥ 0；0 是只上狀態的列）、`count`、`impacts`（預設 1）、`maxLive`（每種的上限，1 到 24，預設 `SUMMON_CAP`）、`aim`（預設 `'nearest'`，或 `'outer'`）、`speed`（預設 `DRONE_DEFAULTS.speed`）、`splash`（預設 `DRONE_DEFAULTS.splash`，經過 `sizeOf`），以及 `groundZone` 的 `ailment`、`ailmentStacks`、`ailmentDamagePct`、`tags`、`element`。係數乘 `damagePct` 與 `ailmentDamagePct`。酬載照 `groundZone` 在編譯時建：標籤 `hit|minion|area` 加 `tags` 與元素，基礎傷害是傷害屬性，撞擊時乘 `damagePct`，走 `effects` stream（`ctx.effectPayloads`）。
- **列**：種類 `DRONE_KIND_SPIRIT`（2），模式只有 DASH 與 HOVER（沒有停靠、不回家），`owner` 與 `seat` 都是 −1。執行器呼叫 `spawnRows`（`src/sim/systems/drones.ts`），把每列接在第 `count` 格、ID 用 `nextId++`，依 ID 順序。每格多記：`until`（離開的 tick；固定列是 2147483647，永遠到不了，所以每種列的到期檢查都一樣，B3 的有時間砲台只要自己的生成路徑與攻擊）、`spec`（來自哪個效果，`CompiledBuild.effects` 的編號；固定列 −1）、`depth` 與 `origin`（生出牠的效果的觸發深度與來源：第 6 條的深度與來源每列各自記住）。
- **容量**：`BuildFlags.spawnsDrones`（`compileBuild` 在規則模組跑完之後看有沒有任何 `spawnDrone` 效果）為真時，池的陣列配 `DroneLayout.summonCap` 格（TestModule 可調高），並有每個效果的表（`SpawnSpecs`，長度是建置的效果數，依效果編號：存活數、`maxLive`、步長、冷卻、濺射半徑平方、撞擊次數、瞄準、傷害比例，狀態、層數與比例，以及 E4 的壽命 `lifeTicks`）；否則池正好是 `DroneLayout.rows` 格、沒有表（`specs` 是 null），M1 與所有沒有 `spawnDrone` 的局配置的格數都和以前一樣。
- **上限**：池裡已有 `summonCap` 列活著（固定與臨時一起算，「臨時的也算」），或這個效果已有 `maxLive` 列活著時，拒絕這一列；每拒絕一列 `summonCapped` +1（`COUNTER_IDS` 仍是 19 個）。離開的列在階段結束時就讓出位置，給之後的生成。
- **階段**：`stepDrones` 對每格先檢查 `now >= until[s]`：時間到的臨時列離開，衝刺中、m ≤ 0 時也一樣。接著在讀發射器之前依種類分支：臨時列沒有發射器，不讀 `emitters[owner]`。m = attackSpeed / BASE_ATTACK_SPEED（沒有 cadence）；m ≤ 0 或 NaN 時這個 tick 什麼都不做。步長（speed × m / 60）、抵達規則、貼到中心、冷卻記憶與 `cooldownTicks(DRONE_DEFAULTS.cooldownSec × 60, m)` 都和無人機一樣。第一次走到時（`nextPick` 是生成的 tick）找目標，之後只有失去目標時再找，每 `PICK_TICKS` 最多一次；懸停中找到就在同一個 tick 衝刺（像停靠的無人機起飛），找不到就原地 HOVER（從不 RETURN）。效果階段（步驟 11）在無人機階段之後，所以生成的列下一個 tick 才第一次走；池空了而跳過階段時，第一次生成就讓下一個 tick 的 `count !== 0` 成立。
- **瞄準**：`'nearest'`（`pickNearest`）從列自己的位置，取最近（距離平方）、中心在場地內、不在自己冷卻記憶裡、沒有其他列在衝刺的活敵人，同距離取 ID 小的；都沒有時取其他列的衝刺目標裡最近的，同距離取 ID 小的；再沒有就是 null。它從 `ctx.enemies` 依 ID 往前掃一次（O(敵人數)），只在可能排第一的候選上檢查場地、記憶與追逐（追逐是 O(列數)），全被追時再掃一次其他列；300 隻活敵人、16 列時一次約 4 µs（`pickOuter` 約 2.3 µs），一列每 `PICK_TICKS` 最多找一次。`'outer'` 就是 `pickOuter`。任何衝刺中的列（無人機或臨時列）在兩種找法裡都算在追牠的目標（「已經有無人機在追的敵人排在後面」）。
- **撞擊**：授予無人機的撞擊（`impactAt` 的本體 `impact`，用效果自己的濺射與 `damagePct`）：自己的一次攻擊，`beginAttack`／`endAttack`，目標計入連鎖預算；沒有 `PRIMARY`、不計攻擊、沒有中心事件（酬載旗標 0，第 8 條擋掉）、沒有重複攻擊；`impact` 事件帶列的 ID；擊中在列的深度與來源。之後若有狀態，撞擊列出的每隻還活著的敵人依 ID 順序吃一次 `applyStacks`（層數與傷害照區域的狀態項：傷害屬性 × `ailmentDamagePct`；燃燒也走 `applyStacks`，不走區域脈衝的 `applyBurnTerm`），同樣在列的深度與來源；建置沒有那種狀態的持續時間就跳過。`impacts` 次用完就立刻離開。
- **離開**：`leave` 把列標成離開（`until = now`、改成 HOVER、清掉目標，所以找目標時不再把牠算成在追），這個效果的存活數 −1，推 `SimEvent` 的 `droneExpire {droneId, x, y, cause: 'time' | 'spent'}`，再在牠的位置、沒有目標、用列的深度與來源發觸發事件 `droneExpire`，和其他沒有目標的事件一樣（`fire(…, null, x, y, 0, ZERO)`）。所以深度上限擋得住 droneExpire → spawnDrone 的連鎖（第 3 條擋掉同一個觸發，要兩個觸發輪流才連得起來）。`droneExpire` 加入 `WIRED_EVENTS`，不在 `TARGETED`；驗證把它當成沒有敵人的事件（`ENEMYLESS_EVENTS`），要敵人的效果在它上面不合法，但它的效果與選擇器從列的位置出發，不從角色（它不在 `TARGETLESS_EVENTS`）。
- **壓縮**：離開的列在階段中標記，階段結束時 `dropLeft` 一次穩定壓縮，`moveRow` 搬每一個每格陣列（檢視的（E4 的 `size` 在內）、冷卻記憶、`until`、`spec`、`depth`、`origin`、E4 的 `roleDamage` 與 `roleSpeed`、目標與其他），保持 ID 順序。沒有列離開的階段只多一次 `left !== 0` 的檢查。
- **成本**：有列的局每格多一次種類分支與 `until` 檢查、每個階段多一次壓縮檢查；池是空的局什麼都不多。
- **GOLDEN-C4**：`spirits`（M1 的齊射，攻速 12，每第 4 次攻擊在角色身上（`'player'` 選擇器）生出火靈那樣的列：4 秒、撞擊 1 次、`'nearest'`、速度 200（m = 3，等於無人機的 600）、最多 6 隻、`damagePct` 1、濺射 40、燃燒 3 層；第 12 波起的敵人夠密，同時 6 隻的上限碰得到、之後的生成被拒絕並記下，也有列在撞到之前時間就到）與 `temporaries`（swarm 的 3 架無人機＋1 座砲台，加上擊中時在擊中處生出 4 秒、撞擊 3 次、`'outer'`、30% 傷害的列，只有固定列的擊中會生出列（第 3 條：觸發不吃自己的列的擊中，每一列都在深度 1、來源是這個觸發），就足以碰到總上限 24（4 列固定＋20 列臨時）並記下拒絕，列用完撞擊或時間到離開）。兩個案例的覆蓋（每個 seed 的生成、拒絕、撞擊、兩種離開與燃燒層數）由同一檔的一個測試釘住。
- **坐著的列（E8）**：B3 的冰晶哨（gd:528「碎裂時 25% 機率留下 5 秒的冰晶哨，會射冰錐（最多 4 座）」、gd:222「冰晶哨＝有壽命的砲台」）與 B4 的電蜂（gd:531）用的列。`spawnDrone` 加兩個欄位：`seat: true` 與 `fires: { everySec, range?, do }`（`SpawnDroneFires`），兩個只能一起出現。坐著的列不衝刺也不撞擊，所以驗證拒絕 `impacts`、`aim`、`speed`、`splash`、`ailment`、`ailmentStacks`、`ailmentDamagePct`，`damagePct` 必須是 0（擊中都在 `fires.do`）；「什麼都不做」的檢查接受有 `fires` 的列。`everySec` 要有限、> 0 且 `round(everySec × 60) ≥ 1`；`range` 要有限且 > 0，不給就是任何距離，不經過 `sizeOf`。`do` 只能是 `projectiles`（不能 `from: 'player'`，從列的位置出發）或 `chainBolt`（`SeatedFireSpec`），照它在其他地方的規則驗證（`effectIssues`，當成選擇器選到了敵人的事件），每條問題前面加 `fires.do`。
  - **編譯**：`compileBuild` 在觸發的效果（仍是連續的 `[effectStart, effectEnd)`）或模組的 `addEffect` 之後，用列的來源、係數與 `barrageCount` 把 `fires.do` 編一次成自己的效果（`compileFire`），編號存在列的 `CompiledEffect.fire`（其他效果 −1）與 `SpawnSpecs.fireEffect`；`SpawnSpecs.fireTicks` 是 `round(everySec × 60)`、`fireRangeSq` 是範圍平方（沒給是 Infinity）。射擊的標籤在編譯時合併一次：`do` 自己的，加 `minion` 與列的 `tags`，元素用 `do` 自己的（`projectiles` 的 `element`、`chainBolt` 的 lightning），沒有才用列的（A12：冰晶哨的擊中是 minion、projectile、cold）。所以 minion 的修正會放大牠們，酬載和其他效果一樣走 `effects` stream。
  - **列**：種類 `DRONE_KIND_SENTRY`（3，排在 `DRONE_KIND_SPIRIT` 之後：臨時列的種類都 ≥ 2），模式 `DRONE_FIXED`。生成、位置（事件點，不夾進場地）、壽命（× `summonDuration`）、深度、來源、`maxLive`、`summonCap` 與 `summonCapped` 都和靈一樣走 `spawnRows`；牠從不移動（`x`、`y`、`prevX`、`prevY` 不變），沒有目標、朝向與冷卻記憶。`stepDrones` 先檢查時間（時間到就 `leave`，`cause: 'time'`，讓出 `maxLive`，這個 tick 不射），再用一次 `k >= DRONE_KIND_SPIRIT` 分出臨時列，固定列的成本不變。
  - **射擊時鐘**（`DronePool.fireLeft`，每格一個，`moveRow` 會搬）：m = attackSpeed / BASE_ATTACK_SPEED，T = `fireTicks`。m ≤ 0 或 NaN 時時鐘停住、不射。時鐘 > 0 時減 m；≤ 0 時找目標，找到就射，時鐘變成 `max(0, 時鐘 + T) − m`（小於 0 的餘數帶到下一輪，所以長期是 T / m tick 一發，一個 tick 最多一發），找不到就停在 0 等，找到時只射一發、不補欠的。生成後第一個階段就可能射：m = 1、everySec 1、lifeSec 5 時正好 5 發，在第 1、61、121、181、241 個階段。
  - **目標**（`sentryPick`）：中心在場地內、離列（中心距離平方）在範圍內的活敵人裡最近的，同距離取 ID 小的；集火指令（`summonHighestHp`）時取範圍內生命最高的，鎖定信標（`summonEliteFirst`）時先取範圍內最近的菁英與 Boss，層次和 `pickNearest` 一樣。沒有記憶、不算在追，衝刺的列找目標時看不到牠。
  - **射擊**：把射擊效果排進效果佇列，用列的深度與來源、目標是找到的敵人、點是列的位置、value 0、旗標 0、來源是射擊效果的；同一個 tick 的效果階段（步驟 11）就執行。`projectiles` 從列的位置出發（扇形朝目標展開），`chainBolt` 從目標開始，`from: 'nearestToPoint'` 時從離列最近的敵人開始（鏈距內）；`from: 'nearestOther'` 時從離列最近、但不是目標的敵人開始；`bolts` 大於 1 時射向離列最近的那幾隻；`arc` 讓每道的第一擊從列的位置畫出。射擊不計攻擊、沒有中心事件；MAX_DEPTH 擋住碎裂 → 冰晶哨 → 碎裂的連鎖（第 3 條擋掉同一個觸發，要兩個觸發輪流）。
  - **其他**：哨算在 `minionCount` 裡；是 `'summons'` 線段的端點，不是 `'drones'` 線段的；砲台策略（加農砲、特斯拉塔）、`droneCountMult`、`dronesStay` 與 E4 的角色都碰不到牠；砲座的 `minion`＋`projectile` 傷害與攻速階會打到冰晶哨的射擊，加農砲的 ×4 不會（A12：它的修正寫成 `notTags: ['trigger']`，砲台的子彈沒有 `trigger`，射擊的擊中都有）。`notTags` 讓這個 ×4 成為行為修正，V17 要加農砲的手寫說明引用它的數字（天賦畫面對有手寫說明的節點只顯示說明，E8 前後玩家看到的都是同一句 ×4）；說明要引用的數字（`src/data/ruleNumbers.ts` 的 `modifierNumbers`）對沒有 scaling 的 more 修正收百分比或倍率兩種寫法，所以加農砲的說明寫 `×4` 或 `+300%` 都可以；有 scaling 的 more（致命毒素每 10 層 +10%）每一階加一次數值，只收百分比。計數型屬性（`STAT_FORMAT` 是 `'number'` 的 ignoreShield、ignoreArmour、ailmentOnBlock 等）的 flat 修正，生成的那一行寫成 `+1`，所以說明的檢查（`src/ui/web/check.ts` 的 `countedNumbers`，用文字同一個 `flatValue`）收 `+1` 與 `+100%` 兩種寫法（聚能脈衝的 `flat ignoreShield 1`、破甲的 `flat ignoreArmour 1`）。畫面上先用砲台的樣子畫在牠的位置（`src/render/drones.ts` 的 `DroneLayer.update` 裡讀種類的那一個分支，B3 的冰柱圖就放那裡），砲管朝外、沒有後座。說明、預覽與估算（`src/ui/web/text.ts`、`src/data/ruleNumbers.ts`、`src/data/fusion/sensitivity.ts`）不讀 `seat` 與 `fires`。GOLDEN-C4 的 `iceSentry`（M1 的齊射加 `FREEZE_LIST_STATS` 的數字：碎裂 25% 留下最多 4 座、每 0.5 秒射 3 發扇形冰錐的哨；每第 4 次攻擊在離角色最近的敵人身上留下最多 3 隻、每秒一道 2 跳連鎖的哨，兩種都碰到 `maxLive`）的覆蓋由同一檔的一個測試釘住。

#### 4.6.9 召喚策略（C5.9）

C5 設計 §8.2 的 C5.9，gd:193、:476-481、:572，lead 的 P1–P10。使用者是內容批次 B1 熔核的召喚外盤：◆鎖定信標、★蟲海（gd:193 的「撞完不回巢，直接找下一個目標（仍受全場上限 24 限制）」）、◆加農砲、◆特斯拉塔、機隊的「無人機傷害、速度」，以及召喚酬載的融合句 :572。B1 寫節點資料與四個規則模組；這個 commit 只加模組要寫的 `BuildFlags`、一個屬性與一個縮放變數，測試用 TestModule 代替模組。所有新旗標在初始值時，每一局（含 M1 的每一局）逐位元不變。

- **鎖定信標**（`summonEliteFirst`，初始值 false）：每個召喚物找目標時菁英與 Boss（`Enemy.tough`）優先。`pickNearest`（無人機（2026-12-13 起）與 `'nearest'` 的臨時列）與 `pickOuter`（守衛環內與 `'outer'` 的臨時列）先在活的 tough 敵人上跑原本的兩層（沒人追的最遠／最近，再來是有人追的），條件（場地、冷卻記憶、追擊、同距離取 ID 小的）不變，一個都沒有時才照原本的掃描找所有敵人；所以順序是：沒人追的 tough → 有人追的 tough → 原本的選法。tough 的掃描是各自的函式（`pickOuterTough`、`pickNearestTough`），沒有旗標的局只多一次旗標判斷。砲台的集火條件從 `focused`（離角色 `FOCUS_RANGE` 內的 tough）換成 `toughFocus`（任何距離的 tough），第一發與之後幾發都一樣，其餘照舊。swarm 重複攻擊的 `pickOuterFromCenter` 不是召喚物的選法，不變。「對牠們傷害 +30%」是資料：帶 `minion` 標籤、`when: [{targetKind: 'elite'}]` 與 `[{targetKind: 'boss'}]` 的兩個修正。
- **蟲海**（`droneCountMult`，≥ 1 的整數，初始值 1；`dronesStay`，初始值 false）：排位時每個無人機發射器的無人機數（授予的 `drones` 與 swarm 的）先 × `droneCountMult` 再經過 `countOf`；砲台與臨時列從不乘。超過 `SUMMON_CAP` 的列照舊拒絕並記下。`dronesStay` 時，一趟的撞擊用完的無人機不回家：`impactsLeft` 補回發射器的 `impacts`，照離開活目標時的找法（時鐘允許就立刻重找，否則懸停到可以找；最後一撞就撞死的，照失去死目標處理，立刻重找）找下一個目標，但留著剛撞完的那個目標（懸停時也留著）。找不到別的目標時，只要那個目標還活著、中心還在場內，就繼續衝它，照一趟之中兩次撞擊之間的規則等它的冷卻記憶過期再撞，所以場上只剩一隻 Boss（或只剩幾隻都在冷卻記憶裡）時一直撞它；找不到目標、剛撞完的目標也死了或離場，才照舊回家（`repick`）。臨時列不受影響，用完照舊離開。「每架傷害 −45%」是資料（`minion` 標籤的修正；帶 `notTags: ['projectile']` 就不到砲台）。`compileBuild` 在模組之後擋下不是 ≥ 1 整數的 `droneCountMult`，錯誤訊息帶旗標名。
- **加農砲**（`turretRateMult`，有限且 > 0，初始值 1；`turretSplash`，≥ 0，0 是沒有）：`emitterInterval` 的無人機分支把 `TURRET_RATE` 乘 `turretRateMult`，所以 1/3 讓週期變三倍（攻速 4 時 30 → 90 tick），累加器與 `cadence` 照舊。`turretSplash` 是砲台子彈目標周圍的爆炸半徑，排位時經過 `sizeOf` 一次，存成池的 `turretSplashSq`。抵達（`turretArrival`）時：任何擊中之前先用 `grid.within` 把目標中心半徑內的活敵人列進 `ctx.sys.drones.splash`（和撞擊一樣，所以擊殺分裂的子怪不在清單裡）；目標照舊吃它的擊中（招牌砲台的主要命中與連鎖、授予砲台的一般擊中）；接著清單裡其他輪到時還活著的敵人依 ID 順序各吃一次這發子彈酬載的一般擊中（同樣的 scale，不連鎖）；最後推一個 `impact` 事件（`droneId` −1、目標的 x/y、乘過的半徑、`targetId`、清單數）給畫面，沒有中心事件。`turretSplash > 0` 時砲台酬載在排位時多帶 `area` 標籤，所以吃範圍的修正到得了這發的每一次擊中。「傷害 ×4」是資料（`minion` 加 `projectile` 標籤的 more）。`compileBuild` 擋下不是有限且 > 0 的 `turretRateMult`，以及負的或不是有限的 `turretSplash`。
- **特斯拉塔**（`turretChains`，≥ 0 的整數，初始值 0）：每發砲台子彈抵達時多的連鎖跳數，排位時經過 `countOf` 一次（巨大化減半），存成池的 `turretJumps`。招牌砲台的 `chainAttack` 跳 `ctx.chainCount + turretJumps`；授予砲台在跳數 > 0 時，一般擊中變成自己的一次攻擊（`beginAttack`、擊中並計入連鎖預算、`chainFrom` 跳 `turretJumps`、`endAttack`），不管酬載的 `chains`。加農砲的其他擊中從不連鎖；連鎖在爆炸之前跑，所以跳到清單裡的敵人之後還會吃一次爆炸的擊中。`compileBuild` 擋下不是 ≥ 0 整數的 `turretChains`。
- **`droneSpeed`**（§4.4.5 的範圍與數量）：排位時讀一次 `max(0, droneSpeed)`，乘每個無人機發射器與每個 `spawnDrone` 效果的 `stepBase`。速度 0 時：無人機照樣起飛進 DASH 但不動，只有邊緣碰到它的敵人（距離 ≤ 敵人半徑）才算抵達，貼到牠的中心撞擊；回程中離停靠點有距離的回不了家，在停靠點上的立刻停靠。臨時列在生成的位置懸停或衝刺但不動，只撞走到它身上的敵人，時間到照舊離開。
- **`minionCount`**（§4.4.8 的每 tick 變數）：:572 的「場上每有 1 架小無人機，中心傷害 +4%（最多 +20%）」可以照現有的縮放詞彙寫成資料：`{form: 'scaling', kind: 'increased', value: 0.04, scaling: {per: 'minionCount', cap: 0.2}}` 的融合加成，產生 `scope: 'center'` 的傷害修正。融合係數 k 乘 `value`，不乘 `cap`。
- **飛行方向**：C5 設計 §8.2 的飛行方向（`toward: 'flight'`、池的 hx/hy 與中心事件的值）不在 C5.9，由內容批次 B2 之前的 FL 做了（§4.6.10），第一個使用者是 B2 的刃翼（gd:643）。§8.2 的 `size`（巨大化）E1 已經做了；`impacts: 0` 的寫法由 `dronesStay` 取代；超頻是 C6b 的增益；雙機與機隊的傷害是資料（無人機授予與 `minion` 標籤的修正）。
- **形狀**：`BuildFlags` 多 7 個，`STAT_IDS` 多 1 個（61），`SCALING_VARS` 多 1 個（11），`EvalInput` 多 1 個（10），`DronePool` 多 2 個、`DroneLayout` 多 2 個；`RunContext` 的自有屬性（125）、`COUNTER_IDS`（19）、`Enemy` 的鍵、`CompiledBuild` 的成員與 `SimEvent` 的聯集都不變。
- **GOLDEN-C4**：`summonPolicies`（M1 的齊射加 6 架無人機＋2 座砲台的授予與每次攻擊生出 2 隻臨時列的觸發，TestModule 設全部六個旗標：鎖定信標、蟲海 ×2 與留場、加農砲 1/3 與 60、特斯拉塔 2，`droneSpeed` 1.5，加上 +30% 與 ×4 兩份資料；v3 fixture 的第 8 波起，第 9 波起有菁英、第 10 波有洋蔥 Boss）與 `minionScaling`（M1 的齊射加 2 架無人機＋1 座砲台，每第 2 次攻擊生出 2.5 秒的臨時列、最多 8 隻，:572 的修正）。兩個案例的覆蓋（每個 seed 的 tough 優先、上限的拒絕、留場與回家、砲台開火、爆炸與清單數、砲台的跳數；`minionCount` 出現過的值與每個值的倍率）由同一檔的兩個測試釘住。

#### 4.6.10 飛行方向（FL）

C5.9 延後的 C5 設計 §8.2 飛行方向，lead 的 F1–F8，加上後來的 FL-R1、FL-R2。第一個使用者是內容批次 B2 的刃翼（gd:643，暴擊召喚，模板融合）：「撞擊時沿飛行方向畫一條必定暴擊的斬擊線」。

- **飛行方向**（`DronePool.hx`、`hy`，`DroneLayout` 的同名兩列，Float64）：排位（`droneLayout`）與 `spawnRows` 接上的每一列都是 0，臨時列離開、池壓縮時 `moveRow` 一起搬。只有無人機（swarm 的與授予的，同一條路徑）在 `dash` 裡寫：一個 tick 開頭離目標中心的距離大於目標半徑時（`dist > t.radius`，dist 與 (dx, dy) 是 `dash` 在 tick 開頭算的：目標中心減這一格的位置），把 (dx, dy) 原樣（不正規化）寫進 hx、hy。所以朝目標走的每一步、從外面貼進目標的抵達 tick 都會寫；開頭已經在目標半徑內的 tick（冷卻記憶期間騎在目標身上，或蟲海的 `dronesStay` 再撞同一隻）不動它，飛行方向一直是這架最後一次從外面飛進目標的方向。停靠（`flyHome` 抵達）把它清成 0，新的一趟不會帶著上一趟的方向。砲台從不寫，臨時列什麼都不寫（它們的撞擊不發中心事件）。`droneSpeed` 0（§4.6.9）時無人機不動，但敵人在半徑外的每個 tick 照樣寫「敵人中心減無人機」（lead 的 FL-R2：F2 舉的速度 0 的例子只在敵人沿無人機自己的射線走來時成立，那時這正好是往外的角度）。
- **droneImpact 的值**（`flightAngle`）：`impact` 傳給 droneImpact 中心事件的值是飛行方向的角度 `atan2(hy, hx)`。沒有格（s = −1，重複攻擊的撞擊）或方向是 (0, 0) 時（停靠後還沒從外面飛進過目標，例如起飛時目標已經碰到它），改用從角色往外的角度 `atan2(target.y − player.y, target.x − player.x)`，和 `slashLine` 的 `'outward'` 用同一個 `ctx.player`，目標在角色身上時是 0，所以值不會是舊的，也不會是 NaN。角度只在事件會派發時才算：`impact` 先做 `emitCenterEvent` 開頭的檢查（旗標帶 `SIGNATURE` 不帶 `REPEAT`，而且有 droneImpact 的觸發或 `onCenterEvent` hook），和 `raiseChainJump` 的做法一樣，擋掉的撞擊不跑 `atan2`；`emitCenterEvent` 的簽名不變。實際上只有 swarm 自己的無人機撞擊會派發（授予與臨時列的酬載不帶 `SIGNATURE`，重複攻擊帶 `REPEAT`），所以值就是 swarm 無人機的飛行方向。
- **成本**：M1 沒有無人機，什麼都不多付。沒有 `'flight'` 斬擊的無人機局只多付 `dash` 裡每個 tick 一次比較、在目標外的 tick 兩次寫入，以及停靠時的兩次寫入；排位時每列兩次寫 0、`spawnRows` 接上一列時兩次寫 0、`moveRow` 搬一列時兩次複製，都不在每個 tick 的路徑上。沒有觸發或 hook 在聽 droneImpact 時不算角度。
- **`detonate` 與角度值**：chainJump 與 droneImpact 事件的值是角度（跳躍方向、飛行方向）。這兩種觸發上的 `detonate`，目標在 detonate 執行前就死了的話什麼都不打（`execute.ts` 的 `angleValued`；之前會拿角度當剩餘量打附近的敵人）。其他觸發照舊把值當成死者剩下的異常量：擊殺類觸發的值由 `recordPendingKills` 記下，規則模組 hook 的值由模組自己傳（例如 `pyreChain`）。所以 droneImpact 與 chainJump 的觸發可以接 `detonate`：目標還活著時照常取走剩餘值。
- **`slashLine` 的 `toward: 'flight'`**：執行器和 `'along'` 一樣把事件的值當角度（dx = cos、dy = sin），所以一定有方向。zod schema 接受 `'flight'`（`'player'` 照舊擋掉）；`validate.ts` 只在 droneImpact 的觸發接受它，其他事件報「toward 'flight' follows a drone's flight, which only 'droneImpact' events have」（取代原本的「…which the simulation adds in C5」）；`'along'` 照舊只在 chainJump。C4 設計 §10.2 的訊息表不改。
- **產生器**：`SLASH_PLACEMENT.droneImpact` 是 `{ from: 'event', toward: 'flight' }`（§6 的 `place`；lead 的 FL-R1），所以帶斬擊線酬載的外盤（暴擊）接到蜂巢的模板融合時，斬擊從撞擊點（`impact` 傳的事件點，就是目標中心）沿無人機的飛行方向畫，撞死目標的撞擊也照畫（gd:643「撞擊時」）；`from: 'target'` 要目標還活著，撞死就不畫。斬擊線的文字不讀 `from`，落點的說法來自中心事件。文字是 `web.toward.flight`：en「along its flight」、zh-TW「沿飛行方向」，例如「每次撞擊，在目標：沿飛行方向畫一條長 300、寬 24 的斬擊線，100% 傷害，必定暴擊…」。
- **形狀**：`DronePool` 多 2 個（40 → 42，含 `DroneViewState` 的 10 個）、`DroneLayout` 多 2 個（18 → 20）；`web.en.json` 與 `web.zh-TW.json` 各多 1 個 key（357 → 358），M1 的 `en.json`、`zh-TW.json` 不變；`BuildFlags`、`RunContext` 的自有屬性、`COUNTER_IDS`、`CenterEventScratch` 與 `SimEvent` 的聯集都不變。
- **GOLDEN-C4**：`flightSlash`（蜂巢角色局，swarm 5 架無人機、沒有砲台，fixture 的第 12 波起；每次撞擊的 droneImpact 觸發是 `fusion.summon.crit` 的斬擊線，`from: 'event'`、`toward: 'flight'`、長 300、寬 24、必定暴擊，係數 1）。它的覆蓋（每個 seed 的撞擊數與其中撞死目標的、斬擊數（每次撞擊一條，撞死目標的也有）、斬擊的擊中與暴擊、偏離往外方向的斬擊、四個象限的分布與前三條斬擊的角度）由同一檔的一個測試釘住。

#### 4.6.11 蜂巢的角色、集火與壽命（E4）

lead 的 R1–R8，gd:184–199。使用者是內容批次 B2 蜂巢的中心盤與女王昇華：◆蜂后、◆重錘、◆前哨、◆集火指令、★巨像與女王的◆蜂王漿。B2 寫節點資料與規則模組；這個 commit 只加模組要寫的 `SwarmParams` 成員、一個 `BuildFlags` 與一個屬性，測試用 TestModule 代替模組。全部在初始值時，每一局（含 M1 的每一局）逐位元不變。

- **角色**（`SwarmParams.roles`，`DroneRole {slot, damageMult, speedMult, sizeMult, followBonus}` 的陣列，初始值空）：排位時 swarm 的無人機數算完（× `droneCountMult`、再經過 `countOf`）之後，停靠序號 k 的無人機拿 `slot === k` 的角色；`slot` 不小於無人機數的角色沒有列可拿，被上限拒絕的列也拿不到。角色只到 swarm 的無人機，砲台、授予的無人機與臨時列都沒有。每格的 `roleDamage`、`roleSpeed` 在排位時寫（沒有角色是 1），`spawnRows` 寫 1，`moveRow` 照搬。`damageMult` 是 `impactAt` 傳給 `impact` 的 scale，乘這次撞擊列出的每一隻敵人的擊中（連鎖的跳不乘）；swarm 的重複攻擊（`s` 是 −1）直接呼叫 `impact`、scale 1，拿不到任何角色的係數。`speedMult` 乘每一步，衝刺與回程都乘；停靠時間與冷卻不變。
- **蜂后**（`followBonus` > 0 的角色，最多一個）：牠的列存成池的 `leader`，`followMult` = 1 + `followBonus`（沒有時 `leader` 是 −1、`followMult` 是 1）。另一架 swarm 的無人機（`owner` 0、不是 leader）撞擊時，目標是 leader 正在衝刺（DASH）、還活著的目標，scale 就再乘 `followMult`，疊在牠自己的 `damageMult` 上（重錘打蜂后的目標是 ×5 × 1.2）。leader 自己的撞擊、leader 回程（RETURN 時留著目標 ID）、懸停或停靠時、重複攻擊、砲台子彈、授予的無人機與臨時列都沒有。leader 是固定列，格子不會移動。各格依 ID 順序走，所以 ID 比 leader 大的無人機看到的是 leader 這個 tick 走完的狀態，比 leader 小的看到的是上一個 tick 結束時的狀態（蜂后在第 0 格時，其他無人機都在牠後面）。
- **集火指令**（`BuildFlags.summonHighestHp`，初始值 false）：每個召喚物找目標都改成 `pickHighestHp`：中心在場地內、活著、生命最多的敵人，同樣多取 ID 小的（`ctx.enemies` 往前掃一次，用 `core/num` 的 `gt`），不看冷卻記憶與追擊，讀的是找目標當下的血量（不讀 `EvalInput.highestHpId`：它在接觸步驟之前寫，之後那隻可能死了或被超過）。`pickNearest`（無人機的起飛與重找、蟲海留場的重找與它的 `kept()` 後備（2026-12-13 起）、`'nearest'` 的臨時列）與 `pickOuter`（守衛環內與 `'outer'` 的臨時列）第一個判斷就是它，在鎖定信標（`summonEliteFirst`，§4.6.9）之前，所以兩個都開時照集火指令。砲台開火時第一發與之後每一發都打它，集火條件（`focused`、`toughFocus`）不參與；找不到時砲台照沒有目標處理（停在準備好），所以場地外的敵人不會被打（沒開時砲台的後備打得到）。swarm 重複攻擊的 `pickOuterFromCenter` 不是召喚物的選法，不變。「傷害 +25%」是資料（`minion` 標籤的修正）。沒開的局每次找目標與每次開火多一次旗標判斷。
- **前哨**（`SwarmParams.turretRadius`，有限且 ≥ 0，初始值 90）：swarm 的砲台坐在這個半徑、角度不變，子彈從砲座射出；授予的砲台照舊是 `DRONE_DEFAULTS.turretRadius`（90）。砲台找目標沒有射程（§4.6.3），所以「射程更遠」不用另外做。畫面照列的位置畫砲台，不用改。
- **體型**（`SwarmParams.sizeMult`，有限且 > 0，初始值 1）：`DroneViewState.size` 在 swarm 的無人機是 `sizeMult` × 牠角色的 `sizeMult`，其他每一列（砲台、授予的無人機、臨時列）是 1；排位與 `spawnRows` 寫、`moveRow` 搬。模擬從不讀它（撞擊的濺射與每個輸出都不變），只有 `DroneLayer` 照它畫（§4.6.6）。巨像的「只剩 1 架」與「傷害 +50%」是 B2 模組寫的數量與資料。
- **蜂王漿**（屬性 `summonDuration`，召喚物存在時間，§4.4.5 的範圍與數量那類：不分範圍的倍率、基礎 1、格式 percent，`STAT_IDS` 接在 `droneSpeed` 後面）：每個 `spawnDrone` 的列活 `max(1, round(lifeSec × 60 × max(0, summonDuration)))` tick（§4.6.8）。值是 1 時和以前逐位元相同；到不了固定列、區域、子彈與停靠時間。「+50%」是資料。
- **檢查**：`compileBuild` 在規則模組之後檢查 swarm 的這些成員，錯誤訊息帶欄位與值：`slot` 不是 ≥ 0 的整數或和前面的角色重複；`damageMult`、`speedMult`、`sizeMult` 不是有限且 > 0；`followBonus` 不是有限且 ≥ 0；第二個 `followBonus` > 0 的角色；`turretRadius` 不是有限且 ≥ 0；`sizeMult` 不是有限且 > 0。
- **成本**：沒有角色的局每一步多一次讀取與乘法，每次撞擊多讀 `roleDamage[s]` 與 `leader`、多一次比較；集火指令見上；`summonDuration` 只在排位時讀。
- **形狀**：`BuildFlags` 多 1 個（37），`SwarmParams` 多 3 個（11），新增 `DroneRole`（5 個成員），`DroneViewState` 多 1 個（`size`，11），`DronePool` 多 4 個（`roleDamage`、`roleSpeed`、`leader`、`followMult`），`DroneLayout` 多 5 個（再加 `size`），`SpawnSpecs` 多 1 個（`lifeTicks`），`STAT_IDS` 多 1 個（62），en 與 zh-TW 各多 1 個 i18n 鍵（`stat.summonDuration`）；`RunContext` 的自有屬性（125）、`COUNTER_IDS`（19）、`EvalInput`（10）、`SCALING_VARS`（11）、`CompiledBuild` 的成員、`Enemy` 的鍵與 `SimEvent` 的聯集都不變。
- **GOLDEN-C4**：`hiveRoles`（swarm 的 3 架無人機＋1 座砲台，TestModule 寫蜂后（停靠序號 0：傷害 ×2、體型 ×1.5、跟隨 +20%）、重錘（序號 1：傷害 ×5、速度 ×0.4）、前哨的 220 與巨像的體型 ×1.2；投射物數 3，砲台每次 2 發；v3 fixture 的第 9 波起，菁英與第 10 波的洋蔥 Boss 讓無人機常常同一個目標，兩個 seed 都有跟隨加成）與 `focusFire`（M1 的齊射加 3 架無人機＋2 座砲台的授予，TestModule 設 `summonHighestHp`，每第 2 次攻擊在角色身上各生出一隻 `'outer'` 與 `'nearest'` 的 2 秒臨時列，`summonDuration` 1.5，所以每列活 180 tick；投射物數 2；+25% 是資料；v3 fixture 的第 8 波起）。兩個案例的覆蓋（每架無人機的撞擊與跟隨次數、整步的長度（重錘衝刺與回程都是 4、其他 10）、砲座 220 與體型；找目標落在生命最高的敵人的次數、砲台每次 2 發、臨時列的壽命都是 180 與兩種離開）由同一檔的兩個測試釘住。

#### 4.6.12 蜂巢中心盤：自爆、守衛與蜂潮（E5）

gd:181-197 的蜂巢中心盤，lead 的 K1–K6（K2 的繞行與回家由 lead ruling K2-R1 取代）。使用者是內容批次 B2 的 ◆自爆協議（gd:183「無人機回巢前的第 3 次撞擊改成爆炸，半徑 80、150% 傷害」）、◆攔截守衛（gd:188「2 架無人機改在半徑 120 繞行，優先撞正在蓄力的衝刺者」）與門檻「蜂潮」（gd:194「每 8 秒，全部無人機一起俯衝到最密集處，傷害 ×2」）。這個 commit 只加 `SwarmParams` 的三個欄位（`src/sim/build/compile.ts`；`src/sim/rules/swarm.ts` 的 compile 都給 null），由 B2 的規則模組就地設定；節點資料、`RULE_IDS` 與規則模組都是 B2 的，測試用 TestModule 代替。`compileBuild` 在模組之後檢查三個欄位，錯誤訊息帶欄位名與值（`lastImpact` 的半徑與 `damagePct`、`surge` 的 `periodSec` 與 `damageMult` 都要有限且 > 0；`guards` 的 `count` 是 ≥ 1 的整數、`radius` 有限且 > 0）。三個欄位都是 null 時，每一局（含 M1）逐位元不變。下面「swarm 的無人機」是發射器 0 的 `DRONE_KIND_DRONE` 列，不含砲台、授予的無人機與臨時列。

- **自爆協議**（`lastImpact: {radius, damagePct} | null`）：swarm 的無人機用完一趟撞擊的那一次（`impactsLeft` 1 → 0）是爆炸：`impact` 用爆炸的半徑平方與倍率代替濺射與 1，其餘照一次撞擊（計攻擊、主要命中、連鎖、半徑較大的 `impact` 事件、`droneImpact`、重複攻擊）。排位時讀一次：半徑經過 `sizeOf` 再平方（`lastImpactSq`）；倍率（`lastImpactScale`）是 `damagePct` ÷ 發射器 spec 的 `damagePct`（swarm 是 2，`emitterPayload` 把它乘進酬載的 `baseDamage`），所以爆炸打出傷害屬性的 `damagePct`，一次撞擊打的是酬載的份額（1.5 ÷ 2，0.75 倍）。一趟前面的撞擊、蟲海（`dronesStay`，一趟從不結束；排位時倍率記 0）下的每一次撞擊、重複攻擊、授予的無人機與臨時列都不爆炸；`impacts` 是 1 時每一趟唯一的撞擊都爆炸。
- **攔截守衛**（`guards: {count, radius} | null`）：
  - **哪幾列**：swarm 停靠編號 k ≥ drones − count 的無人機（drones 是排位算出的數量，乘過蟲海、經過 `countOf`），count ≥ drones 時全部都是；是最後幾格。E4 的角色照停靠編號給，守衛也一樣：`slot` 是守衛的編號時，那個守衛拿這個角色（傷害、速度與體型，帶跟隨加成的就是蜂后），所以蜂后在第 0 格時不是守衛，除非 count ≥ drones（lead 的搬移裁定 P3）。砲台的砲座不變。上限擋下的守衛不算，G 是實際排進去的守衛數；池記格的範圍 `guardFirst`、`guardEnd` 與 `guardRadius`。
  - **繞行**（lead ruling K2-R1）：每個守衛在池裡有自己的繞行角度（`DronePool.guardAngle`，長度 G 的 Float64Array，用 s − `guardFirst` 索引）。排位時第 g 個守衛（共 G 個，依停靠編號）的角度是 2πg/G（`DroneLayout.guardAngle`），放在角色周圍半徑 `radius`、這個角度的點上，模式 `DRONE_GUARD`（5）。每個無人機階段一開始（`stepGuards`），只有那一刻模式是 `DRONE_GUARD` 的守衛把自己的角度加 2π × `GUARD_REV_PER_SEC` / `TICK_RATE`（`src/sim/caps.ts`，每秒 0.5 圈），不看 m，再把新角度的點寫進它的 `dockX`、`dockY`；其他模式（衝刺、懸停、回程）的守衛角度與 `dockX`、`dockY` 都不變。守衛是固定列，`moveRow` 與 `spawnRows` 不碰這個陣列。不重新分配間隔：守衛之間的角度可能靠近，也可能拉開。
  - **`DRONE_GUARD`** 是守衛的停靠狀態：每 tick 貼到繞行點上，停靠時間照停靠的無人機每 tick 減 m，結束後時鐘允許時用 `guardPick` 找目標，找到就在同一個 tick 衝刺，找不到就繼續繞，下次找目標在 `PICK_TICKS` 之後。m ≤ 0 或 NaN 時照每架無人機什麼都不做，繞行點照樣前進，所以落在繞行點後面，下一個 m > 0 的 tick 再貼回去。
  - **`guardPick`**：先找蓄力中的衝刺者（活的、中心在場內、v3 狀態有 `CHARGING` 位元，任何距離）：離這一格最近（距離平方）而沒有其他列在衝的，否則有人在衝的裡最近的，同距離取 ID 小的，不看冷卻記憶（`chargingPick`，依 ID 順序掃一次 `EnemyAiState.list`）；都沒有才用 `pickOuter`（2026-12-13 前一般無人機的找法；旗標與各層照舊），只看 `Enemy.dist` ≤ `radius` 的敵人。範圍是 `pickOuter`、`pickOuterTough` 與 E4 的 `pickHighestHp` 新加的參數，每一層都檢查：集火指令（E4）下 `pickOuter` 先回 `pickHighestHp`，所以守衛的第二層是環內生命最高的敵人，蓄力中的衝刺者仍然優先（lead 的搬移裁定 P1）；其他呼叫者是 Infinity，選法不變。守衛的每一次找目標都用它：繞行中、失去目標後的 `repick`，以及蟲海的重找（`kept` 的後備照舊）。
  - **蓄力開始**（C5 設計的 forceRetarget）：衝刺者在步驟 2b 開始蓄力的 tick，`EnemyAiState.chargeStartCount` > 0；那個 tick 的無人機階段一開始，每個不是正在衝向蓄力中敵人的守衛不看停靠時間與時鐘，立刻找蓄力中的衝刺者（`guardPick` 的第一層），找到就從所在位置衝向牠（`engage`），補滿一趟（`impactsLeft = impacts`），下次找目標在 `PICK_TICKS` 之後；找不到就照舊。
  - **回家**（lead ruling K2-R1）：一趟用完（不在蟲海下）或找不到目標的守衛飛向離開繞行時的那個固定點（它的 `dockX`、`dockY`，離開期間不動），照一般的 `flyHome`：任何 m > 0 都照抵達判斷（距離 ≤ 步長）回到 `DRONE_GUARD`（m 0 時不動）：停靠時間重新計、一趟補滿、沒有目標，和停靠一樣；下一個階段開始才從那個角度繼續前進。蓄力開始與蜂潮在 `stepGuards` 的繞行之後送出守衛，所以這樣離開的守衛的固定點是那個階段前進過的點，比它出發的位置前面一步。
- **蜂潮**（`surge: {periodSec, damageMult} | null`）：
  - **時間**：第一次在開局後 `periodTicks(1 / periodSec)` tick 到期，之後在每次發動的 tick 再過一個週期（`DronePool.surge`，`DroneSurge` 的 `due`）。每個無人機階段一開始（蓄力開始之後），到期且有目標時發動；沒有目標就維持到期，第一個有目標的 tick 發動，不累積。
  - **目標**（`densest`）：活的、中心在場內的敵人裡，中心在牠中心的 swarm 濺射半徑（發射器 0 排位後的 `splashSq`，`grid.within`）內、活的且在場內的敵人（含自己）最多的那隻，同數量取 ID 小的；只在發動的 tick 掃一次。
  - **誰**：swarm 的每一架無人機（含守衛），不管模式（停靠且停靠時間未完、衝刺、懸停、回程、繞行）：立刻從所在位置衝向目標（`engage`），補滿一趟，下次找目標在 `PICK_TICKS` 之後，標記 `surging`（每格的 Uint8 欄；排位與 `spawnRows` 新增的列是 0，`moveRow` 搬它）。砲台、授予的無人機、臨時列與重複攻擊從不參與。
  - **倍率**：標記中的一格對目標的下一次撞擊，整次撞擊（清單裡的每一隻）的 scale × `damageMult`，剛好是一趟的最後一次時和自爆協議的倍率相乘，兩者都疊在 E4 的角色傷害與蜂后的跟隨倍率上（lead 的搬移裁定 P2），撞擊時清掉標記；之後的撞擊 × 1。失去目標（死了、離場）、停靠，或蓄力開始換了目標，也會清掉：階段一開始先清掉不再衝向上次蜂潮目標的列的標記，在那之前這一格不會撞擊。
  - **事件**：每次發動推一個 `droneSurge {x, y, targetId, count}`（count 是送出的列數）；這個 commit 沒有畫面畫它。
- **階段的順序**：`stepDrones` 一開始先 `if (ds.guardEnd !== 0) stepGuards(…)`（繞行點與蓄力開始），再 `if (ds.surge !== null) stepSurge(…)`，然後才是每格依 ID 順序的步驟。`dash` 的 `scale` 區域變數從 E4 的角色傷害（有蜂后時乘上跟隨倍率，`followScale`）開始，爆炸與蜂潮的倍率在撞擊呼叫前再乘進去，然後直接呼叫 `impact`（`impactAt` 留給沒有這兩個倍率的呼叫者）。
- **成本**：M1 沒有無人機，不多付任何東西。沒有這三個欄位的無人機局每次撞擊多一次判斷（`impactRules`，排位時決定：有自爆協議的倍率或有蜂潮），每個階段多兩次判斷（守衛與蜂潮），每次重找與回到停靠點多一次「是不是守衛」的比較，`pickOuter` 每個候選多一次範圍比較（Infinity；鎖定信標下的 `pickOuterTough` 與集火指令下的 `pickHighestHp` 也一樣，後者是無人機、砲台與臨時列每次集火的挑選都付），排位與 `spawnRows` 多寫一欄，建池時多配置一個 `guardAngle`（沒有守衛時長度 0）。
- **畫面**：`DroneLayer` 把 `DRONE_GUARD` 的列畫在它的位置（繞行環上），機頭沿著繞行方向，尾跡照舊；`dockedFraction` 只數 `DRONE_DOCKED`，所以繞行中的守衛算不在巢裡，蜂巢構造體的格子跟著空。`droneSurge` 目前不畫任何東西，蜂潮的樣子之後再做。
- **形狀**：`SwarmParams` 多 3 個（`lastImpact`、`guards`、`surge`），`DroneLayout` 多 7 個（`lastImpactSq`、`lastImpactScale`、`guardFirst`、`guardEnd`、`guardRadius`、`guardAngle`、`surge`），`DronePool` 多 9 個（每格的 `surging`，以及 `lastImpactSq`、`lastImpactScale`、`impactRules`、`guardFirst`、`guardEnd`、`guardRadius`、每個守衛一格的 `guardAngle`、`surge`（`DroneSurge`：週期、倍率、到期的 tick、上次的目標）），`DroneViewState` 不變（`mode` 多一個值），模式多 `DRONE_GUARD`（5），`SimEvent` 的聯集多 1 個（`droneSurge`），`caps.ts` 多 `GUARD_REV_PER_SEC`；`BuildFlags`、`STAT_IDS`、`COUNTER_IDS`（19）、`RunContext` 的自有屬性、`Enemy` 的鍵與 `CompiledBuild` 的成員都不變。
- **GOLDEN-C4**：`selfDestruct`（swarm 的 3 架無人機、沒有砲台，自爆協議 80 與 1.5，加上 2 架無人機的授予與 swarm 的毒；fixture 的第 12 波起）、`guards`（4 架無人機、沒有砲台，最後 2 架是半徑 120 的守衛，傷害 3，v3 波次加上第 1 波起的衝刺者（照 C7.4a 的寫法，沒有詞綴、寶箱、菁英與 Boss），第 12 波起）與 `surge`（swarm 的 6 架無人機＋1 座砲台，蜂潮 8 秒、×2，fixture 的第 20 波起）。三個案例的覆蓋（每個 seed 的爆炸數、每一趟的最後一次都是爆炸而且只有它、授予的撞擊都是 40；蓄力開始、守衛被迫找蓄力中的衝刺者與撞到牠們的次數、守衛其他的目標都在環內、其他無人機找到環外的、守衛回到繞行的次數；兩次蜂潮的 tick、目標與送出的 6 列、每列的標記都用在對目標的下一次撞擊）由同一檔的三個測試釘住。

### 4.7 C4 的引擎：攻擊、投射物、區域與授予

v3 引擎 C4 步驟（`docs/v3/implementation-plan-v3.md` §2.2、§2.4、§2.6、§2.8、§2.10、§2.11、§2.15 的引擎部分，C4 設計 rev 7.15 的 D1–D30）：熔核的熔岩彈、霜晶的冰錐扇、雷塔的三相雷與它們的形態，投射物池、地面區域、線段，授予的荊棘、落雷、光環與環繞，連鎖的上限與一般連鎖，中心事件的清單與 chainJump，觸發的目標選擇器，重複攻擊與引爆。C4 沒有任何 commit 改變 M1 的行為：指紋與 24 個 golden 雜湊從沒重寫，每個新機制有自己的 GOLDEN-C4 案例（§12）。無人機與砲台（C5）見 §4.6。

#### 4.7.1 上限與計數器

所有規格上限都在 `src/sim/caps.ts`（它不 import 任何模組，誰都能讀）。每個上限拒絕的工作記在 `RunResult.counters` 的一個計數器（`COUNTER_IDS`，`src/sim/types.ts`）：新的接在最後、索引不變。計數器不在 `projectResult` 裡，所以指紋看不到；GOLDEN-C4 只雜湊不為 0 的，所以後加的計數器不會動到之前記錄的雜湊。

| 上限 | 值 | 拒絕的記在 |
| --- | --- | --- |
| `CHAIN_HIT_CAP` | 一次攻擊 32 下，主要命中與每一跳都算 | `chainHitCapped`（`chainHitsPeak` 記一次攻擊最多幾下） |
| `EXTRA_JUMP_CAP` | 規則加的跳（跳電與回彈合計）一次攻擊 2 | `extraJumpsCapped`（沒擲的跳電、被拒的回彈） |
| `CHAIN_JUMP_EVENT_CAP` | 一個 chainJump 觸發一次攻擊最多觸發 3 次 | `centerEventsCapped` |
| `PROJECTILE_CAP` | 同時飛行 512：齊射的追蹤投射物加投射物池 | `projectilesCapped` |
| `ZONE_CAP`、`ZONE_SOURCE_CAP`、`SIGNATURE_ZONE_CAP` | 效果區域 64（每個來源 16；有 `maxLive` 的效果改用自己的上限，最多 16，E11、§4.7.6），另外招牌攻擊的區域 16 | `zonesEvicted` |
| `REPEAT_CHARGE_CAP` | 等下一次攻擊的重複攻擊 8 個 | `repeatChargesDropped` |
| `ORB_MEMORY` | 每顆環繞球記得 64 隻敵人（2 的次方，用遮罩繞回） | `orbMemoryFull` |
| `SUMMON_CAP` | 召喚物 24（§4.6.1） | `summonCapped` |
| `SMALL_SHOT_CAP` | 副彈的小彈：同時飛行 384 以上就不再產生，最後 128 格留給其他的（§4.7.3） | `barrageCapped` |

- 不拒絕任何東西的：`SHOT_MEMORY`（一發子彈記得最近打過的 16 隻）、`SMALL_PROJECTILE_TICKS`（小投射物活 120 tick）、`LIST_MAX`（中心事件的清單最多 5 隻）、`FREEZE_LIST_RADIUS`（90）、`PULSE_TICKS`（15）、`BURN_RINGS_MAX_STACKS`（5：無盡烈焰下 `stacksAtLeast 'max'` 的燃燒層數），C5 的 `DRONE_MEMORY`、`PICK_TICKS`、`DRONE_COOLDOWN_MAX`，C7.5 的 `ENEMY_CAP_ENFORCED`（`true`：網頁 fuzz 把超過敵人上限的存活數算成失敗，§12），以及 E15 的 `ORBIT_MAX_REV_PER_SEC`（2：環繞每秒最多 2 圈，`compileBuild` 把 `orbitSpeed` 的轉速夾在這裡；lead 裁決 17：冷卻照樣 0.5 秒，所以轉越快，一顆球在冷卻內掃過的敵人越多，C4 設計 D21 與 §7.1 的壓力人群在 1 圈要 30 格以內、2 圈要 46 格以內，`ORB_MEMORY` 的 64 格夠用；轉速是節點加總出來的，驗證看不到，所以由這個上限守住，`orbit.test.ts` 用 bench 的 `grants` 人群釘住：1 圈時每顆球最多記 25–27 隻、2 圈 39–41 隻，`orbMemoryFull` 都是 0）。
- 計數器現在 20 個：C4 之前的 8 個，C4 加了表裡前 7 列的計數器與 `chainHitsPeak`；其中 `orbMemoryFull`（C4.21）接在 C5 的 `summonCapped`（第 16 個）之後，是第 17 個；C7.5 的 `enemyCapDelayed` 與 `enemySpawnsSkipped` 是第 18、19 個，記的是資料裡的敵人上限（`waves.v3.enemyCap`，不在 `caps.ts`，§4.3）延後的波次敵人與拒絕的敵人生成；E10a 的 `barrageCapped`（保留量拒絕的小彈）是第 20 個。32 下的上限在 M1 擋不到：指紋裡一次攻擊最多 8 下，`hits` 場景與平衡探針最多 9 下。

#### 4.7.2 攻擊序號與連鎖

`src/sim/combat/chain.ts`、`combat/policy.ts`。

- **一次攻擊**在 `beginAttack` 與 `endAttack` 之間：`beginAttack` 把 `ctx.attackSerial` 加 1，清空這次攻擊的預算 `ctx.chainBudget`（`hits`、`extraJumps`、`centerEvents`）；`endAttack` 更新 `chainHitsPeak`。被打中的敵人記下 `hitMark = attackSerial`，連鎖跳過這次攻擊打過的。一次攻擊是：齊射一發投射物的抵達、一顆熔岩彈落地、冰錐扇的一輪、三相雷的一次放電、一次落雷、一次 chainBolt、一次無人機撞擊、招牌砲台一顆子彈的抵達（§4.6.3），以及重複攻擊的每一次抵達、落地、一輪、放電或撞擊。這和 `countAttack` 計數的攻擊（onAttack hook、nthAttack、等它的重複攻擊，§4.6.4 的「一次攻擊」）不同：齊射、熔岩彈或砲台的一次發射只計數一次，每一發的抵達或落地各是一次攻擊。效果在攻擊結束後才從佇列執行，所以效果的連鎖各有自己的預算。
- 不屬於任何攻擊的擊中（區域、光環、環繞、荊棘、線段、其他效果）也記下當下的序號。這無害：連鎖只在自己的 `beginAttack` 之後讀 `hitMark`，中間只跑它自己的擊中（觸發只排佇列）。
- **主要命中**（`PRIMARY`，事件旗標的位元 18，`1 << 18`）只來自 `primaryHit` 或 `hitWithPayload` 的 `bits` 參數，只在招牌攻擊與它的重複攻擊上：齊射抵達的目標、熔岩彈爆炸裡離落點最近的、冰錐扇一輪的第一下、三相雷的每個目標、招牌無人機撞擊的目標、招牌砲台子彈抵達的目標（`chainAttack`）。效果、連鎖跳與授予發射器的擊中都不帶；條件 `hitIs: 'primary'` 讀它。預算裡每個主要命中算 1（六線圈的兩個目標各 1），不帶 `PRIMARY` 的落雷目標、chainBolt 的第一下與授予無人機撞擊的目標也各算 1，每一跳算 1；爆炸、冰錐、落雷與撞擊範圍的其他擊中算 0。
- **線性路徑**（`chainFrom`）是 M1 的迴圈加上上限：跳數在酬載的 stream 擲（`rollCount`），每跳找最近、這次攻擊還沒打過的敵人；預算到 `CHAIN_HIT_CAP` 時，剩下的跳數一次記進 `chainHitCapped`。M1 的酬載都走這條。
- **一般路徑**（`chainGeneral`）：建立酬載時就固定 `Payload.general`（有連鎖策略、`raisesChainJump` 或 `shockOnHit`）。它逐層廣度優先：每一層的敵人各跳到 `branch` 個最近的（渦流、分岔），最後一層在遠雷下改找最遠的（`farthestChainTarget`），每層乘 `ChainPolicy.scale` 那一層的比例；第一跳就找不到目標的敵人，在還有回彈時再打自己一次。每一跳在酬載的 stream 擲一次跳電，跳電在最後一層之後從最後打到的敵人接下去。跳電與回彈用 `p.extraJumpPayload`，同時算進兩個上限。沒有策略的酬載用 `ctx.sys.chain.noPolicy`，結果和線性路徑逐下相同（有差異測試）。
- **連鎖策略**（`ChainPolicy`，`systemState.ts`）由 `createRunContext` 每局用 `compilePolicy` 編一次，只給招牌攻擊與它的重複攻擊的酬載；效果的連鎖（chainBolt、落雷）沒有策略。
- **chainJump**：三相雷自己的酬載（`raisesChainJump`；重複攻擊的酬載沒有）的每一跳（分岔、跳電、回彈都算，主要命中不算）在 `raiseChainJump` 發出 chainJump 中心事件，值是這一跳的角度（`slashLine` 的 `toward: 'along'` 讀它），不帶清單。沒有觸發或 hook 在聽時什麼都不寫。

#### 4.7.3 投射物池

`src/sim/systems/shots.ts`。齊射的追蹤投射物照舊是 `ctx.projectiles` 的物件；其他投射物都在投射物池（`ctx.shots`，`ShotPool`，每局配置一次的 typed array，`SimState.shots` 共用同一份）。

- 三種移動：直線（冰錐，`radial` 與 `fan` 的小投射物）、追蹤（`target` 與 `distinct` 的小投射物、砲台的子彈）、拋物（熔岩彈，在 `until` tick 落在固定點，由 `lob.ts` 的 `land` 處理）。
- ID 和齊射的投射物共用一個計數器，projectiles 階段依 ID 把兩個清單合成一個順序（`moveProjectiles`）；池是空的時候就是 C3 的迴圈。結束的子彈留到階段結束才壓縮（`compactShots`），階段中不會產生子彈。`spawnShot` 在 `PROJECTILE_CAP` 時拒絕並記 `projectilesCapped`。
- **小彈的保留量**（E10a，lead 的 W9）：副彈的小彈（§4.7.8）在同時飛行的投射物（`liveProjectiles`：齊射的追蹤投射物加池）已有 `SMALL_SHOT_CAP`（384）發時被拒絕，每拒絕一發記一次 `barrageCapped`，所以池的最後 128 格永遠留給招牌攻擊自己的子彈、冰錐、熔岩彈、砲台的子彈與效果的小投射物；其他的產生照舊只看 `PROJECTILE_CAP`。一次發射裡沒有子彈會結束，所以一發被拒，這次剩下的也都被拒，一次記進去。
- **直線碰撞**：每 tick 用 `grid.boxIndices` 取掃過範圍的框（加 `ctx.shotPad` 與子彈半徑）裡的敵人，再加框外的大型敵人（`grid.marked`），精確測試後依（路徑參數、ID）排序，依序打到穿透用完；最近 `SHOT_MEMORY` 個打過的直接穿過。碰到場地邊緣時還有反彈次數就反射，否則結束。`shotPad` 是這局可能生成的種類（`reachableEnemies`，§6）裡非大型敵人的最大半徑，所以生成得到的非大型敵人一定在框內；新的生成來源要加進 `reachableEnemies`，非大型敵人的 `radiusScale` 也不能大於 1，否則會打破這個保證。
- 池子彈的擊中不是攻擊（沒有序號、連鎖與 `PRIMARY`），只有三個例外：熔岩彈落地、冰錐扇一輪的主要命中（`ShotPool.roundTaken`）、招牌砲台子彈的抵達（§4.6.3）。
- 效果的小投射物（`projectiles`）的 `owner` 與 `round` 是 −1，不加 `Enemy.inbound`，所以 M1 分散目標的選法不受影響；追蹤的目標死了就改找最近的敵人，沒有就消失。
- **發射 tick**（V1，給 B1 畫熔岩彈）：`ShotPoolState.launched` 是每一發在 `spawnShot` 寫下的 `ctx.now`（直線、追蹤、拋物都寫，一發一次 store），`compactShots` 的 `moveSlot` 跟著其他槽陣列一起搬。拋物子彈在 `until` 落地，所以 tick t 的飛行進度是 (t − `launched`) ÷ (`until` − `launched`)：發射那個 tick 是 0、落地那個 tick 是 1；`src/render/simViews.ts` 的 `lobProgress(shots, s, now)` 算它（夾在 0 到 1，`now` 可以是 `SimState.tick − 1 + alpha` 這種兩個 tick 之間的值，`until ≤ launched` 讀 1）。模擬不讀它，只給畫面用。
- **畫面讀的輪與酬載**（V2，給每個角色的特效依資料上色）：`ShotPoolState` 多了兩個唯讀成員，就是池自己的陣列、型別以外什麼都沒改：`round`（依槽；冰錐扇一輪的序號從 1 起，其他子彈 −1，副彈會分裂的那發是 `SPLIT_ROUND` −2）與 `payload`（依槽，型別是只露出 `tags` 與 `source` 的 `PayloadView`，畫面拿不到亂數流；子彈結束後到壓縮前是 null）。`src/render/simViews.ts` 的 `shotTagsAt`、`shotSourceAt` 讀它們（null 讀成沒有標籤、來源 −1）。唯一為畫面寫的值是 `form`：`fireRound` 在冰柱那一輪與稜鏡的單發冰錐寫 `FAN_FORM_SINGLE`（`src/sim/emitters/fan.ts`），畫面把它畫大一倍；模擬只在拋物子彈落地（`lob.ts` 的 `land`）讀 `form`，所以 `form` 要配 `motion` 讀：1 對拋物子彈是 `LOB_VOLCANO`、對直線冰錐是 `FAN_FORM_SINGLE`。一發一次 store，每個 tick 不多做事；指紋、24 個 golden 與 GOLDEN-C4 只雜湊事件與結果，viewParity 的 build 沒有冰錐扇，所以都不變。

#### 4.7.4 熔岩彈、冰錐扇、三相雷

`src/sim/emitters/lob.ts`、`fan.ts`、`arc.ts`。招牌攻擊的模組（`magmaBomb`、`iceFan`、`triphaseArc`）在編譯時調屬性並填 `SignatureParams` 的 `lob`、`fan` 或 `arc`；形態（遠投、火山、連環爆、冰柱、稜鏡、六線圈；`lobForms.ts`、`fanForms.ts`、`sixCoils.ts`）是 RuleSpec，只寫它那一份參數，用在別的招牌攻擊上時丟錯。執行時讀 `ctx.build.signature.lob` 等。三種都和齊射一樣：累加器到 `em.interval` 就發射，沒有目標時停在「準備好」、不累積；每次發射（一輪、一次放電）`countAttack` 一次（onAttack hook、nthAttack），每一發過 `nextShotSteady`（steadyAim），之後立刻跑等它的重複攻擊（`drainRepeatCharges`）。

- **編譯順序與射速**（C4 設計 D4、D5）：招牌攻擊模組的 `compile` 在資料的修正與觸發之後、規則模組之前跑（`compileBuild`），所以規則模組的 `scaleStat` 也會縮放它的偏移（例如熔岩彈的 `projectileCount` −1）；`m1Volley` 沒有 `compile`，M1 的屬性與觸發編號都不動。`em.interval` 由 `emitterInterval`（`emitters/types.ts`）設，是 `periodTicks(每秒次數 × attackSpeed / 4)`：基礎攻速 4 時齊射每秒 4 次（15 tick）、熔岩彈 1.5 次（40 tick）、冰錐扇 2.5 次（24 tick）、三相雷每個線圈 1 次（3 個線圈 20 tick，六線圈的 6 個 10 tick）；火山改成基礎攻速時每 `periodSec` 秒一次，攻速照比例加快。
- **熔岩彈**（`magmaBomb` 的 `offsetStat projectileCount −1`：基礎每次 1 顆，每多 1 投射物多 1 顆）：
  - 瞄準（`aimDense`）：第一顆瞄最密的 3 × 3 格裡、爆炸半徑內敵人最多的那隻（`grid.densest`、`blockItems`、`countWithin`；同數取來源順序在前的）；之後每顆瞄同一塊裡、離這次發射已瞄過的每隻至少 `SALVO_SEPARATION`（2）個半徑的最佳候選，沒有就取還沒被瞄過的最佳候選，都沒有就不丟。每顆都預判敵人落地時的位置。遠投每第 4 顆（`em.shots`）瞄全場最遠的（`aimFar`）；它不算「已瞄」，所以沒有夠遠的候選時密集彈可以再瞄它（Hoshi 的 Q3/F15）。瞄準不擲骰。
  - 落地（`land`，在 projectiles 階段）是一次攻擊：爆炸半徑內的活敵人依 ID 各吃一下，離落點最近的是主要命中；然後是主要命中的連鎖（跳過爆炸打過的）、`explosion` 事件、explode 中心事件、招牌攻擊的火地（`addZone`）。火山的巨彈半徑 × `radiusMult`（瞄準、間隔與火地一起），傷害 × `damageMult` 只乘爆炸的擊中。
  - 半徑（E1，C4 設計 D29、Q3/F12）：彈的半徑 R 與火地的半徑都由 `lobRadius` 讀，`sizeOf(build, r) × max(0, bombRadius) × 火山巨彈的 radiusMult`，瞄準的計數、彈與彈之間的 2R、落地的爆炸、explode 的清單半徑與火地都讀同一個 R，只乘一次：彈既是投射物也是爆炸，巨大化的 ×2 只算一次，投射物標籤不另加大小倍率。`bombRadius`（爆炸半徑）只到熔岩彈與它的火地，連環爆的 explode 效果與其他效果只吃範圍倍率。連環爆：爆炸自己殺死的敵人（每顆最多 `perBomb` 隻）在死亡位置排一個 explode 效果（`enqueueModuleEffect`）；重複攻擊的彈不排。
- **冰錐扇**（`iceFan`）：每輪朝齊射的選目標器找到的目標，在 `spreadDeg`（30°）內平均射出 `rollCount(projectileCount)` 道直線冰錐（基礎 2 + 3 = 5），每道穿透 1。一輪是一次攻擊：冰錐帶同一個輪序號（`ShotPool.round`），處理順序（tick、子彈 ID、路徑參數、敵人 ID）裡的第一下是主要命中，開始這次攻擊並跑這輪唯一的連鎖；其他冰錐的擊中不算預算。冰柱每第 4 輪改射一道 `em.alt` 酬載的冰錐；稜鏡每輪射一道無限穿透、每穿過一隻就加成的冰錐；兩者都不擲數量。
- **三相雷**（`triphaseArc`）：每次放電立刻打選目標器找到的目標（不限距離），主要命中之後走一般連鎖，它的跳發出 chainJump；`discharge` 事件在每個目標的擊中之前。六線圈打兩個不同的目標（兩個都先選好再打，第二個用齊射分散投射物的選法）：兩個主要命中各算 1，然後從兩者出發的一條連鎖（跳數只擲一次），共用 `CHAIN_HIT_CAP`。
- **和 impl §2.2／§2.10 的不同**（C4 設計 D11、F26）：impl 把扇形寫成 volley 的 `fan` 參數，這裡是自己的發射器種類 `'fan'`。它和齊射共用累加器與選目標器，但射的是投射物池的直線冰錐、有自己一輪的主要命中、帶 `em.alt`。分成另一種，`runVolley` 才能一行不改地保持 M1 的程式。

#### 4.7.5 中心事件、清單與分送

`src/sim/effects/centerEvents.ts`、`dispatch.ts`。四個中心事件（`CENTER_EVENTS`）：explode（每顆招牌熔岩彈落地）、freeze（任何冰冷填滿量表，§4.4.7）、chainJump（三相雷的每一跳）、droneImpact（招牌無人機的撞擊，§4.6.2）。

- **第 8 條**在 `emitCenterEvent` 的第一行：除了 freeze，事件要帶 `SIGNATURE` 且不帶 `REPEAT` 才派發，所以效果的爆炸、連環爆、授予的發射器與重複攻擊都不發中心事件。沒有觸發在聽、也沒有 `onCenterEvent` hook 時立刻返回（`ctx.centerEvents` 的 `listeners`、`hooks`）。
- **清單**（`ctx.centerScratch.list`、`listCount`，最多 `LIST_MAX`）由發出事件的程式在 `emitCenterEvent` 之前自己寫，`emitCenterEvent` 從不清它：explode 是爆炸的前 5 隻（依 ID，死的也留），每顆都寫，不管有沒有人在聽；freeze 是被凍結的敵人加上 `FREEZE_LIST_RADIUS` 內最多 4 隻（依 ID），只在有人讀時才建（`listNeeded`）；chainJump 與 droneImpact 設 `listCount = 0`，hook 才不會把上一次 explode 的清單當成自己的。新的中心事件也要自己寫 `listCount`。
- **分送**（`fireOne`）：explode 與 freeze 上沒有選擇器的觸發，只作用在目標本身的狀態效果（`CompiledEffect.fanout`：沒有半徑的 `applyAilment`、`addFrost` 與 `detonate`）對清單裡每隻活著的敵人各排一次（效果在外層迴圈），其他效果排一次；一次觸發還是只擲一次機率、只重設一次冷卻。
- **chainJump 的監聽**：機率在編譯時固定為 `min(1, 0.3 × coef)`（`CHAIN_JUMP_CHANCE`；資料寫機率是驗證錯誤）。每個觸發每次攻擊最多觸發 `CHAIN_JUMP_EVENT_CAP` 次（`ctx.triggerState` 的 `capSerial`、`capCount`，依攻擊序號重算），在選擇器與機率之前檢查，超過的不擲骰、記 `centerEventsCapped`。
- 派發的關卡順序見 §4.4.8。被 chainJump 上限或選擇器擋下的觸發不擲骰、不重設冷卻，但 nthAttack 已經計數，和條件不成立一樣。

#### 4.7.6 地面區域與脈衝

`src/sim/systems/zones.ts`。區域池 `ctx.sys.zones`（`ZonePool`，`SimState.zones` 共用）：`groundZone` 效果加效果區域，熔岩彈加招牌區域（火地）。

- **脈衝的規則（C8）**：ID 為 `id`、在 tick c 建立、共 n 次的區域，在 (c, c + 15n] 裡 `t ≡ id (mod 15)` 的 tick 脈衝，剛好 n 次，不管是哪個階段建立的，所以同時建立的區域在不同 tick 脈衝。`n = max(1, round(durationSec × 4))`；`expiresAt` = c + 15n，到了 `expiresAt` 或之後的第一個 zones 階段（先跑這個 tick 該有的脈衝）才釋放它、發 `zoneEnd`，所以最後一次脈衝之後它最多還在池裡 14 tick，照樣算進上限。
- **上限（K5）**：一個來源已經有 16 個效果區域時，新的擠掉它自己最舊的；否則池裡滿 64 個效果區域時擠掉全場最舊的效果區域；招牌區域滿 16 個時擠掉最舊的招牌區域。每次擠掉記 `zonesEvicted`、發 `zoneEnd`（`evicted: true`）。
- **效果自己的上限（E11，lead 的 Z1–Z7）**：`GroundZoneSpec.maxLive`（1 到 16（`ZONE_SOURCE_CAP`）的整數；schema 收它，資料驗證檢查範圍，`validate.ts` 的 `ZONE_LIVE_MAX` 和 `ZONE_SOURCE_CAP` 相同）讓一個 `groundZone` 效果用自己的上限代替來源的 16。計數依編譯後的效果（`CompiledBuild.effects` 的索引，就是 `addZone` 的 `effect`、佇列項目的 `entry.effect`）：`ZonePool.effectCap` 在建池時（`createZonePool`）從每個效果讀一次 `maxLive`（沒有是 0），`perEffect` 是每個效果活著的區域數；有 `maxLive` 的區域不算進 `perSource`。模組用 `addEffect` 編的效果不經資料驗證，`maxLive` 不在 [1, 16] 的整數時建池就丟錯。
  - `addZone` 的檢查順序：招牌區域照舊；效果區域有自己的上限時，用 `perEffect` 對 `maxLive` 代替 `perSource` 對 16，到上限就擠掉這個效果自己最舊的區域（ID 最小，`oldestOf`）；否則池裡滿 64 個時照舊擠掉全場最舊的效果區域，有 `maxLive` 的也算在 64 裡。擠掉都走 K5 的同一條路（記 `zonesEvicted`、發 `zoneEnd` 的 `evicted: true`、釋放記錄），一次生成最多擠掉一個。
  - 來源滿 16 時，來源最舊的只在來源計數裡找（`oldest` 跳過有自己上限的區域），所以有 `maxLive` 的區域不會被別的效果的來源上限擠掉，也只會經由 64 的全場上限擠掉別的效果的區域。
  - 每個區域的記錄多記它在哪個計數（`ZonePool.capEffect`：效果索引；−1 是來源的，招牌區域也是 −1），到期與被擠掉時（`release`）從那個計數扣掉。`perSource` 與 `liveSignature` 只在 `addZone` 加、只在 `release` 減，沒有別的地方動它們。
  - 招牌區域（熔岩彈的火地，`SIGNATURE_ZONE_CAP`）不變；`maxLive` 只在觸發的 `groundZone` 效果上。節點說明要引用的數字（`src/data/ruleNumbers.ts` 的 `effectNumbers`）與網頁的效果文字（`src/ui/web/text.ts` 的 `effectText`）不列 `maxLive`，所以 B3 的文字不必寫它。
  - 霜晶的 ◆凍土（gd:104）用它，所以凍結率再高也不會擠掉門檻暴風雪（gd:114）的區域；暴風雪不用設。之後的永凍（ice.aura）也一樣。
  - 成本：沒有 `maxLive` 的局（每個 M1 的局）每次生成效果區域多讀一次 `effectCap`、多做三次「是不是 0」的判斷（來源上限擠掉時再一次），寫一次記錄的標記（-1）；每次生成招牌區域多一次招牌判斷與一次標記寫入；每次結束在 `release` 多讀一次標記、判斷正負；`oldest` 每次掃描對經過的每一格先讀一次記錄編號（以前只在來源上限的掃描讀），來源上限的掃描對每個同來源的區域再多讀一次標記；建池時 `effectCaps` 對建置的效果 forEach 一次，配兩個效果數長的 Uint8Array 與一個 80 格的 Int32Array。每個 tick、每次脈衝、每次命中都不多做事。分支的順序與結果和之前一樣，所以指紋、24 個 golden 與既有的 GOLDEN-C4 雜湊都不變。
  - **GOLDEN-C4**：`zoneCap`（M1 的齊射，每秒 6 次、2 發、一跳連鎖、frostOnHit 0.5，加上中心的兩個觸發：每次凍結放一個半徑 60、2 秒、只有冰冷每秒 0.2 的區域，`maxLive` 4；每 0.25 秒在最密集處放一個半徑 200、5 秒、每秒 60% 傷害與冰冷 0.4 的區域，快到填滿中心的 16；fixture 的第 12 波起）。它的覆蓋（每個 seed 的凍結數、兩種區域的生成數、各自的擠掉都只擠掉自己那一種、峰值 4 與 16 與第一次到上限的 tick、全場 64 從沒到，以及每個 tick 中心的 `perSource` 只算大區域、`perEffect` 只算小區域）由同一檔的一個測試釘住。
- **記錄**：一個區域的參數從建立到結束都留在它的記錄（`ZonePool.record`、`free`），結束時只搬依 ID 排列的槽。沒有任何擊中會新增或結束區域（擊殺與凍結只排佇列），所以脈衝進行中槽不會移動。
- **畫面讀減速**（V1，給 B1 依資料畫霜火地，不必看角色有沒有冰核心）：`ZonePoolState` 多了兩個唯讀成員，就是池自己的陣列、不另外複製：`record`（依槽，槽 s 的區域的記錄）與 `slow`（依記錄，不是依槽；0 是沒有減速）。槽 s 的減速是 `slow[record[s]]`，`src/render/simViews.ts` 的 `zoneSlowAt(zones, s)` 讀它；較舊的區域結束或被擠掉、槽往前搬時，記錄跟著區域走，所以讀到的一直是那個區域自己的減速。一局每個 tick 不多做任何事。
- **畫面讀區域的外觀**（V2，給每個角色的局畫凍土、暴風雪、焦痕、毒雲、灼熱地帶）：`ZonePoolState` 再多五個唯讀成員，都是池自己的陣列、和 `slow` 一樣依記錄：`source`（記功的來源，`SimState.sources` 的索引）、`frost`（每次脈衝加的冰冷，0 是沒有）、`ailment`（施加的異常狀態，`APPLIED_AILMENTS` 的序號，−1 是沒有）、`scale`（擊中的倍率，0 是只有狀態、不擊中）與 `payload`（`PayloadView`）。`addZone` 每次拿到一筆記錄（包括剛被擠掉而空出來的）都整組重寫，所以活著的區域讀不到舊區域的值；`simViews.ts` 的 `zoneSourceAt`、`zoneFrostAt`、`zoneAilmentAt`、`zoneScaleAt`、`zoneTagsAt` 讀它們。只是型別，模擬產生的 JavaScript 一模一樣。
- **每次脈衝**：`grid.within` 寫進 `zones.targets`，每隻活著的敵人依 ID 先吃區域的擊中（每秒傷害比例 ÷ 4 不為 0 時），再套區域自己的狀態（異常狀態層數、冰冷、減速），最後是 `inZone` 標記（只有某個 `inZone` 條件指名的來源才寫）。減速與標記維持 16 tick，所以待在區域裡的敵人一直帶著；有區域減速時移動不走快速路徑（`sys.zones.slowApplied`）。只有狀態的區域（`damagePctPerSec` 0）沒有擊中，也不擲骰。
- **擊中**（`hitPulse`）照 `hitWithPayload` 的順序擲骰並施加異常狀態（Hoshi 的 Q4 (B)）：暴擊 → 點燃 → 中毒、流血、感電的擲骰 → 傷害 → 燃燒 → 其他異常狀態 → frostOnHit；效果區域在 `effects` stream，火地在 `combat`。和一般命中不同的三點：
  - 不發 `hit` 事件：擊中加進脈衝的統計（`ctx.sys.pulse`，`PulseAcc`），打到東西的脈衝發一個 `pulse` 事件（`kind: 'zone'`）。施加的異常狀態照樣發它們的事件與觸發。
  - 燃燒記錄滿了時，脈衝擊中的燃燒與區域自己燃燒的每一層，都只在比最弱那層強時才取代它（`applyPulseBurn`，Hoshi 的 Q4/F4）；被拒的燃燒什麼都不改、不發。其他燃燒（命中、`applyAilment`、擴散）照舊規則。
  - 火地的酬載帶 `ALWAYS_IGNITES`（`Payload.flags` 的位元 20，`1 << 20`，不在 `HIT_BITS`）：點燃的骰照擲，結果一律點燃（Hoshi 的 Q4/F1）。
- **安靜的派發**：有東西聽擊中，但每個 hit／crit 觸發都只吃招牌攻擊的擊中、而這個酬載不是，又沒有 `onHit` hook 時（`hoistPulseRows` 設 `quiet`），脈衝的擊中只留下派發的計數（`quietDispatch`），不逐一跑觸發。

#### 4.7.7 線段

`src/sim/systems/segments.ts`。線段授予（雷網、雷射柵欄、雷網蜂）的發射器在 segments 階段跑（`ctx.sys.segments.emitters`），在無人機階段（6b）與投射物之後：每 `em.interval` tick（`periodSec`，0.25 秒是 15）判定一次，相位 `(3 + 4 × index) % 15`（`em.timer` 從負值起算），所以各發射器在不同 tick 判定。端點有三種（`SegmentGrant.endpoints`，C5.8 起；同一個來源每種端點一個發射器，`grantKey` 仍是 `endpoints`）：

- `'shocked'`：帶感電的活敵人（依 ID）。每個端點用端點自己的空間格（`segments.grid`、`nearestTwo`）連到 `range` 內最近的 1 或 2 個端點，兩邊互連的只算一條。每條線用主空間格的框查詢（加 `ctx.shotPad`）與大型敵人的補查，標記半徑內的敵人（`Enemy.segMark`）；然後依 ID 掃一次，被標記的各吃一下，沒被全部擋下也沒死的加 `shockStacks` 層感電（不擲骰；§4.3 的 R1）。端點在自己的線上，所以也會被打。
- `'drones'` 與 `'summons'`（C5.8，`judgePool`）：`'drones'` 是無人機池裡活著的無人機（`DRONE_KIND_DRONE`：每個 drone 發射器的，蜂巢招牌攻擊的也算，停靠或飛行中都算；不含砲台與靈體），`'summons'` 是池裡的每一列（無人機、砲台與 spawnDrone 生出的靈體，和召喚上限算的一樣）。兩種都依 slot（＝ID）順序，位置是無人機階段留下的 `x`／`y`；這個 tick 在 6b 離開的列不是端點，效果階段才加的列要等下一個 tick。連線規則和 `'shocked'` 一樣：每個端點連 `range` 內（含 `range`）歐氏距離最近的 `links` 個，同距離取較低的 slot，距離 0 也算；q < i 而且 q 也選了 i 的那條只算一次。選法是直接掃過 k 個端點（不建空間格），結果和 `SpatialGrid.nearestTwo` 相同（有測試在亂數位置上對照，含同距離）。端點少於 2 個：沒有線、沒有擊中、沒有事件。擊中照 `'shocked'` 的做法：主空間格的框查詢與補查、依 ID 掃一次、深度 0、origin −1、命中而沒死的加感電、端點有 2 個以上發一個 `pulse` 事件。
- **配對週期**（`pairPeriodSec`，選填、有限、≥ 0，預設 0＝每次判定都重新配對；大於 0 只能用在 `'drones'`／`'summons'`，`'shocked'` 的端點隨感電來去，驗證會擋）：`SegmentSpec.pairTicks` 是 `periodTicks(1 / pairPeriodSec)`（雷網蜂的 0.5 秒是 30 tick），0 就是 0。`pairTicks` 大於 0 時，每次判定先把 `EmitterRuntime.pairTimer`（C5.8 唯一新增的成員，每種發射器的字面值都是 0）加上 `em.interval`；還沒配過對、或 `pairTimer ≥ pairTicks` 時重新配對並把 `pairTimer` 歸 0，否則沿用上次配對的線。配對以兩端列的 ID 存在 `SegmentState.held`（`HeldPairs`，在 `lines` 旁邊，大小是池的 2 × `rows`；`RunContext` 沒有新屬性）。沿用時，一端已離開的線丟掉，配對之後才來的列要等下一次配對才有線，`range` 只在配對時檢查，線段的座標取兩端現在的位置。端點少於 2 個的判定照樣走時鐘（到期就做一次空的配對並歸 0），保留的線全部丟掉。`pairTicks` 是 0 的發射器從不碰 `pairTimer`。
- 擊中標籤 `hit|lightning|area`，無人機或召喚物之間的線再加 `minion`（D14：minion 涵蓋無人機、砲台與靈體，所以吃 minion 範圍的加成；`'shocked'` 的線沒有）。沒有 `chain`（不吃過載、不算預算、不發 chainJump），會暴擊、**不擲異常狀態**（Q4 (B) 只指名區域與光環，線段維持 (A)，Q4/F7），在 `combat` stream；加進脈衝統計，端點有 2 個以上的判定發一個 `pulse` 事件（`kind: 'segment'`），線的端點寫進 `SimState.segments`，畫面的線段圖層讀它（V1，§10.1）。
- **端點 ID**（V1，lead 對 C5.8 驗證的裁定 (b)）：`SegmentLinesState` 在 `x1`／`y1`／`x2`／`y2` 旁邊多了 `id1`、`id2`（`Int32Array`，第 i 條線兩端的 ID，(x1, y1) 那端在 `id1`）與每個發射器一個的 `pool`（`SegmentEndPool`：`'shocked'` 的發射器是 `'enemies'`，ID 是 `EnemyState.id`；`'drones'` 與 `'summons'` 是 `'drones'`，ID 是無人機池的 `DroneViewState.id`），成員從 5 個變成 8 個。ID 和座標在同一個地方寫：`judge` 在擊中之後寫線時寫兩端敵人的 ID（判定自己的擊中殺死的端點照樣留 ID 與它站的座標）；`judgePool` 配對時寫兩列的 ID，沿用時寫保留的配對的 ID（和 `HeldPairs` 一樣）；`growLines` 連 ID 陣列一起放大。座標照舊是判定時兩端的位置。`pool` 在 `createSegmentLines` 依發射器的端點定好，一局不變。模擬不讀 ID，每條線多兩個 store，每個 tick 不多做任何事。

#### 4.7.8 授予：荊棘、落雷、光環、環繞

`src/data/emitters.ts`（授予的型別與預設值）、`src/sim/emitters/types.ts`（`grantEmitter`、`emitterPayload`）。天賦節點的 `emitters` 授予發射器：thorns、segment、strike、aura、orbit，C5 加了 drone；E10a 的 barrage 不是發射器，是跟著招牌攻擊的副彈，E17 的 goldRing 也不是發射器，是整個 build 一個的光圈（兩個都見本節最後）。

- `compileBuild` 把授予接在招牌攻擊（第 0 個）之後，依資料順序，同一個（種類、來源、key）只留第一個（`grantKey`：segment 的 `endpoints`、strike 的 `name`、drone 的 `name`（沒寫是空字串）、orbit 的 `ring`（沒寫是 `'0'`），thorns 與 aura 是空字串）。
  - **光環例外**（E15，lead 的 W1）：同一個來源的 aura 授予合成一個發射器，放在第一個 aura 授予的位置；`damagePct`、`everyNth`、`corona` 各取依授予順序第一個有寫的值（`combineAuras`、`AURA_FIELDS`，`src/data/emitters.ts`），都沒寫的欄位用預設（`AURA_DEFAULTS.damagePct`；沒有 `everyNth`、沒有 `corona`）。所以微光的 `{kind: 'aura'}`、聚能脈衝的 `everyNth` 與日冕的 `corona` 可以寫在三個節點上。模組的 `addEmitter` 也算（接在節點的授予之後）；模組不經過驗證，兩個授予寫同一個欄位時第一個贏。不同來源的光環各自一個。其他種類照舊只留第一個。每個來源最多一個 aura 授予的 build 編出來的發射器和以前完全一樣（`aura.test.ts` 對 b60fc31 記下的發射器釘住）。
  - `grantConflicts`（M1 的天賦與 v3 網的每塊盤都用）對 aura：同一個來源的授予寫不同欄位、或同一個欄位寫同一個值都接受；同一個欄位寫了兩個不同的值才拒絕，每個欄位報一次：`<subject>: emitter aura '' of source 'outer.aura' sets everyNth twice with different values; keep it on one node`。其他種類照舊要每個欄位都一樣。
  - 合成只在編譯時做一次：沒有第二個 aura 授予的 build 每個 tick、每次脈衝、每次擊中都不多做事。看得到合成後發射器的是一局（`ctx.emitters` 與 `pulse` 事件；畫面目前不畫光環的脈衝）；節點的說明（`src/ui/web/text.ts` 的 `grantText`）只寫自己那個節點的授予，沒寫的 `damagePct` 照預設寫，不知道合成；`describeBuild`、`signatureRows` 與估算只讀招牌攻擊（第 0 個發射器），不讀授予。
- 授予的 zod schema 在 `src/data/schema.ts`（每種一個，`GRANT_SCHEMAS`，合成 `EmitterGrantSchema`），不在模擬會 import 的 `src/data/emitters.ts`，所以模擬的模組不會載入 zod。
- **Stream（C27）**：授予的發射器（荊棘、光環、環繞、落雷、線段）都在 `combat` 擲，光環與日冕擊中的異常狀態也是；不另開 `grants` stream，`RNG_STREAMS` 與它的測試都不用動。
- **荊棘**（`systems/contact.ts`）：每隻碰到角色的敵人先吃每個荊棘發射器的一擊（`hit|thorns`，預設 `damagePct` 3，會暴擊、擲異常狀態，深度 0，不是攻擊）；被殺死的不扣生命、不漏怪、不發 heroHit，只派發 contact。
- **生命比例的快照**（C4 設計 D20、N10）：`ctx.evalInput.playerLifeFrac` 每 tick 只在 contact 階段最後寫一次，所以荊棘擊中讀到的 `lifeLostPct` 縮放是上一 tick 的值，效果階段的治療也要到下一次快照才看得到。刻意保留：這是最便宜的正確讀法。
- **落雷**（`emitters/strike.ts`）：固定週期（不看攻速），計時從 0 起。每次落雷是一次攻擊：選擇器從角色選目標（`'player'` 是驗證錯誤；選不到這次就沒了），目標吃一下（算預算 1），沒被全部擋下而且還活著就加 `shockStacks` 層感電（§4.3 的 R1）；然後 `radius` 內其他活敵人依 ID 各吃一下（不算預算）；最後在一般路徑跑固定的 `chainJumps` 跳（`em.chainPayload`，每跳感電，沒有連鎖策略）。選擇器由 `createRunContext` 編（`emitters/types.ts` 不能 import `select.ts`，§4.7.15）。E16 加兩個欄位：`tags`（選用，和效果的 `tags` 一樣是傳遞標籤：擁有者或幾何標籤，不重複、不空，驗證規則同一個 `deliveryIssues`；擊中帶 `hit|strike|area|元素|tags`，連鎖的跳照 `jumpMask` 保留擁有者標籤，所以刺蝟的 `['thorns']` 吃每個 `thorns` 標籤的修正；`grantConflicts` 把它當授予的一個欄位）與 `targets`（選用，[1, `STRIKE_TARGETS_MAX`] 的整數，`STRIKE_TARGETS_MAX` = 8，和其他落雷上限一起在 `validate.ts`；預設 1，在 `STRIKE_DEFAULTS` 與 `StrikeSpec`）。`targets` n 大於 1 時，`selectMany`（`effects/select.ts`，和 `select()` 共用 `ctx.selection`、`selectable()` 與格子的距離算法）在任何一下之前選好最多 n 隻不同的敵人，依選法的順序、同分給 ID 小的：nearest 依距離平方由小到大、farthest 由大到小、outermost 依 `dist` 由大到小、highestHp 依生命由高到低、mostStacks 依該狀態的層數由多到少（至少 1 層）、densest 依到 `SpatialGrid.densest` 那一點的距離由近到遠（在不在 `range` 內仍從角色量，和 `select()` 的 densest 一樣；找不到就沒有）；第一隻永遠是 `select()` 選的那隻。然後依選的順序，每隻輪到時還活著的照一個目標的方式吃：自己的一下（算預算 1）、感電、自己周圍的範圍（其他選中的也算在內）；輪到時已經死了的跳過（沒有擊中、感電、範圍，也不是連鎖的根）。最後從打到的根（依選的順序，被自己那一下打死的也算）跑一次連鎖，和六線圈的兩根一樣。整次是一次攻擊，不多擲骰、不多事件；選的結果在 `ctx.selection.picks` 與 `keys`，這兩個陣列在一局的前幾次落雷長到最大的 n，之後每次落雷都不配置記憶體；n 是 1 時跑原本的路徑，逐位元相同。少於 n 隻可選時打得到幾隻就幾隻，一隻都沒有時這次就沒了。
- **光環**（`emitters/aura.ts`）：每 15 tick 在相位 `(3 + 4 × index) % 15` 脈衝，`auraRadius`（160）內的活敵人依 ID 各吃一下，照區域脈衝的規則擲骰並施加異常狀態（`hitPulse`，Q4 (B)），深度 0、沒有 origin；`em.attacks` 數脈衝。`em.interval` 是 `PHASE_TICKS`，執行時不讀。
  - 聚能脈衝（`everyNth`）：只有第 n 次脈衝作用、× `mult`；其他次只計數，不查詢、不擊中、不擲骰、不發事件。
  - 日冕（`corona`）：`em.timer` 數到它的週期，全場每隻活著的敵人吃一下日冕酬載（`em.alt`）；日冕不算脈衝。同一個 tick 先脈衝、再日冕。
  - **脈衝與日冕都只在打到至少一隻敵人時才發 `pulse` 事件**：`kind: 'aura'`、`id` 是發射器編號，日冕的也是 `'aura'`。
- **環繞**（`emitters/orbit.ts`）：`count + floor(orbitCount)` 顆球（開局固定；不是巨大化的四種數量，不經過 `countOf`，巨大化之下也不減半）平均排在環上（ring 0 半徑 110、ring 1 半徑 180），每秒 `revPerSec` 圈（E15：`ORBIT_DEFAULTS.revPerSec` × `orbitSpeed` 屬性，編譯時讀一次，夾在 [0, `ORBIT_MAX_REV_PER_SEC`]；`bullets.ts` 的攔截軌道讀同一個值），位置每 tick 由公式算、不擲骰。每 tick 每顆球依 ID 打它碰到的活敵人，除非這顆球在 `em.interval` tick（`round(cooldownSec × 60)`，預設 30）內打過牠：**每顆球有自己的冷卻**（Hoshi 的 Q13 (B)），其他球照樣可以打。
  - 記憶是 `em.orbs`（`OrbMemory`，`createRunContext` 用 `createOrbMemory` 建）：每顆球 `ORB_MEMORY` 格的環形緩衝，依擊中順序排，也就是冷卻結束的順序；到期的從頭離開，滿了還要記一隻時丟掉最舊的並記 `orbMemoryFull`（那隻可能在冷卻結束前再被同一顆球打）。擊殺不清記憶：敵人 ID 不會重用。
  - 球數沒有上限常數，也沒有夾住：每圈 8 顆是內容要守的界線（B4 讓內容留在界內，或加上限）。環繞的擊中照一般命中發 `hit` 事件，不是攻擊。

- **副彈**（E10a，gd:486–488、492，lead 的 W1–W12、W15、W16；`src/sim/systems/barrage.ts`）：授予 `{kind: 'barrage', damagePct?}`（`BarrageGrant`，`damagePct` 有限且 > 0，預設 `BARRAGE_DAMAGE_PCT` 0.25；沒有 `name`，`grantKey` 是空字串）不產生發射器：`compileBuild` 依授予順序取第一個，記在 `CompiledBuild.barrage`（`CompiledBarrage`：來源、比例、發數、每發打幾隻、反彈），其餘的不用。
  - **發數**：N = `countOf(build, floor(barrageCount)) × BuildFlags.barrage.countMult`（巨大化下先減半再乘；`barrageCount` 的 2.9 是 2），N = 0 時沒有副彈。C6b.1 的連結數量（§4.7.13 的 `projectiles` 帶 `countStat`）不變，不乘 `countMult`。`BuildFlags.barrage` 的 `{countMult, bounce}` 預設 `{1, 0}`（E10b 再加 ◆ 參數，見下），每次編譯一個新物件，給★子彈地獄的模組寫（B3）；模組跑完後 `countMult` 不是 [1, 4] 的整數、`bounce` 不是 [0, 4] 的整數，`compileBuild` 丟錯並寫出欄位與值（沒有授予也檢查）。★的 −40% 是 scoped 在 `outer.barrage` 的 more −0.4，不是旗標。
  - **時機與起點**：只有第 0 個發射器（招牌攻擊）的 `EmitterRuntime.barrage`（`BarrageRider`：發數、每發打幾隻、反彈、酬載）不是 `null`。每次計數的攻擊，在同一個呼叫裡、這次攻擊自己的子彈（投射物、冰錐、熔岩彈、放電、撞擊、砲台子彈）都出去之後、等它的重複攻擊之前，射出 N 發：齊射、冰錐扇、熔岩彈（丟出的時候）與三相雷從角色；蜂巢每次撞擊從無人機的位置（衝刺時就是目標的位置）、每次招牌砲台的發射從砲座。重複攻擊、授予的發射器、火靈那樣的列、守衛與觸發的效果都沒有副彈。
  - **目標與飛行**：從起點選最近的 N 隻不同的活敵人（`nearestAlive`，和 projectiles 效果的 `distinct` 瞄準一樣從活敵人清單選：同距離取 ID 小的，不限距離，場外的也算；lead 裁定 W16），敵人不夠時多的發數就沒了；選到的就在起點上時往離開角色的方向射（起點就是角色時往 +x）。每發從起點直線飛向那隻敵人發射當下的位置，速度 `ctx.projectileStep`，活 `SMALL_PROJECTILE_TICKS`，不追蹤；照池的直線子彈打它路上碰到的敵人，最多 `max(0, floor(barragePierce)) + 1` 隻，在場地邊緣反彈 `bounce` 次（§4.7.3）。撞擊點就在目標身上，所以撞擊的副彈選目標時跳過這次撞擊的目標（`orderNearest` 的 `skip`），選的是最近的 N 隻其他活敵人（「射向不同的敵人」，gd:488），每一發的 `SHOT_MEMORY` 一開始就記著它，穿過它、永遠不會打到它（lead 裁定 W15；目標在副彈射出前已經死了也一樣記著，死的本來就不會被選、也不會被打到）。齊射、扇形、拋射、電弧與砲台的起點不在敵人身上，不跳過。
  - **擊中**：一般擊中（`hit|projectile`，沒有元素、沒有 `PRIMARY`、不連鎖），基礎傷害是 `damage × damagePct`，深度 0、origin −1，算在授予的來源（scoped 的修正照來源算）；會暴擊、擲異常狀態，在新的 `barrage` stream 擲（接在 `RNG_STREAMS` 最後，`deriveSeed` 依名字，所以其他 stream 都不動；只有帶授予的 build 會從它擲）。
  - **成本**：沒有授予的 build 每次招牌攻擊多一次 `null` 比較；授予的 build 每次攻擊多一次 `nearestAlive`（O(活敵人 × N)）與 N 次 `spawnShot`，撞擊的再多 N 次 `remember`。
  - **形狀**：`CompiledBuild` 多 1 個（`barrage`，16），`EmitterRuntime` 多 1 個（`barrage`，19，`createEmitterRuntime` 多一個參數），`BuildFlags` 多 1 個（`barrage`，43），`STAT_IDS` 多 1 個（`barragePierce`，63），`COUNTER_IDS` 多 1 個（`barrageCapped`，20），`RNG_STREAMS` 多 1 個（`barrage`），`caps.ts` 多 `SMALL_SHOT_CAP`；`RunContext` 的自有屬性、`Payload`、`ShotPool`、`Enemy` 的鍵與 `SimEvent` 的聯集都不變。i18n 多 `stat.barragePierce`（en、zh-TW）與 `web.grant.barrage`（web.en、web.zh-TW）。
  - **bench 的 `barrage` 場景**（W12）：`hive`（§4.6.7）加上授予、`barrageCount` 6、`barragePierce` 1 與 `{countMult 2, bounce 2}`，所以每次撞擊與每次砲台發射 12 發、每發打 2 隻、反彈 2 次；和 `hive` 一樣不是壓力家族，`--check` 比它對 `normal` 的比值。`shots` 與 `hive` 不帶授予，不受影響。
  - **GOLDEN-C4**：`barrage`（M1 的齊射，攻速 6、投射物 2、連鎖 1，暴擊與點燃，授予加 `barrageCount` 3、`barragePierce` 1，fixture 的第 3 波起，敵人一隻一隻進來、有時不到 3 隻）與 `barrageHive`（swarm 的 3 架無人機＋1 座砲台與 swarm 的毒，授予加 `barrageCount` 2，TestModule 寫 `{countMult 2, bounce 2}`，scoped 的 −40%，第 12 波起）。兩個案例的覆蓋（每個 seed 的攻擊數、發數與沒了的發數、每發的起點與方向、每發最多打 2 隻、標籤與暴擊；撞擊與砲台的發射數、從撞擊點與砲座出去的發數、第一步就結束的發數與打到撞擊目標的次數、每發反彈 0、1、2 次的數量、`barrageCapped`）由同一檔的兩個測試釘住。
- **副彈的 ◆ 參數**（E10b，gd:489、490、493，lead 的 X1–X12；`src/sim/systems/barrage.ts`）：`BuildFlags.barrage` 是 `BarrageParams`（`{countMult, bounce, aim, spreadDeg, ring, split, focus, rain}`），預設 `DEFAULT_BARRAGE_PARAMS` 的 `{1, 0, 'distinct', 30, null, null, null, null}`，每次編譯一個新物件，給彈幕外盤的 ◆ 模組寫（B3：`b.flags.barrage.aim = 'fan'`、`b.flags.barrage.ring = {every: 6, directions: 12}`）。模組跑完後 `compileBuild` 在 E10a 的兩個檢查之後檢查它們（沒有授予也檢查，沒有授予時都不起作用），寫出欄位與值：`spreadDeg` 有限且在 (0, 360)；`ring.every` 是 [1, 60]、`ring.directions` 是 [1, 64] 的整數；`split.count` 是 [1, 8] 的整數、`split.chance` 有限且在 [0, 1]；`focus.bonus` 有限且在 [0, 4]；`rain.countMult` 是 [2, 4] 的整數、兩個秒數有限、`round(activeSec × 60)` 至少 1 且小於 `round(periodSec × 60)`。`aim` 與 `focus.when` 只靠型別。`compileBarrage` 把它們編一次進 `CompiledBarrage`（`aim`、`spread` 弧度、`ring {every, count}`、`split {count, chance}`、`focus`、`rain {period, active, mult}`），`barrageRider` 再放進 `BarrageRider`。
  - **扇形**（`aim: 'fan'`）：只選第一個目標（最近的活敵人，同距離取 ID 小的；撞擊照 W15 跳過它的目標），N 發都射向它發射當下的位置，第 i 發轉 `spreadDeg × (i / (N − 1) − 0.5)` 度，1 發就直直射向它；沒有敵人就不射。
  - **環射**（`ring`）：副彈自己數它跟著的計數攻擊（`BarrageRider.attacks`，每局從 0 起，和 nthAttack 的計數一樣是一局的；波次與復活都不重設；蜂巢的每次撞擊與每次招牌砲台發射都算，A18），每第 `every` 次在這次的小彈之後，從同一個起點再射 `countOf(directions) × countMult × 彈雨倍率` 發，平均分 360°，第一發是 `radial` 的 projectiles 效果從那裡射的第一發方向（離開角色，起點是角色時 +x）。其他都和副彈的小彈一樣（酬載、穿透、反彈、壽命、保留量、`barrageCapped`、撞擊的 `SHOT_MEMORY`、分裂）。N = 0 時沒有副彈，也就沒有環。
  - **子母彈與分裂**（`split` 與 `barrageSplit`）：機率 p 編一次（見 §4.4.5），p = 0 時 `CompiledBarrage.split` 是 `null`；沒有 `split` 參數時 p 是 `min(1, max(0, barrageSplit))`、發數是 `DEFAULT_SPLIT_COUNT`（3）× countMult，所以分裂的階不必有子母彈也會分裂。副彈的小彈（扇形與環的在內）是第 0 代，`ShotPool.round` 寫 `SPLIT_ROUND`（−2）；`stepStraight` 原本給冰錐的 round 測試分出它們，交給 `splitterHits`：打之前活著、`hitWithPayload` 回來之後死了（`applyHitDamage` 的致命測試呼叫 `killEnemy`，它的 `removeEnemy` 清掉 `alive`），就在 barrage stream 擲 p（`Rng.chance` 在 0 與 1 不擲），成功就記下死者當時的位置與這發的速度（`splitOnKill`）。記錄最多 `SMALL_SHOT_CAP` 筆：每筆至少一發，前 384 筆就填滿保留量，所以多的那筆一定生不出來，直接把它的發數記進 `barrageCapped`。投射物階段壓實之後（tick 順序的第 7 步，`spawnSplits`），依擊中順序每筆從死者位置射 `CompiledBarrage.split.count`（`split.count` 或 `DEFAULT_SPLIT_COUNT`，× countMult）× 當下的彈雨倍率發第 1 代（round −1，不再分裂），平均分 360°、第一發沿著擊殺那發的方向，副彈的酬載、全額傷害（A19）、穿透與反彈，活 `SMALL_PROJECTILE_TICKS`，`SHOT_MEMORY` 一開始記著死者；保留量拒絕的每發記一次 `barrageCapped`。其他的子彈（模板酬載的、projectiles 效果的、冰錐）都不分裂。
  - **聚焦**（`focus`）：發射時條件成立——`lastAlive` 是活敵人剛好 1 隻（A20 (a)），`boss` 是有活的 Boss（A20 (b)，目標是離起點最近的 Boss，同距離取 ID 小的）——這次的小彈與環都射向那個目標（照 `aim`），scale 是 `1 + bonus`（暴擊、異常狀態與算給誰都不變；燃燒、毒與流血的基礎跟著 scale，和稜鏡一樣），也不跳過、不記住撞擊的目標（「所有小彈都打它」：從目標裡面射出的會打到它）。不成立時和沒有聚焦一樣。條件在發射時掃活敵人清單：`lastAlive` 掃到第 2 隻活的就停，`boss` 掃完整個清單；沒有聚焦的 build 不掃。
  - **彈雨**（`rain`）：`ctx.now % period < active` 時倍率是 `rain.countMult`，否則 1，沒有狀態；`ctx.now` 是這局的 tick（第一步是 1，波次與復活都不重設）。乘副彈的 N（扇形也是）、環與子彈，不乘模板酬載（A25：帶 `countStat` 的 projectiles 效果）或副彈以外的任何東西。
  - **成本**：沒有授予的 build 每 tick 多一次閉包布林測試（`step` 裡 `moveProjectiles` 之後的 `splits`），其他都沒有；有授予、沒有 ◆ 參數、`barrageSplit` 也不大於 0 的 build 每次發射多 `rain`、`split`、`focus`、`ring` 的 `null` 測試與 `fan` 的布林測試，每發、每次擊中與每 tick 都沒有多的（`stepStraight` 的第二個 round 測試取代冰錐的 `fan` null 測試，所以不是第 0 代的子彈每步仍是兩次測試）。有聚焦的每次發射多一次掃描，有分裂的第 0 代每次擊中多一次 `alive` 讀取。
  - **形狀**：`BuildFlags.barrage` 是 `BarrageParams`（8 個成員），`CompiledBarrage` 多 6 個（11），`BarrageRider` 多 7 個（11：`fan`、`spread`、`ring`、`attacks`、`split`（`BarrageSplits`）、`focus`、`rain`），`STAT_IDS` 多 1 個（`barrageSplit`，64），`ShotPool.round` 多一個值（`SPLIT_ROUND`）；`RunContext` 的自有屬性、`EmitterRuntime`、`ShotPool` 的成員、`COUNTER_IDS`、`RNG_STREAMS`、`Enemy` 的鍵與 `SimEvent` 的聯集都不變。i18n 多 `stat.barrageSplit`（en、zh-TW）。
  - **GOLDEN-C4**：`barrageFan`（`barrage` 的 build 加扇形）、`barrageRing`（`barrageHive` 的蜂巢不帶★，加 6/12 的環）、`barrageSplit`（`barrage` 的 build 加 3 發、機率 1 的分裂；`also` 是只靠 `barrageSplit` 0.5 的那局）、`barrageFocus`（`barrage` 的 build 加 `boss` 的聚焦，第 10 波起的 Boss 波）與 `barrageRain`（`barrage` 的 build 加 10/2/3 的彈雨與★的 `{2, 2}`）。五個案例的覆蓋（扇形的角度與一個目標；環在每種攻擊後的數量與起點；分裂數、子彈數、子彈都在擊殺點、都沿著第 0 代；聚焦的發射數、目標與 scale；窗內外的攻擊與發數、反彈）由同一檔的五個測試釘住。
- **金山的光圈**（E17，gd:504，lead 的 G1–G4；掉落見 §4.4.8 的金山的光圈）：授予 `{kind: 'goldRing', radius, dropPct}`（`GoldRingGrant`，`src/data/emitters.ts`）不產生發射器、不擊中、不造成傷害。schema 是 `GRANT_SCHEMAS.goldRing`（strict，兩個欄位都是有限的數字）；`grantIssues` 用 `goldRingIssues`（同一檔）擋掉 `radius` 或 `dropPct` 不是有限且 > 0 的值（`emitters[i] radius must be finite and > 0 (got 0)`）。沒有 `name`，`grantKey` 是空字串，所以 `grantConflicts` 照其他種類的規則擋掉同一個來源兩個欄位不同的光圈。
  - **編譯**：`compileBuild` 在規則模組之後（像 `hasAura`，蓋過模組直接寫的值）從所有授予（模組 `addEmitter` 加的也算）讀一次，`compileGoldRing`：每個光圈授予先用 `goldRingIssues` 再檢查一次（模組加的不經過資料驗證；錯誤是 `goldRing of source '<source>': radius must be finite and > 0 (got 0)`），一模一樣的（`radius` 與 `dropPct` 都相同）不管哪個來源都算同一個，不同的丟錯並寫出兩個來源：`goldRing: source 'outer.greed' grants radius 200, dropPct 0.5 and source 'fusion.fire.greed' radius 200, dropPct 0.25; a build has one gold ring`（依授予順序，第一個和第一個不同的那個）。前例是副彈（`compileBarrage`，整個 build 一個值）與模組寫的值在編譯時的檢查；不像光環那樣合成。`BuildFlags.goldRing` = `{radiusSq: radius², mult: 1 + dropPct}`，沒有授予是 `null`。`grantEmitters` 跳過它（和 barrage 一樣），`grantEmitter` 的參數型別不含它。
  - **畫面**：`goldRingRadius(build)`（`src/sim/build/size.ts`，在 `auraReach` 旁邊）是光圈的半徑（`√radiusSq`，r² 不溢位也不下溢時就是照寫的半徑），沒有授予是 0，不乘範圍倍率。畫面目前不知道光環的範圍（沒有快照欄位），光圈照同一條路：這次只有這個函式，不畫；E19（畫面的 view）要把它和 `auraReach` 一起放進快照。
  - **文字**：`GRANT_TEXT.goldRing` = `web.grant.goldRing`：en「Gold ring: enemies killed within 200 of you drop 50% more shards」、zh-TW「金色光圈：你周圍半徑 200 內擊殺的敵人多掉 50% 碎片」（半徑照寫、`dropPct` 用百分比）。
  - **形狀**：`EmitterGrant` 的聯集多 1 種（`GoldRingGrant`，8 種），`GRANT_SCHEMAS`、`EmitterGrantSchema` 與 `GRANT_TEXT` 各多 1 項，`BuildFlags` 多 1 個（`goldRing`，47），`web.en.json` 與 `web.zh-TW.json` 各多 1 個 key（538 → 539）。
  - **GOLDEN-C4**：`goldRing`（見 §12 的 GOLDEN-C4）。

#### 4.7.9 觸發的目標選擇器

`src/sim/effects/select.ts`。`TriggerSpec.target`（`{pick, ailment?, from?, range?, excludeEventTarget?, excludeBoss?}`）讓觸發的效果作用在另選的敵人，而不是事件的敵人。

- 每次觸發選一次，在條件之後（條件照樣讀事件的敵人）、機率之前；選不到就不觸發。選到的放進佇列項目的目標：範圍與狀態效果以它為中心（`CompiledEffect.atTarget`；它在效果執行前死了，就以死亡的位置為中心），`'player'` 以角色為中心、沒有目標；有方向的效果（`projectiles`、`slashLine`、`chainBolt`）從自己的起點朝它。
- 選法，同值都取 ID 小的：`nearest`（`grid.nearest`）；`farthest`、`outermost`、`highestHp`、`mostStacks`（依 ID 掃一次 `ctx.enemies`，嚴格的 `>`）；`densest`（`grid.densest`，再取最靠近格子中心的）；`player`。`from` 預設是事件的位置，沒有位置的事件從角色量。
- 選擇不配置記憶體：格子查詢都用 `createRunContext` 綁好的 `ctx.selAccept`，它讀 `select()` 寫在 `ctx.selection` 的條件。
- explode／freeze 上有選擇器的觸發不分送；當場執行的擊殺觸發不能有選擇器（轉移一律作用在死者，驗證擋掉）。
- 有 `maxTargets` 的範圍效果可以加 `order: 'nearest'`（`orderNearest`）：取最近的幾隻，否則是 ID 順序的前幾隻。

#### 4.7.10 重複攻擊與第 7 條

`src/sim/effects/execute.ts`。`repeatAttack {count, damagePct, timing?}` 把招牌攻擊再做一次，不算一次攻擊。

- 每個 `repeatAttack` 效果在開局有自己的酬載（`ctx.sys.repeat.payloads`，由 `context.ts` 的 `repeatPayload` 建）：招牌攻擊的標籤、來源、連鎖策略與列的快取，`baseDamage × damagePct`，`effects` stream，旗標 `SIGNATURE | REPEAT`。
- `'now'`（回聲）在效果階段當場跑 `count` 次；`'nextAttack'`（多重施法）把 `count` 筆放進先進先出的 `ctx.sys.repeat.charges`（最多 `REPEAT_CHARGE_CAP`，多的記 `repeatChargesDropped`），招牌攻擊下一次自己計數的攻擊之後全部跑完（`drainRepeatCharges`）。
- 每種招牌攻擊的重複攻擊在 `REPEAT_STEPS`：`fireVolleyRepeat`、`fireLobRepeat`、`fireFanRepeat`、`fireArcRepeat`，與 C5 的 `swarmRepeat`（§4.6.4）。一次重複攻擊重新選目標、有自己的攻擊與預算，但不 `countAttack`、不算一發、不是 steady、不推進形態的計數、不發中心事件；數量在重複攻擊酬載的 stream 擲。永久的形態照套（火山、稜鏡、六線圈），跟著計數攻擊的形態不套（冰柱、遠投：重複攻擊不推進它們的計數；連環爆：重複攻擊的彈不排爆炸）。
- **延遲的重複攻擊**（C6b.4，lead 的 E1）：等一個 tick、不等攻擊的重複攻擊（目前只有殘影）放在 `ctx.sys.repeat.delayed`（`DelayedRepeats`，`systemState.ts`），依（到期 tick, seq）排序，seq 是這一局累計的排程次數；每筆帶酬載、深度、origin 與到期 tick。它是 typed array 的環，開局 0 格，第一次排程給 16 格、滿了加倍，之後不再配置；沒有上限也沒有計數器，長度受一個延遲窗裡招牌攻擊計數的攻擊數限制（★無盡連擊下沒有上限的攻速留給 B4）。只有一個排程函式 `scheduleRepeat`（`queue.ts`）：從尾端往前找位置插入，所以到期 tick 相同的照排程順序、較晚排但較早到期的排在前面。只有一個 drain `drainDelayedRepeats`（`execute.ts`），在 emitters 階段的連擊步驟之後、發射器之前（`step()` 的 6）：依序把到期的全部用發射器 0 的 `REPEAT_STEPS` 跑完。放在這裡，殘影和它重複的那次攻擊在同一個階段發射，射出的東西同樣在步驟 7 起移動，所以剛好晚 `delay` 個 tick；同一個 tick 到期的殘影比這個 tick 的攻擊先發，照時間先後。和 `drainRepeatCharges` 不同，它每 tick 跑一次，不跟著攻擊，也不看層數；連擊步驟照舊是 emitters 階段的第一步。清單空的時候每 tick 只多一次 `count` 判斷。局結束時還沒到期的直接丟掉、不發。
- **第 7 條**：佇列項目的旗標帶 `REPEAT`（事件來自重複攻擊的擊中）時，`repeatAttack` 什麼都不做。`REPEAT` 在 `HIT_BITS` 裡，所以重複攻擊的擊殺也帶它；重複攻擊的熔岩彈留下的火地帶 `ALWAYS_IGNITES | REPEAT`，它的脈衝擊中也不會再觸發重複攻擊（Hoshi 的 Q5/F1）。

#### 4.7.11 引爆與剩餘值

`src/sim/ailments/remaining.ts`、`execute.ts` 的 `detonate`。

- **剩餘值**（`remainingOf`）是異常狀態在敵人身上還沒造成的傷害：燃燒記錄從上一步起算（`burnLeft`），分桶環讀環的剩餘，流血是已累積的、再加上依敵人現在的速率（移動中或靜止）還會造成的（`bleedRemaining`，Hoshi 的 Q7 (A)）。被燃燒或毒的那一步殺死的敵人沒吃到那一步的流血，所以牠的流血從上一步起算（Q7/F1）。
- **取走**（`consumeAilment`）比例 f：每層照樣繼續、傷害 × (1 − f)，層數不變（分桶環每一桶一起縮放，`RingPool.consume`）；f = 1 整個移除。
- **detonate**：活的目標取 `fraction × 剩餘值`（並從牠身上取走），× `damage`，打目標或半徑內每隻（`maxTargets`、`order`），每隻吃同樣的量。酬載是 `PRESCALED`（不再乘傷害列：剩餘值已經乘過）、不會暴擊、不擲異常狀態，所以不擲任何骰。擊殺類事件（kill、diedWithAilment、shatter）上的 detonate 讀待處理擊殺的值：`recordPendingKills` 在歸還分桶環之前記下死者的剩餘值（只給 `CompiledTrigger.detonateAilment` ≥ 0 的觸發），不取走任何東西；驗證要求半徑與同一種狀態的 `victimHas`。chainJump 與 droneImpact 的觸發上目標已死就不打（事件的值是角度，§4.6.10）。
- `stacksAtLeast` 的 `'max'`（`build/eval.ts` 的 `STACKS_AT_MAX`）讀層數上限：燃燒是 `burnCapOf`（`records.ts`；無盡烈焰下是 `BURN_RINGS_MAX_STACKS` 5，否則 `ctx.burnCap`），感電是 `shockCapOf`（`shock.ts`）。它們放在施加者旁邊、不放 `remaining.ts`，是 import 規則的要求（§4.7.15）；只有 `execute.ts` 與 `dispatch.ts` import `remaining.ts`。

#### 4.7.12 toSplitChildren

`spreadAilment` 的 `toSplitChildren: f`（只用在當場執行的擊殺觸發、只有毒）：死者分裂出的每個子怪拿到死者毒的 f（剩餘傷害與活著的層數，`ailments/apply.ts` 的 `spreadPoisonToChildren`），不管牠在哪，也不管 `effect`、`stacks`、`maxTargets`。`fireInlineKill` 把通過的觸發記在 `ctx.sys.split.passed`；`killEnemy` 在 `split` 之後的步驟 2b（`death.ts` 的 `splitTransfers`）給 `ctx.enemies[first ..]` 的子怪，深度 `min(killDepth + 1, MAX_DEPTH)`，然後清掉記錄。不查格子、不擲骰、不發事件。

#### 4.7.13 其他新效果

`src/sim/effects/execute.ts`（每個欄位的意思在 `src/data/triggers.ts`）。效果的擊中都走 `hitWithPayload`，用效果自己的酬載（`effects` stream），帶佇列項目的深度與 origin。

- `groundZone`：在事件位置（或選擇器選到的敵人）加一個效果區域（§4.7.6）。
- `spawnDrone`（C5.7）：在事件位置把臨時列接進無人機池（§4.6.8）。
- `projectiles`：在投射物池產生小投射物（`spawnShot`，受 `PROJECTILE_CAP` 限制），從事件位置或角色出發；`target`、`distinct` 追蹤，`radial`、`fan` 直線（§4.7.3）。帶 `countStat: 'barrageCount'`（C6b.1，彈幕的 `inPayload` 加成）時，數量在編譯時連到小彈數量：`compileEffect` 讀 `compileBuild` 從 StatBlock 的 `values.barrageCount` 取一次的值（資料的觸發、規則模組的 `addTrigger` 與 `addEffect` 都用它；規則模組的 `scaleStat`、`offsetStat` 不影響連結），`count` 換成 `min(64, count + max(0, floor(barrageCount) − 2))`（2 是彈幕外盤入口給的發數，`BARRAGE_ENTRY_SHOTS`），記在 `CompiledEffect.spec.count`，不乘係數；執行器照舊讀 `spec.count`。`barrageCount` 是不分範圍的屬性，基礎 0、格式 number。
- `slashLine`：一條線，依 ID 各打一次線寬一半加上自身半徑內的敵人（`grid.inSegmentBox` 加大型敵人的補查）；`'along'` 只用在 chainJump，沿著那一跳的角度；`'flight'`（FL）只用在 droneImpact，沿著無人機的飛行方向，讀事件的值（§4.6.10）。`slash` 事件在擊中之前。
- `coinHit`：對目標一擊，`coin` 事件在前；酬載帶 `bypass` 位元，給 C7 的護盾與堅甲，由 `bypassOf` 讀。
- `chainBolt`：自己的一次攻擊，第一下算預算 1，然後正好 `jumps` 跳（一般路徑、沒有策略，整數跳數不擲骰），每一下沒被全部擋下也沒殺死就加 `shockStacks` 層感電（§4.3 的 R1）；不發 chainJump。第一個敵人看 `from`（`'eventTarget' | 'nearestToPoint' | 'nearestOther'`，預設 `'eventTarget'`）：事件的敵人（或選擇器選到的），活著才打；事件位置 `ctx.chainRangeSq` 內最近的活敵人；或 E7 的 `'nearestOther'`：同樣是最近的，但不算事件自己的敵人（`entry.target`，不管死活；沒有敵人的事件就和 `'nearestToPoint'` 一樣）。E7 的 `bolts`（1–3 的整數，預設 1；`'eventTarget'` 只有一個敵人，驗證拒絕它配 `bolts` > 1；規則模組的 `addTrigger`、`addEffect` 不經驗證，所以 `compileEffect` 對每個 chainBolt 用驗證的同一個 `chainBoltBoltsIssues`（`src/data/triggers.ts`）再查一次，不合就丟出錯誤，R8）是幾道：`from` 允許的敵人裡最近的 `bolts` 隻，依距離平方由近到遠，同距離的 ID 小的先（和 `grid.nearest` 一樣），不到 `bolts` 隻就少幾道，沒有就什麼都不做。所有目標在第一道之前選好，不配置記憶體：`grid.within` 把範圍內的活敵人依 ID 寫進 `ctx.effectTargets`（§4.7.14：效果不巢狀，擊中不寫它），`select.ts` 的 `orderNearest` 就地排出最近的 `bolts` 隻、跳過不算的那隻。然後依序每道各是自己的一次攻擊（自己的 `beginAttack`／`endAttack` 與預算、第一下、`shockStacks`、正好 `jumps` 跳），選中的敵人在輪到它之前被前面那道打死就跳過，不重選。`'nearestToPoint'` 而 `bolts` 是 1 時照舊用 `grid.nearest`、`'eventTarget'` 照舊用活著的目標，所以不帶新欄位的 chainBolt 的目標、事件與亂數都和 E7 之前一樣。E7 的 `arc`（布林，預設 false）讓每道第一下的擊中事件帶事件位置當 `fromX`／`fromY`（沒有它時是 null，和其他第一下一樣）。這兩個欄位只到擊中事件（`hitWithPayload` → `applyHitDamage`；`raiseChainJump` 只讀跳的那一下，chainBolt 也不發），讀它們的只有算繪器：`onHit` 對帶來源位置的擊中畫電弧，跳的那一下從前一個敵人，`arc` 的第一下從事件位置、當作第一跳畫，所以 `arc` 只改畫面與事件流，不改傷害、目標與亂數。

#### 4.7.14 暫存緩衝的擁有者

規則（C4 設計 §4.0）：一個緩衝只有一個擁有者會寫它；擁有者迭代它的時候，迴圈裡走得到的程式不能寫同一個緩衝。一次擊中同步走得到的只有 `applyHitDamage` → `dispatchHit`（觸發只排佇列）→ `killEnemy`（轉移、`onKill`、分裂、toSplitChildren）→ 施加異常狀態 → `addFrost` → `raiseFreeze` → `emitCenterEvent`（觸發與 hook 只排佇列），所以表裡的緩衝，一次擊中只會寫 `ctx.spreadTargets`、`ctx.centerEvents.freezeTargets` 與 `ctx.centerScratch.list`（下表的「擊中」）。表外的：擊中同步派發的觸發有選擇器時（`passes` → `select`），會寫 `ctx.selected` 與 `ctx.selection`（同一個 `fireOne` 馬上讀完，沒有擁有者跨過擊中持有它們）；`densest` 選法還會換掉空間格最後一次 `densest()` 的區塊，所以 `aimDense` 的 `densest` 與 `blockItems` 要緊接著呼叫，中間不能跑任何選擇器（C4 設計 §4.0、N6）。連鎖不會在連鎖裡開始：只從發射器、落地、子彈的步驟與效果開始。C5 的列見 §4.6.5。

| 緩衝 | 唯一的寫入者 | 迭代中寫得到的 |
| --- | --- | --- |
| `ctx.effectTargets` | 佇列裡的效果（效果不會巢狀執行） | 擊中 |
| `ctx.spreadTargets` | 異常狀態的擴散 | 沒有：擴散不打任何東西 |
| `ctx.sys.zones.targets` | `stepZones` 的脈衝 | 擊中 |
| `ctx.sys.pulse` | 脈衝的擁有者（區域脈衝、線段判定、光環與日冕）：歸零、`hoistPulseRows`，再當 `acc` 往下傳 | 沒有：只有 `hitPulse` 會加，擊中走不到另一個脈衝 |
| `ctx.sys.lob.blast` | `land` | 擊中；複製進清單在所有擊中之後 |
| `ctx.sys.lob.block`、`counts`、`aimed`、`picked` | 一次發射的瞄準（`aimDense`、`aimFar`） | 沒有 |
| `ctx.candidates` | `boxIndices` 的呼叫者（直線子彈、線段的標記） | 沒有：精確測試完才打 |
| `ctx.shotHits` | 直線子彈的步驟，精確測試之後 | 擊中；冰錐主要命中的連鎖寫 `ctx.sys.chain` |
| `ctx.centerScratch.list` | 發出事件的程式，緊接在 `emitCenterEvent` 之前 | 沒有：分送只排佇列、hook 只讀 |
| `ctx.sys.chain.frontier`、`next`、`far` | `chainGeneral`、`farthestChainTarget`（`frontier` 的根由呼叫者放：`chainFrom`、三相雷、落雷、chainBolt） | 擊中 |
| `em.targets` | 自己的發射器（落雷的範圍、光環、環繞） | 擊中（別的發射器是另一個陣列） |
| `em.orbs` | 自己的環繞發射器，每顆球擊中之前 | 沒有 |
| `ctx.shots.distinct` | `projectiles` 效果的 `'distinct'` | 沒有：只產生子彈 |
| `ctx.sys.segments` 的 `ends`、`pick1/2`、`a/b`、`nearTwo` | `stepSegments` | 擊中 |

可以長大的陣列（`ctx.candidates`、`shotHits.t`、`segments` 的 `pick1/2`、`a/b`、線的座標與 ID、敵人子彈池的陣列：只在敵人 AI 走名單、射手開槍時長大，`stepBullets` 的迴圈裡不開槍）長大後要重新讀；其他成員從不換掉，迴圈前讀進區域變數就一直有效。

#### 4.7.15 物件形狀與 import 規則

**形狀**（C4 設計 §0.7）：

- V8（node 22）只在少於 128 個屬性時，讓同一個物件字面值的每次建立共用 hidden class；超過了，每局的 `createRunContext` 都有自己的 map，系統裡的 `ctx.x` 幾局之後就變成 megamorphic（C4.4 在 130 個屬性量到 `normal` 慢 24%）。所以 `RunContext` 要留在 128 以下、至少空一格：現在 125，`src/sim/simulation.perf.test.ts` 到 128 就失敗。**不要再加頂層成員**：
  - 系統自己的狀態放進 `ctx.sys`（`SystemState`）的成員，一個系統一個：`pulse`、`zones`、`lob`、`repeat`、`split`、`segments`、`chain`、`drones`、`enemyAi`、`defence`、`bullets`、`affixes`，C6b.2 的 `combo`。
  - 每個發射器的緩衝放 `EmitterRuntime`（`em.targets`、`em.orbs`：每種發射器都在 `createEmitterRuntime` 的字面值裡，用不到的是 `null`），投射物系統的放 `ShotPool`。
  - 一組相關的暫存放一個子物件：`ctx.selection`（選擇器）、`ctx.centerEvents`（誰聽中心事件、freeze 清單的查詢緩衝）。
- **一個形狀一個字面值**：熱路徑讀的物件（`Enemy` 58 個屬性、`Payload` 19、`EmitterRuntime` 19（E10a 的 `barrage`）、`ShotPool` 29（V1 的 `launched`）、`CompiledTrigger` 18、`CompiledBuild` 16（E10a 的 `barrage`）、`ctx.triggerState`、`ctx.centerScratch`）都由一個字面值（或成員與順序都相同的幾個）建立，每個成員都初始化，之後不再加成員；新成員加在擁有者的字面值裡。`createPayload` 依固定順序寫每個成員、不展開 `PayloadSpec`（選用的鍵會讓酬載有不同的 map）；`extraJumpPayload` 先放型別化的佔位，建好之後再指向酬載自己。
- `ctx.counters` 原本是在迴圈裡逐鍵寫進 `{}` 的（到 19 個鍵還是快速模式）；E10a 加第 20 個（`barrageCapped`）時改成一個依 `COUNTER_IDS` 順序寫出每個鍵的字面值，`simulation.perf.test.ts` 檢查它的鍵和 `COUNTER_IDS` 一樣、同順序。
- 熱路徑的區域變數：每次擊中、每發子彈、每個區域或每隻敵人跑一次的迴圈，把用到的子物件（`ctx.sys.zones`、`ctx.shots`、`ctx.chainBudget`…）在迴圈前讀進區域變數，一次呼叫最多讀一次 `ctx.sys`；脈衝的統計由擁有者讀一次，當參數 `acc` 往下傳。
- `createRunContext` 的建立順序：`chainRetention` 與連鎖策略在發射器的酬載之前；發射器（落雷的選擇器、冰柱與日冕的酬載、環繞的 `OrbMemory` 在這裡建好傳進去）；`zones`、`segments` 與 `shots` 在 `SimState` 的字面值之前；重複攻擊的酬載在效果酬載旁邊；最後是 ctx 的字面值，`sys` 在裡面一次建好。工廠函式都不讀 `ctx`。

**Import 規則**（C4 設計 §0.7、LD2）：

- **在模組頂層求值的登錄表或常數，只能引用會提升的函式宣告，不然就要放在任何循環之外的模組。** 從循環外的模組讀的值（core、`caps.ts`、`effects/types.ts`、資料模組）一定已經求值，所以只有讀同一個循環的值受限：從循環的另一邊進來時，同一個循環裡的 `const` 還在 TDZ，Node 會丟 ReferenceError，Vitest 會讀到 `undefined`。所以 `EMITTER_STEPS`（`systems/emitters.ts`）與 `REPEAT_STEPS`（`execute.ts`）的每個值都要是函式宣告，不能是箭頭函式的 `const`。
- **依工具鏈的根據**：「函式宣告一開始就有定義」對載入 `src/sim` 的三個工具鏈各自成立。Vitest 5.0.4 用 Vite 7.3.7 的 ssrTransform，在模組最上面、它的 import 之前，把每個 export 定義成 getter（`try { return local } catch {}`，所以 TDZ 裡的 `const` 讀到 `undefined`）；`tools/` 用的 tsx 4.23.15 走 Node 的 ESM 連結（`"type": "module"`），任何模組本體執行之前就初始化函式宣告；網頁 build 的 Rollup 每個 chunk 一個 scope，函式宣告會提升。換一個到模組結尾才定義 export 的執行器或打包器，連函式宣告也會壞。
- **葉模組**：每個 `ctx.sys` 工廠與它的型別都在 `src/sim/systems/systemState.ts`，系統從這裡 import 狀態的型別。它的 value import 只能是 `LEAF_IMPORTS` 的七個：`core/num.ts`、`sim/caps.ts`、`sim/build/sources.ts`、`sim/build/eval.ts`、`sim/systems/grid.ts`、`sim/grid.ts`、`sim/types.ts`（`DRONE_*` 與 C7.2 的 `DT` 這些常數），其他都是 `import type`。守門測試 `src/sim/systems/systemState.test.ts` 用 `node:fs` 讀它與它遞移 value-import 的每個模組，檢查（1）直接的 value import 都在清單（`LEAF_IMPORTS`）裡、（2）走不到 `systems/context.ts`，也走不到自己、（3）沒有循環；也檢查 `remaining.ts` 的 value import（`REMAINING_IMPORTS`），以及只有 `execute.ts`、`dispatch.ts` import 它。整個宣告是 `import type …` 或 `export type … from` 才算只有型別：在 `verbatimModuleSyntax` 下，`import { type X } from './m'` 仍然載入 `./m`。
- **葉模組怎麼保持是葉**：它的閉包經過 `build/eval.ts` → `effects/flags.ts` → `emitters/types.ts`（`flags.ts` 在頂層讀 `SIGNATURE`），還有 `eval.ts` import 的異常狀態模組、資料模組與 C7.4a 的 `systems/enemyRecord.ts`（`targetState` 的狀態位元）；其中任何一個 value-import 會回頭 import 它的模組，就形成循環。所以 `emitters/types.ts` 只用型別 import `ChainPolicy`，連鎖策略由 `createRunContext` 編好、當值傳給酬載；`emitters/types.ts` 不 import `select.ts`，落雷的選擇器也由 `createRunContext` 編；重複攻擊的酬載在 `context.ts` 建（`repeatPayload`）；層數上限的讀取放在 `records.ts`（`burnCapOf`）與 `shock.ts`（`shockCapOf`），不放 `remaining.ts`（C4.10）。閉包外的模組可以 value-import 葉模組：`context.ts` 拿工廠、`build/compile.ts` 拿 `NO_POLICY_SPEC`，還有各系統模組。
- **`REPEAT_STEPS`，不是 `SignatureModule` 的成員**：招牌攻擊與規則模組是編譯時的程式（hook 透過 `rules/api.ts` 作用），不 value-import 任何走得到 `systems/context.ts` 的模組，所以讀它們 `const` 模組物件的 `rules/index.ts`（`SIGNATURES`、`RULE_MODULES`）也在循環外。重複攻擊如果是模組的成員，每個招牌攻擊模組都要 import `volley.ts`、`lob.ts`…，`rules/index.ts` 就會經過 `context.ts` → `build/compile.ts` 被拉進循環。`src/sim/rules/importOrder.test.ts` 守這件事：每個規則模組在新的模組登錄表裡第一個被 import，接著 import `rules/index.ts` 與 `systems/context.ts`，兩個登錄表的每一項都要有定義；執行器在 TDZ 丟錯或回傳 `undefined`，它都會失敗。
- **C4.5b 的修正**：刪掉 `context.ts` 對 `systems/emitters.ts` 的 import（原本是 `context.ts` → `systems/emitters.ts` → `volley.ts` → `context.ts`），現在只有 `simulation.ts` import `systems/emitters.ts`；之後的 `ctx.sys` 工廠都在葉模組，`createRunContext` 不為了工廠 import 任何系統模組。它沒有讓 `context.ts` 離開循環：`context.ts` 還 import `shots.ts` 的 `createShotPool`，其他回到 `context.ts` 的路徑（例如 `shots.ts` → `lob.ts` → `volley.ts` → `context.ts`）也還在，靠上面的頂層規則與 import 順序測試守住。
- **剩下的循環**，在 fa8a663 量的（一段腳本讀 `src/` 所有非測試模組的非型別 import 與 re-export，用和 `systemState.test.ts` 相同的規則判斷只有型別，再求強連通分量）：只有一個，15 個模組；C7.3 的 `defend.ts` 和 `hit.ts` 互相 import，加入後是 16 個（`SHIELDED`、`ARMOURED` 定義在循環外的 `enemyRecord.ts`，所以 `spawn.ts` 不進來；C7.4a 的狀態位元 `STOPPED`…`FLEEING` 與 C7.6 的 `WARDED`、詞綴常數也在那裡；C7.6 的 `systems/affixes.ts` 只 value-import `spawn.ts` 與 `data/affixes.ts`，`defend.ts` 與 `death.ts` import 它、它不 import 回去，所以循環還是 16 個；C6b.2 的 `systems/combo.ts` 被 `volley.ts` 與 `execute.ts` import、又 value-import `lob.ts`（`isFar`），所以進循環，變成 17 個，下面的 39 與 46 沒變）：
  - `systems/`：`context.ts`、`shots.ts`、`death.ts`、`zones.ts`、`drones.ts`、`combo.ts`
  - `combat/`：`hit.ts`、`chain.ts`、`policy.ts`、`defend.ts`
  - `effects/`：`centerEvents.ts`、`dispatch.ts`、`execute.ts`
  - `emitters/`：`volley.ts`、`lob.ts`、`fan.ts`、`arc.ts`
- 成員之間只靠呼叫連起來（例：`shots.ts` 呼叫 `land`；`REPEAT_STEPS` 指向 `fireVolleyRepeat`、`fireLobRepeat`、`fireFanRepeat`、`fireArcRepeat` 與 `drones.ts` 的 `swarmRepeat`），除了 `REPEAT_STEPS` 在 `execute.ts` 頂層引用的這五個函式宣告，沒有一個在頂層讀同一個循環的值。從外面走到它、沒有被成員 import 回去的，`src/` 有 40 個（C6b.3 在 52fac07 加上值引用 `emitters/aura.ts` 的 `systems/globals.ts`，39 變成 40；C7.8 在 c222636 上重量：加上 `?enemies` 的 `app/enemies/grid.ts`、`route.ts`，以及讀模擬的 `BULLET_RADIUS`（`systems/bullets.ts`）的 `render/bullets.ts`，36 變成 39，16、42、46 沒變；C10.5b 在 4978136 上重量：加上片段牆的 `app/clips.ts`；C10.5a 在 13fd5a1 上重量：加上回放的 `app/replay/` 五個與 `app/typicalHit.ts`；C7.4a 加上呼叫 `death.ts` 的 `removeEnemy` 的 `enemyAi.ts`，也補上之前漏列的 `meta/web/` 兩個；C7.4b 加上 `bullets.ts`（呼叫 `contact.ts` 的 `damagePlayer` 與 `dispatch.ts` 的 `fire`）：同一段腳本在 d1a78d2 量到的 16、35、39、44 都和這裡一致，加上 C7.4b 之後只多 `bullets.ts`）：`sim/` 的 `simulation.ts`、`index.ts`、`testing.ts`，`systems/` 的 `ailments.ts`、`bullets.ts`、`contact.ts`、`emitters.ts`、`enemyAi.ts`、`globals.ts`、`projectiles.ts`、`segments.ts`、`waves.ts`，`emitters/` 的 `strike.ts`、`aura.ts`、`orbit.ts`，`app/` 的 `clips.ts`、`input.ts`、`loop.ts`、`main.ts`、`playtest.ts`、`session.ts`、`typicalHit.ts`、`enemies/` 的 `grid.ts`、`route.ts` 與 `replay/` 的 `build.ts`、`presets.ts`、`replay.ts`、`route.ts`、`specs.ts`，`meta/` 的 `index.ts`、`startWave.ts`、`web/calibrate.ts`、`web/fuzz.ts`，`render/` 的 `backdrop.ts`、`bullets.ts`、`damageNumbers.ts`、`drones.ts`、`index.ts`、`player.ts`、`renderer.ts`；`tools/` 另有 42 個（C10.3 加上 `v3/testWave.ts` 與 `v3/checks/` 的 `rows.ts`、`boards.ts`，C10.5b 加上 `sheets/` 的 `gif.ts`、`clips.ts`，C10.4 加上 `v3/nightly.ts` 與 `v3/checks/` 的 `m1.ts`、`fuzz.ts`，在 bf34dc2 上重量；`tools/balance/` 36 個，含 `v3/` 7 個與 `v3/checks/` 12 個；`tools/content/` 2 個；`tools/save/` 1 個；`tools/sheets/` 3 個：`replaySmoke.ts`、`gif.ts`、`clips.ts`）。
- `src/sim` 在每個循環之外、也走不到它的有 48 個（C7.6 的 `systems/affixes.ts` 讓 44 變成 45，C7.7 的 `systems/onion.ts` 讓 45 變成 46；同一段腳本在 714888e 加上 C7.6 量到的 16、36、42 都沒變，C7.7 也沒變；C7.8 不動 `src/sim`，46 也沒變；E1 的 `rules/gigantism.ts` 只 import 型別，讓 46 變成 47；E2 的規則模組 `rules/poisonSlow.ts` 讓 47 變成 48，循環的成員沒變）：葉模組與它的閉包、`emitters/types.ts`、`emitters/drone.ts`、`effects/` 的 `types.ts`、`select.ts`、`flags.ts`、`queue.ts`，所有 `build/` 與 `ailments/` 模組（含 `remaining.ts`），`rules/` 的 17 個模組（招牌攻擊、形態、規則模組、`index.ts`、`api.ts`、`module.ts`），以及 `movement.ts`、`spawn.ts`、`systems/affixes.ts`、`systems/onion.ts`、`runEnd.ts`、`targeting.ts` 等。其中幾個在頂層讀彼此的 `const`（`modTable.ts` 的 `ESTIMATE = staticInput()`、`apply.ts` 的 `DAMAGE = SCOPED_INDEX.damage`、`records.ts` 的 `BURN_TICK_INTERVAL = DOT_STEP_TICKS`），只因為它們在循環之外才合規；C4.10 把層數上限的讀取放在 `records.ts` 與 `shock.ts`，就是為了不讓它們進入循環。

### 4.8 C6 的角色局

`src/sim/types.ts`、`src/sim/simulation.ts`、`src/sim/build/compile.ts`、`src/sim/build/sources.ts`（C6 設計 D7–D10、§3.7、§4.2、§5.2）。一局有 `RunConfig.character`（`CharacterRun`：角色 ID 與擁有節點的 `SourcedRule`）就是 v3 角色局，沒有就是 M1 的局：編譯與執行都和 C6 之前完全一樣（`jumpSource` 是 −1、`jumpCredit` 原樣傳回、同一個規則迴圈），所以指紋、golden、既有的 GOLDEN-C4 案例、T6 與平衡探針都不變。角色從不由招牌攻擊推回來：那樣會改掉每個不帶角色、用 v3 招牌攻擊的 GOLDEN-C4 案例與 `hive` 場景的歸屬。M1 的工作階段、不帶 `--character` 的平衡模擬器 CLI 與 `?hive` 仍是 M1 的局（帶 `--character` 的角色工作階段見 §12）。

- **設定檢查**（`validateConfig`）：角色局的 `RunConfig.rules` 要是空的（規則在 `character.rules`），招牌攻擊要是 `CHARACTER_SIGNATURE[id]`；每條規則的係數在 [`COEF_MIN`, `COEF_MAX`]（0.1–10）裡，同一個規則 ID 只能有一個來源、一個係數。帶係數的觸發（不分是不是角色局）係數也要在這個範圍裡，其中每個轉移效果（`spreadAilment`）的 `(effect ?? 1) × coef` 要小於 1。沒有係數的觸發（所有 M1 的觸發）不檢查。C6b.3 的 `RunConfig.walletShards`（`Num`，開局時錢包的碎片，只有 `webRunConfig` 寫，M1 的局不帶、算 0）要有限、≥ 0。
- **歸屬**（`AttributionPolicy`）：角色自己流派的異常狀態算 `center`（`ownAilments`：熔核燃燒、霜晶冰冷、雷塔感電、蜂巢沒有），其他種類照 §4.4.4 算各自的外盤，融合施加的算那條融合；M1 用 `M1_CENTER_AILMENTS`，全部算 `center`。
- **中心的跳躍**：熔核、霜晶、蜂巢的局在資料觸發編譯完、招牌攻擊與規則之前，立刻替 `outer.lightning` 編號（F37），所以它的編號只看資料觸發；沒有東西連鎖時它是一列 0。`AttributionPolicy.jumpSource` 存這個編號（雷塔與 M1 是 −1），`jumpCredit(policy, source)` 對 `center` 的酬載傳回它、其他來源原樣傳回。`emitterPayload`、`turretPayload` 與 chainBolt 效果的酬載（`effectPayload`）在開局建酬載時各算一次 `jumpSource`，之後每次擊中不多做事；衍生的酬載（落雷的連鎖、冰柱、日冕、重複攻擊）照抄，熔岩彈的火地酬載不連鎖，不設 `jumpSource`（它的重複攻擊版本靠 `rowsOf` 共用它的列）。`signatureRows` 的跳躍列也用它，所以估計讀到的就是一局用的列。雷塔的跳躍留在 `center`，昇華模組加的跳躍也是（gd:575）。
- **帶來源的規則**（D9）：`character.rules` 依規則 ID 第一次出現的順序分組，每組編譯一次，在那塊盤的來源（組裡第一條的 `source`）：模組的 `compile` 收到那個來源的編號，`BuildCompiler.credit()`（`RuleCredit`：編號與來源 ID）讓模組把自己加的觸發、效果與發射器記到自己的盤。M1 的局維持原本的迴圈，全部在 `center`。
- **係數**（D10）：融合盤的觸發帶 `SourcedTrigger.coef`，編譯時用 `coef ?? 1`：效果的 `COEF_FIELDS` 乘上係數（沒寫的欄位當 1），觸發的機率也乘上係數、上限 1（chainJump 固定的 0.3 也算）。融合盤的規則從 `scaleRuleSpec` 縮放過的 spec 編譯，只動 `RULE_COEF_FIELDS` 列出的欄位（`pct`、`mult` 乘上係數，`chance` 乘完上限 1），所以模組看不到係數，不會忘了乘，也不會乘兩次。`RULE_COEF_FIELDS` 目前是空的，每個手寫模組落地時加上自己的那一項。
- **連鎖策略的檢查**：`chainPolicy()` 寫的連鎖策略加的跳躍與反彈，是招牌攻擊酬載的 `extraJumpPayload`（就是酬載自己）打的，算中心的跳躍。所以角色局裡，只有編譯位置等於中心跳躍歸屬的實例能呼叫它（熔核、霜晶、蜂巢是 `outer.lightning`，雷塔是 `center`），雷塔的昇華節點（`asc`）例外：那些跳躍也是中心的（C-1、F38）。其他位置呼叫時編譯就丟錯，內容不會悄悄把跳躍記到別處。連鎖策略只能由規則模組透過這個呼叫寫，所以八個連鎖策略 ◆（跳電、電荷、遠雷、分岔、回彈、蓄電、渦流、導雷）都是規則模組；資料驗證（V6）在 ◆ 上除了中心的形態，只接受 `POLICY_RULES`（`src/data/rules.ts`）與 `NOTABLE_RULES` 列出的規則 ID；`NOTABLE_RULES` 列的是效果只有規則模組寫得出來的其他 ◆（E2 起有神經毒的 `poisonSlow`）。`POLICY_RULES` 目前是空的，每個連鎖策略模組落地時在同一個 commit 加上自己的 ID（D8、F50）。
- 物件形狀不變（§4.7.15）：`RunContext` 仍是 125 個屬性、`ctx.sys` 沒有新成員（C7.1 才加 `enemyAi`）、`COUNTER_IDS` 不變、`CompiledBuild` 仍是 15 個成員（`AttributionPolicy` 多一個數字）。`src/sim/build/sources.ts` 仍是葉模組的允許 import（只 import `src/data`）。
- GOLDEN-C4 的 `v3fire`、`v3ice`、`v3lightning`、`v3summon`（每個角色一局）一起釘住歸屬、跳躍列、帶來源的規則與係數；`npm run bench` 的 `v3fire` 場景讓 CI 計時一局角色局（§12）。
- **角色局的資料**（C7 設計 §1.1）：角色局拿 `characterGameData()`（§6），也就是 v3 的敵人與波次表。一局的 `data.waves.v3` 有值就是 v3 局（`ctx.sys.enemyAi.enabled`）：這局的每個敵人，M1 的種類也算，生成時都帶一份紀錄 `Enemy.v3`（`src/sim/systems/enemyRecord.ts`），M1 的局每個敵人都是 `null`，`addEnemy` 每次生成只多兩次判斷（C7.1 的 `enabled` 與 C7.4a 名單的 `v3 !== null`）。M1 的頁面、`?hive`、平衡模擬器的每個 M1 工具與 `src/meta/web/fuzz.test.ts` 仍用 `loadGameData()`，`tools/balance/v3/` 的角色工作階段用 `characterGameData()`（§12）；`tools/content` 的網頁 fuzz 與校準改用 `characterGameData()`（X13），fuzz 對照的 `normal` 仍是 bench 用 `loadGameData()` 的那一局。之後的 C7 提交與 B1 的角色頁都讀這個判斷，B1 的角色頁要呼叫 `characterGameData()`，不是 `loadGameData()`。

## 5. 大數字

- 設計天花板 ≤ 1e300，所以 `Num` 是加上品牌的 `number`：`type Num = number & { readonly __num: unique symbol }`。
- 所有大數的建立、運算、比較、序列化都走 `src/core/num.ts`，格式化在 `src/core/format.ts`（只透過 `toNumber()` 讀值）。換成 break_eternity.js 時只改這個模組與用到原生運算子的地方。這是有意識的取捨：換實作會需要重構，但 1e300 的上限讓這件事大概不會發生。
- 開發 build 與平衡模擬器會檢查 `Infinity`／`NaN`，一出現就報錯並印出當下 build。
- 格式化可設定：
  - `short`：1.23K、4.56M、7.89B，1e15 以上改科學記號
  - `scientific`：1.23e15
  - `engineering`：123.4e12
  - `cjk`：1.2萬、3.4億、5.6兆（繁中預設）

## 6. 資料檔

- 每類資料一個 TS 檔，用 `satisfies` 拿到編輯器型別提示，載入時再過 zod schema。
- M1 天賦節點：`{ id, kind, pos: {x, y}, links: id[], 價格欄位, modifiers, rules, triggers, conversions, archetype, nameKey, descKey? }`（`src/data/types.ts`）。修正、規則、觸發與轉換見 §4.4；節點有規則、觸發、轉換或行為修正（帶標籤的非傷害屬性、`notTags`、`when`、`scaling`、`*Always`）時必須有 `descKey`。
- 敵人與波次（C7 設計 §1.2）：`src/data/enemies.ts` 的 `ENEMIES` 是 M1 的六種，數值不變，再加上 `src/data/enemiesV3.ts` 的七種 v3 敵人（盾兵、再生者、衝刺者、射手、召喚者、寶藏怪與 v3 的 Boss 洋蔥），`ENEMY_IDS` 照這個順序共 13 個。每個 `EnemyDef` 都帶 `tough`（菁英或 Boss）與 `boss`（Boss，一定也是 tough）兩個旗標，取代原本照 ID 的判斷：生成、渲染與驗證都讀旗標，生成規則不能寫 tough 或 boss 的種類。v3 的種類另有 `behaviour`（`shield`、`regen`、`dash`、`shoot`、`summon`、`treasure`、`layers`），C7.1 裡只是資料，由之後的 C7 提交各自讀；在那之前它們和 M1 的種類一樣走進來，洋蔥在 C7.7 之前用完整的 `hpMult`（C7.7 起每層是它的三分之一，§4.3 的洋蔥）。`src/data/wavesV3.ts` 的 `V3_WAVES` 是 M1 的波次表，加上五種新敵人的規則（第 12、16、22、32、42 波起）與 `v3` 區塊：同時存活上限 400（C7.5 起由 spawn 讀，§4.3 的「敵人上限」）、Boss 輪替 `['onion']`（`bossOf` 讀）、菁英詞綴數的表（由之後的提交讀）與寶藏怪的排程（C7.4a 起由 `startWave` 讀，§4.3 的「敵人 AI」）。`loadGameData()` 的波次表不變（沒有 `v3` 區塊）；`characterGameData()` 是同一份敵人與天賦，換上 `V3_WAVES`，第一次呼叫時驗證並快取（§4.8）。`composeWave` 的 Boss 由 `bossOf` 決定（M1 是 `boss`，v3 照輪替從第一個 Boss 波起輪流），`reachableEnemies` 是一局可能生成的種類（規則、菁英、Boss、寶藏怪，加上它們分裂、召喚與噴出的種類），`ctx.shotPad` 只看其中不是 tough 的半徑，所以仍是 22。`rowEnemyOf`（`src/data/web/types.ts`）把每種敵人對到 `ROW_ENEMIES` 的欄：小三角算五角，每個 Boss 算 Boss 欄，菁英不在任何一欄。
- 驗證（Vitest 裡也跑一次）：ID 唯一、連線雙向、從起點全部可達、keystone 數量在範圍內、每個 i18n key 在 en 與 zh-TW 都存在。節點效果的合法性（`nodeEffectIssues`）、外盤 ★ 的流派規則（`starArchetypeIssues`）與發射器授予的衝突（`grantConflicts`）是 `src/data/validate.ts` 匯出的函式，訊息開頭由呼叫的人給（M1 是 `talent '<id>'` 與 `talents`），v3 的內容驗證也用同一份；M1 的訊息一字不變。
- 開發用天賦網檢視器：`npm run dev` 後開 `/viewer.html`（`viewer.html` 與 `src/app/viewer.ts`，不進 build）。每個寫好中心盤的角色在每個範圍的天賦網畫成 SVG（`src/ui/web/svg.ts` 的 `webSvg`，節點照種類畫成 `docs/v3/talent-web-v3.svg` 圖例的形狀），外盤可以展開或收合；載入時的檢查與測試時的檢查（V23 的 fuzz 除外，V21、V22 用 `?raw` 讀快照）的問題標在它說的節點或盤旁邊，其他的列在側欄。滑鼠移到節點上顯示兩種語言的 `describeNode`，點外盤或融合顯示它的預覽卡；存檔後熱更新。網址加 `?fixture` 改看測試用的內容，文字來自 `src/ui/web/testing.ts`。不做拖拉編輯。
- v3 天賦網（C6）是另一份內容：M1 天賦網照舊是 `loadGameData().talents`；v3 天賦網的型別、schema 與 ID 文法在 `src/data/web/`，`src/data/index.ts` 不 re-export 這個資料夾。`src/data/web/isolation.test.ts` 讀各檔自己寫的 import，確認 M1 天賦網的使用者（`src/meta/talents.ts`、`src/meta/stats.ts`、`src/app/session.ts` 與 `tools/balance/` 裡 `tools/balance/v3/` 以外的每個檔）和 `src/data/index.ts` 都不 import v3 天賦網的模組（`src/data/web/`、`src/data/templates.ts`、`src/data/hub.ts`、`src/data/characters/`、`src/data/outer/`、`src/data/fusion/`），這些模組也不 import M1 天賦網與 `src/data/index.ts`，`src/sim` 與 `tools/balance/v3/`（角色工作階段，§12）不讀 `.talents`。
- v3 的內容型別在 `src/data/web/types.ts`：節點 `WebNode { id, kind, board, slot, ranks, effects, answers, priceFactor? }` 沒有座標也沒有連線（邊記在盤 `BoardDef` 上，位置由排版從 `slot` 與盤的鐘點算出），`kind` 有 11 種（`WEB_NODE_KINDS`），`effects` 就是 M1 節點的五個陣列（修正、觸發、轉換、發射器、規則），`priceFactor` 是擁有時乘在那個角色每個節點下一級碎片價格上的倍率（§3，只有帶倍率的節點才有這個欄位，模擬不讀）；另外有角色 `CharacterDef`（`center`、`ascendancies` 在該批內容做好前是 `null`）、外盤 `OuterDef` 與它的融合酬載 `OuterPayload`、融合覆寫 `FusionOverride`、校準紀錄 `CalibrationEntry` 與範圍 `WebScope`。構造體的 ID（`CONSTRUCT_IDS`）也定義在這裡，`src/render/constructs` re-export。
- `src/data/web/schema.ts` 的 zod schema 由 M1 的 schema 組成，全部是 strict（多一個欄位就報錯），輸出型別用 `exact` 檢查和介面相同。酬載效果（`PayloadEffectSchema`）不能寫中心事件決定的落點欄位：slashLine 的 `from`、`toward`，projectiles 的 `from`，nova 的 `at`。
- 節點 ID（`src/data/web/ids.ts`）：中心盤 `<角色>.center.<分支>.<名稱>`、樞紐環 `hub.<群組>.<名稱>`、外盤 `outer.<外盤>.<分支>.<名稱>`、融合 `fusion.<角色>.<外盤>.<槽>`、昇華 `<角色>.asc.<slug>.<槽>`。分支外的節點放在假分支 `main`；◆ 與 ★ 用 slug（kebab-case 英文，不能是 `main`、`signature`、`threshold`、`entry`、`mastery`、`core`、`final`、`might` 或 `r<n>`、`c<n>`、`n<n>`），其他節點用固定的槽名（中心盤分支上 `r1`–`r6`、`mastery`，`main` 上 `signature`、`threshold`、`c1`–`c6`；外盤分支上 `r1`–`r4`、`mastery`，`main` 上 `entry`、`threshold`；樞紐環 `r1`–`r5`，強化∞ 是 `hub.might.might`；融合 `core`、`r1`–`r3`、`mastery`；昇華 `n1`、`n2`、`final`）。`parseNodeId` 不收的 ID 就是寫錯了；收下的 ID，`sourceOfNode` 一定等於它所在盤的來源，打錯字不會再默默算成 `center`。`nearestName` 找編輯距離 2 以內最近的名稱（相鄰兩個字母對調算一次編輯），給驗證訊息的「是不是要寫…」用。
- 招牌攻擊與規則的表在 `src/data/rules.ts`：`CHARACTER_SIGNATURE`（角色 → 招牌攻擊）、`SIGNATURE_EVENT`（招牌攻擊 → 中心事件）、`SIGNATURE_FORMS`（每種招牌攻擊能接的形態規則）；`RULE_COEF_FIELDS` 列出融合係數要縮放的規則欄位，`scaleRuleSpec` 照這張表縮放一個 spec（`pct`、`mult` 乘上係數，`chance` 乘完夾到 1）；`POLICY_RULES` 是 ◆ 可以帶的連鎖政策規則，`NOTABLE_RULES` 是 ◆ 可以帶的其他規則（E2 起有 `poisonSlow`）。每個規則模組上線時在用得到的表加上自己那一筆；`RULE_COEF_FIELDS` 與 `POLICY_RULES` 目前還是空的。
- v3 的內容檔：每個角色一個檔，放在 `src/data/characters/`，四個角色從 C6.3 起都登記在 `CHARACTERS`（`src/data/characters/index.ts`，選角畫面的「第一次玩推薦」是 `FIRST_PICK = 'fire'`），各帶 `docs/v3/game-design-v3.md` 的選角卡資料（主色、難度、構造體、推薦外盤、第 15 波揭露的外盤、敵人對照列）；`center` 與 `ascendancies` 在該批內容寫好前是 `null`，選角畫面顯示「製作中」。外盤一塊一個檔，登記在 `OUTERS`（`src/data/outer/index.ts`）；樞紐環是 `src/data/hub.ts` 的 `HUB`。兩者在 B1 前都是空的。內容檔只 import `src/data/templates.ts` 與型別。
- `src/data/templates.ts` 是寫內容用的函式：修正（`flat`、`inc`、`more`）、節點模板（`ranked`、`rankedMods`、`notable`、`keystone`、`threshold`、`entry`、`mastery`、`might`、`signatureNode`、`ascNode`、`ascFinal`、`answers`、`priceFactor`、`fusionRank`）與建盤函式（`centerBranch`、`outerBranch`、`ascendancy`、`defineCharacter`、`defineOuter`、`defineHub`）。作者只填槽，替 ◆、★ 與分支取 slug；建盤函式照 ID 文法替每個節點命名、放進它的槽，再加上盤的固定連線：中心盤 40 個節點、45 條邊，接口 c1–c6 在 1、3、5、7、9、11 點鐘；外盤 18 個節點、20 條邊；樞紐環 24 個節點照固定表放：12 個連成一圈，每個再向內接出一個；昇華 3 個節點。作者不寫 ID、連線或座標。`defineCharacter` 從角色 ID 推出 `archetype`、`arena`、名稱與介紹的 i18n key、招牌攻擊和它的中心事件。沒寫目標的精通由建盤函式依盤補上：中心盤是 `scope 'center'`，外盤是該流派的標籤（連擊、彈幕、貪婪沒有標籤，改成 `scope 'outer.<外盤>'`），融合是 `scope 'fusion.<角色>.<外盤>'`。`rankedMods` 的發射器只在第 1 級給一次，不會每級重複。建盤函式不丟例外：槽裡放錯模板就照寫的記下來，漏寫的槽就少那個節點，都留給驗證回報。
- 融合盤由產生器生成，作者不寫：`src/data/fusion/generate.ts` 的 `generate(角色, 外盤, 覆寫, coef)` 產生一條融合的 5 個節點，核心（1 級）、`r1`–`r3` 與精通，ID 是 `fusion.<角色>.<外盤>.<槽>`，連成核心–r1–r2–r3–精通一直線。角色接另一個流派角色的外盤是手工融合（`HAND_PAIRS`，12 條），核心是覆寫給的規則；其他 32 條是模板融合，核心是外盤酬載放到角色中心事件上的一個觸發，加上酬載的加成。產生器不看酬載是哪一種，只補中心事件決定的落點（`place`）：斬擊線在爆炸時從爆炸點朝最近的敵人，在凍結時從目標往外，在連鎖跳躍時順著跳的方向，在無人機撞擊時從撞擊點（目標中心）沿無人機的飛行方向（FL，§4.6.10）；子彈從事件點出發；新星以事件點為中心；上狀態的效果不帶半徑，爆炸與凍結時由引擎分給事件名單上的每隻敵人。加成（`bonusModifiers`）都是 `scope 'center'` 的傷害修正：`status` 是目標帶著該狀態時、`inZone` 是目標站在這條融合自己的區域裡時增加傷害，`scaling` 是縮放的修正；`inPayload` 與 `null` 不加修正。`r1`–`r3` 用覆寫的等級，沒有就用手工融合的預設 `HAND_RANKS`（3 個節點，各 3 級、每級 +10% 增加傷害）或酬載的等級；寫成 `scope 'fusion'` 的修正收窄成這條融合，所以一個外盤檔可以給它的 3–4 條融合共用。精通每級 `more 0.04` 傷害，只算這條融合。產生器不丟例外：缺覆寫的手工融合拿到空核心與 `HAND_RANKS`，沒有酬載的模板融合拿到空核心與 `EMPTY_RANKS`，都留給驗證回報。
- 覆寫在 `src/data/fusion/overrides.ts`，B1 前是空的。`OVERRIDES` 依融合逐條覆寫，套用順序是：`triggers` 取代模板的觸發，`addTriggers` 接在後面（火毒的瘟疫爆彈就是一條），`bonus` 取代酬載的加成（`null` 是拿掉），`modifiers` 接在加成的修正後面，手工融合的 `rule` 或模板融合的 `addRules` 放進規則，`ranks` 取代預設的等級，`skin` 蓋在外盤的外觀上。只有冰光與雷光（`TEMPLATE_RULE_OVERRIDES`）可以加規則。`ACCEPTED_FAILS` 記校準 FAIL 但接受的融合與理由。
- 融合係數 `coef` 在產生器裡不縮放觸發與規則（那是編譯時的事），只在模板融合的酬載標了 `coefScalesBonus`（沒有可縮放傷害的連擊、不造成傷害的光環）時乘上加成與 `r3`，`FusionDef.coefScalesBonus` 記下這件事；`r1`、`r2` 與精通從不縮放。係數的範圍是 `COEF_MIN` 0.1 到 `COEF_MAX` 10（`src/data/triggers.ts`）。`coefRange(fusion)`（`src/data/fusion/sensitivity.ts`）從核心的觸發與規則算出校準與 fuzz 用的區間：有值大於 0 的 COEF 欄位（沒寫的算 1；地面區域的 `ailmentDamagePct` 要有 `ailment` 才算）或 `pct`、`mult` 規則欄位時是 [0.1, 10]，每個效果 e 的轉移把上限壓到 0.99 / e（瘟疫爆彈的 0.5 → 1.98）；不然有機率 p < 1（機率條件、chainJump 的 0.3）或規則的 `chance` 欄位時是 [0.1, 1 / p]，p 取最大的；再不然有 `coefScalesBonus` 時是 [0.1, 10]；都沒有就是 `null`，係數什麼都不動，校準記為 insensitive。區間不會超出 [`COEF_MIN`, `COEF_MAX`]。
- 校準結果是 `src/data/fusion/calibrated.ts` 的 `CALIBRATED`，由校準工具寫入（檔頭註明是產生的檔案，不要手改），B1 前是空的。每條融合帶一個摘要（`fusionDigest`），涵蓋中心事件、模板、覆寫、照寫的等級與 `coefScalesBonus`，不含 coef，所以看得出哪條校準紀錄過期；中心、外盤的其他節點與引擎改變強度時摘要不動，留給 C10 的夜間檢查。摘要用 `src/core/digest.ts` 的 `digest(value)`：鍵排序後的標準 JSON，兩條 32 位元 FNV-1a，16 個十六進位數字；不用 `node:crypto`，維持純 TS。
- 範圍（`src/data/web/scope.ts`）決定一張網顯示哪些角色與外盤：`FULL_SCOPE` 是全部已登記的內容；`DEMO_SCOPE_A` 是 Demo（熔核＋蜂巢，外盤火、冰、毒、暴擊、召喚，第 40 波上限）；`DEMO_SCOPE_B` 是 10/28 的備案（熔核＋霜晶，外盤火、冰、毒、暴擊、雷，第 40 波上限）。範圍外的外盤是鎖住的「完整版」。`SCOPES` 是組網與驗證用到的這三個範圍。`BATCH_COUNTS` 是每一批做完後組起來的節點總數，含生成的融合節點：156、246、405、632、644。`BATCH_PLANS` 記每一批登記哪些中心盤、外盤與昇華，原計畫與 10/28 備案各一份（兩份的總數相同）；`batchOf` 從已登記的內容認出是哪一批做完的樣子，認不出來就是 `null`。
- 測試用的內容 `fixtureContent(variant?)`（`src/data/web/testing.ts`，只有測試與工具 import）用真的角色與外盤 ID 寫滿整張網的每個槽：4 × 40 個中心盤、24 個樞紐環、12 × 18 個外盤與 8 × 3 個昇華節點，共 424 個；組網時再生成 220 個融合節點，合計 644 個。它也有 12 條手工融合的覆寫與冰光、雷光 2 條規則覆寫，借用 M1 的四個規則模組（冷靜狙擊、無盡烈焰、過載、玻璃大砲），每張網的每個規則只在一塊盤上；火毒另有瘟疫爆彈的覆寫（`addTriggers` 加一個擊殺觸發），所以 32 條模板融合裡有 3 條帶覆寫。`variant` 是批次 B1–B5，只登記那一批與之前各批的內容。fixture 的數值是設計給的預設值，不是平衡過的數值。
- 組網：`assembleWeb(content, 角色, 範圍)`（`src/data/web/assemble.ts`）把一個角色看得到的盤組成一張網：中心盤、樞紐環、照 `OUTER_IDS` 的順序一個鐘點一塊的外盤（自己流派的鐘點放兩條昇華，所以外盤是 11 塊）、每塊開放外盤上由產生器生成的融合。盤的狀態是 `open`、`locked`（範圍外的「完整版」，或範圍延後的融合）或 `absent`（範圍內但還沒登記）；後兩種不放節點。節點照盤的順序排：中心盤、樞紐環、外盤、融合、昇華，盤內照寫的順序。盤與盤之間的邊照固定表補上：中心盤接口 c1–c6 接同一個鐘點的樞紐環節點，每個鐘點的樞紐環節點接那塊外盤的入口與那條融合的核心，自己鐘點的樞紐環節點接兩條昇華的 n1；接到空槽的邊不算。融合的係數依序取 `options.coefs`、校準紀錄、1。`center` 是 `null` 的角色沒有網，硬要組會丟例外。組網不快取，一次不到 1 毫秒。
- 時鐘佈局：`layoutWeb(web)`（`src/data/web/layout.ts`）算出每個節點的座標。鐘點 k 的角度 β = 30° × k，徑向單位 u = (sin β, −cos β)，順時針單位 v = (cos β, sin β)；深度 d、側移 l 的槽在 S × (d·u + l·v)，S = 100（`LAYOUT_UNIT`）。0 點鐘朝上，y 往下增加，和 PixiJS 一樣。中心盤的三條分支在 0、4、8 點鐘，深度 8.2 的圈上有奇數鐘點的接口、2 與 10 點鐘的 ★、6 點鐘的門檻；樞紐環在深度 9.6 的圈上，每個環節點向內接出的節點在深度 8.75、往順時針偏 12°；融合沿著自己外盤的輻條排在深度 10.8–14.8、側移 −0.6；昇華在自己的鐘點，深度 11–13，兩條各在左右 0.8；外盤從深度 17 的入口往外，檔案裡第一條分支在順時針那一側。節點的位置只看自己的槽和盤的鐘點，不看別的盤、內容或陣列順序，所以後面的批次不會移動前面批次的節點。每塊盤另有標籤位置，外盤有收合時的小圓（半徑 200），每條開放的輻條有「中心 8/8・毒 3/6」的位置。完整的 fixture 每個角色 323 個節點、367 條邊，節點間距至少 100，邊和不相干的節點至少相距約 53.5，邊不交叉，全部在 ±2,380 內。這些常數都是初始值。
- 內容驗證：`loadContent()`（`src/data/web/index.ts`）第一次呼叫時驗證登記的內容（每個寫好中心盤的角色在每個列出它的範圍各組一次網），之後回傳同一個 `Content`；`center` 是 `null` 的角色只跑 V1 與 V4，不組網。有問題就丟一個 `ContentError`，列出全部問題，依檔案排序。檢查在 `src/data/web/validate.ts` 的 `contentIssues`：schema 與 M1 抽出的節點檢查，以及節點的 `priceFactor`（`priceFactorIssues`：有限且大於 1，schema 先擋 NaN 與 Infinity；只能放在 1 級的節點，因為一個擁有的節點只算一次；不能放在招牌攻擊上）（V1）；ID 文法與 slug（V2）；每個槽放對模板、盤的形狀與固定連線（V3，樞紐環照固定表）；登記表、`FIRST_PICK` 與角色的推導欄位（V4）；形態規則只放在招牌攻擊接得上的中心 ◆ 或 ★（V5）；規則只放在 ★、融合核心、昇華終點，或 `POLICY_RULES`、`NOTABLE_RULES` 列出的 ◆，每張網的同一個規則只在一塊盤上（V6）；外盤 ★ 的流派規則（V7）；轉移效果乘上係數後小於 1（V8）；沒有範圍組得到的融合不能有覆寫或校準紀錄（V10）；手工融合的覆寫要有規則，不能有觸發、加成或額外規則；模板融合的覆寫不能有規則（V11）；酬載與加成對得上，放到每個中心事件上都合法（V12）；從招牌攻擊走得到每個節點，外盤入口不能只經過融合節點連到（V13）；節點總數符合 gd §2.1 的公式，登記的內容是某一批做完的樣子時也符合 `BATCH_COUNTS`（V14）；敵人對照列標 ✗ 的敵人有節點回應（V18）；範圍裡的 ID 都存在（V24）。訊息寫成 `<對象> '<id>' (<檔案>): <問題>; <怎麼改>`，拼錯的名稱附上最接近的正確名稱（`zodIssueText` 把 zod 的問題也寫成這個樣子），M1 抽出的檢查保留 M1 的文字；訊息給內容作者看，不走 i18n。
- 快照：`src/data/web/snapshots/ids.txt` 是登記的每個節點 ID（排序，一行一個），`layout-<角色>.txt` 是那個角色在 `FULL_SCOPE` 的佈局（節點座標、盤的標籤與收合小圓、邊數與外框，取整數）；fixture 的一份在 `snapshots/fixture/`。兩份都由 `npm run snapshots -- --write`（`tools/content/snapshots.ts`）產生，不要手改；B1 之前登記的內容是空的，檔案也是空的。`idSnapshotIssues`（V21）確認快照裡的每個 ID 都還在，或在 `ID_RENAMES`（`src/data/web/renames.ts`，B1 前是空的）裡改名或退點（`null`），因為存檔用 ID 記配點；`layoutIssues`（V22）確認節點間距至少 90、邊和不相干的節點至少相距 40、邊不交叉，而且快照裡的節點與盤都沒有移動，新增的不算。這兩個函式吃快照的文字，不讀檔，所以模擬核心照樣是純 TS；讀檔的是工具。`npm run snapshots` 檢查兩份快照，有問題就失敗，只是過期時列出 `--write` 會改哪些檔；`--write` 只寫有變的檔，有 ID 從內容消失又不在 `ID_RENAMES` 時整份拒寫。`src/data/web/content.test.ts` 在 Vitest 裡對登記的內容跑 V21 與 V22。
- 內容檢查：`npm run content`（`tools/content/check.ts`）用驗證、測試與檢視器共用的函式，跑 C6 設計 §4.8 除了 V23（fuzz）以外的每個檢查：載入時的檢查（`contentIssues`）、每個範圍的 V9（`calibrationIssues`：每條組得到的融合都有摘要相符、狀態 ok 或有 `ACCEPTED_FAILS` 理由的校準紀錄）、每張網的 V15 與 V25、V16、V17、V19、V20，以及那份內容的快照的 V21 與 V22（登記的內容對 `snapshots/`，`--fixture` 對 `snapshots/fixture/`），有任何問題就以非 0 結束。它依範圍與角色印出摘要：每張網的節點數與範圍的總數（`FULL_SCOPE` 在登記的內容是某一批做完的樣子時對照 `BATCH_COUNTS`）、各語言缺的 key、未校準、過期與失敗的融合、買不到的節點。`-- --fixture` 改查 fixture（`src/ui/web/testing.ts` 的文字與 `snapshots/fixture/`）：fixture 沒有校準紀錄，所以 V9 回報的每條「沒有 `CALIBRATED` 紀錄」列為預期，不算問題。`-- --stubs` 替每個缺的 key 在缺它的 web JSON 檔寫一個 `TODO`，只用在登記的內容（不接受 `--fixture`）；文字寫好以前 V17 會一直失敗。
- 校準：`npm run calibrate`（`tools/content/calibrate.ts`）在程序內一條接一條校準融合（`src/meta/web/calibrate.ts` 的 `calibrateFusion`，C6 設計 §4.10）：每個寫好中心盤的角色在 `FULL_SCOPE` 的網、新存檔的帳號，以解鎖投入（`unlockInvestment`）為底，加不加核心各從第 1 波打到死（最多 72,000 tick），8 個 seed 成對比較兩者最遠前線（小數波次）上的標準血量（前線由 `probeRun` 記下的每隻敵人的下場算：被殺、漏怪或還活著；`extra` 的敵人，也就是召喚的子怪、洋蔥噴出的三角形與寶藏怪，不在 `composeWave` 的數量裡、`waveHp` 也不算，所以不記下場（C7/F12），子彈打中的 `bulletHit` 也不算漏怪；洋蔥的下場連打碎的外殼一起算，見 §4.3 的洋蔥），在 `coefRange` 裡對數二分搜尋，讓中位數是 +20 %，係數取 3 位有效數字。預設 `--stale`（沒有紀錄或摘要過期的融合），`--all` 全部，`--only <key>` 一條，`--seeds` 改 seed 數；結果照 key 排序，有變才寫回 `calibrated.ts`，印出每條的 key、種類、係數、狀態、中位數、最小、最大與區間，有狀態不是 ok 又沒有 `ACCEPTED_FAILS` 理由時以非 0 結束。B1 之前沒有寫好中心盤的角色，所以什麼都不校準，檔案不變。
- fuzz：`npm run fuzz:web`（`tools/content/fuzzWeb.ts`）在程序內跑天賦網的 fuzz（`src/meta/web/fuzz.ts` 的 `runWebFuzz`，§12）：登記的網 1,000 個 build，再加 fixture 的 100 個；B1 之前登記的內容沒有網，只跑 fixture 的。`--fixture` 只跑 fixture 的，`--builds`、`--ticks`、`--seed` 在本機改數量，`--only <build>` 照失敗訊息的重現指令重跑一個 build。CI 在 `npm test` 之後跑它（§14）。
- 匯入順序（L8）：內容的登記表、`templates.ts` 建盤函式讀的模組常數，和 `src/data/fusion/generate.ts` 在模組層算好的 `HAND_PAIRS`、`HAND_RANKS`、`EMPTY_RANKS`，都要在任何值匯入的循環之外，不然內容檔可能在 `templates.ts` 跑完前就呼叫建盤函式。`src/data/web/importOrder.test.ts` 每次清掉模組快取，先 import v3 天賦網的一個模組，再呼叫 `loadContent()`、驗證 fixture，確認每個登記表的每一項都有定義。

## 7. 平台抽象層

C9 建好的形狀（`src/platform/`，C9 設計 §1.1）：

```ts
// src/platform/platform.ts
type PlatformId = 'web' | 'steam';
interface Platform {
  readonly id: PlatformId;
  readonly storage: SaveStorage;        // read(slot) / tryRead(slot) / write(slot, text)（§8）
  readonly achievements: Achievements;  // unlock(id) / isUnlocked(id)：回傳 boolean，不丟例外
  readonly analytics: Analytics;        // track(type, fields) / flush() / exportLocal()（§9）
}
/** §9 的各 build 規則：可不可以送雲端，玩家選擇之前送不送。 */
interface AnalyticsPolicy { readonly cloud: boolean; readonly sendByDefault: boolean }
interface PlatformSetup {
  readonly savePrefix?: string;                                // 網頁版槽位的 localStorage 前綴（`?hive`）；Steam 版的檔案不看它
  readonly analytics: (policy: AnalyticsPolicy) => Analytics;  // src/app 依平台的 policy 建（Firestore 留在 src/app）
}
// src/platform/index.ts
function createPlatform(setup: PlatformSetup): Platform;       // import.meta.env.MODE === 'steam' ? Steam 版 : 網頁版
```

| 平台 | storage | achievements | analytics 的 policy |
| --- | --- | --- | --- |
| web（`src/platform/web.ts`；itch.io、試玩） | localStorage（`LocalSaveStorage`；localStorage 不能用時 `MemorySaveStorage`） | 本機記錄（`LocalAchievements`，key `bc-incremental.achievements`） | `{ cloud: true, sendByDefault: true }`（`WEB_ANALYTICS_POLICY`） |
| steam（`src/platform/steam/`；C9 的檢查版） | 檔案（`BridgeSaveStorage`，經過 preload 的 bridge，§8、§11） | Steam 啟動成功時是 steamworks.js（`SteamAchievements`），沒有 Steam 時是本機記錄 | `{ cloud: false, sendByDefault: false }`（`STEAM_ANALYTICS_POLICY`）：只進本機記錄，檢查的執行不混進試玩數據 |
| steam demo／正式版（M3） | 同上 | 同上 | M3 依 `VITE_FLAVOR` 套 §9 的表：demo 預設送、可關閉；正式版預設不送、可開啟 |
| crazygames／poki | 還沒寫 | | |

- 平台在 build 時選：`vite build`（`npm run build`）把網頁版 build 到 `dist/`，`vite build --mode steam` 把 Steam 版的頁面 build 到 `dist-steam/`。`import.meta.env.MODE` 在 build 之後是字面值，Rollup 會把另一個平台的模組整個丟掉；`src/platform/steam/` 的模組 import 時不執行任何東西。`src/platform/bundle.test.ts` 釘住兩個 bundle 的模組清單（網頁版沒有 `bcNative`，Steam 版沒有 `bc-incremental.save.`），`src/platform/imports.test.ts` 確認 `src/` 底下沒有任何檔案 import `electron`、`steamworks.js` 或根目錄的 `electron/`。
- Steam 版的頁面只能在 Electron 殼裡跑：頁面上沒有 `bcNative`，或它的版本不是 `BRIDGE_VERSION`（3），`createSteamPlatform` 就丟 `MissingBridgeError`，由 `src/app/main.ts` 的 `showFatal` 顯示。
- `src/app/main.ts` 呼叫 `createPlatform`，`savePrefix` 只在 `?hive` 時給；`openAnalytics` 只在 `policy.cloud` 時建 Firestore 的 sink，`defaultSending` 用 `policy.sendByDefault`，開發伺服器與 `?hive` 一樣不送（§9）。`openKeyValueStore` 與 `pageLocalStorage` 在 `src/platform/platform.ts`，兩個平台與 main.ts 的 analytics 共用。
- 成就 ID 是 Steam 的 API 名稱（`ACHIEVEMENT_ID`，`/^[A-Za-z0-9_]{1,64}$/`），其他 ID 一律回 `false`。目前沒有遊戲程式解鎖任何成就，M3 才接上（§11.8）。
- 沒有 `ads`（C9/F8）：portal 需要時再加回介面，`PlatformId` 也到時候才加 portal 的 ID。portal 實作在有需要時才寫（不在 MVP 必做）。
- 另一個建置參數 `VITE_FLAVOR=demo|full` 決定 demo 或正式版：demo 內容上限、analytics 預設值、願望清單按鈕都看它。`src/platform/flavor.ts` 的 `parseFlavor` 把沒設、空字串與 `full` 讀成正式版，`demo` 讀成 demo，其他值在 `vite.config.ts` 載入時就讓 build 與開發伺服器失敗。
- 願望清單按鈕只有 demo 有：選角畫面右上角、「完整版」的角色卡、天賦網上方、打完最後一波的結尾。網址由 `src/platform/storePage.ts` 的 `wishlistUrl` 組成，`utm_content` 是按鈕的位置，所以 Steamworks 的 UTM 報表看得到每個位置帶來的造訪與願望清單；demo 自己不送任何事件。頁面一律 `window.open` 這個 https 網址，Steam 殼（`electron/links.ts`）在 Steam 執行時改開 `steam://openurl/<網址>`，讓已登入的 Steam 程式顯示商店頁；沒有 Steam，或沒有程式接 `steam://` 時，開預設瀏覽器。

## 8. 存檔格式

```json
{ "v": 2, "savedAt": "2026-11-01T12:00:00Z", "game": "bc-incremental", "data": { } }
```

- JSON，不壓縮、不加密（單機遊戲，改存檔不是問題）。
- 外層 `{v, savedAt, game, data}`（`src/save/format.ts` 的 `EnvelopeSchema`）每個版本都一樣：格式改變只改 `data`，所以舊版讀到任何較新版本的存檔都是 `newer`。外層的 schema 是 strict，又在比對版本之前就跑，所以外層多一個欄位會讀成 `invalid`；這時較新的 `main` 旁邊只要有一份讀得出來的舊 `backup`，就會變成 `restored`，把較新的存檔蓋掉。
- 兩個版本、兩條讀檔流程：
  - 版本 1（`M1_SAVE_VERSION`）是 M1 的格式。M1 頁面、`?hive`、`hivePreset` 與工具用 `src/save/index.ts` 的 `loadSave`、`serializeSave`，只讀寫版本 1，不跑遷移，較新的版本（存檔 v2 也是）讀成錯誤。
  - 版本 2（`SAVE_VERSION`）是存檔 v2（docs/v3 C8 設計 §1）：帳號，加上每個角色一份進度。v3 遊戲用 `src/save/profile.ts` 的 `parseProfile`：解析 → 外層 → 版本高於 `SAVE_VERSION` 就是 `newer`，不讀資料 → 依 `v` 依序跑 `MIGRATIONS[v]` 到 `SAVE_VERSION` → zod 驗證 → 載入時的修正：改名照 `ID_RENAMES`；改名成 null（移除）或合併的節點、網上沒有的節點與不見的昇華，讓那個角色的天賦全部退還（`refundedAll`）；`legalize` 拿掉不合規則的配點，照價退還（`dropped`）；配置（`loadouts`）拿掉被移除的節點。全部退還與 `legalize` 的退還各留一則通知（`SaveNotice`），改名與配置的清理不留；版本 1 的存檔有待領取的進度時另有 `v1Waiting`。`serializeProfile` 寫出前用同一份 schema 檢查，這個 build 讀不回來的內容（例如小數的核心）丟 `SaveFormatError`，什麼都不寫。
- 三組 key：M1 頁面的 `bc-incremental.save.main`、`.backup`；v3 遊戲的 `bc-incremental.profile.main`、`.backup`（`src/platform/storage.ts` 的 `PROFILE_SAVE_PREFIX`）；`?hive` 原型的 `bc-incremental.hive.save.*`（`src/app/devFlags.ts`）。三組互不寫入，前綴也不互為前綴；v3 遊戲只在兩個 v2 槽位都是空的時候與重新開始時讀 M1 的 key（見下），`?hive` 的 key 只有 `?hive` 讀。前綴不含版本號：之後的格式在原地遷移。Steam 版的存檔是檔案，不看前綴（§7），所以那裡要第二份存檔得另取檔名。Demo build（`VITE_FLAVOR=demo`）的 v3 遊戲另用第四組 `bc-incremental.demo.profile.main`、`.backup`（`DEMO_PROFILE_SAVE_PREFIX`；只有 `src/platform/storage.ts` 的 `profileSavePrefix(flavor)` 在兩個前綴之間選，正式版照舊用 `PROFILE_SAVE_PREFIX`，從不讀 Demo 的 key），網頁版的 Demo 開啟時如果自己的兩個槽位都不存在，就把 `PROFILE_SAVE_PREFIX` 底下現有的 `main`、`backup` 原字串抄進自己的 key（一次性接手，舊 key 只讀，不寫、不搬也不刪；Steam 版不接手），抄來的存檔照常在 `DEMO_SCOPE_A` 下載入，所以範圍外的配點只會在 Demo 的複本裡全部退還，正式版的存檔不受影響。
- 兩個輪替槽位（`main`、`backup`），每局結束與選單中每 30 秒自動存檔。關分頁或重新整理（`pagehide`）時也存檔；當時如果在局中，先把這局到目前為止的碎片、核心與最遠波次計入（`Session.abandonRun`，沒有跳波補償），局數 +1，下次開啟回到天賦網。M1 頁面先讀 `main`，讀不出來改讀 `backup`，都不行就從頭開始；存檔時把 `main` 現在的內容抄進 `backup`，再寫 `main`。
- 讀取有三種結果（`src/platform/storage.ts` 的 `tryRead()` 回傳 `SaveReadResult`）：槽位的文字、空槽位（`null`，例如第一次啟動）、讀取失敗與原因。讀取失敗絕不當成空槽位，因為把讀不到的槽位當成空的再寫入，可能蓋掉最新的存檔。空的檔案或值是文字 `''`，不是空槽位，網頁版與 Steam 版都一樣（檔案開頭的 BOM 先拿掉）；Steam 版在 Windows 上遇到 `EBUSY`、`EPERM`、`EACCES`（防毒、索引或雲端同步程式暫時佔用檔案）會先重試 5 次，共等 310 ms。`read()` 保留 M1 的答案：空槽位與讀取失敗都是 `null`，Steam 版的空檔案也是，所以 M1 頁面與 `?hive` 照舊。
- v3 遊戲的槽位由 `src/app/profileStore.ts` 的 `ProfileStore` 讀寫（B1 接上頁面），每次讀取都用 `tryRead()`。`open()` 讀兩個槽位，第一個成立的就是結果：任一槽位讀取失敗 → `readFailed`，排在所有結果之前（兩個槽位都空時的匯入與 `newer` 也是），因為讀不到的槽位可能放著最新的存檔；任一槽位是較新的版本 → `newer`；`main` 讀得出來 → `loaded`；`backup` 讀得出來 → `restored`，用備份的內容重寫 `main`，`backup` 一字不變；都不行 → `unreadable`。`save()` 把上一份讀進或寫出的文字抄進 `backup`，不是 `main` 現在的內容，所以壞掉的 `main` 不會蓋掉好的備份；再寫 `main`，讀回來比對，不一樣或讀不回來就是 `failed`（localStorage 滿了或不能用時，寫入的錯誤被吞掉）。`''` 是讀不出來的存檔：`main` 是 `''`、`backup` 讀得出來時是 `restored`（蓋掉空的檔案不會丟掉任何東西），`backup` 是空的或也讀不出來時是 `unreadable`。遷移過、修正過或從備份還原的存檔在開啟時馬上寫回，所以每則通知只出現一次。通知的文字是 `save.notice.*`，`src/ui/saveNotice.ts` 把通知轉成 i18n key 與格式化好的值。
- 三種唯讀：`newer` 時可以玩，但不存檔，請玩家更新遊戲；`unreadable` 時也不存檔，直到玩家按「重新開始」（`startOver()`，只在 `unreadable` 時可以按），所以修好的版本還讀得到這份存檔；`readFailed` 時用新的存檔（`freshProfile()`）照常玩，但這次執行什麼都不寫（不還原、不匯入也不建立新存檔、不輪替），請玩家重新啟動遊戲，沒有「重新開始」，因為檔案多半沒壞，只是暫時讀不到。兩個 v2 槽位都空時，讀 M1 的槽位失敗也是 `readFailed`：這時寫進新存檔，匯入就永遠跳過了。重新開始時從新的存檔開始（M1 的存檔還在的話，再匯入一次；這裡讀 M1 的槽位失敗同樣是 `readFailed`，什麼都不寫），馬上寫 `main`；讀不出來的 `backup` 留到下一次存檔。
- M1 進度的一次性匯入：兩個 v2 槽位都是空的時候，`ProfileStore` 先讀 M1 的 `main`，再讀 `backup`，第一份讀得出來的版本 1 存檔變成新的存檔，馬上寫進 v2 的 `main`：速度、遊戲時間與局數照舊，花掉與沒花的碎片、核心連同最遠波次變成帳號的待領取進度，給第一個選的角色。M1 的 key 只讀不寫，`?hive` 的 key 不讀；之後在 M1 頁面玩的進度不會再帶過來。Steam 版沒有 M1 的存檔，不匯入。
- 設定頁提供匯出／匯入存檔字串（Base64），方便玩家回報問題（M3）。
- 每個版本至少保留一份 fixture 存檔（`tests/fixtures/`），測試確保它能遷移到最新版並通過驗證：版本 1 是 `save-v1.json` 與約一小時 M1 試玩的 `save-v1-playtest.json`，版本 2 是 `save-v2.json`。後兩份由 `tools/save/playtestV1.ts` 與 `tools/save/fixtureV2.ts` 產生（`--write` 寫檔，`--check` 只比對），不要手改。`src/save/save.test.ts` 另外釘住一份每個欄位都有值的存檔的完整文字：格式一改就失敗，直到 `SAVE_VERSION` +1、寫好遷移、加上 fixture。
- Steam 版的兩個槽位是檔案（`electron/saveFiles.ts`，C9 設計 §1.4）：userData 的 `saves/` 裡的 `main.json` 與 `backup.json`（Windows 是 `%APPDATA%\bc-incremental\saves`，各 OS 見 §11.4）。只有 main process 寫，頁面的 `BridgeSaveStorage` 透過 bridge 的同步 IPC（`bc:save:read`、`bc:save:write`，§11.1）讀寫，從不把存檔放進 localStorage，所以 `savePrefix` 在這裡沒有作用。
  - 原子寫入：先寫 `<slot>.json.tmp`（`writeSync` 到每個 byte 都寫進去）→ `fsyncSync` → `closeSync` → `renameSync` 蓋過 `<slot>.json`，macOS 與 Linux 再盡量 fsync 資料夾，所以檔案只會是舊的或新的存檔，不會只寫了一半。Windows 的 rename 遇到 `EPERM`、`EACCES`、`EBUSY` 先重試 5 次（`BUSY_RETRY_MS`：10、20、40、80、160 ms，用 `Atomics.wait` 等），和讀取一樣。寫入失敗就刪掉暫存檔、留下舊檔，回 `{ ok: false, error }`，頁面警告「Save failed」，下一次自動存檔再試。打開存檔資料夾時先建立它，再刪掉當機留下的 `*.json.tmp`；暫存檔不是 `.json` 結尾，所以 Auto-Cloud 的 `*.json` 只看得到兩個槽位。
  - 儲存層不輪替：輪替由呼叫端做（M1 頁面的 `save()` 先把 `main` 抄進 `backup`；`ProfileStore` 抄上一份讀進或寫出的文字，見上）。儲存層也輪替的話，`backup` 只會是 `main` 的複本。
  - 只有一個寫入者：userData 的 single-instance lock，加上每個呼叫都是同步的。槽位只能是 `main` 或 `backup`，一次寫入最多 8 MiB（UTF-8，`MAX_SAVE_BYTES`）。
  - `BridgeSaveStorage.read()` 保留 M1 的答案：空檔案（`''`，或只有 BOM）也讀成 `null`，所以 M1 的 `save()` 不會把空的 `main` 抄到好的 `backup` 上；`tryRead()` 照殼的答案，空檔案是 `''`。
  - 2026-11-03 Windows 的檢查：進天賦網之後兩個檔案都寫出來（各 583 B），重開時讀回存檔、直接回到天賦網（§11.6）。
- Steam 雲端存檔用 Steamworks 的 Auto-Cloud 同步 `saves/` 的 `*.json`，不需要額外程式碼；路徑在 M3 設定到 App ID 上（§11.4），App ID 480 上測不到（§11.7）。

## 9. 試玩數據

- 匿名安裝 ID（隨機 UUID，存在本機），每次開頁面另有一個 session ID，不收任何個資。每批事件帶 build（`版本+git sha`，`vite.config.ts` 注入）與語言。
- 事件（`src/app/playtest.ts`）：
  - `session_start`：局數、最遠波次、累計遊玩時間、視窗大小、目前配置。
  - `run_end`：第幾局、起始與最遠波次、時長、結束原因與死因、擊殺、漏怪、平均 DPS、最高一擊、碎片與跳波補償、累計遊玩時間、目前配置。
  - `talent_allocate`（節點、等級、流派）、`respec`（洗掉前的配置）、`feedback_open`（從哪個畫面開問卷）、`session_end`（最後停留的畫面 = 退出點、當時的局與波次）。
  - 「目前配置」= 各流派投入點數（力量的等級另計）、keystone 清單。`prestige` 等轉生做了再加。
- M1 閘門看每位玩家的總遊玩時間中位數（GDD 2.3：只有模式 A）。
- 實作：`src/platform/analytics.ts`。不用 Firebase SDK，直接打 Firestore REST API（bundle 不變大、沒有新相依）。所有事件都進本機記錄（上限 3,000 筆），開著傳送時另外排隊、批次寫入 Firestore：
  - 一批一份文件，ID 是 `{sessionId}-{序號}`。安全規則只允許新增，所以不能往同一份文件追加；寫入次數和「一個 session 一份文件」一樣是每次送出算一次。
  - 網頁試玩版：每局結束（結算畫面）、每 5 分鐘、頁面隱藏或關閉時寫入。關閉時用 `fetch` 的 `keepalive`，一次最多 40 筆事件（瀏覽器限制 64 KiB）。送失敗的批次放回佇列，下次再送。
  - 開發伺服器（`npm run dev`）不送，免得污染試玩數據。
  - Steam demo：每 10 分鐘與關閉遊戲時寫入（Electron main process 可以在結束前確實送出）。
- 各 build 的預設值：

| build | 送雲端 | 說明位置 |
| --- | --- | --- |
| 網頁試玩版（itch.io） | 預設開，可關閉 | 設定頁、itch.io 頁面 |
| Steam demo | 預設開，可關閉 | 設定頁、商店頁 demo 說明 |
| Steam 正式版 | 預設關，可開啟 | 設定頁 |

- 免費額度是每天 2 萬次寫入，超過只會寫入失敗、不會收費。估算公式：`每日寫入 ≈ 每日玩家數 × 每人 session 數 × 每 session 寫入次數`。M1 每局結束都寫一次（一局 1–3 分鐘），一個 30 分鐘的 session 約 15–25 次；陌生試玩幾十人沒問題，Next Fest 規模要先改。例：Next Fest 每天 5,000 名玩家 × 1.2 session × 約 4 次 = 2.4 萬，會超過。M3 要依實際 demo 的 session 長度重算，必要時改成抽樣（例如只送一半的安裝 ID）或拉長寫入間隔。這項列在 `MILESTONES.md` M3。
- Firestore 安全規則（`firestore.rules`，貼到 Firebase 主控台）：`playtest` 集合只允許新增，欄位固定、字串長度與每批事件數（≤ 200）有上限；不允許讀取、修改、刪除。Firebase 網頁 API key 與專案 ID 本來就公開，寫在 `src/app/playtest.ts` 的 `FIREBASE`。
- 第一局前的說明寫明會送匿名數據、可在天賦網關閉。M1 沒有設定頁，所以「傳送匿名試玩數據」開關與「匯出數據」（本機記錄的 JSON，備案）放在天賦網右側卡片；之後搬到設定頁。
- 回饋問卷：Google 表單的預先填入連結（`FEEDBACK_URL`，裡面的 `INSTALL_ID` 換成安裝 ID，問卷答案就能和事件對起來）。天賦網一直有連結；結算畫面在累計遊玩 15 分鐘後才出現。

## 10. 渲染與展示模式

- 敵人與角色都是 `Graphics` 幾何形狀；粒子用 `ParticleContainer`；傷害數字用物件池的 `BitmapText`。
- `render` 只讀 `SimState` 與 `SimEvents`；所有特效用畫面時間（wall-clock）計時，不跟模擬 tick 走，所以加速與 hit-stop 不會讓特效跟著快轉或凍結。單一畫面的特效時間上限 100 ms，切分頁回來不會一口氣播完。
- 原則：**擠的畫面少畫細節，不掉幀**。每個特效池都有硬上限，超過就丟掉新的（或換掉最舊的），不會讓畫面變慢。
- 展示模式（M2）：隱藏 UI、固定 seed、載入預設 build、腳本化鏡頭，給截圖與預告片錄影用。
- 畫面縮放：邏輯解析度固定 1920×1080（arena 單位），等比縮放加黑邊；UI 字級可以在設定中調整。

### 10.1 圖層（由下往上）

| 圖層 | 內容 | 上限 |
| --- | --- | --- |
| 背景 | 格線、地面光、暗角，快取成一張貼圖；霜晶的場地另有水晶周圍的冷光（半徑 560 的地面光，加上半徑 240 的 add 核心），三角格線在水晶 520 以內分 8 圈、越靠近越亮（`src/render/iceLattice.ts`，2026-12-12 切片圖那一輪） | — |
| 區域地面（V2） | 效果區域的地面（`src/render/zones.ts`，每個 v3 角色的局）：凍土的霜地、暴風雪（會擊中、半徑 ≥ `STORM_RADIUS` 的冰區域）的霧、內部兩道同心圈與往中心捲的風帶、焦痕的火地、毒雲（暴風雪、大範圍火地與減速圈的外圈在地板光裡），加上會擊中的區域每次脈衝的波；熔核的局跳過招牌區域（火地由 `MagmaLayer` 畫）。光暈一般混色（只染地面，暴風雪落在最密的地方、和焦痕毒雲疊在一起時各自保持顏色，不會加成一片白）；邊框、刻線與脈衝波是一個每格重畫的 `Graphics`（add），短刻線用平頭（裁定 L1）；只套狀態的區域（凍土、毒雲）不發波，每次脈衝時邊框亮一下 | 光暈 sprite 80 區域 × 8；閃光環 32 |
| 地板光（2026-12-26，add） | 技能留在地面上的光（`src/render/floorLight.ts`，每個 v3 角色的局）：熔岩彈炸開與火地底下的發光裂紋、霜晶碎裂與霜地、暴風雪底下的雪花冰紋、雷塔放電落點往外竄的電痕、蜂巢擊中處亮起的蜂格；大範圍火地、暴風雪與灼熱地帶的外圈（`auraRing.ts`）也畫在這裡 | 裂紋 26、冰紋 14、電痕 12、蜂格 20，滿了換掉最舊的；每格 12,000 點 |
| 敵人光暈（切片圖那一輪） | 每隻敵人一個同色柔光（`EnemyLayer.bodyGlow`，直徑是敵人半徑的 `BODY_GLOW_SPREAD` 3.6 倍、透明度 `BODY_GLOW_ALPHA` 0.55；中間被船身的深色底蓋住，看得到的是外框外約一個半徑的淡光），讓深色的船身從地面浮起來；一般混色，怪群再密也不會加成一片白 | 跟著敵人數 |
| 燃燒光暈（add） | 每隻燃燒中的敵人一個深橘色光暈，隨層數放大 | 跟著燃燒中的敵人數 |
| 敵人火焰（add） | 燃燒中的敵人冒出的火舌、瘟疫餘燼落地的火團，畫在怪群**下面** | 火舌 520、火團光暈 110；全場每秒最多 650 個新火舌，超過時每隻敵人按比例少噴 |
| 線段（V1） | 每個線段發射器上次判定的線：雷網的（感電的敵人之間）用連鎖閃電的青色，無人機或召喚物之間的（雷射柵欄、雷網蜂）用較冷的藍（`COLORS.droneLink`），只在畫無人機的 renderer（`?hive`）畫；只在 build 有線段發射器時建立 | 不設上限：只畫 `count` 以內的線，壓力場景最多約 250 條（全部感電時約 465 條） |
| 敵人 | 每隻一個 `EnemyView`：船身是一個 `Graphics`，深色底（黑，0.82）＋半透明填色＋實心外框（寬 max(3.5, 0.16 × 半徑)），用 tint 上色；v3 的種類與詞綴另有部件（§10.6）；菁英與 Boss 在小怪下面 | 每種敵人一個物件池 |
| 環（add） | 發光線的環（`src/render/rings.ts`）：擊殺衝擊波、瘟疫火環、熔核爆炸的雙環（兩圈圓心錯開，中間一層不均勻的光霧）、無人機著彈、雷塔放電落點；v3 另有元素護盾破裂的白環、洋蔥外殼碎裂的環 | 衝擊波 40（外殼碎裂可以換掉最舊的）；完整火環 3，再多只畫外圈（10）；著彈 24、落點 16、爆炸 16，同時超過 8 個爆炸就各畫一圈、不畫光霧 |
| 區域上空（V2，add） | 暴風雪的雪痕（每個暴風雪 44 道，沿著繞圈的路徑拉長）與霜地的閃光，蓋在怪群上面 | 640 |
| 光尾（2026-12-26，add） | 會飛的東西後面的光，畫在護盾弧之上、無人機與子彈之下：無人機與靈體最近 14 個 tick 的路徑（最長 320）、池的追蹤子彈最近 5 個 tick 的路徑（轉彎處跟著彎）、冰錐與小彈、熔岩彈沿拋物線的尾巴、斬擊線。renderer 開一個 `LightLines` 給這些圖層共用：每格在它們 `update` 之前 `begin`、全部之後 `end` | 每格 12,000 點；斬擊線 12 |
| 角色、護盾弧、投射物、射手的子彈（add） | 護盾弧與子彈只在 v3 資料建立（§10.6） | — |
| 直線子彈（V2，add） | 投射物池的直線子彈（`src/render/straightShots.ts`，每個 v3 角色的局）：霜晶的冰錐（每道是一小束冰晶：光暈、兩片側翼冰晶、主冰晶、白芯與尾巴上的星芒，後面拖一道光尾；冰柱與稜鏡的單發畫大一倍，側翼四片、光暈更大）、副彈的琥珀色小彈、其他效果的小彈依元素或來源上色；畫在投射物之上、池的追蹤子彈之下 | 512 發 × 11 sprite |
| 連鎖閃電（add） | 粗閃電（`src/render/arcs.ts`，形狀在 `bolt.ts`）：白熱的芯、紫色光暈、兩股纏在一起、往外分岔、落點噴出短分岔；每 42 ms 重抖一次，壽命 180 ms，之後最後的形狀留 260 ms，從分岔的尖端開始變冷 | 120 條，滿了換掉最舊的；同時 6 條以內全部分岔，越多分岔越少，36 條以上不分岔 |
| 特效粒子（add） | 擊殺碎片、火花、閃光、瘟疫擴散的火焰與餘燼；v3 另有擊中被擋下（`hitBlocked`）的灰色火花，與毒的泡泡（中毒的爆炸、蜂群、傳染的擴散與 V2 的毒雲） | 碎片 420、火花 360、閃光 110、火焰 520、餘燼 64、泡泡 72 |
| 掉落碎片 | 飛向角色的碎片 | — |
| 傷害數字 | 一般數字池在下，大暴擊池在最上層 | 見 10.2 |

**線段圖層**（`src/render/segmentLines.ts`，V1）：`render()` 第一次看到有線段發射器的狀態（`SimState.segments.lines` 不是空的）時才建立 `SegmentLineLayer`，放在敵人圖層正下方、敵人火焰之上（V2 的區域地面在燃燒光暈之下，所以在它下面），之後跟著 renderer 一直留著（`beginRun` 清掉線、把脈動時鐘歸 0），`Renderer.destroy()` 把它 destroy 掉（J10）；從沒畫過有線段發射器的狀態的 renderer 不會建立它，M1 頁面每一格都和之前一樣。無人機或召喚物之間的線（`'drones'`、`'summons'` 發射器）只在 renderer 畫無人機的時候畫，也就是有 `DroneLayer` 的時候（目前是 `?hive`；lead 的裁定 L2，建立圖層時給 `SegmentLineOptions.pools`），否則整個發射器跳過、不查 ID；所以回放、片段牆與沒有 `?hive` 的頁面只畫感電的線，不會在沒畫出來的無人機之間浮著線（這樣的 renderer 遇到只有無人機線的 build 照樣建立圖層，只是畫不出東西）。每一格畫每個發射器 i < `count` 的線，一個 `Graphics`、每種樣式兩道 stroke（寬而淡的光暈，加上細而亮的線芯，平頭 `cap: 'butt'`：lead 的裁定 L1，圓頭讓 Pixi 每格的三角化在約 208 條線多約 5.6 ms、約 413 條多約 10.7 ms，兩端又在敵人與無人機的中心、蓋在它們的形狀下面，平頭看起來一樣）：每一端用它的 ID 在自己的池裡找端點（兩個池都依 ID 排列，二分搜尋；ID 查找每格不配置記憶體、也不是 O(n²) 的搜尋，Pixi 照樣每格重建 `Graphics` 的路徑），端點還在就畫在它這一格的插值位置（`prev + (現在 − prev) × alpha`，和敵人、無人機圖層一樣），已經不在（死了、離開池）就畫在線存的座標，也就是判定時它站的地方；兩端都不在的線不畫，`count` 之後的舊資料不畫。一般混色、透明度適中（光暈 0.14–0.16、線芯 0.65–0.7），密的雷網不會疊成一片白；脈動只用圖層自己的畫面時間，不抽亂數。實際的每格成本（headless Chromium、軟體 GL、1920 × 1080，跑 1,200 tick 之後圖層隔格顯示與隱藏、量 `app.render()` 的中位數，兩次）：renderStress 的局（畫在 hive 的 renderer 上，中位數 208 條線）多 0.6–0.7 ms，每隻活著的敵人都感電的上限（中位數 413 條）多 0.7–0.8 ms；沒有 `?hive` 的 renderer 上的柵欄（14 條無人機線）一條都不畫，顯示與隱藏都是 0.5 ms。

**發光線**（`src/render/lightLines.ts`、`lightRamp.ts`；2026-12-26，Hoshi 給了一支 Threads 影片，要天賦樹和技能特效做成那樣的光。作者沒說他怎麼做的，這裡的做法是看畫面推出來的，畫面全部用程式畫、沒有用對方的素材）：閃電、環、地板光與光尾都是同一種畫法。一條線是一串點，每點有寬度（從暗到暗，看得到的筆畫大約是它的三分之一）和溫度（0 到 1）。`LightRamps` 把每個顏色畫成貼圖的一列：橫向是溫度、縱向是線的剖面，最熱時芯是白的、往外是本色、再往外淡進黑，變冷時先退白再變暗；貼圖的另一半是沒有白芯的光暈，寬寬地墊在線下面。`LightLines` 每格把所有的線寫進一個 mesh（`begin`，每條線 `start`、`to`…、`stop` 或 `close`，最後 `end`），所以一個圖層一個 draw call，不用模糊濾鏡也不用 bloom；超過容量的線整條不畫。常用的形狀（環、抖動環、虛線、光暈環、拖尾）在 `lightShapes.ts`，裂紋與冰紋的長法在 `veins.ts`，測試用 `testing.ts` 的 `drawnLines` 把 mesh 讀回成線。每格成本（headless Chromium、SwiftShader、1280 × 720，改前 → 改後的平均）：JS 在 renderStress 5.6 → 3.0 ms、熔核 2.8 → 1.6、霜晶 1.9 → 1.5、雷塔 3.3 → 2.8、蜂巢 2.7 → 2.0（之前每格重建 `Graphics` 的路徑）；連光柵化做完一起算，renderStress 103 → 109 ms，四個角色從少 6% 到多 14%。GPU 上的填充成本沒量到。

**天賦網的光**（`src/ui/v3/flow.ts`、`flowCanvas.ts`、`flowSprites.ts`；同一次）：兩張 canvas 夾著天賦網的 SVG。下面那張畫天空、點亮的連線與沿著連線從招牌天賦往外跑的光點；上面那張畫光點經過節點時沿著外框跑的火花，還有買下節點的瞬間：一顆光從最近的亮節點飛過去，到了就閃光、擴散一圈、噴出星點。等級越滿的連線越亮；一條分支每個節點都點滿就變成金色，連線變成兩股、在節點之間交叉，尾端的節點有慢慢轉的放射光，沿路飄金粉；融合的連線一開始就是兩股，一股一個流派的顏色。一股是一條寬窄有變化的光（在上面的那股到交叉處變粗，在下面的變細），旁邊纏一條更細的光絲；光暈先畫在四分之一大小的 canvas 再放大，所以是柔的。`flow.ts` 只算幾何（有測試），不動的部分留在第三張 canvas，鏡頭或天賦變了才重畫。畫布最多 420 萬像素、每 CSS 像素最多 2；連續慢於 40 ms 就降解析度，最低一半。減少動態時只顯示不動的那張。

**V2 圖層的每格成本**（審查時量的：headless Chromium、SwiftShader、1280 × 720，霜晶整個 `defaultOrder` 加彈幕、火與毒外盤的節點，第 30 波、seed 7，同時 30–37 個區域）：區域地面的邊框、刻線與波（每格重畫的 `Graphics`）JS 平均 1.0 ms、p90 1.8 ms，霜晶預設 build 約 0.3 ms；`ZoneLayer.update` p95 0.19 ms，`StraightShotLayer.update` p95 0.016 ms。SwiftShader 在 CPU 上光柵化，這些只是相對的量，GPU 的填充成本沒量到。`renderStress` 是預設工作量、沒有角色外觀，不建這些圖層（和構造體、`MagmaLayer` 一樣，§10.4）；要看 V2 圖層的畫面時間，可以開 `?replay=preview:ice&seconds=60&readout=1`（霜晶整個 `defaultOrder`，畫布和 renderStress 一樣填滿視窗）。

**切片圖那一輪的成本**（2026-12-12，Hoshi 照 AI 切片圖選了「四項全做」：敵人、水晶與地板、冰錐扇、暴風雪；切片圖只當內部參考，畫面全部用程式畫。同樣是 headless Chromium、SwiftShader）：霜晶預覽每格 JS 中位數約 1.6 → 1.8 ms；renderStress 的 30 秒讀數 529 → 462 格（約 −13%），多出來的幾乎都是 255 隻敵人的光暈填充（第一版直徑 4.6 倍、透明度 0.45 時約 −20%）。背景的冷光與亮格線快取在貼圖裡，每格不花成本。敵人光暈在 `EnemyLayer` 裡，所以 renderStress 量得到；GPU 上的填充成本沒量到。

畫布之上是 DOM 的 HUD（`src/ui`）。燃燒的敵人：火焰與光暈在下、敵人的外框與原本的顏色在上（燃燒只讓 tint 偏橘 6–20%），暗色底讓形狀在亮的特效上仍是清楚的剪影；火焰的強度在 4 層封頂（`eternalFlame` 沒有層數上限，畫面不跟著無限放大）。同一個畫面死掉的敵人越多，每一隻的白色爆心越暗、碎片越少，怪群一起死時不會變成一團白光。瘟疫火環的火舌從同一點出發會疊加，所以用半透明的橘色起頭，火環中心不會是一片白。

### 10.2 傷害數字

- **字級**：依「這筆傷害 ÷ 本局一般擊中」的 `log10` 放大（本局一般擊中 = 招牌攻擊的基礎傷害 × 擊中類傷害倍率，由 `src/app/typicalHit.ts` 的 `typicalHitOf` 算，session 與回放（§10.4）傳進來，角色局連角色的規則一起編譯；基礎傷害和招牌攻擊的酬載算得一樣，是 `values.damage` × 第 0 個發射器的 `damagePct`，雷塔的三相雷再乘 `ArcParams.damageMult`），每種數字都有低上限（arena 單位，一般擊中的基準是 22）：

| 數字 | 基準字高 | 每 10 倍 | 上限 |
| --- | --- | --- | --- |
| 一般擊中 | 22 | +30% | 約 29（1.3 倍） |
| 連鎖 | 20 | +30% | 約 26 |
| 燃燒 | 16 | +25% | 22 |
| 大暴擊（發光字型、彈出） | 30 | +12% | 約 35（1.6 倍；彈出最高點 ×1.12，約 1.8 倍） |
| 小暴擊（一般字型、暴擊黃） | 24 | +10% | 約 28 |

- **大暴擊的預算**：同時最多 6 個大暴擊彈出；超過的暴擊改用一般大小、暴擊顏色的小暴擊。暴擊閃光也跟著分級：大暴擊有星芒、光暈、衝擊環，小暴擊只有小星芒與火花；閃光大小在超過一般擊中 10^1.5 倍後不再變大。
- **上限**：一般數字池 80 個，其中一般擊中 40、連鎖 30、燃燒 30、小暴擊 18；超過就不顯示新的。
- **合併**：同一隻敵人、同一種數字，在 220 ms 內的新傷害加到原本的數字上（數字跳一下），不再疊出「84.384.3」。燃燒另外先在 `BurnTally` 依敵人累計 380 ms 才顯示一次，敵人死亡時立刻顯示。
- **錯開**：新數字先試原位，再試上方、下方、上方兩格、左右各一格，找不到不會蓋住其他數字的位置就不顯示（暴擊也一樣，閃光照放）。上下相鄰的數字最多重疊 5%（只有外框碰到）；左右相鄰的數字之間一定要留約字高五分之一的空隙，不然兩個數字會黏成一個（「84.384.3」）。
- **壽命**：一般擊中與連鎖 650 ms、燃燒 600 ms、大暴擊 760 ms、小暴擊 560 ms；數字池越滿，新數字的壽命越短，滿載時少 45%。
- **避開 HUD**：HUD 的範圍以螢幕像素定義（對照 `src/ui/style.ts`：左上波次區 280×136、上方 84 高的生命條與資源列、右下 240×92 的速度按鈕），每次縮放時換算成 arena 單位。數字整段上飄的路徑都不能進入這些區域：靠上緣的往下推、右下角的往上推，左右不超出 arena。
- 實作：`src/render/damageNumbers.ts`（物件池與動畫）、`src/render/numberLayout.ts`（字級、壽命、HUD 區域、錯開，純函式，有測試）。

### 10.3 畫面震動與 hit-stop 的預算

- **畫面震動**（`src/render/shake.ts`）：trauma 模型，位移 = 14 × trauma²（arena 單位），每秒衰減 3.2。每次震動指定一個天花板，小的震動不能把 trauma 推過它：
  - 暴擊：至少是一般擊中的 2 倍才震，0.24 + 每 10 倍 0.2，天花板 0.55，兩次之間至少 300 ms。
  - 菁英擊殺 0.55（天花板 0.75）；Boss 擊殺 1.0。
- **hit-stop**（`src/app/loop.ts` 的 `HitStop`）：停頓期間模擬時間只走 10%，特效照常播放。單次最長 80 ms（重疊的請求取長的、不疊加），少於 15 ms 不理；停完 200 ms 內不接受新的（除非比剛結束的那次長）；總量有預算：存量 160 ms，每 1 ms 畫面時間回補 0.08 ms，所以不管請求多頻繁，停頓不會超過遊玩時間的 8%。
- **誰會請求 hit-stop**：
  - 菁英擊殺 55 ms、Boss 擊殺 80 ms。
  - 暴擊（`src/render/critStop.ts`）：要同時符合三個條件——至少是一般擊中的 20 倍；至少是本局「平常暴擊」的 2 倍（平常暴擊是對數空間的移動平均，每次暴擊權重 0.25，開局從一般擊中算起）；距離上次暴擊 hit-stop 至少 2.5 秒。長度 30 ms，每多 10 倍加 30 ms，最多 60 ms。
- **為什麼這麼少**：GDD §3.2 原本寫「暴擊帶短暫 hit-stop」（已改成和這裡一致）。冷靜狙擊每第 3 次攻擊整波必定暴擊，試玩用的暴擊 build（冷靜狙擊＋刺客等）每發暴擊約是一般擊中的 25 倍，原本的門檻（約 4 倍、冷卻 0.7 秒）讓每波暴擊都停一下，任何速度下每 0.7 秒卡一次。現在暴擊 hit-stop 是稀有的強調：同一局的暴擊大小幾乎固定，實際上只有開局第一個夠大的暴擊會停一下，之後只有遠大於平常的暴擊才會；暴擊的手感改由數字彈出、閃光與震動負責。
- 減少動態（`reducedMotion`）會同時關掉震動與 hit-stop。v3 頁面的設定面板（`src/ui/v3/settings.ts`）可以隨時切換：`GameLoop.reducedMotion` 與 `Renderer.reducedMotion` 立刻生效，正在進行的停頓與震動直接結束。選擇照裝置存在 `bc-incremental.motion.reduced`（`src/app/v3/prefs.ts`，不進存檔）；這台裝置還沒選過時跟著系統的 `prefers-reduced-motion`。M1 頁面仍是 `src/app/main.ts` 的常數。

### 10.4 回放與它的可決定性（C10 設計 §1.7、§2.5）

- `src/app/replay/`：把一局 seeded 的局（build、seed、起始波次）用遊戲的 renderer 畫在自己的畫布上，給融合牆與 PR GIF（C10.5b）、B1 的選角卡、B5 的開發用開局選項與畫面時間量測。`createReplay(host, spec, options)` 回傳 `ReplayHandle`（`play`、`pause`、`step`、`seek`、`frameStats`、`destroy`）；`resolveReplayBuild` 把 build（照順序的購買、`defaultOrder` 的前幾個、融合的解鎖投入加上核心，或預設的工作量 `renderStress`）解成天賦網、進度與一局的設定，B5 的開發用開局選項也用它。
- **頁面**：`?replay=` 的值是 `renderStress`、`preview:<角色>`、`gif:<角色>` 或 `clip:<角色>.<外盤>`（空的 `?replay=` 和沒有一樣，開的是遊戲），可以再加 `&seed=`、`&wave=`、`&seconds=`（片長，1–60 的整數，n × TICK_RATE 個 tick；沒有就是各形式自己的：`gif:` 15 秒、`clip:` 3 秒、`preview:` 10 秒、`renderStress` 1,500 tick，循環與否不變）、`&width=`、`&fixture`（`fixtureContent('B5')`，B1 登記內容之前用）、`&step=1`（把 handle 掛在 `window.__replay`，給擷取用）、`&fps=`（step 模式每格走 TICK_RATE ÷ n 個 tick，n 是 60 的因數；沒有的話 `gif:` 每格 2 tick、也就是 30 fps，其他每格 1 tick）與 `&readout=0|1`（`renderStress` 預設 1，其他預設 0）。沒有 `&width=` 時畫布填滿視窗，視窗大小穩定後重建：每次重建接在上一次之後，destroy 上一次建的 handle，所以每個 handle 只 destroy 一次、最後一次的大小為準；`destroy()` 第二次呼叫不做事（C10.5b，H9）。`main.ts` 讀到 `?replay=` 就 lazy import `./replay/route`，不呼叫 `main()`：回放是自己的 chunk，M1 頁面與 `?hive` 不會載入它。回放頁不寫 storage、不送試玩事件、不呼叫平台 API，所以 Steam 殼可以用 `--bc-replay=renderStress` 開它（`npm run fps:steam`）；`tools/sheets/replaySmoke.ts` 在頁面上檢查這些，`src/app/replay/isolation.test.ts` 檢查回放載入的模組。
- **可決定性**：step 模式的每一格只由 build、seed、起始波次與 tick 決定。模擬本來就 seeded、固定 timestep；renderer 的特效從自己的 `RenderRandom`（`src/render/random.ts`）抽亂數；一個回放只用一個 renderer，每次（重新）開始給它一串用 `renderSeed`（預設 `deriveSeed(seed, 'render')`）播種的新亂數，再呼叫 `Renderer.restart`：`beginRun` 之外，把動畫時鐘（玩家旋轉、敵人旋轉與閃爍）歸零，傷害數字的格子照建立的順序發，畫出來和新建的 renderer 一樣，又不必每次重做材質（M1 頁面與 `?hive` 只呼叫 `beginRun`）；每格的特效時間是 `frameTicks × 1000 / TICK_RATE`、alpha 1，hit-stop 不作用；`Application` 不自己 render（`autoStart: false`），第一格等 `document.fonts.ready`。暖身的 tick 只模擬、不畫。`seek(t)` 重建整局、暖身、再走到 t，和從頭一格一格走一樣。play 模式走同樣的 tick，特效用畫面時間；循環的片段每次重來都是同一局、同一串亂數。一局在暖身期間就結束的話沒有片段可放，循環的片段也停在片段的 tick 0、不再重來，和不循環的一樣；renderer 照樣畫每格的特效時間，所以畫面會動、這一局不會往前（C10.5b 的 H11；C10.5a 原本每個 tick 都重建一次）。M1 頁面與 `?hive` 不給 `random`，renderer 照舊用 `Math.random`；`src/render` 除了 `random.ts` 的預設值以外不讀 `Math.random`、`performance.now` 與 `Date.now`（`src/render/random.test.ts` 用 grep 擋）。
- **renderStress**（`presets.ts`）：impl §6 的畫面壓力場景，壓力 v4 的工作量（`stressData()`、`stressStats()`，從第 30 波起；24 架無人機與 8 座砲台、熔核的區域來源、雷網全開）加上 `grants` 的光環（`auraRadius` 160、每第 4 次脈衝 × 4）、兩圈各 4 顆的環繞球，與一隻不動、不死、身上約 500 層毒的 Boss。它在 `src/app` 用 `src/sim/testing.ts` 的 export 與本地的授予組出來，不 import bench.ts；`tools/balance/bench.test.ts` 把它釘在 bench 的 stress v4 上。暖身 300 tick、片長 1,500 tick、循環。B1 接上構造體之前 renderer 畫的是 M1 的中心：召喚物、環繞球與光環只計數、不畫。
- **畫面時間量測**（`readout.ts`，`renderStress` 預設打開）：play 模式的 rAF 間隔，暖身 5 秒後量 30 秒；量的時候面板顯示 `measuring <秒> / 30 s`，改視窗大小、切換全螢幕或頁面隱藏再顯示都從頭量；量完留下 `bc-incremental fps v1` 到 `end fps` 的區塊（「Copy」按鈕與唯讀文字框）。判定：p95 ≤ 20 ms，而且超過 25 ms 的格 ≤ 1 %。`page` 在 `file:`（Steam 殼的 `loadFile`）是 `steam`，其他是 `web`。面板是英文的開發用文字，不走 i18n（和 viewer.html 一樣）。Hoshi 在 C9 的 Steam 檢查用 `npm run fps:web`（`vite build` 再 `vite preview --port 4173 --strictPort`，開 `http://localhost:4173/?replay=renderStress`）與 `npm run fps:steam` 量自己的電腦；container 的 SwiftShader 不是 GPU，量不到真的 60 fps。

### 10.5 片段牆與 PR GIF（C10 設計 §2.6）

- **片段牆**（`clips.html`、`src/app/clips.ts`）：開發用頁面，和 `viewer.html` 一樣只在 `npm run dev` 開（`/clips.html`），不進 build。預設放做好的角色（中心盤寫好的）的模板融合，`template` 與 `templateOverride`（impl:569：模板融合的審查是片段牆）；`?all` 放全部融合，含手工融合；`?fixture` 用 `fixtureContent('B5')`（B1 登記熔核之前，登記內容沒有做好的角色，牆是空的，頁面會說明）。每頁 `WALL_PAGE_SIZE`（12，初始值）格，每格是自己的回放 `createReplay(格子, fusionClipSpec(key), { width: 320, height: 180, mode })`：融合的解鎖投入加核心，從 `CLIP_WAVE` 起、seed `REPLAY_SEED`、3 秒循環；格子下面標 key、kind、校準狀態與中位數（`content.calibrated`，沒有就寫 `uncalibrated`）。翻頁先等正在建立的那頁建好，destroy 它的每個 handle，再建下一頁（H9），所以一頁最多 12 個 WebGL context，低於 Chromium 一個 renderer 程序同時 16 個的上限，還留空間給頁面自己的（G13）；每格有自己的 `Application`，不在活著的 `Application` 上換 `Renderer`（J10），翻頁不漏資源。`?step=1` 把 `window.__clips`（`ready`、`pages`、`page(n)`、`step(frames)`）掛出來給擷取用：`step` 讓這頁每一格都走 frames 格，每格 TICK_RATE ÷ GIF_FPS = 2 tick。頁面文字是英文的開發用文字，不走 i18n（和 viewer.html 一樣）。片段循環重來時要在一格內重新模擬暖身，所以播放中的牆每次循環會頓一下。
- **PR GIF**（`npm run gif`，`tools/sheets/gif.ts`）：`--character <c>` 擷取 `/?replay=gif:<c>`（c 的整份 `defaultOrder`，從 `GIF_WAVE` 第 28 波起 15 秒，impl:546 的「約第 30 波」，也是行銷素材；B1 的 seed 1 探針上，熔核的整份預設順序從第 28 波撐到第 31 波，從第 30 波、也就是 Boss 波冷開局則不到 7 秒就死；選角卡的 `preview:<c>` 也是整份 `defaultOrder`、從 `PREVIEW_WAVE` 第 28 波起）；`--fusion <c>.<o>` 擷取 `clip:<c>.<o>`（從 `CLIP_WAVE` 起），手工融合的 GIF（impl:569 的「GIF；Hoshi 每條玩 5 分鐘」）。`--wave <n>` 讓兩者都改從第 n 波起：頁面自己的 `&wave=`（1 以上的整數），頁面不收的波次是指名 `--wave` 的錯誤。兩者都加 `&wave=`、`&seconds=`、`&fps=`、`&width=` 與 `&step=1`（`--fixture` 再加 `&fixture`）。Vite dev server 加 headless Chromium（capture.ts 的 SwiftShader 參數，deviceScaleFactor 1），每格 `window.__replay.step(1)`，再把畫布的 PNG 存成 `<out>/frames/<名稱>-<fps>fps/` 的 `0000.png` 起：格數是秒數 × fps、每格 TICK_RATE ÷ fps 個 tick（30 fps 是 2 tick），最後一格就是片段的最後一個 tick，擷取中間不會碰到循環重來。ffmpeg 先 `palettegen=stats_mode=diff`、再 `paletteuse=dither=bayer:bayer_scale=5` 做 GIF；MP4 用 `libx264 -pix_fmt yuv420p -crf 23 -movflags +faststart`，取第一次擷取（`--width`、`--fps`）。GIF 上限 `GIF_MAX_BYTES`（9.5 MB，以 9,500,000 位元組計，初始值；GitHub 的 10 MB 不論是 10^7 位元組還是 10 MiB 都在它之上）：依序試 640 px 30 fps、480 px 30 fps（ffmpeg 用 `scale=480:-1:flags=lanczos` 縮同一批格，畫面不變）、480 px 20 fps（用 `&fps=20` 重新擷取、每格 3 tick；ffmpeg 的 fps 濾鏡會把 30 fps 每三格丟一格，畫面會頓），第一個不超過上限的就停；三階都超過就附 MP4，輸出裡寫明。用其他參數時，不比前一階小的階會跳過。`--max-bytes` 是開發用的上限參數（`1` 會走完每一階）。PATH 上沒有 ffmpeg 就說明並以 1 結束，什麼都不啟動；不論成功或出錯，dev server 和瀏覽器都會關掉。
- **片段牆的擷取**（`npm run clips`，`tools/sheets/clips.ts`）：同樣的 dev server 與瀏覽器開 `/clips.html?step=1`（`--all`、`--fixture` 就是牆的 `?all`、`?fixture`），每頁擷取片段的 3 秒：90 格，每格 `window.__clips.step(1)`（2 tick）再截整面牆（含標籤），用 gif.ts 的 ffmpeg 參數做成 `<out>/wall-<n>.gif` 與 `wall-<n>.mp4`，大小就是牆的大小（每列 4 格，寬 1320 px，高度是偶數，yuv420p 需要）。手工融合的 15 秒 GIF 走 `gif.ts --fusion`，不在這裡。牆是空的就說明並以 1 結束。
- 兩個工具只把檔案寫到 `--out` 下（預設 `out/gif/`、`out/clips/`），不連網、不上傳、不用 `gh`（L9，見 §14）；畫格留在 `<out>/frames/` 給重新編碼，二進位檔不進 git。B1 之前 fixture 的局會提早結束（H10）：`gif:` 的局沒有購買，暖身後不到 1 秒就結束，之後的格局面不動、只有動畫還在走；融合片段提早結束就循環（`clip:fire.ice` 跑不到 1.5 秒就結束）。這時的擷取時間是範圍的風險 R16（「C10.5 的第一段 15 秒 GIF 擷取超過幾分鐘」）的讀數，檔案大小不具代表性。
- **冒煙測試**：`tools/sheets/replaySmoke.ts` 也開 `/clips.html?fixture&step=1`：第 1 頁 12 格 320 × 180 px，翻五次頁（2、3、1、2、3），牆上的格子都沒有失去 WebGL context（沒有 `webglcontextlost`、`isContextLost()` 都是 false、Chromium 沒有警告 context 太多），被 destroy 的格子每個都釋放了 context（`WEBGL_lose_context`）。

### 10.6 v3 的敵人、詞綴與初次登場橫幅（C7 設計 §2.9）

- **外形**（`src/render/enemyShapes.ts`、`src/render/enemyView.ts`，C7.8）：每隻敵人是一個 `EnemyView`：船身（`HULLS`，每個 `EnemyShape` 一個繪製函式）、M1 的內標記與 Boss 環，再加上 v3 的部件；`EnemyLayer`（`enemies.ts`）照舊管物件池與移動。M1 的五種形狀在 2026-12-12 切片圖那一輪改成較實的外觀（深色底 0.82、外框加粗、內標記 0.45，方塊從 #5b6cff 提亮成同色相的 #6f8fff），Boss 環、血條、核心與特效畫得和之前一樣（`enemyView.test.ts` 逐筆比對 M1 的船身與 Boss 環），C7.1 的 `SIDES` 佔位換成七種 v3 外形：盾兵是圓形，加一個朝向中心的半圓盾（`SHIELDED` 時才有）；再生者是會脈動的十字；衝刺者是細長的菱形、朝向中心，`CHARGING` 時染紅（`COLORS.enemyCharge`）；射手是朝向中心的梯形；召喚者是空心環，三個小三角形在碰撞半徑外繞著轉；寶藏怪是小的金色菱形加光暈，是 gd:1040 唯一的顏色例外，`FLEEING` 時光暈變亮（Pixi 會把容器的 alpha 截在 1，所以光暈平常的 alpha 是 `GLOW_REST_ALPHA`，逃走時最亮的一下剛好是 1）；洋蔥是三層同心外殼，照 `layersLeft` 一層一層消失。視圖依 `enemy.radius / def.radius` 縮放，所以增殖的子怪（`MULTIPLY_RADIUS`，0.7）整隻跟著縮小；詞綴符號與守護環反向縮放，大小不變。
- **詞綴**：菁英頭上一排白色的幾何符號（gd:703，沒有顏色），照 `AFFIX_IDS` 的順序從紀錄的 `affixes` 位元讀：迅捷是雙箭頭、堅甲是板、再生是十字、守護是弧、增殖是兩個方塊、狂暴是尖刺、元素護盾是菱形外框、冰霜是六條輻線。元素護盾在 `defence & WARDED` 時多一層細的白色外殼，清掉時外殼就消失，`wardBroken` 時彈出一個白環；守護在敵人底下畫一圈淡淡的環，半徑是模擬的 `GUARD_RADIUS`（`src/sim/systems/affixes.ts`，不另寫一個數字）。
- **其他 v3 畫面**（`renderer.ts`；子彈與護盾弧的圖層只在 v3 資料，也就是 `data.waves.v3` 存在時建立）：射手的子彈（`src/render/bullets.ts`，紅色光點加拖尾，拖尾方向讀 `BulletViewState` 的 `prevX`、`prevY`；模擬在同一個 tick 射出並移動子彈，所以圖層照 ID 記住每顆子彈第一次畫出時的 `prevX`、`prevY`，也就是槍口：第一格沒有拖尾，之後拖尾從那裡長出來，最長 `BULLET_TRAIL_LENGTH`（44），不會從射手背後穿出來）；角色的護盾弧（`src/render/shieldArc.ts`，讀 `PlayerState.shield`，從上方往兩邊長，最大生命的 30%（霜甲的上限，gd:110）是滿圈，`shieldAbsorbed` 時亮一下）；`hitBlocked` 的灰色火花；`onionLayer` 的外殼碎裂環。擊殺的等級由 `killTier`（`src/render/killTier.ts`）決定，讀 `boss`、`tough` 旗標，不比對 ID；核心的受擊閃光經過 `CoreHitFilter`（`src/render/playerHits.ts`）：護盾整個吸收的接觸或子彈（緊跟在 `shieldAbsorbed` 後面、`damage` 為 0 的 `playerHit` 或 `bulletHit`）不閃。M1 的局沒有這些輸入，M1 頁面每一格都和之前相同（C7.8 的 RENDERM1 比對 `?replay=renderStress` 的畫布）。新加的大小、透明度與時間都是附一行理由的具名常數。燃燒的光暈與火舌（`enemies.ts`）讀畫面那一格（`SimState.tick`）還在燒的層數 `liveBurnStacks`（`src/sim/ailments/records.ts`：沒結束的燃燒紀錄，或 eternalFlame 的燃燒環在 `burnRingEnd` 之前的層數），不讀 `enemy.burnStacks`：敵人同時有燃燒紀錄和環（燃燒加中毒）時，持續傷害那一步的環重算會把它寫成 0，燃燒卻還在扣血（Q10，Hoshi 選 (A)：模擬不動，只改畫的地方）；大小改讀視圖的半徑（`enemy.radius`，M1 的敵人和 `def.radius` 相同）。
- **初次登場橫幅**（`src/ui/banner.ts`、`src/ui/bannerView.ts`；lead 的裁定 L7）：一種敵人第一次 `enemySpawned`、而呼叫端還沒看過它時，畫面上方滑出一行 `banner.enemy.<id>`（數字從那個種類的 `behaviour` 讀，調數值不會讓文字過時），2.5 秒（`BANNER_MS`，畫面時間）後收起，不暫停：橫幅只讀事件與畫面時間，沒有自己的迴圈，模擬的 tick 照走。看過與否以帳號為單位（L7），不是每局：呼叫端傳入已看過的集合，每個第一次看到的種類（M1 的種類也算）都回報給呼叫端記錄（B1 的角色頁用 C8.2 的 `account.seenEnemies` 與 `recordSeenEnemies`）。只有 v3 波次會出的七種有那一行（`BANNER_KEYS`）。同一個 tick 出現好幾種新的，照出現的順序排隊、一次一行，中間隔 `BANNER_GAP_MS`（350 ms，初始值）。C7.8 只把它接在 `?enemies`：沒有角色頁，也沒動存檔。
- **`?enemies`**（`src/app/enemies/`）：開發用頁面，`devFlags.ts` 讀 `?enemies`（有沒有值、有沒有 `?hive` 都一樣），`main.ts` 照 `?replay` 的做法 lazy import `./enemies/route`，是自己的 chunk，M1 頁面與 `?hive` 不會載入它（`?replay=` 同時存在時開回放）。它在 `characterGameData()` 上跑一局波次不出敵人的局（seed 1，特效的 `RenderRandom` 用 seed 2）：第一個 tick 在角色上方一排放每種 v3 敵人（照 `ENEMY_IDS` 的順序）、下方一排放每個詞綴各一隻六角菁英，中間是剩兩層與一層外殼的洋蔥、一對增殖子怪與三個詞綴的菁英；全部不動、不死，位置讓每個行為都看得到（衝刺者一開始就蓄力變紅、射手開火、召喚者叫出三角形、寶藏怪繞 8 秒後逃走、守護旁邊的菁英在環內）。角色用 M1 的基礎屬性，每 3 秒補一次 20% 的護盾。每 20 秒（`GRID_LOOP_SECONDS`）重開一局；橫幅每次載入頁面給一個新的空集合，重開不會再顯示。標籤是英文的開發用文字，不走 i18n（和 viewer.html 一樣），只有橫幅的 key 是真的。頁面不寫 storage、不送試玩事件、不呼叫平台 API（`src/app/enemies/isolation.test.ts` 檢查它載入的模組，`tools/sheets/enemiesSmoke.ts` 在頁面上檢查）。`&step=1` 把 `window.__enemies`（`canvas`、`tick`、`step(n)`）掛出來給擷取用，每格一個 tick、解析度 1。
- **擷取**：`tools/sheets/capture.ts` 也拍 `?enemies`（`--only constructs|enemies` 只拍其中一個）：第 20、300、600 格的整個 arena（1:1，deviceScaleFactor 1）、第 300 格兩排的特寫，以及 `&lang=zh-TW` 的第一行橫幅；PNG 寫到 `--out`，二進位檔不進 git。

## 11. Electron 與 Steam（C9 的技術檢查）

Steam 版是同一份頁面（`vite build --mode steam` → `dist-steam/`，§7）加上 Electron 殼（`electron/`，由 `vite.electron.config.ts` build 成 `dist-electron/main.cjs` 與 `preload.cjs`），透過 steamworks.js 跟 Steam 溝通。C9 只從原始碼跑（`npm run electron`、`npm run steam:check`，§14），還沒打包；App ID 是 Steam 給所有人測試用的 480（Spacewar，`electron/steam.ts` 的 `SPACEWAR_APP_ID`），不必等 Steam 上架費。Electron 44.8.0 與 steamworks.js 0.4.0 都是 `package.json` 的 exact devDependencies。沒有 Steam 時遊戲照常玩：存檔照樣寫檔案，成就記在本機（`LocalAchievements`）。

### 11.1 殼與 bridge

- **視窗**：`webPreferences` 明確寫 `preload`（`dist-electron/preload.cjs`）、`contextIsolation: true`、`sandbox: true`、`nodeIntegration: false`；1280×800，選單列隱藏。全螢幕與否記在 userData 的 `window.json`（`electron/windowState.ts`；在 `saves/` 外面，所以 Auto-Cloud 不會同步到別台電腦），視窗開啟時就照它；沒有檔案時 demo 與正式版全螢幕、dev 是視窗。F11 與 Alt+Enter 在 `before-input-event` 切換（頁面收不到這兩個鍵），設定面板透過 bridge 切換；`enter-full-screen`／`leave-full-screen` 寫檔。demo 與正式版（macOS 以外）沒有應用程式選單：按 Alt 不會叫出選單，也沒有重新載入、開發者工具與縮放的快捷鍵。`will-navigate` 一律擋下；`setWindowOpenHandler` 拒絕所有新視窗，`https:` 的網址改用瀏覽器開；權限只給 `clipboard-sanitized-write`（檢查模式的「Copy report」用）。
- **preload**（`electron/preload.ts`，sandbox 裡的 CommonJS，只 `require('electron')`）在頁面之前跑，用 `contextBridge.exposeInMainWorld` 在頁面放一個凍結的 `bcNative`（`NativeBridge`，`src/platform/steam/bridge.ts`；頁面與 preload 共用這個只有型別與常數的模組）：`version`（`BRIDGE_VERSION`，3）、`steamInfo()`（`ShellInfo`）、`storage.read(slot)`／`write(slot, text)`、`achievements.unlock(id)`／`isUnlocked(id)`、`window.isFullScreen()`／`setFullScreen(on)`／`quit()`，只有 `--steam-check` 時多一個 `check`（§11.5）。這就是最小 API：`storage`、`achievements`、`steamInfo`，加上 bridge 版本 3 給設定面板的 `window`（全螢幕與離開遊戲）。每個函式只把宣告的參數送到自己的 channel，頁面拿不到 `ipcRenderer`、可以指定 channel 的函式或監聽器。bridge 版本 2 把存檔的讀取以 `SaveReadResult` 傳回頁面（§8），讀取失敗不會變成空槽位。
- **channel**（`electron/channels.ts`）全部用 `ipcRenderer.sendSync`：頁面的 `SaveStorage` 是同步的，而 `pagehide` 時只有同步呼叫做得完（C9/F16）。`bc:info`、`bc:save:read`、`bc:save:write`、`bc:ach:unlock`、`bc:ach:is-unlocked`、`bc:window:is-full-screen`、`bc:window:set-full-screen`、`bc:window:quit`；檢查模式另有 `bc:check:clear`、`bc:check:overlay`、`bc:check:saves`、`bc:check:show-saves`、`bc:check:report`、`bc:check:errors`。
- **main process 這一半**（`electron/ipc.ts`）：`createHandlers` 是純函式；`registerSync` 在 `finally` 裡一定設定 `event.returnValue`，沒設的話頁面的 `sendSync` 會一直等下去。只信任遊戲視窗的 main frame，而且頁面要是 `dist-steam/` 裡的 `file:` 網址（`isGamePage`）。其他來源，或 handler 丟例外，拿到那個 channel 的 fallback（不信任的來源連 handler 都不跑）：`bc:info` 是 `null`；讀檔是讀取失敗 `{ ok: false, error: 'bc:save:read failed' }`，絕不是空槽位；寫檔是 `{ ok: false, error: 'bc:save:write failed' }`；成就是 `false`；全螢幕的兩個是 `false`，離開是 `null`（`set-full-screen` 的參數不是布林值時不切換，回傳目前的狀態）；清單是 `[]`；報告是 `{ ok: false, where: 'bc:check:report failed' }`。參數都先檢查：槽位只能是 `main`、`backup`，存檔 ≤ 8 MiB，成就 ID 要過 `isAchievementId`，overlay 的頁面只能是 `achievements`、`friends`，報告 ≤ 64 KiB；不在檢查模式時，`bc:check:*` 只回 fallback。
- **Steam**（`electron/steam.ts`）：`startSteam` 載入 steamworks.js 並 `init(480)`。失敗是狀態（`SteamStatus` 的 `stage: 'load' | 'init'` 與錯誤），不是例外；每個成就呼叫先檢查 ID，丟例外當成 `false`。`init` 讓 steamworks.js 每秒跑 30 次 `runCallbacks`。
- **錯誤**：渲染程序的錯誤（`console-message` 的 error、`preload-error`、`render-process-gone`、`did-fail-load`）進一個 50 筆的環狀緩衝（`RecentErrors`），同時以 JSON 字串印到終端機（`[renderer] …`）；檢查的報告只寫筆數。
- **殼自己的參數**（`electron/args.ts`）：`--steam-check`（檢查模式）、`--bc-user-data-dir=<絕對路徑>`（冒煙測試的暫存 userData）、`--bc-overlay-switches`（沒有 Steam 也加上 overlay 的參數，給冒煙測試）、`--bc-replay=<spec>`（C10：頁面用 `?replay=<spec>` 開，spec 只能有英數字、`:` 與 `.`，`REPLAY_SPEC`）。其他 `--bc-*` 參數與不接受的值各在終端機印一行，然後忽略。

### 11.2 啟動順序（`electron/main.ts`）

app 準備好（`app.whenReady()`）之前：

1. 讀殼的參數（`parseShellArgs`）。
2. userData：appData ＋ `bc-incremental`（`APP_FOLDER`），或 `--bc-user-data-dir`。先建資料夾，再 `app.setPath('userData', …)`（資料夾不存在時 `setPath` 會丟例外）。
3. `app.requestSingleInstanceLock()`：鎖在 userData 裡，拿不到就結束，所以存檔只有一個寫入者；第二個實例只會把第一個的視窗叫到前面。
4. 在終端機印出被忽略的參數。
5. Steam：從 app 的 `package.json` 延遲 `require('steamworks.js')`（失敗是 `stage: 'load'`），`init(480)`（失敗是 `stage: 'init'`；花的時間是 `initMs`），成功之後才呼叫 `electronEnableSteamOverlay()`（§11.3）。終端機印 `Steam: connected (app 480, <語言>, <n> ms)` 或 `Steam: NOT connected (<stage>): <錯誤>`。
6. 打開存檔資料夾（`openSaveFiles`，§8），建錯誤的環狀緩衝，註冊每個 channel。`window-all-closed` 在每個 OS 都結束程式。

準備好之後：設定兩個權限 handler；`dist-steam/index.html` 不存在就 `dialog.showErrorBox`，以 1 結束；建視窗，`loadFile(dist-steam/index.html)`（只有接受的 `--bc-replay` 會帶 `?replay=`）。

從不呼叫 `restartAppIfNecessary`（這是從終端機跑的開發版）與 `disableHardwareAcceleration`（會讓 overlay 失效）。

### 11.3 overlay 的兩個 Chromium 參數

- steamworks.js 的 `electronEnableSteamOverlay()` 在 Chromium 的命令列加上 `in-process-gpu` 與 `disable-direct-composition`（`electron/steam.ts` 的 `OVERLAY_SWITCHES`），並在沒有在畫的視窗上每秒 `invalidate()` 60 次，讓 overlay 一直有畫面可以疊。這些參數只有在 app 準備好之前加才有效，Steam 的 `init` 也要在 GPU 裝置建立之前，overlay 才掛得上，所以兩件事都在 `app.whenReady()` 之前做。
- 只在 `init` 成功之後加：沒有 Steam 的執行保留 Chromium 預設的 GPU 程序。少了 `disable-direct-composition`，Windows 的 overlay 會畫成白色；`in-process-gpu` 把 GPU 放進 main process，GPU 當掉會讓整個程式結束（C9 設計的 R-14）。
- `ShellInfo.overlaySwitches` 列出實際加上的參數，報告的 `overlay_switches:` 印的就是它。
- steamworks.js 0.4.0 沒有查詢 overlay 狀態的函式，也沒有 overlay 開關時的回呼，所以 overlay 只能用眼睛確認（§11.5 的檢查模式）。

### 11.4 存檔資料夾與 Auto-Cloud

存檔在 userData 的 `saves/`（§8）。檢查模式的報告在旁邊的 `steam-check/`（`report-<UTC 時間>.txt`），Chromium 自己的資料（localStorage、快取）也在 userData，所以只有 `saves/` 可以同步。`APP_FOLDER`（`bc-incremental`）會寫進 Auto-Cloud 的路徑和玩家電腦上的資料夾，第一個 Steam build 之後就不能改，名字由 M3 決定（C9/F14）。

| OS | 實際的資料夾 | Auto-Cloud（M3 設定到 App ID 上；`electron/paths.ts` 的 `autoCloudRow()`） |
| --- | --- | --- |
| Windows | `%APPDATA%\bc-incremental\saves` | `WinAppDataRoaming`，子資料夾 `bc-incremental/saves`，`*.json`，跨平台，不遞迴 |
| macOS | `~/Library/Application Support/bc-incremental/saves` | Root Override → `MacAppSupport`，子資料夾相同 |
| Linux | `~/.config/bc-incremental/saves` | Root Override → `LinuxHome`，Replace Path `.config/bc-incremental/saves`（假設沒有設 `$XDG_CONFIG_HOME`）；或 M3 把 Linux 的存檔搬到 `LinuxXdgDataHome` |

Auto-Cloud 的根目錄沒有 XDG 的設定目錄（`~/.config`），所以 Linux 用 `LinuxHome` 加上 Replace Path。報告的 `autocloud:` 印這台電腦那一列（2026-11-03 的 Windows：`WinAppDataRoaming bc-incremental/saves *.json`）。

### 11.5 檢查模式（`npm run steam:check`）

- 加上 `--steam-check` 時，頁面右上角多一個英文的檢查面板（`src/platform/steam/checkPanel.ts`，開發用，和 viewer.html 一樣不走 i18n），preload 多一個 `check`（`clearAchievement`、`openOverlay`、`listSaves`、`showSaves`、`saveReport`、`recentErrors`），main process 也才回應 `bc:check:*`。
- 面板上有：Steam 的連線狀態；Spacewar 的成就 `ACH_WIN_ONE_GAME`（Winner）與「Unlock」「Clear」「Re-check」，每按一次都記下 Steam 的回答；只有人眼能回答的三題（開頭的 Shift+Tab 提示、解鎖通知、Shift+Tab 叫出 overlay）；「Open achievements overlay」（`overlay.activateDialog(6)`）與看到什麼（Overlay、Steam window、Nothing）；存檔資料夾、檔案清單與「Show folder」；「Copy report」。按鈕的 `tabIndex` 是 -1，按完就 blur：overlay 沒接到 Shift+Tab 時，焦點不會留在按鈕上，之後被開局的 Space 按到。
- 報告（`src/platform/steam/report.ts` 的 `buildReport`）是 12 行固定順序的 `key: value`，第一行是 `bc-incremental steam check v1`。裡面沒有 Steam 名稱、帳號 ID 或絕對路徑：存檔資料夾用 `saveDirShown`（`%APPDATA%\…`、`~/…`），其他絕對路徑寫成 `<path>`；沒回答的題目是 `unknown`。「Copy report」把它放進剪貼簿、存成 `<userData>/steam-check/report-<UTC 時間>.txt`，也顯示在唯讀的文字框。
- Hoshi 照 `docs/v3/steam-check-runbook.zh-TW.md` 做檢查，結果與報告原文記在那份手冊的第 9 節。
- container 裡沒有 Steam：`npm run smoke:electron`（ESMOKE，`tools/electron/smoke.ts`，xvfb 加 SwiftShader）用暫存的 userData 跑殼的幾種執行：一般、檢查模式、壞掉與讀不到的 `main.json`、`--bc-overlay-switches`、`--bc-replay`。

### 11.6 各 OS 的結果

| 檢查 | Windows（2026-11-03） | macOS | container（ESMOKE） |
| --- | --- | --- | --- |
| 原生模組載入 | win32-x64：成功 | 還沒做 | linux-x64：成功（沒有 Steam，所以 `init` 在 `stage: 'init'` 失敗） |
| `init(480)` | 成功，1,004 ms，`language=english` | 還沒做 | 沒有 Steam |
| 成就的 Unlock、Clear、Re-check | Unlock 與 Clear 每次都回 `yes`，每次讀回的狀態都對：locked → unlocked → locked | 還沒做 | 沒有 Steam：Unlock 回 `no`，狀態 `unknown` |
| 開頭的 Shift+Tab 提示、Shift+Tab、解鎖通知（都是 overlay 畫的） | 三項都有 | 預期沒有 | 測不到 |
| `activateDialog`（「Open achievements overlay」） | 開的是 **Steam 主視窗**，不是遊戲裡的 overlay（下面） | 預期沒有 | 測不到 |
| 存檔在真的位置 | `%APPDATA%\bc-incremental\saves`：`main.json`、`backup.json` 各 583 B；重開直接回到天賦網 | 還沒做（`~/Library/Application Support/bc-incremental/saves`） | 暫存的 userData |
| 真的 GPU 加上兩個參數 | 兩個參數都在；GPU 合成、WebGL、WebGPU 都開著 | 還沒做 | SwiftShader，不是 GPU |
| 系統視窗 | SmartScreen、Defender、防火牆都沒有出現 | 還沒做（Gatekeeper、鑰匙圈、資料夾權限，預期沒有） | 不適用 |

- **Windows**：Windows 10（19045）x64，Steam 用戶端開著，build `0.0.1+abaec66`（C7b，含 C9.2b 與存檔讀取失敗的修正；之後殼與 `src/platform/` 都沒改過），Electron 44.8.0，steamworks.js 0.4.0；沒有東西卡住，`errors: 0`。C9 最大的風險（Windows 上 overlay 能不能用）已經回答：能用。報告原文與每一項的依據在手冊第 9 節。
- **`activateDialog` 的發現**：overlay 本身能用（提示、Shift+Tab、解鎖通知都是 overlay 畫的，overlay 裡的成就頁也看得到解鎖的成就）；只有程式主動叫 overlay 開成就頁（`overlay.activateDialog(6)`）時，Steam 開的是 Steam 主視窗。原因還沒查。現在玩家看得到的介面都不呼叫它：整個程式只有檢查面板的「Open achievements overlay」會呼叫（`bc:check:overlay`，main process 只在 `--steam-check` 時回應），`friends`（0）沒有任何地方呼叫。M3 重測（§11.8）。
- **macOS**：這次沒有 Mac，還沒做。Mac 能說明 Electron 44、steamworks.js 0.4.0 與殼在 Mac 上合得來、真的登入能 init 480、解鎖與清除到得了 Steam，以及 Mac 的存檔位置；overlay 在 Mac 的 Electron 上預期不會出現（steamworks.js #50、electron#42656），不影響 Windows 的結論。
- **container**：只涵蓋 linux-x64 的模組載入、暫存資料夾裡的存檔與 SwiftShader。

### 11.7 App ID 480 測不到的（M3 在 Hoshi 的 App ID 上測）

- **Auto-Cloud**：要在自己的 App 的 Steamworks 後台（App Admin）設定路徑、用 `testappcloudpaths <AppId>`、從 Steam 啟動（同步在啟動與結束時跑）。報告的 `autocloud:` 只是殼算出來、M3 要設定的路徑。
- **從 Steam 啟動的行為**：`restartAppIfNecessary`、啟動選項、macOS 與 Linux 的 overlay 注入，以及 `activateDialog` 在遊戲自己的 App ID 上開到哪裡。
- **遊戲自己的成就**：圖示、名稱、在地化。
- Steam 的 VC++ 可轉散發套件勾選、SteamPipe 的 depot、demo 的 App。

### 11.8 M3 要做的

- 存檔資料夾的名字（`APP_FOLDER`，C9/F14），在第一個 Steam build 之前定案。
- 遊戲與 demo 各自的 App ID，拿掉 `SPACEWAR_APP_ID`。
- 打包：asar，`steamworks.js` 放在 unpacked；`steam_api64.dll` 與 dylib 放在執行檔旁邊；打開 Steam 的 VC++ 可轉散發套件（Windows 的 `.node` 需要 `VCRUNTIME140.dll`）。
- `app://` protocol 與 CSP（Electron 安全清單第 7 與 18 項；現在頁面透過 `file://` 讀得到使用者讀得到的任何檔案）。
- 出貨用的 Electron 版本，重測一次。
- 各 flavor 的 analytics（C9/F12）：Steam demo 與正式版套 §9 的表。
- 開機時依存檔重新解鎖成就。
- Linux 的存檔位置（`$XDG_CONFIG_HOME`，§11.4）。
- **重測 `activateDialog`**（§11.6）：在遊戲自己的 App ID 上、從 Steam 啟動時，確認「Open achievements overlay」開的是遊戲裡的 overlay。目前玩家看得到的介面都不呼叫 `activateDialog`（§11.6）；要加開 overlay 的按鈕（例如成就頁）之前，先過這一項。
- C9.2a、C9.2b 的驗證留下的安全項目：出貨的 build 拿掉預設選單（`Menu.setApplicationMenu(null)`，或沒有 View 的選單；現在隱藏的預設選單還能用 Ctrl+Shift+I 開 DevTools）；打包時設 Electron 的 fuses（清單第 19 項）；子框架的 `will-frame-navigate`；`saves/` 的強化（`read()` 用 `lstat`、`isFile` 與大小上限，`list()` 用 `lstat`，暫存檔用 `'wx'` 開）；剪貼簿權限只給遊戲視窗（`contents === game`，可選）。

## 12. 平衡模擬器

```
npm run balance -- --strategy crit-greedy --sessions 20 --minutes 60 --seed 1 --out out/crit
```

- **策略** = 配點策略（依優先順序貪婪購買，例：`crit-greedy`、`dot-greedy`、`chain-greedy`、`hybrid-crit-dot`）＋ 起始波次策略 ＋ 何時轉生。
- 起始波次策略（`--start-wave`）：`max`（預設，每局選允許的最高波次）、`ratio:<x>`（選最遠波次的 x 倍）、`1`（永遠從頭打，用來和跳波比較收入）。`startWaveRatio`、`skipRewardRate` 也可以用參數覆寫。
- 模擬完整進度：開局 → 結算 → 配點 → 下一局 → 轉生 …，直到時間上限或目標波次。局間停留時間是可設定的假設值（預設 20 秒），用來換算玩家實際遊玩時間。
- 輸出 CSV：
  - `runs.csv`：每局一列（累計時間、局數、起始波次、最遠波次、該波標準怪血量、有效單發傷害 `D`、前線擊殺次數、溢傷 10 倍以上波次的時間比例、各類 DPS、資源收入（含跳波補償）、已點節點數）
  - `milestones.csv`：到達第 N 波、第一個 keystone、第一次轉生的累計時間
  - `curve_check.csv`：每個驗收時間點的實際值與 GDD 第 7 節主曲線目標並列，標出超出容許範圍的列
  - `dps_probe.csv`：固定 build 對木樁的 DPS 曲線
- 驗收標準就是 GDD 第 7.5 節；主曲線（血量分段、擊殺次數倍率）放在 `src/data/curve.ts`，遊戲與模擬器共用同一份。
- `worker_threads` 平行跑。效能預算照 impl §6：`npm run bench` 的一般一局（`normal`，3 分鐘）平均 ≤ 50 ms；`bench.ts` 刻意用比較嚴的 p95 比。
- **角色工作階段**（C10.1，C10 設計 §1.1–§1.4）：`npm run balance -- --character <fire|ice|lightning|summon|all>` 在 v3 天賦網上跑（`tools/balance/v3/`；不帶 `--character` 時選項與輸出和之前完全一樣）。`--content registered|fixture|fixture:B1..B5`（預設 registered）選內容，`--scope full|demoA|demoB`（預設 full）選範圍，Demo 範圍的起始波次與每一局都到第 40 波為止；B1 登記熔核之前登記的內容沒有中心盤，`--character <角色>` 以 2 結束並提示 B1 與 `--content fixture`，`--character all` 以 0 結束、說明沒有角色有中心盤。每局用 `webBuild`、`webRunConfig` 與 `characterGameData()` 跑完、`settleWebRun` 結算，再由配點策略逛一次天賦網（`Visit`：每次購買都先過 `canBuy`，被拒就丟錯），加上局間停留時間。工作階段只由設定決定：局的 seed 和 M1 一樣是 `runSeed`，每個策略、每個角色都相同，策略的亂數另從 `strategy:<策略>:<工作階段>` 導出。B2 寫好轉生（`tools/balance/v3/prestige.ts` 的 `PRESTIGE`）之前，一旦有一局結束時 `cycleBest ≥ 30`（`PRESTIGE_WAVE`），就在那局打完後停在轉生點，不然到 `--minutes`（預設 60）；B2 之後照 `PRESTIGE` 轉生、繼續打，打過第 100 波（`CLEAR_WAVE`）停下（Demo 範圍打過它的波次上限第 40 波就停，`sessionClearWave`），預設 `default` 360 分鐘、其他策略 120 分鐘。策略（C10/F1，`--strategy` 的 `all` 再加上每塊開放外盤的 `focus:<外盤>`）：`default` 照 `defaultOrder` 買（空的時候，例如 fixture，用由內往外的順序：從根節點對每塊盤廣度優先、每個節點先 1 級，再輪流升級；★、融合核心、門檻與昇華節點不在這個順序裡），錢不夠就存錢，結構上還不能買的先跳過、下次先試，順序買完再照 `greedy` 的規則買；`greedy` 替最多 8 個候選節點（每塊盤最多 2 個）各跑 2 個 seed、2 分鐘的探測局，用主曲線的 `stdHpAt` 比較前線，先買增益最大的 ★，再照每碎片的增益買；`random` 在 `canBuy` 接受的節點裡均勻地抽；`cheapest` 一直買最便宜的；`balanced` 讓中心盤、樞紐環與開放的外盤輪流買各自最便宜的節點；`might-only` 走到強化∞ 後只升它；`focus:<外盤>` 先把中心盤買到 8 個節點，走到那塊外盤的入口，點完它的盤與融合，再回到 `default` 的順序。M1 的六個策略只給 M1 的工作階段。輸出（預設 `out/balance/v3`）：v3 的 `runs.csv`（每局一列：起始與最遠波次、結算與錢包、各盤的節點數、`damageBySource` 依 `sourceClass` 分五類與中心占比（中心＋昇華）、`ROW_ENEMIES` 每一欄與菁英的漏怪、撞擊與子彈傷害（撞擊是穿過減傷與護盾、到達生命的傷害，各欄加起來等於 `leaks` 與 `damageTaken`；C7.4b 之前子彈欄空白）、熔岩彈數與這次買的節點）、`milestones.csv`（到第 5–100 波、第一個外盤節點、第一個融合核心、第一次買得起中心 ★、第一個 ★、轉生點、中心門檻與撞牆的分鐘）、`curve_check.csv`（`V3_PACING_TARGETS`：主曲線的驗收點再加上 5 小時第 100 波，對照每個角色、每個策略的 `bestWave` 中位數；停在轉生點的工作階段沿用最後一列）與 `budget.csv`（每局的效果預算、召喚、連鎖、投射物與敵人上限計數器、熔岩彈數，以及一局裡任何連續 60 個 tick（一秒，逐 tick 滑動，不跨局）最多的熔岩彈數 `bombsPeak`；計數器依名稱讀，敵人上限的兩個（`enemyCapDelayed`、`enemySpawnsSkipped`）在 C7.5 之前空白），`summary.txt` 不寫實際耗時。M1 的輸出一個位元組都不變。兩種工作階段與下一點的量測都是 `tools/balance/jobs.ts` 的 `BalanceJob`（`m1`、`character`、`measure`），在同一個 worker pool 裡依 `kind` 執行，結果照工作的順序。
- **§4 平衡檢查**（C10.2、C10.3、C10.4，C10 設計 §1.4–§1.6、§2.2–§2.4）：`npm run checks -- [--content registered|fixture|fixture:B1..B5] [--out out/checks] [--summary <檔案>] [--quick] [--workers <k>]` 跑 impl §4 的 PR 子集（`tools/balance/v3/checks/`）。`checkSet(set, content, ref)` 依集合（`pr`、`nightly`、`weekly`）做出計畫：要評估的檢查、有中心盤的角色，以及第一階段的單位；單位是純資料的 `BalanceJob`，id 穩定（`session:fire:default:0`、`measure:fusionStrength:fire.crit:0`），跟幾個 worker 跑無關。`derivedUnits(plan, results)` 是計畫與工作階段結果的純函式，導出第二階段（每個角色轉生點快照上的 ★ 量測；B5 設好 `LEGACY` 之後，第二個角色從第一個角色留下的帳號開始的工作階段；每個角色 30 分鐘快照（`DEAD_BOARD_MINUTES`，最小編號、有這個快照的 `default` 工作階段）上的敵人列、外盤列、菁英詞綴與死盤量測）；`runPlan` 在 worker pool 上先跑工作階段、再跑導出的單位；`evaluate(plan, results)` 是計畫與單位結果的純函式（不讀時鐘、檔案或環境，所以夜間可以把計畫拆成分片、合併時再評估），每個檢查、每個對象一列 `CheckResult`：狀態 pass、FAIL、n/a（附原因）或 info。量測是 `measure` 工作（`tools/balance/v3/measures.ts`：C10.2 的 `keystone`、`fusionStrength`，C10.3 的 `enemyRow`、`outerRow`、`affix`、`deadBoard`，C10.4 的 `mirror`、`double`、`triple`、`m1`、`fuzz`），輸入與讀數都是純資料，在 worker 與程序內讀到的一樣。工作階段是每個角色的 `default`、seed 1031（`C10_SEED`）、最高起始波次、局間 20 秒、`full` 範圍：`pr` 每個角色 4 個（`PR_SESSIONS`；`--quick` 是夜間的參數，在 PR 子集不改任何東西），`nightly` 與 `weekly` 8 個（`NIGHTLY_SESSIONS`，`--quick` 時 4 個）；夜間另外跑每個角色其他每個策略的工作階段（死節點讀它們買過的節點；B2 寫好轉生後它們跑 `OTHER_SESSION_MINUTES`，在那之前和 `default` 一樣是 `PRE_PRESTIGE_MINUTES`）。CLI 只跑 `pr`；`nightly` 與 `weekly` 由 `npm run nightly` 分片跑（下面的**夜間檢查**）。
  - 輸出（預設 `out/checks/`）：`report.md`（標頭：ref、commit、內容、集合、UTC 日期、實際耗時（對照 `PR_TARGET_SECONDS` 90 秒，只印出、不擋）與「C7 parts live」；各狀態的數量；**FAIL 先列**；每個檢查依 impl §4 的列，欄位是 檢查｜對象｜標準｜量到｜結果；n/a 依原因分組並寫出什麼時候解鎖；檔案清單）、`checks.json` 與 `checks.csv`（機器讀的形式）、v3 的 `runs.csv`、`milestones.csv`、`curve_check.csv`、`budget.csv`、`center_share.csv`（每個工作階段第一局到第 30 波的那局），集合有那個檢查時再加 `keystones.csv`、`enemy_row.csv`、`outer_row.csv`、`affixes.csv`、`dead_boards.csv` 與 `dead_nodes.csv`（C10.3 的五個：每個量測單位一列，寫出角色、欄或盤、seed、買到與未付的節點、第一個被拒的原因，以及測試波的讀數或 x、Δx 與排名；死節點是每個列出的節點一列；敵人列與外盤列的測試波讀數在 `leaks` 後面多一欄 `kills`），以及 C10.4 的 `fusions.csv`（每條有校準紀錄的融合、每個 seed 一列：強度的基準、有核心、比值，和鏡像那一局依來源分類的傷害）、`doubles.csv` 與 `triples.csv`（每個組合、每個 seed 一列：基準、有核心、比值、增益、依增益的排名，以及有沒有超過中位數的倍數）。`--summary` 把 `report.md` 接在檔案後面（CI 是 `$GITHUB_STEP_SUMMARY`），超過 `SUMMARY_MAX_BYTES`（900 KiB）就在一行的結尾截斷並附一行說明。標頭以外的內容只由計畫與結果決定；commit 讀 `GITHUB_SHA`，沒有就 `git rev-parse HEAD`，再不行寫 `unknown`，讀不到從不讓檢查失敗。「C7 parts live」跑一局，用 `in` 依結構檢查第一隻出現的敵人的 v3 view 與這局的結果（`defence` C7.3、`state` C7.4a、`bulletTakenBy` C7.4b、`affixes` C7.6、`layersLeft` C7.7；C7.5 的兩個計數器在 `result.counters` 裡）：欄位都在就是 live，否則是 pending；欄位名稱只當字串比對，不透過型別讀還不存在的欄位。
  - 結束碼：0 沒有未接受的 FAIL（n/a 與 info 不算失敗）、1 有未接受的 FAIL、2 參數錯誤、3 當掉。接受的 FAIL 記在 `checks/accepted.ts` 的 `ACCEPTED_CHECK_FAILS`（鍵是 `<id>:<對象>`，載入時拒絕空白理由）；融合強度改讀內容的 `acceptedFails`（`src/data/fusion/overrides.ts` 的 `ACCEPTED_FAILS`）。接受的 FAIL 印成 `FAIL (accepted: <理由>)`，不讓檢查失敗。CI 在 `bench -- --check` 之後跑 `npm run checks -- --summary "$GITHUB_STEP_SUMMARY"`（§14）。
  - B1 之前登記的內容沒有中心盤：每個集合的每個檢查都是一列 `noCenter`，約 1 秒內以 0 結束，照樣寫出輸出；只有 M1 差異例外，它判的是 M1 那條路，B1 之前就有，照樣報 pass 或 FAIL（夜間也只排 `global-m1` 一個分片）。在 fixture 上檢查算得出數字，但沒有平衡上的意義（例如 fixture 的 ★ 沒有效果，關鍵天賦量到 +0、FAIL）。標準都是初始值（`checks/targets.ts`、`checks/keystones.ts`、`checks/fusions.ts`、`checks/budget.ts`、`checks/rows.ts`、`checks/boards.ts`、`checks/m1.ts`、`checks/fuzz.ts`、`testWave.ts`）：

  | 檢查 | id | 集合 | 標準（C10.2、C10.3 的量法） | n/a 與解鎖 |
  | --- | --- | --- | --- | --- |
  | 前線節奏 | `pacing` | PR（快速）、夜間 | 每個 `V3_PACING_TARGETS` 時間點，`default` 工作階段 `bestWave` 的中位數在目標 ±15% 內；每個工作階段取那個時間以前結束的最後一局，停在轉生點的工作階段沿用最後一列。夜間與每週另外讀 Demo 範圍（`demoA`：熔核＋蜂巢，C10.7）的 `default` 工作階段：目標在第 40 波上限以內的時間點（0、10、20、40、60 分鐘，目標 3、15、22、30、40 波），一樣 ±15%，對象寫成 `demoA fire @ 60 min`，接在完整範圍各列之後；打過第 40 波停下的工作階段沿用最後一列 | 目標過第 30 波的時間點（60、180、300 分鐘）`noPrestige`，B2 寫好轉生後解鎖；Demo 的列在 B2 之前只有一列 `demoA`，`noPrestige`（那時不排 Demo 的工作階段） |
  | 前兩小時 | `firstHours` | 夜間 | 到 game-design-v3 §9 每個里程碑的分鐘中位數在 ±15% 內：0:08 第一個外盤節點、0:20 第一個融合核心、0:30 買得起第一個 ★、0:45 轉生點、1:15 中心門檻、1:30–2:00 在第 50–60 波撞牆 | 中心門檻與撞牆 `noPrestige`（B2） |
  | 新手公平 | `newbie` | PR、夜間 | 10／20／30 分鐘時，各角色前線與中位數的差 ÷ 中位數，最大的 ≤ 0.10 | 只有一個角色 `oneCharacter`，印出前線（B2 登記蜂巢） |
  | 角色公平 | `characterFairness` | 夜間 | 到第 30／60 波的分鐘中位數，最慢 ÷ 最快 ≤ 1.25 | `oneCharacter`（B2）；第 60 波 `noPrestige`（B2） |
  | 敵人對照表 | `enemyRow` | 夜間 | 每個角色 × `ROW_ENEMIES` 每一欄，在 30 分鐘快照上打只有這種敵人的測試波（`testWave.ts`：從第 20 波開始、清完就停，10 隻，Boss 列是輪替的 Boss 1 隻；表裡沒有菁英、寶藏怪的排程與詞綴；最多 60 秒，沒清完記 60 秒並標出），8 個 seed（`deriveSeed(1031, 'row:' + 欄 + ':' + s)`）的中位數：清完的時間、受到的傷害（撞擊＋子彈）、每 10 隻漏幾隻，和有中心盤的角色的中位數比。✓ 的時間 ≥ 0.4 倍；✗（寶藏怪除外）用審計購買點了最近的中心盤答案節點（`answers` 有這一欄、要買的最少，平手照網的順序）之後，時間與傷害都 ≤ 2.5 倍，中位數的傷害是 0 時改成每 10 隻最多漏 1 隻；△ 與寶藏怪的 ✗ 是 info；寶藏怪那一欄判的是抓到：有任何一隻逃走（逃走 ＝ 數量 − 擊殺 − 漏怪）的 seed 記 60 秒並標成沒清完，全部擊殺才用清完的時間，所以它的 ✓ 與外盤列的寶藏怪列看的是抓到、不是逃走的計時 | 只有一個角色時是 info，「量到」寫 `oneCharacter`（B2 登記蜂巢）；那一欄的行為所屬的 C7 部分還沒 live 時那一欄一列 `c7Pending`（盾兵 C7.3；再生者、衝刺者、寶藏怪 C7.4a；射手、召喚者 C7.4b；Boss C7.7）；少讀數 `noData` |
  | 外盤能補的敵人 | `outerRow` | 夜間 | 每個角色 × 每塊開放外盤 × 它標了 ◆ 或 ＋ 的每一欄（`covers`）：同一個快照加上死盤的投入（標 ◆ 時先買那塊盤答案這一欄的節點與它的路線），和沒有投入的同一種測試波比；時間或傷害至少一個好 ≥ 20%（初始門檻），基準的傷害是 0 時只看時間；只有一個角色也照判 | `c7Pending` 同敵人對照表；少讀數 `noData` |
  | 融合強度 | `fusionStrength` | PR（第一條有校準紀錄的手工融合與模板融合）、夜間（每條融合） | 照 `calibrateFusion` 在紀錄的 `coef` 重量（同一個解鎖投入、用 `auditBuy` 買核心、`CALIBRATION_ACCOUNT`、`FULL_SCOPE`、校準的 seed；重量只有一份，PR 與夜間共用）：每個 seed 都在 [1.1, 1.3]（兩端都算）而且摘要沒有過期，不然 FAIL（內容的 `acceptedFails` 有那條融合時算接受的 FAIL）；中位數離紀錄超過 `STRENGTH_DRIFT`（0.02）是 info | 沒有校準紀錄 `uncalibrated`（`npm run calibrate` 寫入紀錄後）；紀錄寫著 `seeds: 0` 或網裡沒有融合時 `noData` |
  | 鏡像融合 | `mirrors` | 夜間 | `MIRROR_PAIRS`（impl:481 的六對）裡兩條融合都在網裡的每一對：拿強度那一局（有核心）的 `damageBySource` 依來源分四類（中心＋昇華、樞紐環、外盤、融合）算占比，兩邊占比的 L1 距離 ≥ `MIRROR_MIN_L1`（0.2），而且兩邊都是中心＋昇華占最大，不然 FAIL | 只有一個角色 `oneCharacter`；沒有一對兩條都在網裡 `noData`；其中一條沒有校準紀錄 `uncalibrated`；少讀數或那幾局沒造成傷害 `noData` |
  | 中心主體性 | `centerShare` | PR、夜間 | 每個 `default` 工作階段第一局到第 30 波的那局，（中心＋昇華）÷ 全部 `damageBySource`，中位數 ≥ 0.5，昇華另外列出；有工作階段到不了第 30 波就 FAIL | — |
  | 死盤 | `deadBoards` | 夜間 | 每個角色 × 每塊開放外盤：30 分鐘快照的最佳波次至少 30（照審計把外盤都揭露），錢包換成到那時累計收入（`earned`）的 30%；投入是到入口的路線，再從入口廣度優先買那塊盤 8 個節點（不買門檻、★ 與融合），照真實價格，買不起的記為未付；8 個 seed（`deriveSeed(1031, 'deadBoard:' + s)`）用校準的探針量 x，Δx ＝ 有投入的 x 中位數 − 基準的 x 中位數，平手照時鐘順序；在任何一個角色的前 5 名就過 | 每個角色都只看得到 5 塊以下時是 info，「量到」寫 `fewOuters`（B3 開放第 6 塊以上）；看得到它的角色缺排名、又沒有完整的排名把它放進前 5 時 `noData` |
  | 死節點 | `deadNodes` | 夜間 | info，每個角色一列：夜間所有工作階段都沒買過的節點（各工作階段 `bought` 的聯集）；用碎片計價、貪婪讀到的最佳「增益 ÷ 碎片」低於讀過的節點中位數 0.2 倍的節點（★ 不花碎片，不算進比值）；貪婪讀過的 ★ 與它的增益 | 沒有工作階段的結果 `noData` |
  | 關鍵天賦 | `keystones` | 夜間 | 每個看得到的 ★：中心的兩個、樞紐環的兩個與每塊開放外盤的 ★（impl:485 「每個 ★」）：轉生點快照把 ★ 退掉（`refundNode`）當基準，快照自己的 ★ 占滿同時上限時連它們也退（最後買的先退，退到容得下要量的那個，列在 `keystones.csv` 的 `refunded`），加上到 ★ 的路線與 ★ 的門檻（`fillBoard`）是「沒有」，再加 ★ 是「有」；16 個 seed（`deriveSeed(1031, 'keystone:' + s)`）的 x 中位數相減在 +4～+6 波；`KEYSTONE_GAMBLES` 是 info | 沒有轉生點快照、或購買被拒 `noData` |
  | 雙融合組合 | `doubles` | 夜間 | 每個角色每兩條融合的組合（C(k, 2)）：基準是兩條的解鎖投入、「有」再加兩顆核心（`CALIBRATION_ACCOUNT` 的 2 個融合槽），增益 ＝ 8 個 seed（`deriveSeed(1031, 'double:' + s)`）比值中位數 − 1；每個角色一列寫出最強與最弱各 10 組，有任何一組超過該角色增益中位數的 `COMBO_FAIL_RATIO`（2）倍時，那一組各一列 FAIL | 融合少於 2 條、購買被拒或少讀數 `noData` |
  | 三融合組合 | `triples` | 每週 | 同上，每三條融合的組合（C(k, 3)），第三個槽靠 `{ singularityBeaten: true }` 的帳號；8 個 seed（`deriveSeed(1031, 'triple:' + s)`）；分片數 `TRIPLE_PARTS` | 同雙融合組合 |
  | 傳承 | `legacy` | 夜間 | 第二個角色到第 30 波的分鐘 ≤ 第一個角色的 0.6 倍 | `noLegacy`（B5 寫好傳承，設定 `tools/balance/v3/legacy.ts` 的 `LEGACY`）；只有一個角色 `oneCharacter`；第一個角色到不了第 30 波 `noData` |
  | 遊玩時間 | `playTime` | 夜間 | 每個角色從新帳號打過第 100 波的分鐘中位數在 240–360（含局間 20 秒）。Demo 長度（C10.7）：每個 Demo 角色的 `demoA` `default` 工作階段，到第一局打過第 40 波那局結束的分鐘中位數（含局間 20 秒；沒打過的工作階段算 ∞），在 30–60 分鐘兩端各放寬 ±15%，也就是 25.5–69 分鐘（`DEMO_LENGTH_MINUTES`，初始值）；對象寫成 `demoA fire`，「量到」另外寫出幾個工作階段在上限之前轉生過；B2 起就判 pass／FAIL | `noPrestige`（B2）；B5 做好奇點之前是 info；Demo 長度在 B2 之前只有一列 `demoA`，`noPrestige` |
  | 一輪轉生的點數 | `pointBudget` | 夜間 | 購買數的中位數：轉生點 60–80，破關 120–150（兩端都算） | 破關 `noSingularity`（B5） |
  | 轉生後回到最遠波次 | `prestigeReturn` | 夜間 | 轉生後回到上一輪最佳波次的分鐘中位數 ≤ 那一輪的 0.4 倍 | `noPrestige`（B2） |
  | 菁英詞綴 | `affixes` | 夜間 | L6 的代理：每個角色的中心盤（快照）與每塊開放外盤（快照＋死盤的投入）各打菁英測試波（每波 1 隻菁英），沒有詞綴與 1 個詞綴各 8 個 seed；擊殺時間是清完而且沒漏的時間，不然 60 秒；r_b(a) ＝ 抽到 a 的菁英擊殺時間中位數 ÷ 沒有詞綴的中位數，≤ 1.5 就是這塊盤克制 a；每個詞綴（`AFFIX_ORDER`）要有 3 塊不同的盤克制，而且每個角色至少 1 塊 | C7.6 之前整列 `c7Pending`（`affixes (C7.6)`）；規則還沒過、又有盤沒抽到那個詞綴或缺沒有詞綴的讀數時 `noData` |
  | 預算報告 | `budget` | 夜間 | `default` 各局的 `effectsDropped` 總和 > 0 就 FAIL；`effectBudgetTicks`、`summonCapped`、`chainHitCapped`、`projectilesCapped`、`enemyCapDelayed`、`enemySpawnsSkipped` 的總和與出現過的局數占比是 info（有局缺那個計數器時印「—」）；熔核各局最大的 `bombsPeak` 是 info，對照壓力場景的每秒 12 顆 | — |
  | M1 差異 | `m1` | 夜間 | M1 那條路由它自己的工具判（`checks/m1.ts`，用子程序跑 `tsx`，和 npm script 同一條路）：`npm run fingerprint -- --check` 要通過；`tools/balance/probe.ts --json`（預設參數）對 `tools/balance/probe.baseline.json` 過 `diffProbes`（±5%、T1–T8），不然 FAIL；JSON 是不是逐位元組相同是 info | 那個工具沒跑到 `noData` |
  | 模糊測試 | `fuzz` | PR（info）、夜間 | PR 是 info：CI 在這一步之前跑 `npm run fuzz:web`。夜間自己跑 1,000 個 build（一個 build 一個單位，`global-fuzz` 分片），seed 是計畫的 `fuzzSeed`（`WEB_FUZZ_SEED` ＋ commit 前六個十六進位數字），所以抽到的 build 和 CI 不一樣；任何失敗都 FAIL，報告附重現指令（含 `--seed`） | 內容還沒有網可以 fuzz 時 `noCenter`；少讀數 `noData` |
  | 效能 | `performance` | PR | info：CI 在這一步之前跑 `npm run bench -- --check` | — |

  其他 n/a 原因：`noData`（工作階段或探針沒讀到那個數字）與 `c7Pending`（C10.3 的列：那一欄或詞綴所屬的 C7 部分在「C7 parts live」的探針裡還沒 live，它的單位也不排）；`oneCharacter` 與 `fewOuters` 在敵人對照表與死盤是 info，原因與解鎖寫在「量到」裡。
  - **夜間檢查**（C10.4，C10 設計 §1.6）：`npm run nightly -- [--weekly] [--quick] [--content <c>] [--out out/nightly]` 在本機依序跑計畫、每個分片與合併；CI 用三種模式分開跑（`.github/workflows/nightly.yml`，§14）：`--plan [--weekly] [--quick] [--content <c>] [--json]` 印計畫、`--shard <id> … --out <dir>` 跑一個分片、`--merge <dir> --out <dir> [--summary <檔案>]` 合併並報告。計畫（Plan JSON v1，`{ version, set, quick, content, commit, fuzzSeed, shards }`，其他版本一律拒絕）只由集合、`--quick`、內容與 commit 決定，所以每個 job 都用自己 checkout 的程式重算一次。分片：每個角色的 `<c>-sessions`（每個策略的工作階段）、`<c>-probes`（強度、鏡像，加上第二階段的量測）、`<c>-doubles`、每週的 `<c>-triples`（分成 `TRIPLE_PARTS` 份，一份 `[i, n]` 取第 i、i+n… 個單位），再加 `global-m1` 與 `global-fuzz`；沒有單位的分片不排（B1 之前只有 `global-m1`）。`fuzzSeed` ＝ `WEB_FUZZ_SEED` ＋ commit 前六個十六進位數字。一個分片寫 `<dir>/shards/<id>/`：`units.json`（每個單位的工作與讀數，`Infinity` 這類值用標記保留）、它自己結果填得出來的 CSV 片段（只給人看，合併不讀）與最後才寫的 `meta.json`（分片、ref、commit、內容、集合、實際耗時；被砍掉的分片就沒有這個檔）。第二階段的量測讀的是工作階段的快照，所以 `<c>-probes` 先用計畫裡同樣的 id、seed 與設定重跑那幾個工作階段（讀到需要的快照就停），再照 `derivedUnits` 導出自己的單位，重跑的工作階段結果不寫進檔案（那是 `<c>-sessions` 的）。合併重算計畫，要求每個分片都在（缺一個就點名並以 1 結束）、沒有計畫外的分片、每個單位都有讀數、輸入和計畫逐位元組相同，第二階段的單位也要和合併後工作階段導出的一致；不認識的版本或工作種類一律拒絕，不當成 `noData`。報告與每個檢查的 CSV 都是用本機同一組 writer 從合併後的結果重寫（不是把片段接起來），所以分片跑出來的 CSV 和本機一次跑完的逐位元組相同。結束碼和 `npm run checks` 一樣（0／1／2／3）；`SHARD_TARGET_MINUTES`（45 分）只印出來、不擋；`NIGHTLY_SCOPES`（C10.7 從 `nightly.ts` 搬到 `checks/run.ts`，`['full', 'demoA']`，初始值）是夜間與每週要讀的範圍，PR 子集不讀 Demo 範圍：B2 寫好轉生（`PRESTIGE`）之後，`checkSet` 替 `demoA` 列出的每個已有中心盤的角色（熔核、蜂巢；霜晶與雷塔不在 Demo 裡）多排 `NIGHTLY_SESSIONS` 個（`--quick` 是 `PR_SESSIONS` 個）`default` 工作階段，接在所有策略的工作階段之後：id 是 `session:<角色>:demoA:<i>`，seed 與工作階段編號和完整範圍的同一個工作階段相同，只差範圍與時間上限；每個最多 `DEMO_SESSION_MINUTES`（90 分，初始值），第一局打過第 40 波就停。B2 之前不排（那時工作階段停在第 30 波，B3 之前 Demo 的天賦網又和完整範圍一樣），報告只多兩列 `demoA` 的 `noPrestige`。Demo 的工作階段跟著角色的 `<c>-sessions` 分片跑，不加分片，Plan JSON v1 與 workflow 都不變；`derivedReads` 不讀它們，死節點也不把它們算進聯集。它們的列接在 `runs.csv`、`milestones.csv`、`curve_check.csv`、`budget.csv` 的完整範圍各列之後（完整範圍那一段逐位元組不變；`curve_check.csv` 依角色、範圍與策略分組），`center_share.csv` 只寫完整範圍。計畫第一行的 `scopes …` 印的是計畫裡的工作階段實際跑的範圍（B2 之前是 `full`，之後是 `full, demoA`）。`demoB`（熔核＋霜晶的備案）不跑：載入時的 V14 照樣數它的節點，`fuzz:web` 照樣在它的網上抽 build；Demo 改成熔核＋霜晶時，`NIGHTLY_SCOPES` 改成 `['full', 'demoB']` 就好。

**行為與效能的守門**（引擎重構靠這些證明「行為沒變」）：

- `npm run fingerprint`（`tools/balance/fingerprint.ts`）：1,032 個案例（972 個合成 build＋60 個真實天賦 build）跑完，把每個 tick 的事件（投影到 M1 的欄位）與結果做雜湊，一個案例一行。`-- --check` 和 `tools/balance/fingerprint.baseline.txt` 逐行比對，重構必須完全相同；`-- --compare-results` 列出每個變動案例的波次、擊殺、漏怪、傷害與燃燒差多少；`-- --write` 重寫基準，只有量過、說明過的行為修改可以用。
- `src/sim/golden.test.ts`：24 個案例 × 1,200 tick 的事件雜湊，跟著 `npm test` 跑。
- `src/sim/goldenC4.test.ts`（GOLDEN-C4，也跟著 `npm test` 跑）：C4、C5、C6b、C7、C7b、E1、E2、E3、E4、E5、E7、E6、E11、E8、E10a、E9、E10b、E13、E14、E15、E16、E17 的機制與 C6 角色局的 88 個 fixture（C4 的 21 個、C5 的 13 個（C5.7 的 `spirits` 與 `temporaries`、C5.8 的 `fence` 與 `droneWeb`、C5.9 的 `summonPolicies` 與 `minionScaling`、FL 的 `flightSlash` 在內）、C6 的 4 個、C6b 的 3 個（C6b.2 的 `combo`、C6b.3 的 `greed` 與 C6b.4 的 `afterimage`）、C7 的 7 個：C7.2 的 `playerDefences`、C7.5 的 `enemyCap`、C7.3 的 `enemyDefences`、C7.4a 的 `regenDasherTreasure`、C7.4b 的 `shooterSummoner`、C7.6 的 `affixes` 與 C7.7 的 `onion`；C7b 的 5 個：`bleedRings`、`contactHooks`、`bulletHooks/dodgeBlock`、`bulletHooks/reflect` 與 `shieldPool`，子彈掛鉤拆成兩個，因為反射在閃避之前轉回每一顆到角色的子彈，同一個 build 看不到閃避；E1 的 2 個：`areaSize` 與 `gigantism`，後者是熔岩彈與 swarm 兩局雜湊成一個（`GoldenC4Entry.also`，第二局接在第一局的結果之後進同一個雜湊）；E2 的 2 個：`highestHp`（◆鎖定：對生命最高的敵人暴擊率 +25%，加上一個帶 `targetIs` 的感電觸發）與 `poisonSlow`（神經毒：毒層過 5 層也過 100 層，減速的每一級與上限都出現）；E3 的 1 個：`spread`；E4 的 2 個：`hiveRoles` 與 `focusFire`；E5 的 3 個：`selfDestruct`、`guards` 與 `surge`；E7 的 1 個：`chainBolts`；E6 的 4 個：`shatterChain`、`frozenNoSplit`、`thaw` 與 `frostGain`；E11 的 1 個：`zoneCap`；E8 的 1 個：`iceSentry`；E10a 的 2 個：`barrage` 與 `barrageHive`；E9 的 2 個：`bloodRiver` 與 `bloodRiverRings`，後者是同一局加上大出血的環；E10b 的 5 個：`barrageFan`、`barrageRing`、`barrageSplit`、`barrageFocus` 與 `barrageRain`；E13 的 1 個：`chainEnd`；E14 的 1 個：`comboBurst`（M1 的齊射與 `combo` 的波次，`comboCap` 屬性 10，加上資料寫的◆爆發：每第 5 次攻擊、`comboAtLeast: 'full'`、重複攻擊 1 次；覆蓋（計數的攻擊、滿層的攻擊、每次觸發都在滿層的第 5 次攻擊、重複攻擊數、最高層數 10、漏怪的減半與閒置的歸零）由同一檔的一個測試釘住）；E15 的 2 個：`auraFocus`（M1 的齊射與 `enemyDefences` 的方塊與盾兵波次，第 12 波起，`auraRadius` 200；`outer.aura` 的三個 aura 授予：微光的、聚能脈衝的 `everyNth {4, 4}`（加上 `aura` 標籤的 `ignoreShield` 1）與日冕的 `corona {8, 1}`，合成一個光環，加上◆弱化的 `inAura` +20% 增加傷害；沒有暴擊與點燃；覆蓋（一個光環、80 次脈衝、只有第 4 的倍數次脈衝作用而且是 ×4、日冕在 tick 480 與 960、光環打在盾兵身上的每一下都低於盾的門檻卻都打進去，齊射打盾兵每一下都被擋，光環範圍內的擊中才 ×1.2）由同一檔的一個測試釘住）與 `pullOrbit`（M1 的齊射，`outer.aura` 的光環與兩環各 2 顆的環繞（雙軌照 lead 裁決 16 給 ring 1 同樣的球數），`orbitSpeed` 1.5，加上資料寫的◆引力：每 4 秒對最遠而且不是 Boss 的敵人 `pull` 到光環邊緣；第 9 波起的三角形、射手與召喚者，第 10 波有洋蔥；覆蓋（每次拉的目標與落點正好是 R、沒有拉到已經在裡面的、Boss 沒動過、被拉的召喚者與射手在落點召喚與開槍或先被打死、兩環的 `revPerSec` 1.5、`orbMemoryFull` 0）由同一檔的一個測試釘住）；E16 的 1 個：`hedgehog`（M1 的齊射與 M1 的波次，第 12 波起；`outer.thorns` 的荊棘授予與刺蝟的落雷：每 1 秒、`{ pick: 'nearest', range: 200 }`、`targets: 6`、荊棘傷害的 25%（`0.25 × THORNS_DAMAGE_PCT`）、`tags: ['thorns']`，`thornsArea` 1.3（屬性值直接寫 1.3，就是基礎 1 加上 `inc('thornsArea', 0.3)` 的值，和 `pullOrbit` 寫 `orbitSpeed` 一樣），◆尖刺新星：接觸時、冷卻 1 秒、角色周圍 150 的 thorns nova，加上荊棘傷害的 `thorns` 標籤 +50% 增加傷害；沒有暴擊與點燃；覆蓋（每 seed 14 次落雷，seed 1 有 4 次、seed 2 有 3 次一次打 6 隻不同的，每次都正好是 260 內最近的幾隻、依順序，有的超過 200、沒有超過 260，每一下 5.625；nova 的擊中超過 150、沒有超過 195，每一下 22.5，`burst` 事件的半徑是 195）由同一檔的一個測試釘住））；E17 的 4 個：`spend`（M1 的齊射，傷害 20，`enemyDefences` 的方塊與盾兵波次加上每波一隻菁英，第 12 波起；開局錢包 1e4，◆金庫的 `walletWeight` 1.5（基礎 1 加 flat 0.5），錢包的 `shardsHeld` 傷害 more（`powFactor` 0.06，從 1.5e4^0.06 = 1.78 起），加上資料寫在 `outer.greed` 的◆撒幣式觸發：每第 10 次攻擊花 0.1% 再一枚 ×10、無視護盾與堅甲的金幣，與◆買斷式觸發：擊中生命低於 15% 的一般敵人時花 0.2% 再處決，兩個花費都照 B4 的寫法帶 `liveTarget: true`（G5）；覆蓋（兩個觸發都有花、每次花的正好是當時碎片的那個比例、`shardsSpent` 等於它們的總和、碎片從不低於 0、目標死了就不花、每次◆撒幣的花費後面緊接著同一個目標的金幣、每次◆買斷的花費後面緊接著同一個目標的處決、花費次數等於金幣加處決、每個 tick 的 `shardsHeld` 都是 1.5 × 1e4 加上前一個 tick 結束時的碎片、金幣打到方塊、盾兵與菁英、處決沒有打菁英）由同一檔的一個測試釘住）、`interest`（M1 的齊射，傷害 20，第 1 波起每波 2 到 4 隻三角形、0.25 秒放完、0.5 秒或場上清空就開下一波，所以 1,200 tick 內清到第 20 波以後；開局錢包 1e4、`walletWeight` 1，錢包的 `shardsHeld` 傷害 more（`powFactor` 0.06），`interestRate` 0.01、`bonusWaveInterest` 3，TestModule 設 `interestHeld`（◆複利），加上資料寫在 `outer.greed` 的 `{ on: 'waveCleared', do: [{ kind: 'interest' }] }`；覆蓋（每清掉一波付一次、緊接在它的 `waveCleared` 之後、利率依序從 1% 每次加 0.5 個百分點到 10%、第 10、20、30 波 ×3、每次付的正好是當時（碎片 + 利息池）× 利率、利息池等於每次付的總和也等於 `RunResult.interestShards`、付利息時從不寫碎片、每個 tick 的 `shardsHeld` 都是 1e4 加上前一個 tick 結束時的碎片與利息池；兩個 seed 都清掉 32 波，利息池是碎片的 7.5 與 7.3 倍）由同一檔的一個測試釘住）、`goldRing`（M1 的齊射加上金山的光圈授予，半徑 200、`dropPct` 0.5，記在 `outer.greed`，第 5 波起；它的覆蓋（同一個 build 沒有授予的對照局逐事件相同，只有擊殺的碎片不同：半徑 200 以內死的是對照局的 × 1.5、以外的相同，整局的碎片是每次擊殺的和；seed 1 光圈內 6 隻（三角形 4、碎片怪 2）、外 62 隻，seed 2 內 8 隻、外 60 隻，兩局都到時間）由同一檔的一個測試釘住）與 `miser`（M1 的齊射與 M1 的波次，第 12 波起；開局錢包 1e4，錢包的 `shardsHeld` 傷害 more（`powFactor` 0.06）加上存款點滿的第二份 0.06，`shardExponent` 1.5（基礎 1 乘★守財奴的 more 0.5，屬性值直接寫 1.5）；覆蓋（兩份都編成 0.09、沒有★的同一個 build 編成 0.06；每一下擊中都正好是 10（暴擊 15）× (H^0.09)²，H 是那個 tick 的 `shardsHeld`，從 (1e4^0.09)² = 5.25 起，沒有★時是 3.02；第一下擊中之前兩局完全相同，第一下是同一局沒有★時的 × 1e4^0.06）由同一檔的一個測試釘住）），每個在 seed 1 與 2 各跑 1,200 tick。雜湊是 sha256 的前 16 個十六進位數字，算的是每個 tick 原樣的事件（不投影到 M1 的欄位），再加上 `projectResult`、`damageBySource` 與不為 0 的計數器（依 `COUNTER_IDS` 順序）；每個案例跑兩次，兩次要相同。落地一個機制的 commit 附上它的 fixture 與當時的雜湊；之後的 commit 不動已記錄的雜湊，除非 commit message 寫明重記哪些、為什麼。到 fa8a663 為止重記過：C4.7 的 `burst` 事件重記了用到 explode 或 nova 的 `thorns`、`selector`、`freezeList`、`zones`；`zones` 另外在 C4.6c、C4.6d、C4.7b 依 Q4 重記；C5.R 調 swarm 的數字時重記了 `swarm`、`swarmRepeat`、`swarmTurret`。後加的計數器在之前的 fixture 都是 0，不會動到雜湊。
- `npx tsx tools/balance/probe.ts --json <檔案>` 與 `tools/balance/probeDiff.ts <前> <後>`：比兩次平衡探針（各策略的前線 F@10/20/40/60、到第 20／30 波的分鐘在 ±5% 內，T1–T8 通過）。夜間檢查比的參考檔 `tools/balance/probe.baseline.json`（探針用預設參數寫出來的）跟著 `fingerprint.baseline.txt` 與 `bench.baseline.json` 一起進 git；`out/` 還是不進 git。
- `npm run bench -- --scenario normal|hits|ailments|effects|poisonBoss|v3fire|enemies`（還有 `hive`、§4.6.7 與 E10a 的 `barrage`、§4.7.8）：一般一局、擊中路徑、異常狀態壓力（瘟疫＋無盡烈焰，第 30 波）、效果佇列、Boss 身上約 500 層毒（和 5 層比，持續傷害每一步的成本要和層數無關，比值 < 1.3）、熔核的角色局（C6.6：GOLDEN-C4 的 `v3fire`，測試資料從第 12 波跑 20 秒，不看 `--start-wave`；不是壓力家族，沒有存活數區間，§4.8）、滿場的 v3 敵人（C7.6：`v3StressData` 配 `stressStats()`，從 `STRESS_START_WAVE` 跑 30 秒，每波八種敵人共 32 隻（13 三角、8 方塊、3 五邊形，盾兵、再生者、衝刺者各 2，射手、召喚者各 1）與一隻帶兩個詞綴的菁英，tick 301 起約 300–400 隻活著；也不是壓力家族，沒有存活數區間與閘門，只有 `--check` 記比值，中位數對 impl §6 的 50 ms 與工作量都只印出來）。
- C4 加的場景（`--scenario` 也接受這些 id）都是**壓力家族**，C5 的 `stressBase` 也是（`hive` 不是，見 §4.6.7）：用壓力 fixture（`src/sim/testing.ts` 的 `stressData`、`stressStats`）從第 30 波跑 30 秒（3 次暖身、20 次計時），tick 300 起約 300 隻活著，不看 `--start-wave`。`--check` 另外要求 seed 1 那一局在 tick 301–1800 的平均存活數在 280–320（釘住工作量），並印出一行壓力報告：中位數、比值、一起計時的 `normal` 的中位數與工作量（存活數、峰值與計數器；`stress` 另有區域、熔岩彈與線段的工作量）。閘門欄的 CI 是下一點的 `--check`（比值與存活數區間）。

  | 場景 | 內容 | 閘門 |
  | --- | --- | --- |
  | `stressM1` | C4.0：只有 M1 的攻擊，其他壓力場景的起點 | CI |
  | `stress` | v1（C4.6）：四個在 M1 擊中時產生地面區域的觸發，效果區域維持在約 64 個；v2（C4.7）：最重的合理熔核，每秒 6 次、每次 2 顆熔岩彈，熔核自己的區域來源掛在自己的事件上；v3（C4.14，C4 的最後版本）：再加雷網全開（感電機率 .3、`outer.lightning` 的線段授予）；v4（C5.6）：再加 32 個召喚物，見 §4.6.7 | STRESS ≤ 4.5、CI |
  | `stressBase` | 原封不動的 v3（C5.6，§4.6.7） | STRESS ≤ 3.5、CI |
  | `shots` | C4.12：M1 的攻擊加上射小投射物的觸發，角色每秒 5 次射 12 發、每次擊殺射 4 發；本機報告（不是 `--check`）另外用塞滿投射物池的探針量 `PROJECTILE_CAP` 時的成本 | CI |
  | `fan` | C4.19：霜晶的冰錐扇，每秒 7.5 輪、每輪 9 道冰錐 | CI |
  | `arc` | C4.20：雷塔的三相雷加六線圈，每秒 6 次放電、每次兩個目標，測試用的連鎖策略每跳分岔 2，讓攻擊打到 `CHAIN_HIT_CAP` | CI |
  | `grants` | C4.21：M1 的攻擊加上光環（`auraRadius` 160，聚能脈衝每第 4 次 × 4）、兩圈各 4 顆的環繞球（半徑 110 與 180）與荊棘 | CI |

- `npm run bench -- --check`（CI，§14）：照 impl §6，參考是同一個 job 裡這一版的 `normal`。每個場景的計時和 `normal` 交替跑，各自取中位數；場景 ÷ `normal` 的比值超過 `tools/balance/bench.baseline.json` 記錄值的 1.5 倍就失敗。整個模擬一起變慢時比值不會動，所以 `normal` 自己的中位數超過 50 ms 也算失敗（本機在 `--check` 裡約 20–25 ms）。比值在本機記錄；效能特性刻意改變（新場景、取捨）或 CI 的機器穩定地不同時，用 `npm run bench -- --check --write` 重新記錄，PR 寫明原因。`--scenario` 只檢查一個場景。
- `--json <檔案>`（C10.5a）：`--share` 與 `--check` 印完報告後，把報告的數字與每一行寫成 JSON（`ShareRecord`、`CheckRecord`）；`--share` 的另外記下每個程序計時的每一輪，暖身輪分開記。印出來的報告不變。
- **機器讀數**（`npm run readings`，`tools/balance/readings.ts`，C10 設計 §2.5）：用子程序（`process.execPath` 加上 tsx 的 loader，macOS 與 Windows 都能跑）依序跑 `bench -- --share --json` 與 `bench -- --check --json`，印出 `bc-incremental readings v1` 到 `end readings` 的區塊並寫到 `out/readings/readings.txt`（兩份 JSON 留在同一個資料夾）。區塊有這台機器（commit、作業系統、CPU、node）；share 的 v4 比值、`stressBase`、占比、`normal` 的中位數、是不是閘門跑與兩個存活數；`--check` 每個場景一行（和它一起計時的 `normal` 中位數，與比值對記錄值）；`implied`：v4 跑 30 秒要幾毫秒，以及 impl §6 的 50 ms 換成這台機器 `normal` 的比值（50 ÷ `normal`）；倒數第二行 `rerun: yes` 表示 `normal` 超過 25 ms（`NORMAL_PRECONDITION_MS`）或不是閘門跑。上限只印出來，readings 不判定（C10 的裁定 L8）：4.5、3.5 與 25 ms 是 bench 的常數，`check` 行的 50 ms 是 `NORMAL_BUDGET_MS`，`implied` 的 50 ms 是 impl §6 給一局 30 秒壓力場景的預算（`STRESS_RUN_BUDGET_MS`）。Hoshi 在 C9 的 Steam 檢查用它量自己的電腦。
- **BENCH**（引擎開發期間，C4 設計 §0.4）：每個改到 `src/sim`、`src/data` 或 `src/meta` 的 commit，用 `npx tsx tools/balance/benchAB.ts --inproc <treeA> <treeB> <normal|hits>` 比 `normal` 與 `hits`。treeA 是參考（前一個 commit，累計時是 0f9dcc5），用 `git archive` 匯出、`node_modules` 用 symlink（`git worktree add` 會寫進 repo 自己的 `.git`）；treeB 是候選。預設 7 個子程序依序跑：每個 import 兩棵樹的 `src/data`、`src/sim`、`src/sim/testing`，各暖身 5 次，再交替各跑 40 次（每輪換先後），印出 treeB 的中位數 ÷ treeA 的中位數；偶數程序先 import treeA、奇數先 import treeB（固定順序時，同一個 commit 的兩份拷貝量到差約 2%）。父程序印出每個程序的比值、兩種 import 順序各自的中位數與全部的中位數。
  - 每個 session 第一次 BENCH 之前先跑 A/A：treeA 對同一個 commit 的另一份 `git archive`（7 個程序、兩個場景），記下中位數。
  - 上限：對前一個 commit 的中位數 ≤ **1.03**；對 0f9dcc5（C4 開始前）的累計中位數 ≤ **1.05**，在每一層的結尾（C4.15、C4.19、C4.21）與最後一個改程式的 commit 量。中位數超過上限**而且**超過這個 session 的 A/A 中位數 + 0.02 才算失敗。
  - 雜訊規則：中位數在門檻的 1.5% 以內時再跑 7 個程序，取 14 個的中位數；之後還失敗就停下，把兩個中位數、各 import 順序的中位數與 A/A 交給 lead。上限從不在 commit 裡改。
  - C4.15 的累計 `normal` 在兩個 session 量到 1.0427 與 1.05085，28 個程序合併是 1.0463；Hoshi 選「先過」（2026-10-19）：以合併的 28 個程序通過，C4.1–C4.14 累積的變慢（設計預期約 1%）在 C5 之後、M2 之前追查。C4.21 的累計是 `normal` 1.0406、`hits` 1.03745（14 個程序的中位數）。
  - C3 對 C2 的 532074c 的 ≤ 1.25 已經退休。不帶 `--inproc` 的成對模式還在，但同一份程式在兩個程序量到的比值是 0.64–1.57，看不出幾個百分點的差別。
- **STRESS**（C4 設計 §0.5）：impl §6 在它的參考機器上量到 `normal` 約 25 ms、要求壓力場景 ≤ 50 ms，也就是比值 ≤ 2.0；這裡的閘門就是比值，在同一個程序裡和 `normal` 交替計時：`npm run bench -- --check --scenario stressBase` 與 `--scenario stress` 的壓力報告。上限：`stressBase`（v3，C4 的壓力）≤ **3.5**（Hoshi 2026-10-15 對 Q1 重問選 (A)「放寬到 3.5 倍」）；`stress` v4（加上 C5 的召喚物）≤ **4.5**（`STRESS_TOTAL_LIMIT`，Hoshi 2026-10-21「放寬到 4.5」）。
  - 同一次的 `normal` 中位數要 ≤ 25 ms。這不是預算（`normal` 的預算是 CI 的 50 ms），只用來發現機器跑在慢的模式：超過就重跑，最多 3 次，然後停下回報數字。
  - 每個比值跑七次，取七次的中位數和上限比（Hoshi 2026-10-22 在 C6.1 的卡片上決定；之前是跑一次，在上限的 3% 以內時再跑兩次，取三次的中位數）。中位數超過上限，這個 commit 就停下（不提交），由 Hoshi 決定；沒有 commit 會改上限，或改場景的組成來壓到上限以下。
  - C5.6 用 `--share`（3 個程序的閘門）量 v4，見 §4.6.7；之後的 C4 commit 用上面兩個 `--check` 的比值。C4.21 量到 `stressBase` 3.265、`stress` v4 4.246。
- **天賦網的 fuzz**（C6.9，C6 設計 §4.9）：`npm run fuzz:web`（CI，§14）。登記的每張網（每個寫好中心盤的角色在每個列出它的範圍）依序輪流分到 1,000 個 build，第 i 個 build 從 `createRng(deriveSeed(1029, 'webFuzz:' + i))` 抽：10–140 次購買、四分之一開第三個融合槽、最佳波次 1、15 或 30（決定揭露）、30 % 轉生（昇華走第一個買到的昇華節點那一條）、三分之一把每條融合的係數放在 `coefRange` 的一端（insensitive 的放 1），再由 `sampleProgress` 從 `canBuy` 接受的節點裡均勻地抽來買，所以每個 build 都合法；起始波次 1、15 或 30（不超過範圍的上限）。每局最多 3,600 tick（60 秒），開局與每個 tick 之後跑 `checkSummonTick`（血量與位置有限、召喚物 ≤ 24、投射物 ≤ 512、連鎖 ≤ 32），每個 tick 之後也看存活數（`ENEMY_CAP_ENFORCED` 是 `true`：存活數超過資料的敵人上限 `aliveLimit` 就是那個 tick 的失敗，上限是 v3 區塊的 `enemyCap`，沒有 `v3` 區塊的表用 400）；結束時 `effectsDropped` 要是 0、`effectBudgetStreakMax` 要小於 30。每 10 個 build 跑兩次，兩次的事件與結果雜湊要相同；拋出例外算那個 tick 的失敗。一局在第一個失敗的 tick 停下，接著跑下一個 build；報告寫出停下的局數（「N runs stopped early」）、各類失敗、峰值（存活、召喚物、飛行中的投射物、連鎖、效果佇列、效果預算連續爆掉的 tick 數）與擊殺、撞擊數，每個失敗附上重現指令（`npm run fuzz:web -- --only fire.full.7`，fixture 的加 `--fixture`）與 build 擁有的節點，任何失敗都以非 0 結束。`runWebFuzz` 不讀時鐘：工具傳 `performance.now` 進去，印出實際耗時、每個 build 每 tick 的微秒數與最慢 10 個對程序內 `normal` 的比值。fixture 的 100 個 build 是第二次呼叫，所以真的內容落地前，harness 與 fixture 的 build 走得到的引擎路徑就跑得到（fixture 的 build 買不到第三個融合核心）。`npm test` 的 V23（`src/meta/web/fuzz.test.ts`）跑 20 個 build × 600 tick，B1 之前在 fixture 上。
- **內容檢查與校準**（C6.9，§6）：`npm run content` 跑 fuzz 以外的每個內容檢查；`npm run calibrate -- --stale` 校準改過的融合並寫回 `calibrated.ts`，`npm test` 的 V9 擋下沒有紀錄、摘要過期或沒人接受的 FAIL。

## 13. i18n

- `en.json` 與 v3 天賦網的 `web.en.json` 是 key 的來源，`zh-TW.json` 與 `web.zh-TW.json` 由編譯器與測試檢查是否缺漏；key 的型別從兩份英文檔合起來產生，打錯 key 會編譯失敗。同一個 key 不能同時在 `en.json` 與 `web.en.json`（`i18n.test.ts`）。
- 插值用 `{name}` 語法，數字一律先經過 `num.ts` 格式化。
- 語系依瀏覽器語言選擇（繁中標籤 `zh-TW`、`zh-Hant`、`zh-HK`、`zh-MO` 用 `zh-TW`，其他用英文）；網址加 `?lang=zh-TW` 或 `?lang=en` 可以直接切換，方便測試。
- 天賦名稱走 `nameKey`；`descKey` 目前沒有畫面用到，M1 做天賦網 UI 時再補文字與檢查。
- 中文字型用 Noto Sans TC（OFL 授權），建置時依實際用到的字做子集化（M3）。

## 14. CI 與發布

- GitHub Actions：`format:check` → `lint` → `typecheck` → `test` → `fuzz:web`（天賦網的 fuzz，§12）→ `bench -- --check`（模擬的效能，§12）→ `checks -- --summary "$GITHUB_STEP_SUMMARY"`（§4 平衡檢查的 PR 子集，`report.md` 寫進這次執行的摘要，有未接受的 FAIL 就失敗，§12）→ `vite build` → `npm run build:electron`（Steam 版的頁面與 Electron 殼，不需要 Electron 的執行檔，§11），`dist/` 存成 artifact，最後一步是「No Electron binary downloaded」（`test ! -e node_modules/electron/dist`）。這條 PR 流程是 `.github/workflows/ci.yml`，C10.4 沒有動它。
- **CI 不下載 Electron**（C9/F1）：Electron 42 起，`npm ci` 不再在 postinstall 下載 Electron 的執行檔（約 120 MB），`ELECTRON_SKIP_BINARY_DOWNLOAD` 也不再有作用；第一次執行 `electron`、`install-electron`，或從 Node `require('electron')` 時才下載。所以 CI 的 `npm ci` 不下載；有測試或 build 步驟真的載入了 Electron 的話，`node_modules/electron/dist` 會出現，最後一步就失敗。`electron` 與 `steamworks.js` 是 exact devDependencies；`package.json` 的 `overrides.electron` 讓 Electron 依賴的 `@types/node` 用根目錄那一份（`node_modules` 裡只有一份，型別檢查不會看到兩份 Node 的全域型別），並把 `@electron-internal/extract-zip` 釘在 1.0.5。
- **Steam 版的指令**（`package.json`；`"main": "dist-electron/main.cjs"`，所以 `electron .` 跑的是殼）：
  - `npm run build:electron`：`vite build --mode steam`（`dist-steam/`），再 `vite build --config vite.electron.config.ts --mode main`（`dist-electron/main.cjs`，先清空資料夾）與 `--mode preload`（旁邊的 `preload.cjs`）。兩個都是給 Node 22 的單一 CommonJS 檔，`electron`、`steamworks.js` 與 Node 內建模組留成 `require()`。
  - `npm run build:steam`：`npm run typecheck` 再 `npm run build:electron`。
  - `npm run electron:install`：`install-electron`，下載 Electron 的執行檔；第一次 `npm run electron` 之前跑。
  - `npm run electron`：`npm run build:electron` 再 `electron .`（App ID 480，沒開 Steam 也能玩）。
  - `npm run steam:check`：同上，加上 `--steam-check`（§11.5）。
  - `npm run smoke:electron`：`npm run build:electron` 再 `tsx tools/electron/smoke.ts`，只在 container 跑：`xvfb-run -a -s "-screen 0 1280x800x24" npm run smoke:electron`，截圖寫到 `out/electron-smoke/`。
  - `npm run fps:steam`（C10）：`npm run build:electron` 再 `electron . --bc-replay=renderStress`（§10.4）。
  - npm 透過 cmd.exe 或 sh 跑這些指令，所以裡面的 `&&` 在 Windows 也能用；在 PowerShell 裡手打要寫 `npm.cmd`（手冊 §2.1）。
- **夜間檢查**（`.github/workflows/nightly.yml`，C10.4，§12）：`schedule` 的 cron 是 `'17 19 * * *'`（UTC，等於台北 03:17；台灣沒有日光節約，所以不用 `timezone:` 這個鍵），也可以在 Actions 頁手動執行（`workflow_dispatch` 的 `ref` 預設空字串、`set` 在 `nightly` 與 `weekly` 之間選）。三個 job：`plan`（10 分鐘）算計畫並輸出分片矩陣與 `weekly`（手動選 `weekly`，或排程當天台北是星期三時是每週集合）；`shard`（120 分鐘、`fail-fast: false`）每個分片一個 job，輸出存成 `nightly-<分片>` artifact（保留 7 天）；`report`（15 分鐘，`needs.plan.result == 'success'` 時就算分片失敗也跑）下載全部分片合併，報告寫進這次執行的摘要，`nightly-report` artifact 保留 90 天。有未接受的 FAIL 或缺分片就讓這次執行失敗，GitHub 才會寄信（收信的是提交 cron 那一行的帳號，也就是 B1 合併的 Hoshi；要換人收信就到 Actions → Nightly → Disable 再 Enable，之後寄給重新啟用的人）。`inputs.*`、`vars.*`、矩陣與 job 輸出（`needs.*.outputs`）的值只透過 `env:` 進到 `run:` 的腳本（公開 repo，不讓 dispatch 的輸入注入腳本）；`ref` 運算式只用在 checkout 的 `ref:` 與 `concurrency.group`，每個 job 都 checkout 同一個。`NIGHTLY_REF` 這個 repository variable 留著但不設（等於 main）：批次分支要跑夜間檢查，等 nightly.yml 進 main 之後用 `workflow_dispatch` 帶 `ref` 跑，在那之前在本機跑 `npm run nightly`。
- 試玩版發布到 itch.io（免費，可以設成限制存取的頁面）：`.github/workflows/itch.yml`，推 `playtest-v*` tag（或在 Actions 頁手動執行）時跑 `npm run check`、`npm run build`、刪掉 source map，再用 butler 推到 `ITCH_TARGET` 的 `html5` channel，userversion 是 `tag+sha`。需要 repo secret `BUTLER_API_KEY`（itch API key，只放 GitHub，不貼在任何地方）。第一次上傳後要在 itch 編輯頁勾「This file will be played in the browser」。
- 試玩版從 tag 之後只修 bug：修好的 commit 打下一個 tag（`playtest-v2`…），CI 自動上傳。
- Steam 版目前只從原始碼跑（`npm run electron`）：`npm run build:steam` 產出 `dist-steam/` 與 `dist-electron/`，還不是打包好的程式。打包（§11.8）與用 SteamPipe 上傳是 M3 的事；`itch.yml` 只發網頁版。
- **角色批次 PR 的附件**（C10 設計 §3.1，L9）：PR 附 `npm run gif -- --character <c>` 的 GIF 與 MP4、手工融合的 `npm run gif -- --fusion <c>.<o>` 和 `npm run clips -- --all` 的片段牆（§10.5）。這個專案的 session 沒有 `gh`，GitHub 也沒有上傳媒體的 REST API，所以 gif.ts 與 clips.ts 只寫檔：批次的 session 把 GIF、MP4 與片段牆複製到 `/mnt/project-files/v3/media/<batch>/`，附在它的 thread 回覆裡；PR 留言（GitHub MCP）放 `report.md` 的內容，並寫出這些檔名。GIF 照 9.5 MB 的階梯縮，二進位檔不進 git。
