"use strict";

importScripts("cleanup.js", "jellyfin-api.js");

const CONTEXT_MENU_ID = "jellyfin-check-selection";
const COMMAND_ID = "check-jellyfin";
const DEFAULT_SETTINGS = {
  serverUrl: "",
  apiKey: "",
  searchSeries: true
};
const DEFAULT_ACTION_TITLE = "Jellyfin Checker — проверить выделенное в Jellyfin";

const latestRequestByTab = new Map();
let badgeTimerId = null;
let titleTimerId = null;

function storageGet(defaults) {
  return new Promise((resolve, reject) => {
    chrome.storage.local.get(defaults, (items) => {
      const error = chrome.runtime.lastError;
      if (error) reject(new Error(error.message));
      else resolve(items);
    });
  });
}

function tabsQuery(queryInfo) {
  return new Promise((resolve, reject) => {
    chrome.tabs.query(queryInfo, (tabs) => {
      const error = chrome.runtime.lastError;
      if (error) reject(new Error(error.message));
      else resolve(tabs || []);
    });
  });
}

function tabsGet(tabId) {
  return new Promise((resolve, reject) => {
    chrome.tabs.get(tabId, (tab) => {
      const error = chrome.runtime.lastError;
      if (error) reject(new Error(error.message));
      else resolve(tab);
    });
  });
}

function tabsSendMessage(tabId, message, frameId) {
  return new Promise((resolve, reject) => {
    const callback = (response) => {
      const error = chrome.runtime.lastError;
      if (error) {
        reject(new Error(error.message));
      } else if (response && response.ok === false) {
        reject(new Error(response.error || "Страница вернула ошибку отображения уведомления"));
      } else {
        resolve(response);
      }
    };

    if (typeof frameId === "number") {
      chrome.tabs.sendMessage(tabId, message, { frameId }, callback);
    } else {
      chrome.tabs.sendMessage(tabId, message, callback);
    }
  });
}

function executeScript(injection) {
  return new Promise((resolve, reject) => {
    chrome.scripting.executeScript(injection, (results) => {
      const error = chrome.runtime.lastError;
      if (error) reject(new Error(error.message));
      else resolve(results || []);
    });
  });
}

function ensureContextMenu() {
  chrome.contextMenus.removeAll(() => {
    void chrome.runtime.lastError;
    chrome.contextMenus.create(
      {
        id: CONTEXT_MENU_ID,
        title: "Проверить в Jellyfin",
        contexts: ["selection"]
      },
      () => {
        // Подавляем сообщение об ошибке, если меню уже существует.
        void chrome.runtime.lastError;
      }
    );
  });
}

chrome.runtime.onInstalled.addListener((details) => {
  ensureContextMenu();

  if (details.reason === "install") {
    chrome.storage.local.get(null, (current) => {
      const initial = {};
      for (const [key, value] of Object.entries(DEFAULT_SETTINGS)) {
        if (current[key] === undefined) initial[key] = value;
      }
      if (Object.keys(initial).length > 0) {
        chrome.storage.local.set(initial);
      }
    });
  }
});

chrome.runtime.onStartup.addListener(ensureContextMenu);

function showBadgeWarning(text, tooltip) {
  chrome.action.setBadgeBackgroundColor({ color: "#dc2626" });
  chrome.action.setBadgeText({ text });
  chrome.action.setTitle({ title: tooltip || DEFAULT_ACTION_TITLE });

  if (badgeTimerId) clearTimeout(badgeTimerId);
  if (titleTimerId) clearTimeout(titleTimerId);

  badgeTimerId = setTimeout(() => {
    chrome.action.setBadgeText({ text: "" });
    badgeTimerId = null;
  }, 6000);

  titleTimerId = setTimeout(() => {
    chrome.action.setTitle({ title: DEFAULT_ACTION_TITLE });
    titleTimerId = null;
  }, 8000);
}

function selectionFromPage() {
  const selection = window.getSelection ? String(window.getSelection()) : "";
  if (selection.trim()) return selection;

  const active = document.activeElement;
  if (
    active &&
    typeof active.value === "string" &&
    typeof active.selectionStart === "number" &&
    typeof active.selectionEnd === "number" &&
    active.selectionEnd > active.selectionStart
  ) {
    return active.value.slice(active.selectionStart, active.selectionEnd);
  }

  return "";
}

async function readSelectionFromTab(tabId, frameId) {
  if (typeof frameId === "number") {
    try {
      const results = await executeScript({
        target: { tabId, frameIds: [frameId] },
        func: selectionFromPage
      });
      const text = results.map((entry) => entry.result || "").find((value) => value.trim());
      if (text) return text;
    } catch (_error) {
      // Пробуем основной фрейм ниже.
    }
  }

  try {
    const allFrames = await executeScript({
      target: { tabId, allFrames: true },
      func: selectionFromPage
    });
    const found = allFrames.map((entry) => entry.result || "").find((value) => value.trim());
    if (found) return found;
  } catch (_error) {
    // В некоторых iframe запрещено выполнение скриптов — читаем основной документ.
  }

  const mainFrame = await executeScript({
    target: { tabId, frameIds: [0] },
    func: selectionFromPage
  });
  return mainFrame.map((entry) => entry.result || "").join(" ").trim();
}

async function sendToastToTab(tabId, payload) {
  const message = { type: "JELLYFIN_SHOW_TOAST", payload };

  try {
    await tabsSendMessage(tabId, message, 0);
    return true;
  } catch (_firstError) {
    try {
      await executeScript({
        target: { tabId, frameIds: [0] },
        files: ["content.js"]
      });
    } catch (_injectionError) {
      try {
        await executeScript({ target: { tabId }, files: ["content.js"] });
      } catch (error) {
        console.warn("[Jellyfin Checker] Не удалось открыть уведомление на странице:", error.message);
        showBadgeWarning(
          "!",
          "Jellyfin Checker: на этой странице нельзя показать уведомление (системная страница браузера или магазин расширений)."
        );
        return false;
      }
    }

    try {
      await tabsSendMessage(tabId, message, 0);
      return true;
    } catch (error) {
      try {
        await tabsSendMessage(tabId, message);
        return true;
      } catch (_retryError) {
        console.warn("[Jellyfin Checker] Страница не приняла сообщение:", error.message);
        return false;
      }
    }
  }
}

function errorTitle(error) {
  if (error && error.kind === "timeout") return "Сервер Jellyfin не отвечает";
  if (error && error.status === 401) return "Ошибка авторизации Jellyfin";
  if (error && error.status === 403) return "Доступ запрещён Jellyfin";
  if (error && error.kind === "network") return "Сервер Jellyfin недоступен";
  return "Ошибка проверки Jellyfin";
}

async function runCheck(options) {
  const { tabId, frameId } = options;
  if (typeof tabId !== "number") return;

  const requestId = (latestRequestByTab.get(tabId) || 0) + 1;
  latestRequestByTab.set(tabId, requestId);
  const isCurrent = () => latestRequestByTab.get(tabId) === requestId;

  let tab = options.tab || null;
  try {
    tab = tab || (await tabsGet(tabId));
  } catch (_error) {
    return;
  }

  const pageUrl = (tab && (tab.url || tab.pendingUrl)) || "";
  if (pageUrl && !/^(https?|file):/iu.test(pageUrl)) {
    showBadgeWarning(
      "!",
      "Jellyfin Checker: браузер запрещает расширениям работать на системных страницах. Откройте обычную веб-страницу."
    );
    return;
  }

  const settings = await storageGet(DEFAULT_SETTINGS);
  const serverUrlInput = String(settings.serverUrl || "").trim();
  const apiKey = String(settings.apiKey || "").trim();

  if (!serverUrlInput || !apiKey) {
    if (!isCurrent()) return;
    await sendToastToTab(tabId, {
      kind: "error",
      title: "Не настроено подключение",
      message: "Укажите URL сервера Jellyfin и API-ключ в настройках расширения, затем повторите проверку.",
      showSettingsButton: true
    });
    return;
  }

  let serverUrl;
  try {
    serverUrl = JellyfinApi.normalizeServerUrl(serverUrlInput);
  } catch (error) {
    if (!isCurrent()) return;
    await sendToastToTab(tabId, {
      kind: "error",
      title: "Проверьте URL сервера",
      message: error.message,
      showSettingsButton: true
    });
    return;
  }

  let selectedText = String(options.selectedText || "");
  if (!selectedText.trim()) {
    try {
      selectedText = await readSelectionFromTab(tabId, frameId);
    } catch (error) {
      if (!isCurrent()) return;
      await sendToastToTab(tabId, {
        kind: "error",
        title: "Не удалось прочитать выделенный текст",
        message: "Браузер не разрешил получить выделение на этой странице. Попробуйте другую страницу или контекстное меню.",
        showSettingsButton: false
      });
      console.warn("[Jellyfin Checker] Не удалось получить выделение:", error.message);
      return;
    }
  }

  selectedText = selectedText.trim();
  if (!selectedText) {
    if (!isCurrent()) return;
    await sendToastToTab(tabId, {
      kind: "info",
      title: "Текст не выделен",
      message: "Выделите название фильма или сериала на странице и повторите проверку (контекстное меню или Alt+J)."
    });
    return;
  }

  const queries = JellyfinCleanup.buildSearchQueries(selectedText);
  if (queries.length === 0) {
    if (!isCurrent()) return;
    await sendToastToTab(tabId, {
      kind: "error",
      title: "Пустой запрос после очистки",
      message: "В выделенном тексте не осталось названия — только служебные теги. Выделите название фильма или сериала."
    });
    return;
  }

  const searchSeries = settings.searchSeries !== false;
  const attemptedQueries = [];

  try {
    for (const query of queries) {
      if (!isCurrent()) return;
      attemptedQueries.push(query);

      const response = await JellyfinApi.searchItems({
        serverUrl,
        apiKey,
        query,
        searchSeries
      });

      if (!isCurrent()) return;

      const items = response.items
        .filter((item) =>
          searchSeries
            ? item && (item.Type === "Movie" || item.Type === "Series")
            : item && item.Type === "Movie"
        )
        .slice(0, 5)
        .map((item) => ({
          id: item.Id === undefined || item.Id === null ? "" : String(item.Id),
          type: item.Type,
          name: String(item.Name || "Без названия"),
          originalTitle: item.OriginalTitle ? String(item.OriginalTitle) : "",
          productionYear: item.ProductionYear || null
        }));

      if (items.length > 0) {
        await sendToastToTab(tabId, {
          kind: "found",
          title: "Найдено в Jellyfin",
          query,
          primaryQuery: queries[0],
          searchedQueries: attemptedQueries.slice(),
          items,
          serverUrl,
          searchSeries
        });
        return;
      }
    }

    if (!isCurrent()) return;
    await sendToastToTab(tabId, {
      kind: "notFound",
      title: "В библиотеке Jellyfin не найдено",
      query: queries[0],
      primaryQuery: queries[0],
      searchedQueries: attemptedQueries,
      searchSeries
    });
  } catch (error) {
    if (!isCurrent()) return;
    console.warn("[Jellyfin Checker] Ошибка запроса к Jellyfin:", error);

    await sendToastToTab(tabId, {
      kind: "error",
      title: errorTitle(error),
      message: (error && error.message) || "Неизвестная ошибка при обращении к Jellyfin.",
      showSettingsButton: Boolean(error && (error.kind === "config" || error.status === 401 || error.status === 403))
    });
  }
}

chrome.contextMenus.onClicked.addListener((info, tab) => {
  if (info.menuItemId !== CONTEXT_MENU_ID || !tab || typeof tab.id !== "number") return;

  void runCheck({
    tabId: tab.id,
    tab,
    frameId: typeof info.frameId === "number" ? info.frameId : undefined,
    selectedText: typeof info.selectionText === "string" ? info.selectionText : ""
  });
});

chrome.commands.onCommand.addListener((command) => {
  if (command !== COMMAND_ID) return;

  tabsQuery({ active: true, currentWindow: true })
    .then((tabs) => {
      if (tabs.length > 0 && typeof tabs[0].id === "number") {
        return runCheck({ tabId: tabs[0].id, tab: tabs[0] });
      }
      return undefined;
    })
    .catch((error) => console.warn("[Jellyfin Checker] Не удалось запустить проверку по горячей клавише:", error));
});

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (!message || message.type !== "JELLYFIN_OPEN_OPTIONS") return false;

  chrome.runtime.openOptionsPage(() => {
    const error = chrome.runtime.lastError;
    sendResponse({ ok: !error, error: error ? error.message : null });
  });
  return true;
});
