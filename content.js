(function () {
  "use strict";

  // Защита от повторной вставки через chrome.scripting.executeScript.
  if (globalThis.__jellyfinCheckerContentLoaded) return;
  globalThis.__jellyfinCheckerContentLoaded = true;

  const AUTO_HIDE_MS = 10000;
  const HOST_TAG = "jellyfin-checker-toast";

  const CSS_TEXT = `
    :host {
      all: initial;
      position: fixed;
      top: 16px;
      right: 16px;
      left: auto;
      bottom: auto;
      z-index: 2147483647;
      display: block;
      width: min(400px, calc(100vw - 32px));
      margin: 0;
      padding: 0;
      border: 0;
      background: transparent;
      font-family: Inter, "Segoe UI", Roboto, Arial, sans-serif;
      font-size: 14px;
      line-height: 1.45;
      color: #f8fafc;
      direction: ltr;
      text-align: left;
      pointer-events: auto;
    }

    *, *::before, *::after {
      box-sizing: border-box;
    }

    .toast {
      position: relative;
      overflow: hidden;
      width: 100%;
      border: 1px solid rgba(148, 163, 184, 0.26);
      border-radius: 14px;
      background: rgba(15, 23, 42, 0.98);
      color: #f8fafc;
      box-shadow: 0 18px 45px rgba(0, 0, 0, 0.38), 0 2px 10px rgba(0, 0, 0, 0.24);
      font-family: Inter, "Segoe UI", Roboto, Arial, sans-serif;
      font-size: 14px;
      line-height: 1.45;
      animation: jfc-enter 180ms ease-out;
    }

    .toast.found { border-top: 3px solid #22c55e; }
    .toast.notFound { border-top: 3px solid #60a5fa; }
    .toast.error { border-top: 3px solid #ef4444; }
    .toast.info { border-top: 3px solid #a78bfa; }

    .header {
      display: flex;
      align-items: flex-start;
      gap: 11px;
      padding: 14px 14px 10px 16px;
    }

    .status-icon {
      flex: 0 0 auto;
      display: flex;
      align-items: center;
      justify-content: center;
      width: 28px;
      height: 28px;
      margin-top: 1px;
      border-radius: 9px;
      font-size: 17px;
      font-weight: 800;
      line-height: 1;
      background: rgba(148, 163, 184, 0.14);
      color: #e2e8f0;
    }

    .found .status-icon { background: rgba(34, 197, 94, 0.17); color: #86efac; }
    .notFound .status-icon { background: rgba(96, 165, 250, 0.17); color: #93c5fd; }
    .error .status-icon { background: rgba(239, 68, 68, 0.18); color: #fca5a5; }
    .info .status-icon { background: rgba(167, 139, 250, 0.18); color: #c4b5fd; }

    .heading-wrap {
      flex: 1 1 auto;
      min-width: 0;
    }

    .eyebrow {
      margin: 0 0 2px;
      color: #94a3b8;
      font-size: 10px;
      font-weight: 700;
      letter-spacing: 0.09em;
      text-transform: uppercase;
    }

    .title {
      margin: 0;
      color: #f8fafc;
      font-size: 15px;
      font-weight: 700;
      line-height: 1.3;
      overflow-wrap: anywhere;
    }

    .close {
      flex: 0 0 auto;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: 30px;
      height: 30px;
      margin: -3px -3px 0 0;
      padding: 0;
      border: 0;
      border-radius: 8px;
      background: transparent;
      color: #94a3b8;
      font-family: inherit;
      font-size: 23px;
      font-weight: 400;
      line-height: 1;
      cursor: pointer;
      outline: none;
    }

    .close:hover { background: rgba(148, 163, 184, 0.14); color: #ffffff; }
    .close:focus-visible { box-shadow: 0 0 0 2px #60a5fa; }

    .body {
      padding: 0 16px 14px;
    }

    .items {
      display: flex;
      flex-direction: column;
      gap: 7px;
      max-height: min(56vh, 430px);
      margin: 2px 0 10px;
      padding: 0;
      overflow-y: auto;
      list-style: none;
      scrollbar-width: thin;
      scrollbar-color: #475569 transparent;
    }

    .item { margin: 0; padding: 0; list-style: none; }

    .item-link {
      position: relative;
      display: block;
      padding: 10px 30px 10px 11px;
      border: 1px solid rgba(148, 163, 184, 0.18);
      border-radius: 10px;
      background: rgba(30, 41, 59, 0.72);
      color: #f8fafc;
      font: inherit;
      text-decoration: none;
      overflow-wrap: anywhere;
      transition: background-color 120ms ease, border-color 120ms ease;
    }

    .item-link:hover {
      border-color: rgba(129, 140, 248, 0.65);
      background: rgba(51, 65, 85, 0.92);
      color: #ffffff;
      text-decoration: none;
    }

    .item-link:focus-visible {
      outline: none;
      border-color: #818cf8;
      box-shadow: 0 0 0 2px rgba(129, 140, 248, 0.4);
    }

    .type-pill {
      display: inline;
      color: #93c5fd;
      font-size: 11.5px;
      font-weight: 700;
      white-space: nowrap;
    }

    .item-name { color: #f8fafc; font-weight: 700; }
    .original { color: #cbd5e1; font-weight: 400; }
    .year { color: #cbd5e1; font-weight: 500; white-space: nowrap; }

    .external {
      position: absolute;
      top: 9px;
      right: 10px;
      color: #94a3b8;
      font-size: 15px;
      line-height: 1;
    }

    .item-link:hover .external { color: #c7d2fe; }

    .meta {
      margin: 8px 0 0;
      color: #94a3b8;
      font-size: 12px;
      line-height: 1.4;
      overflow-wrap: anywhere;
    }

    .meta strong {
      color: #cbd5e1;
      font-weight: 600;
    }

    .query-card {
      margin: 4px 0 0;
      padding: 10px 11px;
      border: 1px solid rgba(96, 165, 250, 0.24);
      border-radius: 10px;
      background: rgba(30, 41, 59, 0.72);
    }

    .query-label {
      margin: 0 0 4px;
      color: #94a3b8;
      font-size: 11px;
      font-weight: 600;
      text-transform: uppercase;
      letter-spacing: 0.04em;
    }

    .query-value {
      display: block;
      margin: 0;
      padding: 0;
      background: transparent;
      color: #e0f2fe;
      font-family: Consolas, "Courier New", monospace;
      font-size: 13px;
      font-weight: 600;
      line-height: 1.4;
      white-space: normal;
      overflow-wrap: anywhere;
    }

    .alternatives {
      margin: 8px 0 0;
      color: #94a3b8;
      font-size: 12px;
      overflow-wrap: anywhere;
    }

    .message {
      margin: 2px 0 0;
      color: #e2e8f0;
      font-size: 13.5px;
      line-height: 1.5;
      overflow-wrap: anywhere;
    }

    .actions {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
      margin-top: 12px;
    }

    .settings-button {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      min-height: 34px;
      padding: 7px 12px;
      border: 1px solid rgba(129, 140, 248, 0.55);
      border-radius: 9px;
      background: rgba(99, 102, 241, 0.2);
      color: #e0e7ff;
      font-family: inherit;
      font-size: 12.5px;
      font-weight: 600;
      line-height: 1.2;
      cursor: pointer;
      outline: none;
    }

    .settings-button:hover { background: rgba(99, 102, 241, 0.34); }
    .settings-button:focus-visible { box-shadow: 0 0 0 2px #818cf8; }

    .timer-track {
      width: 100%;
      height: 3px;
      background: rgba(148, 163, 184, 0.12);
    }

    .timer-fill {
      width: 100%;
      height: 100%;
      background: linear-gradient(90deg, #00a4dc, #818cf8);
      transform-origin: left center;
      animation: jfc-timer ${AUTO_HIDE_MS}ms linear forwards;
    }

    .toast.paused .timer-fill { animation-play-state: paused; }

    @keyframes jfc-timer {
      from { transform: scaleX(1); }
      to { transform: scaleX(0); }
    }

    @keyframes jfc-enter {
      from { opacity: 0; transform: translateY(-8px); }
      to { opacity: 1; transform: translateY(0); }
    }

    @media (prefers-reduced-motion: reduce) {
      .toast { animation: none; }
      .item-link { transition: none; }
    }
  `;

  let activeToast = null;

  function makeElement(tagName, className, text) {
    const element = document.createElement(tagName);
    if (className) element.className = className;
    if (text !== undefined && text !== null) element.textContent = String(text);
    return element;
  }

  function applyHostStyles(host) {
    const styles = {
      position: "fixed",
      top: "16px",
      right: "16px",
      bottom: "auto",
      left: "auto",
      "z-index": "2147483647",
      display: "block",
      width: "min(400px, calc(100vw - 32px))",
      height: "auto",
      "min-width": "0",
      "max-width": "calc(100vw - 32px)",
      margin: "0",
      padding: "0",
      border: "0",
      "border-radius": "14px",
      background: "transparent",
      "box-shadow": "none",
      transform: "none",
      filter: "none",
      opacity: "1",
      visibility: "visible",
      overflow: "visible",
      "pointer-events": "auto",
      float: "none",
      clear: "none",
      "font-family": 'Inter, "Segoe UI", Roboto, Arial, sans-serif',
      "font-size": "14px",
      "line-height": "1.45",
      color: "#f8fafc",
      "text-align": "left",
      "text-decoration": "none",
      direction: "ltr",
      "writing-mode": "horizontal-tb"
    };

    for (const [property, value] of Object.entries(styles)) {
      host.style.setProperty(property, value, "important");
    }
  }

  function attachStyles(shadow) {
    try {
      if (typeof CSSStyleSheet === "function") {
        const sheet = new CSSStyleSheet();
        sheet.replaceSync(CSS_TEXT);
        shadow.adoptedStyleSheets = [sheet];
        return;
      }
    } catch (_error) {
      // Резервный вариант для окружений без constructable stylesheets.
    }

    const style = document.createElement("style");
    style.textContent = CSS_TEXT;
    shadow.appendChild(style);
  }

  function hideActiveToast() {
    if (!activeToast) return;
    const toast = activeToast;
    activeToast = null;
    toast.dispose();
    toast.host.remove();
  }

  function showToast(payload) {
    const data = payload && typeof payload === "object" ? payload : {};
    const kind = ["found", "notFound", "error", "info"].includes(data.kind) ? data.kind : "info";

    hideActiveToast();

    const parent = document.documentElement || document.body;
    if (!parent) return;

    const host = document.createElement(HOST_TAG);
    applyHostStyles(host);
    const shadow = host.attachShadow({ mode: "open" });
    attachStyles(shadow);

    const card = makeElement("section", `toast ${kind}`);
    card.setAttribute("role", kind === "error" ? "alert" : "status");
    card.setAttribute("aria-live", kind === "error" ? "assertive" : "polite");

    const header = makeElement("div", "header");
    const iconText =
      kind === "found" ? "✓" : kind === "notFound" ? "–" : kind === "error" ? "!" : "i";
    const icon = makeElement("div", "status-icon", iconText);
    icon.setAttribute("aria-hidden", "true");

    const headingWrap = makeElement("div", "heading-wrap");
    headingWrap.appendChild(makeElement("p", "eyebrow", "Jellyfin Checker"));
    const titleText =
      kind === "notFound"
        ? "В библиотеке Jellyfin не найдено"
        : String(data.title || (kind === "found" ? "Найдено в Jellyfin" : "Jellyfin Checker"));
    headingWrap.appendChild(makeElement("h2", "title", titleText));

    const closeButton = makeElement("button", "close", "×");
    closeButton.type = "button";
    closeButton.title = "Закрыть";
    closeButton.setAttribute("aria-label", "Закрыть уведомление");

    header.append(icon, headingWrap, closeButton);
    card.appendChild(header);

    const body = makeElement("div", "body");
    card.appendChild(body);

    const serverUrl =
      typeof data.serverUrl === "string" && /^https?:\/\//iu.test(data.serverUrl)
        ? data.serverUrl.replace(/\/+$/u, "")
        : "";

    if (kind === "found") {
      const items = Array.isArray(data.items) ? data.items.slice(0, 5) : [];
      const list = makeElement("ul", "items");

      for (const item of items) {
        const listItem = makeElement("li", "item");
        const linkTag = serverUrl && item && item.id !== "" && item.id !== undefined ? "a" : "div";
        const itemContainer = makeElement(linkTag, "item-link");

        if (linkTag === "a") {
          itemContainer.href = `${serverUrl}/web/index.html#!/details?id=${encodeURIComponent(String(item.id))}`;
          itemContainer.target = "_blank";
          itemContainer.rel = "noopener noreferrer";
          itemContainer.referrerPolicy = "no-referrer";
          itemContainer.addEventListener("click", () => {
            setTimeout(hideActiveToast, 0);
          });
        }

        const typeLabel =
          item && item.type === "Movie"
            ? "Фильм"
            : item && item.type === "Series"
              ? "Сериал"
              : String((item && item.type) || "Элемент");
        const name = String((item && item.name) || "Без названия");
        const originalTitle = String((item && item.originalTitle) || "").trim();

        itemContainer.appendChild(makeElement("span", "type-pill", `[Тип: ${typeLabel}]`));
        itemContainer.appendChild(document.createTextNode(" "));
        itemContainer.appendChild(makeElement("span", "item-name", name));

        if (originalTitle && originalTitle.toLowerCase() !== name.toLowerCase()) {
          itemContainer.appendChild(document.createTextNode(" ("));
          itemContainer.appendChild(makeElement("span", "original", originalTitle));
          itemContainer.appendChild(document.createTextNode(")"));
        }

        if (item && item.productionYear !== null && item.productionYear !== undefined && item.productionYear !== "") {
          itemContainer.appendChild(document.createTextNode(" — "));
          itemContainer.appendChild(makeElement("span", "year", item.productionYear));
        }

        if (linkTag === "a") {
          const external = makeElement("span", "external", "↗");
          external.setAttribute("aria-hidden", "true");
          itemContainer.appendChild(external);
        }

        listItem.appendChild(itemContainer);
        list.appendChild(listItem);
      }

      body.appendChild(list);

      if (data.query) {
        const meta = makeElement("p", "meta");
        meta.appendChild(document.createTextNode("Поисковый запрос: "));
        meta.appendChild(makeElement("strong", "", `«${data.query}»`));
        body.appendChild(meta);
      }
    } else if (kind === "notFound") {
      const queryCard = makeElement("div", "query-card");
      queryCard.appendChild(makeElement("p", "query-label", "Очищенный запрос"));
      queryCard.appendChild(makeElement("code", "query-value", data.primaryQuery || data.query || ""));
      body.appendChild(queryCard);

      const searched = Array.isArray(data.searchedQueries)
        ? data.searchedQueries.filter((query) => typeof query === "string" && query.trim())
        : [];
      const alternatives = searched.slice(1);
      if (alternatives.length > 0) {
        body.appendChild(
          makeElement("p", "alternatives", `Также проверено: ${alternatives.map((q) => `«${q}»`).join(", ")}`)
        );
      }

      body.appendChild(
        makeElement(
          "p",
          "meta",
          data.searchSeries === false ? "Область поиска: только фильмы" : "Область поиска: фильмы и сериалы"
        )
      );
    } else {
      body.appendChild(makeElement("p", "message", String(data.message || "Неизвестная ошибка.")));

      if (data.showSettingsButton) {
        const actions = makeElement("div", "actions");
        const settingsButton = makeElement("button", "settings-button", "Открыть настройки");
        settingsButton.type = "button";
        settingsButton.addEventListener("click", () => {
          chrome.runtime.sendMessage({ type: "JELLYFIN_OPEN_OPTIONS" }, () => {
            void chrome.runtime.lastError;
          });
          hideActiveToast();
        });
        actions.appendChild(settingsButton);
        body.appendChild(actions);
      }
    }

    const timerTrack = makeElement("div", "timer-track");
    timerTrack.setAttribute("aria-hidden", "true");
    timerTrack.appendChild(makeElement("div", "timer-fill"));
    card.appendChild(timerTrack);
    shadow.appendChild(card);

    let timerId = null;
    let startedAt = 0;
    let remainingMs = AUTO_HIDE_MS;
    let pointerInside = false;
    let focusInside = false;
    let disposed = false;

    const clearTimer = () => {
      if (timerId !== null) {
        clearTimeout(timerId);
        timerId = null;
      }
    };

    const pauseTimer = () => {
      if (timerId === null) return;
      clearTimer();
      const elapsed = performance.now() - startedAt;
      remainingMs = Math.max(0, remainingMs - elapsed);
      card.classList.add("paused");
    };

    const resumeTimer = () => {
      if (disposed || timerId !== null || pointerInside || focusInside) return;
      if (remainingMs <= 0) {
        hideActiveToast();
        return;
      }
      card.classList.remove("paused");
      startedAt = performance.now();
      timerId = setTimeout(hideActiveToast, remainingMs);
    };

    const onMouseEnter = () => {
      pointerInside = true;
      pauseTimer();
    };

    const onMouseLeave = () => {
      pointerInside = false;
      resumeTimer();
    };

    const onFocusIn = () => {
      focusInside = true;
      pauseTimer();
    };

    const onFocusOut = () => {
      Promise.resolve().then(() => {
        if (disposed) return;
        if (!shadow.activeElement) {
          focusInside = false;
          resumeTimer();
        }
      });
    };

    const onKeyDown = (event) => {
      if (event.key === "Escape") hideActiveToast();
    };

    closeButton.addEventListener("click", hideActiveToast);
    card.addEventListener("mouseenter", onMouseEnter);
    card.addEventListener("mouseleave", onMouseLeave);
    card.addEventListener("focusin", onFocusIn);
    card.addEventListener("focusout", onFocusOut);
    window.addEventListener("keydown", onKeyDown, true);

    activeToast = {
      host,
      dispose() {
        disposed = true;
        clearTimer();
        card.removeEventListener("mouseenter", onMouseEnter);
        card.removeEventListener("mouseleave", onMouseLeave);
        card.removeEventListener("focusin", onFocusIn);
        card.removeEventListener("focusout", onFocusOut);
        window.removeEventListener("keydown", onKeyDown, true);
      }
    };

    parent.appendChild(host);
    startedAt = performance.now();
    timerId = setTimeout(hideActiveToast, remainingMs);
  }

  chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (!message || message.type !== "JELLYFIN_SHOW_TOAST") return false;

    try {
      showToast(message.payload);
      sendResponse({ ok: true });
    } catch (error) {
      console.error("[Jellyfin Checker] Не удалось отрисовать уведомление:", error);
      sendResponse({ ok: false, error: String(error && error.message ? error.message : error) });
    }
    return false;
  });
})();
