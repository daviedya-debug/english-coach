# English Coach 英文教練 (P1 + P2)

個人英文學習 PWA：電腦、手機都能用，資料存在自己的裝置，不需要伺服器。

## 功能
- **單字**：CEFR-J 分級詞表（約 8,600 字）＋ FSRS 間隔複習；AI 補中文釋義與例句，存在裝置上
- **閱讀與聽力**：依等級與主題由 AI 寫短文＋4 題理解題；用 CEFR 詞表自動檢查有沒有太難的字（太難會自動請 AI 簡化一次）；點任何字查意思並加入單字卡；可「只聽不看」做聽力練習、調整朗讀速度
- **口說**
  - 語音對話：按麥克風，用英文、中文或中英夾雜說都可以。AI 直接聽音檔，告訴你「可以這樣說」、文法錯誤、不會的字（可一鍵加入單字卡），再用英文回應你
  - 跟讀：聽一句、自己說，AI 給 1 到 5 顆星與發音提示（AI 估計，僅供參考）
- **辨識文字確認**：所有說話的地方（口說、跟讀、角色扮演、搭配詞、回答題、練習中心）說完後，會先顯示「我聽到的是…」，可以直接修改再送出，或重錄。要關閉可到設定取消勾選。AI 辨識會多呼叫一次 Gemini（很短）
- **會話練習**（底部「會話」頁，仿多益）
  - 聽力題：問答（5 題）、短對話（3 題）、短獨白（3 題）；先聽不看字，兩個角色用不同聲音，可慢速與重播；作答後看原文、中文翻譯和重點搭配詞；答錯進錯題本
  - 對話（角色扮演）：AI 寫一段對話，你演其中一方，看中文提示用說的回答，每句有 1 到 5 顆星與更自然的說法
  - 回答題（多益口說式）：回答問題、提出解決方案；先聽題、準備 15 秒、再回答，AI 給評分、改進建議與參考答案
  - 搭配詞：每組 8 個（如 make a decision），有選填空、挑自然句、配對、開口說四種練習，並附常見誤用；可收進單字卡一起複習
- **練習中心**（「單字」頁右上切換 🎮 練習中心；多數題型**不用 AI、不花額度**，用你的單字卡與內建例句出題）
  - 今日課程：一鍵約 18 題混合，依單字熟悉度自動換題型，完成後成績計入升級進度
  - 單字練習：聽音配對、聽寫拼字、字母重組、選擇題、例句填空
  - 句子練習：句子重組（中文拼英文）、聽句重組、跟著我說（補空格並說出整句，不方便說話時可改用選的）
  - 聽力練習：整句聽寫、聽力填空、辨音（ship / sheep）、數字／時間／價格、連音與弱讀（wanna、gonna）、聽後複述（需 AI）
  - 通勤模式：自動循環「英文 → 中文 → 慢速英文」，不用看螢幕。注意：手機鎖屏後瀏覽器可能停止朗讀，建議螢幕保持開啟
- **升級判定**：今日頁顯示「升級進度」。單字掌握、聽力與閱讀、口說、文法與搭配詞四項都達 80%，且在這個等級練習滿 14 天，就能挑戰升級考（約 17 題：聽力、閱讀、文法、搭配詞各一段加 1 題口說，答對 80% 升級）。也可提前挑戰；最近正確率偏低時會建議改回前一級，由你決定。門檻可在 `src/lib/promotion.ts` 的 `PROMO` 修改
- **文法練習**：依等級與文法重點出 5 題，中文解說在前、英文在後
- **錯題本**：閱讀與文法答錯自動收進來，重測連續答對 2 次就移除
- **寫作批改**（選配）
- **今日計畫**（約 15 到 30 分鐘）、連續天數、最近 7 天統計、匯出／匯入備份
- AI 可切換 Gemini（有免費額度）或 OpenAI（需另外儲值）。語音「AI 直接聽」只支援 Gemini；用 OpenAI 時改用瀏覽器語音辨識（一次只能一種語言）

## 語音注意事項
- 麥克風只能在 **https 網址或 localhost** 使用。手機請用部署後的網址（GitHub Pages），區域網路的 http 網址不能用麥克風。
- 錄音在瀏覽器內轉成 16 kHz 單聲道 WAV 再送 Gemini，單次最長 60 秒。
- 沒有金鑰或選「瀏覽器辨識」時，用 Chrome／Edge／Safari 內建辨識，免費但要手動選要辨識中文還是英文。

## 本機執行（Windows 需先安裝 Node.js 20+）
```
npm install
npm run dev        # 開發，手機同 Wi-Fi 可用顯示的網址開啟
npm run build      # 輸出到 dist/
```

## 取得免費 Gemini 金鑰
到 https://aistudio.google.com → Get API key → 貼到 App 的「設定」頁 → 按「測試連線」。
金鑰只存在該裝置的瀏覽器，換裝置要各貼一次。

## 部署成可在手機使用的網址（二選一，皆免費）
**GitHub Pages**：把專案推到 GitHub 的 main 分支，Repo → Settings → Pages → Source 選 GitHub Actions，
`.github/workflows/deploy.yml` 會自動建置並發佈。
**Cloudflare Pages**：連接 GitHub repo，Build command 填 `npm run build`，Output directory 填 `dist`。

## 安裝到手機／電腦
- Android Chrome：選單 → 加到主畫面／安裝應用程式
- iPhone Safari：分享 → 加入主畫面
- 電腦 Chrome／Edge：網址列右側的安裝圖示

## 多裝置雲端同步
進度存在你自己的**私人** repo（例如 `english-coach-data`）的 `progress.json`，每台裝置各自設定一次：

1. GitHub → Settings → Developer settings → Personal access tokens → Fine-grained tokens → Generate new token
2. Repository access 選 **Only select repositories**，只勾資料 repo；Permissions → Repository permissions → **Contents: Read and write**
3. 複製 token（`github_pat_…`），貼到 App：更多 → 設定 → 雲端同步，並填資料 repo（`owner/name`），按「立即同步」

同步內容：單字進度、每日紀錄、短文、聽力與搭配詞題組、練習成績（升級判定用）、錯題、查字紀錄、等級與每日目標。**不會**同步 API 金鑰與 token。
時機：開啟 App、學習後約 30 秒、離開／回到 App、網路恢復時。

合併規則：單字卡以較新的修改為準；每日統計取各欄位較大值；短文與錯題取聯集；等級與每日目標以最後修改的為準。

限制：
- 刪除不會同步（清除進度時可選擇一併刪雲端）
- 不是即時；兩台離線各自複習同一張卡，只會保留較新的一次
- token 存在各裝置的瀏覽器儲存空間，請只給單一 repo 的 Contents 權限
- iOS 不能在背景同步，需開啟 App 才會同步

## 換裝置（離線備份）
設定 → 匯出 → 把檔案傳到另一台 → 設定 → 匯入（匯出檔不含金鑰與 token）。

## 尚未做
- YouTube 字幕學習（只放在翻譯 App）

## 資料來源
CEFR-J Vocabulary Profile v1.5（Tono Laboratory, TUFS）與 Octanove Vocabulary Profile C1/C2 v1.0（CC BY-SA 4.0），
經 Open Language Profiles 取得，原始檔在 `data/raw/`。重新產生詞表：`npm run words`。
