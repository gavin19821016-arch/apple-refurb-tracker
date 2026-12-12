# Apple 台灣官方整修品追蹤 (Apple Refurbished Tracker)

自動追蹤 [Apple 台灣官方認證整修品商店](https://www.apple.com/tw/shop/refurbished) 的即時庫存、規格與價格變動，並部署至 GitHub Pages。

## 功能特色

- **全自動定時同步**：透過 GitHub Actions 每小時自動抓取 Apple 台灣整修品商店最新上架項目。
- **零外部相依性**：爬蟲腳本 [scripts/collect.py](scripts/collect.py) 僅使用 Python 標準函式庫。
- **即時篩選與搜尋**：依產品分類（Mac、iPad、Apple TV、HomePod、配件）、機型、記憶體、儲存容量與關鍵字快速篩選，支援價格排序與新上架標記。
- **近期售完記錄**：追蹤過去 14 天內曾出現但已下架的整修品。

## 本地執行

```bash
python3 scripts/collect.py
python3 -m http.server 8000 --directory docs
```
