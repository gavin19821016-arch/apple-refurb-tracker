#!/usr/bin/env python3
"""Collect certified refurbished products from Apple Taiwan Store."""

from __future__ import annotations

import json
import re
import urllib.error
import urllib.request
from datetime import datetime, timezone, timedelta
from pathlib import Path
from typing import Any

BASE_URL = "https://www.apple.com"
HUB_URL = f"{BASE_URL}/tw/shop/refurbished"
USER_AGENT = (
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) "
    "AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36"
)

CATEGORY_LABELS = {
    "mac": "Mac",
    "ipad": "iPad",
    "iphone": "iPhone",
    "watch": "Apple Watch",
    "appletv": "Apple TV",
    "homepod": "HomePod",
    "accessories": "配件",
}

DEFAULT_CATEGORIES = ["mac", "ipad", "appletv", "homepod", "accessories"]

TZ_TAIPEI = timezone(timedelta(hours=8))


def fetch_html(url: str) -> str | None:
    req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
    try:
        with urllib.request.urlopen(req, timeout=20) as resp:
            return resp.read().decode("utf-8")
    except urllib.error.HTTPError as exc:
        if exc.code == 404:
            return None
        raise


def discover_categories() -> list[str]:
    html = fetch_html(HUB_URL)
    if not html:
        return DEFAULT_CATEGORIES
    found = re.findall(r"/tw/shop/refurbished/([a-zA-Z0-9_-]+)", html)
    cats: list[str] = []
    for c in found:
        if c == "about":
            continue
        if c not in cats:
            cats.append(c)
    return cats or DEFAULT_CATEGORIES


def extract_bootstrap(html: str) -> dict[str, Any] | None:
    m = re.search(r"window\.REFURB_GRID_BOOTSTRAP\s*=\s*(\{.*?\});", html, re.S)
    if not m:
        return None
    return json.loads(m.group(1))


def clean_text(text: str) -> str:
    return re.sub(r"\s+", " ", text.replace("\u00a0", " ")).strip()


def resolve_specs(
    dimensions: dict[str, str], dictionaries: dict[str, Any]
) -> dict[str, str]:
    dim_dict = dictionaries.get("dimensions", {})
    mapping = {
        "refurbClearModel": "model",
        "dimensionScreensize": "screen_size",
        "dimensionCapacity": "capacity",
        "tsMemorySize": "memory",
        "dimensionColor": "color",
        "dimensionRelYear": "year",
    }
    specs: dict[str, str] = {}
    for src_key, dst_key in mapping.items():
        val = dimensions.get(src_key)
        if not val:
            continue
        entry = dim_dict.get(src_key, {}).get(val)
        if isinstance(entry, dict) and entry.get("text"):
            specs[dst_key] = clean_text(entry["text"])
        else:
            specs[dst_key] = val
    return specs


def pick_image(tile: dict[str, Any]) -> str:
    sources = tile.get("image", {}).get("sources") or []
    for src in sources:
        if src.get("type") == "image/webp" and src.get("srcSet"):
            return src["srcSet"]
    for src in sources:
        if src.get("srcSet"):
            return src["srcSet"]
    return ""


def parse_price(tile: dict[str, Any]) -> tuple[int, str]:
    curr = tile.get("price", {}).get("currentPrice", {})
    raw = curr.get("raw_amount", "0")
    try:
        amount_int = int(round(float(raw)))
    except (TypeError, ValueError):
        amount_int = 0
    formatted = curr.get("amount") or f"NT${amount_int:,}"
    return amount_int, formatted


def normalize_url(details_url: str) -> str:
    if not details_url:
        return HUB_URL
    clean = details_url.split("?", 1)[0]
    if clean.startswith("http"):
        return clean
    return f"{BASE_URL}{clean}"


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
                previous_items[item["part_number"]] = item
            for item in prev_data.get("recently_sold_out", []):
                previous_sold_out[item["part_number"]] = item
            previous_history = prev_data.get("history", [])
        except Exception:
            pass

    categories = discover_categories()
    current_items: list[dict[str, Any]] = []
    seen_parts: set[str] = set()
    category_counts: dict[str, int] = {}

    for cat in categories:
        html = fetch_html(f"{HUB_URL}/{cat}")
        if not html:
            category_counts[cat] = 0
            continue
        bootstrap = extract_bootstrap(html)
        if not bootstrap:
            category_counts[cat] = 0
            continue

        tiles = bootstrap.get("tiles") or []
        dictionaries = bootstrap.get("dictionaries") or {}
        cat_count = 0

        for tile in tiles:
            part_number = tile.get("partNumber")
            if not part_number or part_number in seen_parts:
                continue
            seen_parts.add(part_number)
            cat_count += 1

            price_val, price_fmt = parse_price(tile)
            dims = (tile.get("filters") or {}).get("dimensions") or {}
            specs = resolve_specs(dims, dictionaries)
            title = clean_text(tile.get("title", ""))
            shipping = clean_text(
                (tile.get("omnitureModel") or {}).get("customerCommitString", "")
            )

            prev = previous_items.get(part_number) or previous_sold_out.get(part_number)
            first_seen = prev.get("first_seen", now_iso) if prev else now_iso
            price_history = list(prev.get("price_history", [])) if prev else []
            if not price_history or price_history[-1].get("price") != price_val:
                price_history.append({"date": now_iso, "price": price_val})

            is_new = part_number not in previous_items

            current_items.append(
                {
                    "part_number": part_number,
                    "title": title,
                    "category": cat,
                    "category_label": CATEGORY_LABELS.get(cat, cat.upper()),
                    "price": price_val,
                    "price_formatted": price_fmt,
                    "url": normalize_url(tile.get("productDetailsUrl", "")),
                    "image": pick_image(tile),
                    "specs": specs,
                    "shipping": shipping,
                    "first_seen": first_seen,
                    "last_seen": now_iso,
                    "is_new": is_new,
                    "price_history": price_history[-20:],
                }
            )

        category_counts[cat] = cat_count

    # Track recently sold out items (seen previously, not in current_items, within 14 days)
    cutoff = now - timedelta(days=14)
    recently_sold_out: list[dict[str, Any]] = []
    for part, item in {**previous_sold_out, **previous_items}.items():
        if part in seen_parts:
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
    recently_sold_out = recently_sold_out[:30]

    # Append snapshot to history (keep last 60 entries)
    history = list(previous_history)
    history.append(
        {
            "timestamp": now_iso,
            "total": len(current_items),
            "categories": category_counts,
        }
    )
    history = history[-60:]

    payload = {
        "updated_at": now_iso,
        "source": HUB_URL,
        "total": len(current_items),
        "categories": [
            {
                "id": cat,
                "label": CATEGORY_LABELS.get(cat, cat.upper()),
                "count": category_counts.get(cat, 0),
            }
            for cat in categories
        ],
        "items": current_items,
        "recently_sold_out": recently_sold_out,
        "history": history,
    }

    serialized = json.dumps(payload, ensure_ascii=False, indent=2)
    out_file.write_text(serialized, encoding="utf-8")
    (docs_data_dir / "refurbished.json").write_text(serialized, encoding="utf-8")

    print(
        f"Collected {len(current_items)} items across {len(categories)} categories "
        f"({category_counts}) at {now_iso}"
    )
    return payload


if __name__ == "__main__":
    collect()
