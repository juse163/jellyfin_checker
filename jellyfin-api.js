(function (root) {
  "use strict";

  function normalizeServerUrl(rawValue) {
    let value = String(rawValue || "").trim();
    if (!value) {
      throw new Error("Укажите URL сервера Jellyfin.");
    }

    if (!/^[a-z][a-z\d+.-]*:\/\//iu.test(value)) {
      value = `http://${value}`;
    }

    let url;
    try {
      url = new URL(value);
    } catch (_error) {
      throw new Error("Некорректный URL сервера. Пример: http://10.100.0.2:8096");
    }

    if (url.protocol !== "http:" && url.protocol !== "https:") {
      throw new Error("URL сервера должен начинаться с http:// или https://.");
    }

    if (url.username || url.password) {
      throw new Error("Не указывайте логин и пароль в URL — для доступа используется API-ключ.");
    }

    if (!url.hostname) {
      throw new Error("В URL сервера не указан адрес хоста.");
    }

    url.hash = "";
    url.search = "";

    let pathname = url.pathname.replace(/\/+$/u, "");
    // Если пользователь скопировал адрес из открытой вкладки веб-клиента Jellyfin.
    pathname = pathname.replace(/\/web(?:\/index\.html)?$/iu, "").replace(/\/+$/u, "");

    return `${url.origin}${pathname}`;
  }

  function makeHttpError(status) {
    let message;
    if (status === 401 || status === 403) {
      message = `Неверный API-ключ или недостаточно прав для этого запроса (HTTP ${status}).`;
    } else if (status === 404) {
      message =
        "Эндпоинт не найден (HTTP 404). Проверьте URL и порт сервера; если Jellyfin работает в подпапке (например, /jellyfin), укажите её в URL.";
    } else if (status === 502 || status === 503 || status === 504) {
      message = `Сервер или обратный прокси недоступен (HTTP ${status}).`;
    } else {
      message = `Сервер Jellyfin вернул ошибку HTTP ${status}.`;
    }

    const error = new Error(message);
    error.kind = "http";
    error.status = status;
    return error;
  }

  async function fetchJson(url, apiKey, timeoutMs) {
    const key = String(apiKey || "").trim();
    if (!key) {
      const error = new Error("Укажите API-ключ Jellyfin в настройках расширения.");
      error.kind = "config";
      throw error;
    }

    const timeout = Number.isFinite(timeoutMs) && timeoutMs > 0 ? timeoutMs : 15000;
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), timeout);

    // Jellyfin 11/12+ требует Authorization: MediaBrowser Token="...", а старые X-Emby-Token
    // в новых версиях Jellyfin больше не принимаются. Шлём оба заголовка для совместимости
    // с любой версией Jellyfin (10.x–12.x+) и Emby.
    const quotedToken = key.replace(/["\\]/gu, "");

    try {
      const response = await fetch(url, {
        method: "GET",
        headers: {
          Accept: "application/json",
          Authorization: `MediaBrowser Token="${quotedToken}"`,
          "X-Emby-Token": key
        },
        cache: "no-store",
        credentials: "omit",
        signal: controller.signal
      });

      if (!response.ok) {
        throw makeHttpError(response.status);
      }

      const body = await response.text();
      try {
        return body ? JSON.parse(body) : {};
      } catch (_error) {
        const parseError = new Error(
          "Сервер вернул не JSON-ответ. Проверьте URL Jellyfin и отсутствие страницы входа/авторизации обратного прокси."
        );
        parseError.kind = "response";
        throw parseError;
      }
    } catch (error) {
      if (error && (error.kind === "http" || error.kind === "response" || error.kind === "config")) {
        throw error;
      }

      if (error && error.name === "AbortError") {
        const timeoutError = new Error(
          `Сервер не ответил за ${Math.round(timeout / 1000)} сек. Проверьте адрес, порт и доступность сервера Jellyfin.`
        );
        timeoutError.kind = "timeout";
        throw timeoutError;
      }

      const networkError = new Error(
        "Не удалось подключиться к серверу (сеть, CORS или HTTPS). Проверьте URL и порт, доступность сервера и доверие сертификату HTTPS (особенно самоподписанному). Для кастомного обратного прокси проверьте заголовки CORS."
      );
      networkError.kind = "network";
      networkError.cause = error;
      throw networkError;
    } finally {
      clearTimeout(timeoutId);
    }
  }

  async function checkConnection(serverUrlInput, apiKey, timeoutMs) {
    const serverUrl = normalizeServerUrl(serverUrlInput);
    const data = await fetchJson(`${serverUrl}/System/Info`, apiKey, timeoutMs || 15000);
    return { serverUrl, info: data };
  }

  async function searchItems(options) {
    const serverUrl = normalizeServerUrl(options.serverUrl);
    const query = String(options.query || "").trim();
    if (!query) {
      throw new Error("Пустой поисковый запрос.");
    }

    const includeItemTypes = options.searchSeries === false ? "Movie" : "Movie,Series";
    const url =
      `${serverUrl}/Items?searchTerm=${encodeURIComponent(query)}` +
      `&Recursive=true&IncludeItemTypes=${includeItemTypes}` +
      `&Fields=ProductionYear,OriginalTitle&Limit=5`;

    const data = await fetchJson(url, options.apiKey, options.timeoutMs || 15000);
    if (!Array.isArray(data.Items)) {
      const error = new Error(
        "Ответ Jellyfin не содержит списка Items. Проверьте, что указан именно адрес сервера Jellyfin."
      );
      error.kind = "response";
      throw error;
    }

    return {
      serverUrl,
      includeItemTypes,
      items: data.Items.slice(0, 5)
    };
  }

  const api = {
    normalizeServerUrl,
    checkConnection,
    searchItems
  };

  root.JellyfinApi = api;
  if (typeof module !== "undefined" && module.exports) {
    module.exports = api;
  }
})(typeof globalThis !== "undefined" ? globalThis : self);
