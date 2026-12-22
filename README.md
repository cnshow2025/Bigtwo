# 大老二（四人牌戲，可安裝成 App）

**https://cnshow2025.github.io/Bigtwo/**

四個人用各自的手機一起打，人不夠時由電腦補位，一個人也能玩。

## 安裝與開玩

1. 安卓手機用 Chrome 開上面的網址，按「安裝成 App」（或 Chrome 選單 ⋮ →「安裝應用程式」）。iPhone 用 Safari 開，點「分享」→「加入主畫面」。
2. **和電腦打**：直接開始，沒有網路也能玩。中途離開，6 小時內可以接著打。
3. **和朋友打**：一個人按「開房間」，再按「邀請朋友」。其他人掃 QR code、點連結，或輸入 5 位數房號。
4. 房主按「開始」，空位由電腦補上。

多人連線要注意：

- 每支手機都要能上網。手機透過公用的 [PeerJS](https://peerjs.com/) 服務找到彼此，之後牌局資料走手機之間的 WebRTC 連線。
- 牌局在房主的手機裡進行，所以房主要一直開著 App。切到別的 App 太久，牌局會暫停，回來再繼續；App 被系統關掉時，重新打開按「回到房間」。
- 少數行動網路會擋住手機互連。連不上時，大家改連同一個 Wi-Fi 或熱點再試。

## 沒有網路時的多人玩法（安卓手機 + Termux）

一支安卓手機開熱點並執行伺服器，其他人連上這個熱點，用瀏覽器開網址就能一起打。不用上網，但不能安裝成 App。

**第一次準備（需要上網一次）**

1. 安裝 [Termux](https://f-droid.org/packages/com.termux/)（建議從 F-Droid 下載）。
2. 打開 Termux，依序輸入：
   ```sh
   pkg update
   pkg install nodejs git
   git clone https://github.com/cnshow2025/Bigtwo.git
   cd Bigtwo
   npm install
   ```

**每次開玩**

1. 打開手機的**個人熱點**，讓其他人的手機連上。
2. 在 Termux 輸入：
   ```sh
   cd ~/Bigtwo
   npm start
   ```
3. 開熱點的手機開 `http://localhost:3000`，輸入名字進大廳。第一位進入的人是房主。
4. 按「邀請朋友」，其他人用相機掃 QR code。打不開時，把視窗裡的地址改成熱點手機的 IP（設定 > 熱點，常見的是 `192.168.43.1:3000`）。
5. 房主按「開始」。建議橫拿，直拿也可以。

**更新版本**：`cd ~/Bigtwo && git pull && npm install`

> - 玩的時候不要讓 Termux 被系統關掉，可以在 Termux 的通知裡點「Acquire wakelock」。
> - iPhone 要全螢幕：用 Safari 開網址，點「分享」→「加入主畫面」，再從主畫面打開。
> - `Fighting` 也用 3000 連接埠，兩個要同時開的話，這邊改用 `PORT=3001 npm start`。

## 規則

- 點數：2 最大，接著 A K Q J 10 … 3；點數相同比花色：♠ > ♥ > ♦ > ♣。
- 可以出：單張、對子、順子、葫蘆、鐵支（四張加一張）、同花順。不能出三條或單純的同花。
- 只能用同一種牌型互壓；例外是鐵支和同花順可以壓任何牌型，同花順大於鐵支。
- 順子 23456 最大，A2345 最小；JQKA2、QKA23、KA234 不算順子。點數相同時比最大那張的花色（23456 比 2，A2345 比 5）。
- 有梅花 3 的人先出，第一手要包含梅花 3。
- Pass 後要等下一輪才能再出；其他三家都 Pass 後，最後出牌的人重新先出。
- 每手 30 秒，逾時自動 Pass；輪到自己先出時，自動出最小的單張。
- 有人出完牌就結束。其他人每剩 1 張扣 1 分，10 張以上兩倍，13 張三倍，扣掉的分都給贏家，逐局累計。

## 操作

- 點牌選取，按住滑過可以連選。
- 「提示」會選出建議的牌，連按會換下一種出法。
- 右上角 ☰：規則、音效、全螢幕、回大廳（房主）。

## 斷線與加入

- 斷線時電腦暫代，用同一支手機重新連上就拿回原本的座位和牌。
- 牌局進行中加入的人先旁觀，下一局有電腦的位子就會自動坐下。
- Termux 版的房主離線約 20 秒後，由其他人接手；App 版的牌局在房主手機裡，不能換人。

## 檔案

- `public/engine.js`：牌局核心，負責發牌、輪流、計時、計分、斷線代打，兩種玩法共用。其他玩家的手機只會收到自己的牌。最上面可以改每手限時 `TURN_TIME`、電腦速度 `BOT_DELAY`。
- `public/net.js`：連線層（App 版的 WebRTC、Termux 版的 WebSocket、房主存檔）。
- `server.js`：Termux 版的伺服器。
- `public/sw.js`、`manifest.json`：安裝與離線。
- `public/peerjs.min.js`：開源 WebRTC 連線程式 PeerJS（MIT 授權）。
- `scripts/deploy.sh`：把 `public/` 上線到 GitHub Pages（`gh-pages` 分支）。
- `public/rules.js`：牌型規則和電腦玩家，伺服器和手機共用。
- `public/index.html`、`style.css`、`game.js`、`sfx.js`：手機畫面、操作、音效。
- `public/qrcode.js`：開源 QR code 程式（Kazuhiko Arase，MIT 授權）。
- `test/`：自動測試，執行 `npm test`。
