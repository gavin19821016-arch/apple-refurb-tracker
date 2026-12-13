# Apple 台灣福利品即時追蹤 (Apple Refurbished Tracker)

自動追蹤台灣各大通路的 Apple 整修品與福利品庫存、規格與價格變動，並部署至 GitHub Pages。

## 收錄通路

- **Apple 台灣官方整修品商店**（原廠認證整修品）
- **PChome 24h 購物**
- **friDay 購物**
- **STUDIO A**（SA 認證福利機）
- **德誼數位 Data Express**
- **momo 購物網**（透過台灣自架 Self-Hosted Runner 抓取）

## 功能特色

- **全自動定時同步**：GitHub Actions 每小時自動更新資料並部署至 GitHub Pages。
- **零外部相依性**：爬蟲腳本 [scripts/collect.py](scripts/collect.py) 僅使用 Python 3 標準函式庫。
- **即時篩選與跨通路比價**：依通路、產品分類、預算區間、機型、記憶體、儲存容量與關鍵字篩選，支援格狀／列表檢視、深淺色模式與商品詳情預覽。

## 啟用 momo 購物網抓取（台灣 Self-Hosted Runner 設定指南）

由於 momo 購物網會封鎖雲端／資料中心 IP（`HTTP 403`），本專案已將 momo 抓取拆分為獨立的 [.github/workflows/momo-self-hosted.yml](.github/workflows/momo-self-hosted.yml)，雲端排程遇到 `403` 時會自動略過並保留既有 momo 資料。

只要在您台灣的電腦（macOS / Windows / Linux / NAS）安裝一次官方 GitHub Actions Runner 即可自動抓取 momo：

1. 前往 GitHub 專案頁面：**Settings** → **Actions** → **Runners** → 點擊 **New self-hosted runner**。
2. 選擇您的作業系統（macOS / Windows / Linux），依照畫面上的指令下載並設定 Runner（需確定該電腦已安裝 Python 3 與 Git）。
3. 啟動 Runner（或設定為背景服務 `./svc.sh install && ./svc.sh start`）。
4. 完成後可到 **Actions** → **Collect momo (Self-Hosted Taiwan Runner)** 點擊 **Run workflow** 立即測試；之後每小時 `:25` 會自動執行並同步至 GitHub Pages。

## 本地執行

```bash
# 抓取全部通路（在雲端環境會自動略過 momo 的 403）
python3 scripts/collect.py

# 只更新 momo 並保留其他通路資料
python3 scripts/collect.py --only momo

# 本地預覽網頁
python3 -m http.server 8000 --directory docs
```
