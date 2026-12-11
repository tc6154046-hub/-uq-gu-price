# GU・UNIQLO 台日比價

每天記錄 UNIQLO 與 GU 在台灣、日本官網的價格，網站可以搜尋商品、看每件商品的台日價差和歷史價格。

- `scraper/`：抓價程式（Playwright 打開各官網公開的分類頁，讀商品卡片上的價格），並抓臺灣銀行日圓匯率。
- `data/`：`history.json`（每件商品只記錄價格有變動的日子）、`rates.json`、`meta.json`。
- `site/`：靜態網站，部署到 GitHub Pages。
- `.github/workflows/daily.yml`：每天台灣時間 09:00 跑一次，也可以在 Actions 頁手動執行。

台日同款用商品編號（6 位數）配對。歷史價格從開始記錄那天往後累積。

本機執行：

```
npm install
npx playwright install chromium
npm test
ONLY=uq-tw npm run scrape
```

## 在自己的電腦每天跑

官網會擋 GitHub 的伺服器，所以抓價改在自己的電腦上跑，跑完把 `data/` 推上 GitHub，Pages 會自動更新網站。

1. 安裝 Node.js 20 以上和 Git，clone 這個 repo。
2. `npm install`，再 `npx playwright install chromium`（有裝 Google Chrome 的話可以設 `BROWSER_CHANNEL=chrome` 改用它）。
3. 每天執行一次 `./run-daily.sh`（macOS/Linux，用 cron 或 launchd）或 `run-daily.ps1`（Windows，用「工作排程器」）。
