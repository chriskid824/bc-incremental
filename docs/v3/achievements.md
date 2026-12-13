# 成就清單（Steamworks 設定用）

遊戲裡的成就定義在 `src/save/achievements.ts`：每個成就只看存檔判斷，所以開遊戲時和每次存檔後都會把存檔已達成的成就補解鎖（Steam 當下沒開、或呼叫失敗也會在下次補上）。

Steamworks 後台（App 管理 → 統計與成就 → 成就）要建立**同樣的 API 名稱**，否則解鎖會失敗。顯示名稱與說明在後台填，英文與繁體中文各一份。每個成就一張 256×256 PNG 的已達成圖示（程式繪製的幾何圖形，不是 AI），未達成的灰階版由 Steamworks 自動產生。

**後台狀態（2026-12-13）**：兩個 App 都用「批量匯入 / 匯出」的 CSV 建好了名稱、說明與圖示。完整版已發佈；Demo 只儲存、未發佈，等有成就程式的 Demo build 上傳後再發佈。商店頁「支援功能」的 Steam 成就還沒勾。

完整版（App ID 5554510）建立全部 19 個；Demo（App ID 5560180）只建立「Demo」欄打勾的 7 個。Demo 版程式只會解鎖這 7 個。

| API 名稱 | Demo | 英文名稱 | 英文說明 | 中文名稱 | 中文說明 |
| --- | --- | --- | --- | --- | --- |
| `FIRST_RUN` | ✓ | First Spark | Finish your first run. | 第一道火花 | 完成第一局。 |
| `WAVE_10` | ✓ | Holding the Line | Reach wave 10 with any character. | 守住防線 | 任一角色到達第 10 波。 |
| `WAVE_25` | ✓ | Deeper | Reach wave 25 with any character. | 更深處 | 任一角色到達第 25 波。 |
| `WAVE_40` | ✓ | Halfway Out | Reach wave 40 with any character. | 走到一半 | 任一角色到達第 40 波。 |
| `WAVE_60` |  | Into the Dark | Reach wave 60 with any character. | 深入黑暗 | 任一角色到達第 60 波。 |
| `WAVE_80` |  | The Edge | Reach wave 80 with any character. | 邊緣 | 任一角色到達第 80 波。 |
| `FIRST_FUSION` | ✓ | Fused | Buy your first fusion core. | 融合 | 點出第一個融合核心。 |
| `HAND_FUSIONS` |  | Four Hearts | Discover all 12 fusions between two characters. | 四核共鳴 | 發現 12 條角色之間的手工融合。 |
| `CODEX_COMPLETE` |  | Complete Codex | Discover all 44 fusions. | 圖鑑完成 | 發現全部 44 條融合。 |
| `FIRST_PRESTIGE` | ✓ | Begin Again | Prestige for the first time. | 重新開始 | 第一次轉生。 |
| `ASCENDED` | ✓ | Ascended | Choose an ascendancy. | 昇華 | 選擇一條昇華。 |
| `ALL_CHARACTERS` |  | Every Core | Play a run with all four characters. | 每一顆核心 | 四個角色都玩過一局。 |
| `GAME_CLEAR` |  | Singularity | Defeat the Singularity at wave 100. | 奇點 | 在第 100 波擊敗奇點。 |
| `CLEAR_FIRE` |  | Magma Clear | Defeat the Singularity with Magma Core. | 熔核破關 | 用熔核擊敗奇點。 |
| `CLEAR_ICE` |  | Frost Clear | Defeat the Singularity with Frost Crystal. | 霜晶破關 | 用霜晶擊敗奇點。 |
| `CLEAR_LIGHTNING` |  | Tesla Clear | Defeat the Singularity with Tesla Tower. | 雷塔破關 | 用雷塔擊敗奇點。 |
| `CLEAR_SUMMON` |  | Hive Clear | Defeat the Singularity with Hive. | 蜂巢破關 | 用蜂巢擊敗奇點。 |
| `WAVE_150` |  | Endless | Reach wave 150 in endless mode. | 無盡 | 在無盡模式到達第 150 波。 |
| `PLAY_HOURS_5` |  | Devoted | Play for 5 hours. | 投入 | 遊玩 5 小時。 |

挑戰模式（gd:789）做出來後再加對應成就。
