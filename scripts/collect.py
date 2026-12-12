#!/usr/bin/env python3
"""Collect Apple refurbished / open-box products from Apple TW, PChome 24h, and Yahoo Shopping."""

from __future__ import annotations

import json
import re
import urllib.error
import urllib.parse
import urllib.request
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any

APPLE_BASE_URL = "https://www.apple.com"
APPLE_HUB_URL = f"{APPLE_BASE_URL}/tw/shop/refurbished"

USER_AGENT = (
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) "
    "AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36"
)

SOURCE_LABELS = {
    "apple_tw": "Apple 台灣官網",
    "pchome": "PChome 24h",
    "yahoo": "Yahoo 購物中心",
}

CATEGORY_LABELS = {
    "mac": "Mac",
    "ipad": "iPad",
    "iphone": "iPhone",
    "watch": "Apple Watch",
    "audio": "AirPods / HomePod",
    "appletv": "Apple TV",
    "accessories": "配件",
}

DEFAULT_APPLE_CATEGORIES = ["mac", "ipad", "appletv", "homepod", "accessories"]

TZ_TAIPEI = timezone(timedelta(hours=8))

REFURB_KEYWORDS = ("福利品", "整修品", "整新品", "展示機", "拆封")
EXCLUDE_KEYWORDS = (
    "保護殼",
    "手機殼",
    "防摔殼",
    "保護貼",
    "玻璃貼",
    "螢幕貼",
    "鏡頭貼",
    "充電線",
    "傳輸線",
    "轉接頭",
    "轉接線",
    "行動電源",
    "錶帶",
    "適用",
    "副廠",
    "收納包",
    "支架",
    "貼膜",
)
APPLE_PRODUCT_KEYWORDS = (
    "apple",
    "iphone",
    "ipad",
    "macbook",
    "imac",
    "mac mini",
    "mac studio",
    "mac pro",
    "airpods",
    "homepod",
    "apple watch",
    "apple tv",
    "apple pencil",
    "magic keyboard",
    "巧控鍵盤",
)


def fetch_text(url: str) -> str | None:
    req = urllib.request.Request(
        url,
        headers={
            "User-Agent": USER_AGENT,
            "Accept-Language": "zh-TW,zh;q=0.9,en;q=0.8",
        },
    )
    try:
        with urllib.request.urlopen(req, timeout=20) as resp:
            return resp.read().decode("utf-8", errors="ignore")
    except urllib.error.HTTPError as exc:
        if exc.code == 404:
            return None
        raise


def clean_text(text: str) -> str:
    return re.sub(r"\s+", " ", text.replace("\u00a0", " ")).strip()


def infer_category(title: str, default_cat: str = "accessories") -> str:
    t = title.lower()
    if any(k in t for k in ("macbook", "imac", "mac mini", "mac studio", "mac pro")):
        return "mac"
    if "iphone" in t:
        return "iphone"
    if "ipad" in t:
        return "ipad"
    if "watch" in t:
        return "watch"
    if "airpods" in t or "homepod" in t:
        return "audio"
    if "apple tv" in t:
        return "appletv"
    if "pencil" in t or "keyboard" in t or "巧控" in t or "airtag" in t:
        return "accessories"
    return default_cat


def infer_specs_from_title(title: str) -> dict[str, str]:
    specs: dict[str, str] = {}
    t = title

    # Model
    for pattern, label in [
        (r"MacBook\s*Pro", "MacBook Pro"),
        (r"MacBook\s*Air", "MacBook Air"),
        (r"MacBook\s*Neo", "MacBook Neo"),
        (r"Mac\s*mini", "Mac mini"),
        (r"Mac\s*Studio", "Mac Studio"),
        (r"iMac", "iMac"),
        (r"iPad\s*Pro", "iPad Pro"),
        (r"iPad\s*Air", "iPad Air"),
        (r"iPad\s*mini", "iPad mini"),
        (r"\biPad\b", "iPad"),
        (r"iPhone\s*\d+\s*(?:Pro\s*Max|Pro|Plus|mini|e)?", None),
        (r"Apple\s*Watch\s*(?:Ultra\s*\d*|Series\s*\d+|SE)?", None),
        (r"AirPods\s*(?:Pro(?:\s*\d)?|Max|\d)?", None),
    ]:
        m = re.search(pattern, t, re.I)
        if m:
            specs["model"] = label or clean_text(m.group(0))
            break

    # Capacity (e.g. 256GB, 512G, 1TB)
    m_cap = re.search(r"\b(64|128|256|512)\s*GB?\b|\b(1|2|4|8)\s*TB?\b", t, re.I)
    if m_cap:
        cap = m_cap.group(0).upper().replace(" ", "")
        if cap.endswith("G") and not cap.endswith("GB"):
            cap += "B"
        if cap.endswith("T") and not cap.endswith("TB"):
            cap += "B"
        specs["capacity"] = cap

    # Screen size
    m_scr = re.search(r"(\d+(?:\.\d+)?)\s*吋", t)
    if m_scr:
        specs["screen_size"] = f"{m_scr.group(1)} 吋"

    return specs


def is_valid_third_party_apple_refurb(title: str, brand: str = "") -> bool:
    t = title.lower()
    b = brand.lower()
    if not any(k in t for k in REFURB_KEYWORDS):
        return False
    if any(k in t for k in EXCLUDE_KEYWORDS):
        return False
    if b and b != "apple" and "apple" not in t and not any(k in t for k in APPLE_PRODUCT_KEYWORDS):
        return False
    if not any(k in t for k in APPLE_PRODUCT_KEYWORDS):
        return False
    return True


# ---------------------------------------------------------------------------
# Source 1: Apple Taiwan Certified Refurbished
# ---------------------------------------------------------------------------
def collect_apple_tw() -> list[dict[str, Any]]:
    html = fetch_text(APPLE_HUB_URL)
    categories: list[str] = []
    if html:
        for c in re.findall(r"/tw/shop/refurbished/([a-zA-Z0-9_-]+)", html):
            if c != "about" and c not in categories:
                categories.append(c)
    if not categories:
        categories = DEFAULT_APPLE_CATEGORIES

    items: list[dict[str, Any]] = []
    seen: set[str] = set()

    for cat in categories:
        page = fetch_text(f"{APPLE_HUB_URL}/{cat}")
        if not page:
            continue
        m = re.search(r"window\.REFURB_GRID_BOOTSTRAP\s*=\s*(\{.*?\});", page, re.S)
        if not m:
            continue
        bootstrap = json.loads(m.group(1))
        tiles = bootstrap.get("tiles") or []
        dim_dict = (bootstrap.get("dictionaries") or {}).get("dimensions", {})

        for tile in tiles:
            part = tile.get("partNumber")
            if not part or part in seen:
                continue
            seen.add(part)

            curr = (tile.get("price") or {}).get("currentPrice") or {}
            try:
                price_val = int(round(float(curr.get("raw_amount", "0"))))
            except (TypeError, ValueError):
                price_val = 0
            price_fmt = curr.get("amount") or f"NT${price_val:,}"

            dims = (tile.get("filters") or {}).get("dimensions") or {}
            specs: dict[str, str] = {}
            for src_key, dst_key in {
                "refurbClearModel": "model",
                "dimensionScreensize": "screen_size",
                "dimensionCapacity": "capacity",
                "tsMemorySize": "memory",
                "dimensionColor": "color",
                "dimensionRelYear": "year",
            }.items():
                val = dims.get(src_key)
                if val:
                    entry = dim_dict.get(src_key, {}).get(val)
                    specs[dst_key] = (
                        clean_text(entry["text"])
                        if isinstance(entry, dict) and entry.get("text")
                        else val
                    )

            sources = (tile.get("image") or {}).get("sources") or []
            img = ""
            for s in sources:
                if s.get("type") == "image/webp" and s.get("srcSet"):
                    img = s["srcSet"]
                    break
            if not img and sources:
                img = sources[0].get("srcSet", "")

            details_url = (tile.get("productDetailsUrl") or "").split("?", 1)[0]
            full_url = (
                details_url
                if details_url.startswith("http")
                else f"{APPLE_BASE_URL}{details_url}"
            )

            mapped_cat = "audio" if cat == "homepod" else cat
            items.append(
                {
                    "id": f"apple_tw:{part}",
                    "part_number": part,
                    "source": "apple_tw",
                    "source_label": SOURCE_LABELS["apple_tw"],
                    "title": clean_text(tile.get("title", "")),
                    "category": mapped_cat,
                    "category_label": CATEGORY_LABELS.get(mapped_cat, mapped_cat.upper()),
                    "price": price_val,
                    "price_formatted": price_fmt,
                    "url": full_url or APPLE_HUB_URL,
                    "image": img,
                    "specs": specs,
                    "badge": "原廠認證整修品",
                }
            )
    return items


# ---------------------------------------------------------------------------
# Source 2: PChome 24h
# ---------------------------------------------------------------------------
def collect_pchome() -> list[dict[str, Any]]:
    queries = [
        ("Apple 福利品", 1),
        ("Apple 福利品", 2),
        ("iPhone 福利品", 1),
        ("MacBook 福利品", 1),
        ("iPad 福利品", 1),
    ]
    items: list[dict[str, Any]] = []
    seen: set[str] = set()

    for q, page in queries:
        url = (
            "https://ecshweb.pchome.com.tw/search/v4.3/all/results"
            f"?q={urllib.parse.quote(q)}&page={page}&sort=sale/dc"
        )
        try:
            raw = fetch_text(url)
            if not raw:
                continue
            data = json.loads(raw)
        except Exception:
            continue

        for prod in data.get("Prods") or []:
            pid = prod.get("Id")
            if not pid or pid in seen:
                continue
            title = clean_text(prod.get("Name", ""))
            if not is_valid_third_party_apple_refurb(title):
                continue
            seen.add(pid)

            price_val = int(prod.get("Price") or 0)
            if price_val <= 0:
                continue
            cat = infer_category(title)
            pic = prod.get("PicB") or prod.get("PicS") or ""
            img = f"https://cs-a.ecimg.tw{pic}" if pic.startswith("/") else pic

            items.append(
                {
                    "id": f"pchome:{pid}",
                    "part_number": pid,
                    "source": "pchome",
                    "source_label": SOURCE_LABELS["pchome"],
                    "title": title,
                    "category": cat,
                    "category_label": CATEGORY_LABELS.get(cat, "配件"),
                    "price": price_val,
                    "price_formatted": f"NT${price_val:,}",
                    "url": f"https://24h.pchome.com.tw/prod/{pid}",
                    "image": img,
                    "specs": infer_specs_from_title(title),
                    "badge": "賣場福利品",
                }
            )
    return items


# ---------------------------------------------------------------------------
# Source 3: Yahoo 奇摩購物中心
# ---------------------------------------------------------------------------
def collect_yahoo() -> list[dict[str, Any]]:
    queries = ["Apple 福利品", "iPhone 福利品", "MacBook 福利品", "iPad 福利品"]
    items: list[dict[str, Any]] = []
    seen: set[str] = set()

    for q in queries:
        url = f"https://tw.buy.yahoo.com/search/product?p={urllib.parse.quote(q)}"
        try:
            html = fetch_text(url)
            if not html:
                continue
        except Exception:
            continue

        for m in re.finditer(r"<script[^>]*ld\+json[^>]*>(.*?)</script>", html, re.S):
            try:
                parsed = json.loads(m.group(1))
            except Exception:
                continue
            blocks = parsed if isinstance(parsed, list) else [parsed]
            for block in blocks:
                if not isinstance(block, dict) or block.get("@type") != "ItemList":
                    continue
                for elem in block.get("itemListElement") or []:
                    prod = elem.get("item") or {}
                    sku = str(prod.get("sku") or "")
                    title = clean_text(prod.get("name", ""))
                    brand = (prod.get("brand") or {}).get("name", "")
                    if not sku or sku in seen:
                        continue
                    if not is_valid_third_party_apple_refurb(title, brand):
                        continue
                    seen.add(sku)

                    offers = prod.get("offers") or {}
                    try:
                        price_val = int(round(float(offers.get("price", 0))))
                    except (TypeError, ValueError):
                        price_val = 0
                    if price_val <= 0:
                        continue

                    imgs = prod.get("image") or []
                    img = imgs[0] if isinstance(imgs, list) and imgs else (imgs if isinstance(imgs, str) else "")
                    cat = infer_category(title)

                    items.append(
                        {
                            "id": f"yahoo:{sku}",
                            "part_number": sku,
                            "source": "yahoo",
                            "source_label": SOURCE_LABELS["yahoo"],
                            "title": title,
                            "category": cat,
                            "category_label": CATEGORY_LABELS.get(cat, "配件"),
                            "price": price_val,
                            "price_formatted": f"NT${price_val:,}",
                            "url": offers.get("url") or url,
                            "image": img,
                            "specs": infer_specs_from_title(title),
                            "badge": "賣場福利品",
                        }
                    )
    return items


# ---------------------------------------------------------------------------
# Main merge & history tracking
# ---------------------------------------------------------------------------
def collect() -> dict[str, Any]:
    now = datetime.now(TZ_TAIPEI)
    now_iso = now.isoformat(timespec="seconds")

    root = Path(__file__).resolve().parent.parent
    data_dir = root / "data"
    docs_data_dir = root / "docs" / "data"
    data_dir.mkdir(parents=True, exist_ok=True)
    docs_data_dir.mkdir(parents=True, exist_ok=True)

    out_file = data_dir / "refurbished.json"
    previous_items: dict[str, dict[str, Any]] = {}
    previous_sold_out: dict[str, dict[str, Any]] = {}
    previous_history: list[dict[str, Any]] = []

    if out_file.exists():
        try:
            prev_data = json.loads(out_file.read_text(encoding="utf-8"))
            for item in prev_data.get("items", []):
                key = item.get("id") or item.get("part_number")
                if key:
                    previous_items[key] = item
            for item in prev_data.get("recently_sold_out", []):
                key = item.get("id") or item.get("part_number")
                if key:
                    previous_sold_out[key] = item
            previous_history = prev_data.get("history", [])
        except Exception:
            pass

    raw_items: list[dict[str, Any]] = []
    source_counts: dict[str, int] = {}

    for src_id, fn in [
        ("apple_tw", collect_apple_tw),
        ("pchome", collect_pchome),
        ("yahoo", collect_yahoo),
    ]:
        try:
            fetched = fn()
        except Exception as exc:
            print(f"[{src_id}] error: {exc}")
            fetched = []
        source_counts[src_id] = len(fetched)
        raw_items.extend(fetched)

    current_items: list[dict[str, Any]] = []
    seen_ids: set[str] = set()
    category_counts: dict[str, int] = {k: 0 for k in CATEGORY_LABELS}

    for item in raw_items:
        item_id = item["id"]
        if item_id in seen_ids:
            continue
        seen_ids.add(item_id)

        cat = item["category"]
        category_counts[cat] = category_counts.get(cat, 0) + 1

        prev = previous_items.get(item_id) or previous_sold_out.get(item_id)
        first_seen = prev.get("first_seen", now_iso) if prev else now_iso
        price_history = list(prev.get("price_history", [])) if prev else []
        if not price_history or price_history[-1].get("price") != item["price"]:
            price_history.append({"date": now_iso, "price": item["price"]})

        is_new = bool(previous_items) and (item_id not in previous_items)

        enriched = dict(item)
        enriched["first_seen"] = first_seen
        enriched["last_seen"] = now_iso
        enriched["is_new"] = is_new
        enriched["price_history"] = price_history[-20:]
        current_items.append(enriched)

    # Track recently sold out items (within 14 days)
    cutoff = now - timedelta(days=14)
    recently_sold_out: list[dict[str, Any]] = []
    for key, item in {**previous_sold_out, **previous_items}.items():
        if key in seen_ids:
            continue
        try:
            last_dt = datetime.fromisoformat(item["last_seen"])
            if last_dt.tzinfo is None:
                last_dt = last_dt.replace(tzinfo=TZ_TAIPEI)
            if last_dt < cutoff:
                continue
        except Exception:
            continue
        sold_item = dict(item)
        sold_item["is_new"] = False
        sold_item.setdefault("sold_out_at", now_iso)
        recently_sold_out.append(sold_item)

    recently_sold_out.sort(key=lambda x: x.get("sold_out_at", ""), reverse=True)
    recently_sold_out = recently_sold_out[:40]

    history = list(previous_history)
    history.append(
        {
            "timestamp": now_iso,
            "total": len(current_items),
            "sources": source_counts,
            "categories": category_counts,
        }
    )
    history = history[-60:]

    payload = {
        "updated_at": now_iso,
        "total": len(current_items),
        "sources": [
            {
                "id": src_id,
                "label": SOURCE_LABELS[src_id],
                "count": source_counts.get(src_id, 0),
            }
            for src_id in SOURCE_LABELS
        ],
        "categories": [
            {
                "id": cat_id,
                "label": label,
                "count": category_counts.get(cat_id, 0),
            }
            for cat_id, label in CATEGORY_LABELS.items()
        ],
        "items": current_items,
        "recently_sold_out": recently_sold_out,
        "history": history,
    }

    serialized = json.dumps(payload, ensure_ascii=False, indent=2)
    out_file.write_text(serialized, encoding="utf-8")
    (docs_data_dir / "refurbished.json").write_text(serialized, encoding="utf-8")

    print(
        f"Collected {len(current_items)} items | sources={source_counts} | "
        f"categories={category_counts} at {now_iso}"
    )
    return payload


if __name__ == "__main__":
    collect()
