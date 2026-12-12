(() => {
  const SPEC_LABELS = {
    model: "機型",
    screen_size: "螢幕尺寸",
    memory: "記憶體",
    capacity: "儲存容量",
    color: "顏色",
    year: "年份",
  };

  const state = {
    data: null,
    source: "all",
    category: "all",
    budget: "all",
    model: "all",
    memory: "all",
    capacity: "all",
    sort: "default",
    query: "",
    newOnly: false,
    view: localStorage.getItem("refurb_view") || "grid",
    lastFocusedEl: null,
  };

  const els = {
    updatedAt: document.getElementById("updatedAt"),
    statTotal: document.getElementById("statTotal"),
    statNew: document.getElementById("statNew"),
    statMinPrice: document.getElementById("statMinPrice"),
    statSoldOut: document.getElementById("statSoldOut"),
    sourceTabs: document.getElementById("sourceTabs"),
    categoryTabs: document.getElementById("categoryTabs"),
    budgetTabs: document.getElementById("budgetTabs"),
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
    viewGridBtn: document.getElementById("viewGridBtn"),
    viewListBtn: document.getElementById("viewListBtn"),
    themeToggleBtn: document.getElementById("themeToggleBtn"),
    themeIconSun: document.getElementById("themeIconSun"),
    themeIconMoon: document.getElementById("themeIconMoon"),
    detailModal: document.getElementById("detailModal"),
    modalBody: document.getElementById("modalBody"),
    modalCloseBtn: document.getElementById("modalCloseBtn"),
    backToTopBtn: document.getElementById("backToTopBtn"),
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

  /* Theme Management */
  function applyTheme(theme) {
    if (theme === "dark" || theme === "light") {
      document.documentElement.setAttribute("data-theme", theme);
      localStorage.setItem("refurb_theme", theme);
    } else {
      document.documentElement.removeAttribute("data-theme");
      localStorage.removeItem("refurb_theme");
    }
    const isDark =
      theme === "dark" ||
      (!theme && window.matchMedia("(prefers-color-scheme: dark)").matches);
    els.themeIconSun.hidden = !isDark;
    els.themeIconMoon.hidden = isDark;
  }

  function initTheme() {
    const saved = localStorage.getItem("refurb_theme");
    applyTheme(saved);
    els.themeToggleBtn.addEventListener("click", () => {
      const currentDark =
        document.documentElement.getAttribute("data-theme") === "dark" ||
        (!document.documentElement.getAttribute("data-theme") &&
          window.matchMedia("(prefers-color-scheme: dark)").matches);
      applyTheme(currentDark ? "light" : "dark");
    });
  }

  /* View Switcher */
  function applyView(view) {
    state.view = view === "list" ? "list" : "grid";
    localStorage.setItem("refurb_view", state.view);
    els.productGrid.classList.toggle("list-view", state.view === "list");
    els.viewGridBtn.classList.toggle("active", state.view === "grid");
    els.viewListBtn.classList.toggle("active", state.view === "list");
    els.viewGridBtn.setAttribute("aria-pressed", String(state.view === "grid"));
    els.viewListBtn.setAttribute("aria-pressed", String(state.view === "list"));
  }

  /* URL Deep-Linking */
  function readUrlParams() {
    const params = new URLSearchParams(window.location.search);
    if (params.get("src")) state.source = params.get("src");
    if (params.get("cat")) state.category = params.get("cat");
    if (params.get("budget")) state.budget = params.get("budget");
    if (params.get("q")) {
      state.query = params.get("q");
      els.searchInput.value = state.query;
    }
  }

  function syncUrlParams() {
    const params = new URLSearchParams();
    if (state.source !== "all") params.set("src", state.source);
    if (state.category !== "all") params.set("cat", state.category);
    if (state.budget !== "all") params.set("budget", state.budget);
    if (state.query.trim()) params.set("q", state.query.trim());
    const qs = params.toString();
    const newUrl = qs ? `${window.location.pathname}?${qs}` : window.location.pathname;
    window.history.replaceState(null, "", newUrl);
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
          aria-pressed="${state.source === src.id}"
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
          aria-pressed="${state.category === cat.id}"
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

  function renderBudgetTabs() {
    els.budgetTabs.querySelectorAll(".budget-tab").forEach((btn) => {
      const active = btn.dataset.budget === state.budget;
      btn.classList.toggle("active", active);
      btn.setAttribute("aria-pressed", String(active));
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
      state.budget !== "all" ||
      state.model !== "all" ||
      state.memory !== "all" ||
      state.capacity !== "all" ||
      state.query.trim() !== "" ||
      state.newOnly
    );
  }

  function matchesBudget(price) {
    if (state.budget === "under20") return price < 20000;
    if (state.budget === "20to40") return price >= 20000 && price <= 40000;
    if (state.budget === "over40") return price > 40000;
    return true;
  }

  function getFilteredItems() {
    const items = state.data?.items || [];
    const q = state.query.trim().toLowerCase();

    const filtered = items.filter((item) => {
      if (state.source !== "all" && item.source !== state.source) return false;
      if (state.category !== "all" && item.category !== state.category) return false;
      if (!matchesBudget(item.price)) return false;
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
    syncUrlParams();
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
          <article class="product-card" data-id="${escapeHtml(item.id)}">
            <div class="card-main">
              <div class="card-img-wrap" data-open-detail="${escapeHtml(item.id)}">
                ${
                  item.image
                    ? `<img src="${escapeHtml(item.image)}" alt="${escapeHtml(item.title)}" loading="lazy" />`
                    : ""
                }
              </div>
              <div class="card-info">
                <div class="card-top">
                  <div class="badge-group">
                    <span class="badge-src ${srcClass}">${escapeHtml(item.source_label || "Apple 台灣官網")}</span>
                    <span class="badge-cat">${escapeHtml(item.category_label)}</span>
                  </div>
                  ${item.is_new ? '<span class="badge-new">新上架</span>' : ""}
                </div>
                <h2 class="card-title" data-open-detail="${escapeHtml(item.id)}">${escapeHtml(item.title)}</h2>
                ${pills ? `<div class="spec-pills">${pills}</div>` : ""}
              </div>
            </div>
            <div class="card-footer">
              <div class="price-block">
                <span class="price">${escapeHtml(item.price_formatted)}</span>
                <span class="part-num">${escapeHtml(item.part_number)}</span>
              </div>
              <div class="card-actions">
                <button type="button" class="detail-btn" data-open-detail="${escapeHtml(item.id)}">詳情</button>
                <a
                  class="buy-btn"
                  href="${escapeHtml(item.url)}"
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  購買 ↗
                </a>
              </div>
            </div>
          </article>
        `;
      })
      .join("");

    els.productGrid.querySelectorAll("[data-open-detail]").forEach((el) => {
      el.addEventListener("click", () => openModal(el.dataset.openDetail, el));
    });
  }

  /* Quick-View Modal */
  function openModal(itemId, triggerEl) {
    const item = (state.data?.items || []).find((i) => i.id === itemId);
    if (!item) return;
    state.lastFocusedEl = triggerEl || document.activeElement;

    const specs = Object.entries(item.specs || {});
    const srcClass = `src-${escapeHtml(item.source || "apple_tw")}`;
    const warrantyHint =
      item.source === "apple_tw"
        ? "Apple 原廠認證整修品，享有標準一年有限保固與 14 天退貨保障。"
        : "電商賣場福利品／展示機／拆封品，請於賣場頁面確認機況與保固條款。";

    els.modalBody.innerHTML = `
      ${
        item.image
          ? `<div class="modal-img"><img src="${escapeHtml(item.image)}" alt="${escapeHtml(item.title)}" /></div>`
          : ""
      }
      <div class="badge-group">
        <span class="badge-src ${srcClass}">${escapeHtml(item.source_label)}</span>
        <span class="badge-cat">${escapeHtml(item.category_label)}</span>
        ${item.is_new ? '<span class="badge-new">新上架</span>' : ""}
      </div>
      <h2 class="modal-title" id="modalTitle">${escapeHtml(item.title)}</h2>
      <p style="font-size:0.84rem;color:var(--text-secondary);margin:0 0 12px;">${warrantyHint}</p>
      ${
        specs.length
          ? `<div class="modal-specs">${specs
              .map(
                ([k, v]) =>
                  `<div class="modal-spec-item"><span class="modal-spec-key">${escapeHtml(
                    SPEC_LABELS[k] || k
                  )}</span><strong>${escapeHtml(v)}</strong></div>`
              )
              .join("")}</div>`
          : ""
      }
      <div class="modal-footer">
        <div class="price-block">
          <span class="price">${escapeHtml(item.price_formatted)}</span>
          <button type="button" class="copy-btn" id="copyPartBtn" title="複製型號">
            型號：${escapeHtml(item.part_number)} (複製)
          </button>
        </div>
        <a class="buy-btn" href="${escapeHtml(item.url)}" target="_blank" rel="noopener noreferrer">
          前往 ${escapeHtml(item.source_label)} 購買 ↗
        </a>
      </div>
    `;

    const copyBtn = document.getElementById("copyPartBtn");
    if (copyBtn) {
      copyBtn.addEventListener("click", async () => {
        try {
          await navigator.clipboard.writeText(item.part_number);
          copyBtn.textContent = `已複製：${item.part_number}`;
        } catch {
          copyBtn.textContent = item.part_number;
        }
      });
    }

    els.detailModal.hidden = false;
    document.body.style.overflow = "hidden";
    els.modalCloseBtn.focus();
  }

  function closeModal() {
    if (els.detailModal.hidden) return;
    els.detailModal.hidden = true;
    document.body.style.overflow = "";
    if (state.lastFocusedEl && typeof state.lastFocusedEl.focus === "function") {
      state.lastFocusedEl.focus();
    }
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
    state.budget = "all";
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
    renderBudgetTabs();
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
    els.budgetTabs.querySelectorAll(".budget-tab").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.budget = btn.dataset.budget;
        renderBudgetTabs();
        renderProducts();
      });
    });

    els.viewGridBtn.addEventListener("click", () => applyView("grid"));
    els.viewListBtn.addEventListener("click", () => applyView("list"));
    els.resetFiltersBtn.addEventListener("click", resetAllFilters);
    els.emptyResetBtn.addEventListener("click", resetAllFilters);

    els.modalCloseBtn.addEventListener("click", closeModal);
    els.detailModal.addEventListener("click", (e) => {
      if (e.target === els.detailModal) closeModal();
    });
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape") closeModal();
    });

    window.addEventListener(
      "scroll",
      () => {
        els.backToTopBtn.hidden = window.scrollY < 450;
      },
      { passive: true }
    );
    els.backToTopBtn.addEventListener("click", () => {
      window.scrollTo({ top: 0, behavior: "smooth" });
    });
  }

  async function init() {
    initTheme();
    applyView(state.view);
    readUrlParams();
    bindEvents();

    try {
      const resp = await fetch("./data/refurbished.json", { cache: "no-store" });
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      state.data = await resp.json();
      renderStats(state.data);
      renderSources(state.data);
      renderCategories(state.data);
      renderBudgetTabs();
      populateSubFilters();
      renderProducts();
      renderSoldOut(state.data);
    } catch (err) {
      els.updatedAt.textContent = "資料載入失敗";
      els.resultCount.textContent = "載入失敗";
      els.productGrid.innerHTML = `<div class="empty-state"><p>無法載入整修品資料：${escapeHtml(err.message)}</p></div>`;
    }
  }

  init();
})();
