(function () {
  "use strict";

  const DEFAULTS = {
    serverUrl: "",
    apiKey: "",
    searchSeries: true
  };

  const form = document.getElementById("settings-form");
  const serverUrlInput = document.getElementById("serverUrl");
  const apiKeyInput = document.getElementById("apiKey");
  const searchSeriesInput = document.getElementById("searchSeries");
  const toggleKeyButton = document.getElementById("toggle-key");
  const saveButton = document.getElementById("save-button");
  const testButton = document.getElementById("test-button");
  const testButtonLabel = document.getElementById("test-button-label");
  const saveStatus = document.getElementById("save-status");
  const connectionStatus = document.getElementById("connection-status");

  let loaded = false;
  let autosaveTimerId = null;
  let saveRevision = 0;
  let testing = false;

  function storageGet(defaults) {
    return new Promise((resolve, reject) => {
      chrome.storage.local.get(defaults, (items) => {
        const error = chrome.runtime.lastError;
        if (error) reject(new Error(error.message));
        else resolve(items);
      });
    });
  }

  function storageSet(values) {
    return new Promise((resolve, reject) => {
      chrome.storage.local.set(values, () => {
        const error = chrome.runtime.lastError;
        if (error) reject(new Error(error.message));
        else resolve();
      });
    });
  }

  function updateStandaloneLayout() {
    document.documentElement.classList.toggle("options-tab", window.innerWidth > 520);
  }

  function readFormValues() {
    return {
      serverUrl: serverUrlInput.value.trim(),
      apiKey: apiKeyInput.value.trim(),
      searchSeries: searchSeriesInput.checked
    };
  }

  function setSaveStatus(text, isError) {
    saveStatus.textContent = text || "";
    saveStatus.classList.toggle("error", Boolean(isError));
  }

  function setConnectionStatus(kind, text) {
    connectionStatus.hidden = !text;
    connectionStatus.className = `connection-status${kind ? ` ${kind}` : ""}`;
    connectionStatus.textContent = text || "";
  }

  function clearFieldErrors() {
    serverUrlInput.classList.remove("invalid");
    apiKeyInput.classList.remove("invalid");
  }

  async function persistValues(values, statusText) {
    const revision = ++saveRevision;
    try {
      await storageSet(values);
      if (revision === saveRevision) {
        setSaveStatus(statusText || "Сохранено", false);
      }
      return true;
    } catch (error) {
      if (revision === saveRevision) {
        setSaveStatus(`Не удалось сохранить: ${error.message}`, true);
      }
      return false;
    }
  }

  function scheduleAutosave(delay) {
    if (!loaded) return;
    if (autosaveTimerId !== null) clearTimeout(autosaveTimerId);
    setSaveStatus("Сохранение…", false);
    autosaveTimerId = setTimeout(() => {
      autosaveTimerId = null;
      void persistValues(readFormValues(), "Сохранено автоматически");
    }, typeof delay === "number" ? delay : 400);
  }

  function cancelPendingAutosave() {
    if (autosaveTimerId !== null) {
      clearTimeout(autosaveTimerId);
      autosaveTimerId = null;
    }
  }

  function validatedValuesFromForm() {
    clearFieldErrors();
    const values = readFormValues();

    if (!values.serverUrl) {
      serverUrlInput.classList.add("invalid");
      serverUrlInput.focus();
      throw new Error("Укажите URL сервера Jellyfin.");
    }

    let normalizedServerUrl;
    try {
      normalizedServerUrl = JellyfinApi.normalizeServerUrl(values.serverUrl);
    } catch (error) {
      serverUrlInput.classList.add("invalid");
      serverUrlInput.focus();
      throw error;
    }

    if (!values.apiKey) {
      apiKeyInput.classList.add("invalid");
      apiKeyInput.focus();
      throw new Error("Укажите API-ключ Jellyfin.");
    }

    return {
      serverUrl: normalizedServerUrl,
      apiKey: values.apiKey,
      searchSeries: values.searchSeries
    };
  }

  serverUrlInput.addEventListener("input", () => {
    serverUrlInput.classList.remove("invalid");
    scheduleAutosave(450);
  });

  apiKeyInput.addEventListener("input", () => {
    apiKeyInput.classList.remove("invalid");
    scheduleAutosave(450);
  });

  searchSeriesInput.addEventListener("change", () => {
    scheduleAutosave(0);
  });

  toggleKeyButton.addEventListener("click", () => {
    const show = apiKeyInput.type === "password";
    apiKeyInput.type = show ? "text" : "password";
    toggleKeyButton.textContent = show ? "Скрыть" : "Показать";
    toggleKeyButton.setAttribute("aria-pressed", String(show));
    toggleKeyButton.setAttribute("aria-label", show ? "Скрыть API-ключ" : "Показать API-ключ");
  });

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (!loaded || testing) return;

    cancelPendingAutosave();
    try {
      const values = validatedValuesFromForm();
      serverUrlInput.value = values.serverUrl;
      apiKeyInput.value = values.apiKey;
      saveButton.disabled = true;
      await persistValues(values, "Настройки сохранены");
    } catch (error) {
      setSaveStatus(error.message, true);
    } finally {
      saveButton.disabled = false;
    }
  });

  testButton.addEventListener("click", async () => {
    if (!loaded || testing) return;

    let values;
    try {
      values = validatedValuesFromForm();
    } catch (error) {
      setConnectionStatus("error", `Ошибка: ${error.message}`);
      return;
    }

    testing = true;
    cancelPendingAutosave();
    serverUrlInput.value = values.serverUrl;
    apiKeyInput.value = values.apiKey;
    testButton.disabled = true;
    testButton.classList.add("loading");
    testButton.setAttribute("aria-busy", "true");
    testButtonLabel.textContent = "Проверка подключения…";
    setSaveStatus("Настройки сохранены", false);
    setConnectionStatus("loading", "Выполняется запрос к /System/Info…");

    try {
      const saved = await persistValues(values, "Настройки сохранены");
      if (!saved) {
        setConnectionStatus("error", "Ошибка: не удалось сохранить настройки в chrome.storage.local.");
        return;
      }

      const { serverUrl, info } = await JellyfinApi.checkConnection(
        values.serverUrl,
        values.apiKey,
        15000
      );

      const details = [];
      if (info && info.ServerName) details.push(`«${info.ServerName}»`);
      if (info && info.Version) details.push(`версия ${info.Version}`);

      const suffix = details.length > 0 ? ` — ${details.join(", ")}` : "";
      setConnectionStatus("success", `Успешно: подключение к Jellyfin установлено${suffix}.\n${serverUrl}`);
    } catch (error) {
      setConnectionStatus("error", `Ошибка: ${(error && error.message) || "неизвестная ошибка"}`);
    } finally {
      testing = false;
      testButton.disabled = false;
      testButton.classList.remove("loading");
      testButton.removeAttribute("aria-busy");
      testButtonLabel.textContent = "Проверить подключение";
    }
  });

  window.addEventListener("resize", updateStandaloneLayout);
  updateStandaloneLayout();

  storageGet(DEFAULTS)
    .then((items) => {
      serverUrlInput.value = items.serverUrl || "";
      apiKeyInput.value = items.apiKey || "";
      searchSeriesInput.checked = items.searchSeries !== false;
      loaded = true;
    })
    .catch((error) => {
      loaded = true;
      setSaveStatus(`Ошибка загрузки настроек: ${error.message}`, true);
    });
})();
