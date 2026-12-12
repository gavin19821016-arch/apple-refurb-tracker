(() => {
  const state = {
    data: null,
    source: "all",
    category: "all",
    model: "all",
    memory: "all",
    capacity: "all",
    sort: "default",
    query: "",
    newOnly: false,
  };

  const els = {
    updatedAt: document.getElementById("updatedAt"),
    statTotal: document.getElementById("statTotal"),
    statNew: document.getElementById("statNew"),
    statMinPrice: document.getElementById("statMinPrice"),
    statSoldOut: document.getElementById("statSoldOut"),
    sourceTabs: document.getElementById("sourceTabs"),
    categoryTabs: document.getElementById("categoryTabs"),
    searchInput: document.getElementById("searchInput"),
    modelFilter: document.getElementById("modelFilter"),
    memoryFilter: document.getElementById("memoryFilter"),
    capacityFilter: document.getElementById("capacityFilter"),
    sortSelect: document.getElementById("sortSelect"),
    newOnlyToggle: document.getElementById("newOnlyToggle"),
    resultCount: document.getElementById("resultCount"),
    resetFiltersBtn: document.getElementById("resetFiltersBtn"),
    emptyResetBtn: document.getElementById("emptyResetBtn"),
    productGrid: document.getElementById("productGrid"),
    emptyState: document.getElementById("emptyState"),
    soldOutSection: document.getElementById("soldOutSection"),
    soldOutList: document.getElementById("soldOutList"),
  };

  function formatTaipeiTime(isoString) {
    if (!isoString) return "未知";
    const dt = new Date(isoString);
    if (Number.isNaN(dt.getTime())) return isoString;
    return new Intl.DateTimeFormat("zh-TW", {
      timeZone: "Asia/Taipei",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    }).format(dt);
  }

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function renderStats(data) {
    const items = data.items || [];
    const newCount = items.filter((i) => i.is_new).length;
    const minPrice = items.length
      ? Math.min(...items.map((i) => i.price).filter((p) => p > 0))
      : 0;
    const soldOutCount = (data.recently_sold_out || []).length;

    els.updatedAt.textContent = `更新：${formatTaipeiTime(data.updated_at)}`;
    els.statTotal.textContent = items.length.toLocaleString();
    els.statNew.textContent = newCount.toLocaleString();
    els.statMinPrice.textContent = minPrice ? `NT$${minPrice.toLocaleString()}` : "-";
    els.statSoldOut.textContent = soldOutCount.toLocaleString();
  }

  function renderSources(data) {
    const total = (data.items || []).length;
    const sources = data.sources || [];
    const tabs = [{ id: "all", label: "全部通路", count: total }, ...sources];

    els.sourceTabs.innerHTML = tabs
      .map(
        (src) => `
        <button
          type="button"
          class="src-tab ${state.source === src.id ? "active" : ""}"
          data-src="${escapeHtml(src.id)}"
        >
          <span>${escapeHtml(src.label)}</span>
          <span class="cat-count">${src.count}</span>
        </button>
      `
      )
      .join("");

    els.sourceTabs.querySelectorAll(".src-tab").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.source = btn.dataset.src;
        state.category = "all";
        state.model = "all";
        state.memory = "all";
        state.capacity = "all";
        renderSources(state.data);
        renderCategories(state.data);
        populateSubFilters();
        renderProducts();
      });
    });
  }

  function renderCategories(data) {
    const sourceItems = (data.items || []).filter(
      (i) => state.source === "all" || i.source === state.source
    );
    const countsByCat = {};
    for (const item of sourceItems) {
      countsByCat[item.category] = (countsByCat[item.category] || 0) + 1;
    }

    const cats = (data.categories || []).map((c) => ({
      id: c.id,
      label: c.label,
      count: countsByCat[c.id] || 0,
    }));
    const tabs = [{ id: "all", label: "全部分類", count: sourceItems.length }, ...cats];

    els.categoryTabs.innerHTML = tabs
      .map(
        (cat) => `
        <button
          type="button"
          class="cat-tab ${state.category === cat.id ? "active" : ""}"
          data-cat="${escapeHtml(cat.id)}"
        >
          <span>${escapeHtml(cat.label)}</span>
          <span class="cat-count">${cat.count}</span>
        </button>
      `
      )
      .join("");

    els.categoryTabs.querySelectorAll(".cat-tab").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.category = btn.dataset.cat;
        state.model = "all";
        state.memory = "all";
        state.capacity = "all";
        populateSubFilters();
        renderCategories(state.data);
        renderProducts();
      });
    });
  }

  function populateSubFilters() {
    const items = (state.data?.items || []).filter(
      (i) =>
        (state.source === "all" || i.source === state.source) &&
        (state.category === "all" || i.category === state.category)
    );

    const fillSelect = (selectEl, key, defaultLabel) => {
      const values = Array.from(
        new Set(items.map((i) => i.specs?.[key]).filter(Boolean))
      ).sort((a, b) => a.localeCompare(b, "zh-Hant"));
      selectEl.innerHTML =
        `<option value="all">${defaultLabel}</option>` +
        values
          .map((v) => `<option value="${escapeHtml(v)}">${escapeHtml(v)}</option>`)
          .join("");
      selectEl.value = "all";
    };

    fillSelect(els.modelFilter, "model", "所有機型");
    fillSelect(els.memoryFilter, "memory", "所有記憶體");
    fillSelect(els.capacityFilter, "capacity", "所有容量");
  }

  function hasActiveFilters() {
    return (
      state.source !== "all" ||
      state.category !== "all" ||
      state.model !== "all" ||
      state.memory !== "all" ||
      state.capacity !== "all" ||
      state.query.trim() !== "" ||
      state.newOnly
    );
  }

  function getFilteredItems() {
    const items = state.data?.items || [];
    const q = state.query.trim().toLowerCase();

    const filtered = items.filter((item) => {
      if (state.source !== "all" && item.source !== state.source) return false;
      if (state.category !== "all" && item.category !== state.category) return false;
      if (state.model !== "all" && item.specs?.model !== state.model) return false;
      if (state.memory !== "all" && item.specs?.memory !== state.memory) return false;
      if (state.capacity !== "all" && item.specs?.capacity !== state.capacity) return false;
      if (state.newOnly && !item.is_new) return false;
      if (q) {
        const haystack = [
          item.title,
          item.part_number,
          item.category_label,
          item.source_label,
          ...Object.values(item.specs || {}),
        ]
          .join(" ")
          .toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });

    if (state.sort === "price-asc") {
      filtered.sort((a, b) => a.price - b.price);
    } else if (state.sort === "price-desc") {
      filtered.sort((a, b) => b.price - a.price);
    } else if (state.sort === "newest") {
      filtered.sort((a, b) => {
        if (a.is_new !== b.is_new) return a.is_new ? -1 : 1;
        return (b.first_seen || "").localeCompare(a.first_seen || "");
      });
    }

    return filtered;
  }

  function renderProducts() {
    const items = getFilteredItems();
    els.resultCount.textContent = `顯示 ${items.length} 項產品`;
    els.resetFiltersBtn.hidden = !hasActiveFilters();

    if (items.length === 0) {
      els.productGrid.innerHTML = "";
      els.emptyState.hidden = false;
      return;
    }

    els.emptyState.hidden = true;
    els.productGrid.innerHTML = items
      .map((item) => {
        const specs = item.specs || {};
        const pills = [
          specs.screen_size,
          specs.memory,
          specs.capacity,
          specs.color,
          specs.year,
        ]
          .filter(Boolean)
          .map((s) => `<span class="spec-pill">${escapeHtml(s)}</span>`)
          .join("");

        const srcClass = `src-${escapeHtml(item.source || "apple_tw")}`;

        return `
          <article class="product-card">
            <div>
              <div class="card-top">
                <div style="display:flex;gap:6px;align-items:center;flex-wrap:wrap;">
                  <span class="badge-src ${srcClass}">${escapeHtml(item.source_label || "Apple 台灣官網")}</span>
                  <span class="badge-cat">${escapeHtml(item.category_label)}</span>
                </div>
                ${item.is_new ? '<span class="badge-new">新上架</span>' : ""}
              </div>
              <div class="card-img-wrap">
                ${
                  item.image
                    ? `<img src="${escapeHtml(item.image)}" alt="${escapeHtml(item.title)}" loading="lazy" />`
                    : ""
                }
              </div>
              <h2 class="card-title">${escapeHtml(item.title)}</h2>
              ${pills ? `<div class="spec-pills">${pills}</div>` : ""}
            </div>
            <div class="card-footer">
              <div class="price-block">
                <span class="price">${escapeHtml(item.price_formatted)}</span>
                <span class="part-num">${escapeHtml(item.part_number)}</span>
              </div>
              <a
                class="buy-btn"
                href="${escapeHtml(item.url)}"
                target="_blank"
                rel="noopener noreferrer"
              >
                前往購買 ↗
              </a>
            </div>
          </article>
        `;
      })
      .join("");
  }

  function renderSoldOut(data) {
    const list = data.recently_sold_out || [];
    if (!list.length) {
      els.soldOutSection.hidden = true;
      return;
    }
    els.soldOutSection.hidden = false;
    els.soldOutList.innerHTML = list
      .slice(0, 12)
      .map(
        (item) => `
        <div class="soldout-item">
          <div>
            <p class="soldout-title">${escapeHtml(item.title)}</p>
            <div class="soldout-meta">${escapeHtml(item.source_label || "")} · ${escapeHtml(item.part_number)} · 下架時間 ${formatTaipeiTime(item.sold_out_at)}</div>
          </div>
          <span class="soldout-price">${escapeHtml(item.price_formatted)}</span>
        </div>
      `
      )
      .join("");
  }

  function resetAllFilters() {
    state.source = "all";
    state.category = "all";
    state.model = "all";
    state.memory = "all";
    state.capacity = "all";
    state.sort = "default";
    state.query = "";
    state.newOnly = false;

    els.searchInput.value = "";
    els.sortSelect.value = "default";
    els.newOnlyToggle.checked = false;

    renderSources(state.data);
    renderCategories(state.data);
    populateSubFilters();
    renderProducts();
  }

  function bindEvents() {
    els.searchInput.addEventListener("input", (e) => {
      state.query = e.target.value;
      renderProducts();
    });
    els.modelFilter.addEventListener("change", (e) => {
      state.model = e.target.value;
      renderProducts();
    });
    els.memoryFilter.addEventListener("change", (e) => {
      state.memory = e.target.value;
      renderProducts();
    });
    els.capacityFilter.addEventListener("change", (e) => {
      state.capacity = e.target.value;
      renderProducts();
    });
    els.sortSelect.addEventListener("change", (e) => {
      state.sort = e.target.value;
      renderProducts();
    });
    els.newOnlyToggle.addEventListener("change", (e) => {
      state.newOnly = e.target.checked;
      renderProducts();
    });
    els.resetFiltersBtn.addEventListener("click", resetAllFilters);
    els.emptyResetBtn.addEventListener("click", resetAllFilters);
  }

  async function init() {
    bindEvents();
    try {
      const resp = await fetch("./data/refurbished.json", { cache: "no-store" });
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      state.data = await resp.json();
      renderStats(state.data);
      renderSources(state.data);
      renderCategories(state.data);
      populateSubFilters();
      renderProducts();
      renderSoldOut(state.data);
    } catch (err) {
      els.updatedAt.textContent = "資料載入失敗";
      els.productGrid.innerHTML = `<div class="empty-state"><p>無法載入整修品資料：${escapeHtml(err.message)}</p></div>`;
    }
  }

  init();
})();
