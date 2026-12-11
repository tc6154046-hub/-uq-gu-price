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
