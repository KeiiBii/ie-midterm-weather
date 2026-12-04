const GEOCODING_API_URL = "https://geocoding-api.open-meteo.com/v1/search";
const FORECAST_API_URL = "https://api.open-meteo.com/v1/forecast";

const CACHE_TTL_MS = 30 * 60 * 1000;
const UNIT_STORAGE_KEY = "weather_app_unit";
const RECENT_CITIES_STORAGE_KEY = "weather_app_recent_cities";
const MAX_RECENT_CITIES = 5;

// نگاشت کدهای وضعیت هوا به متن فارسی و آیکون
const WEATHER_CODE_MAP = {
  0: { text: "صاف", icon: "☀️" },
  1: { text: "کمی ابری", icon: "⛅" },
  2: { text: "کمی ابری", icon: "⛅" },
  3: { text: "ابری", icon: "☁️" },
  45: { text: "مه", icon: "🌫️" },
  48: { text: "مه", icon: "🌫️" },
  51: { text: "نم‌نم باران", icon: "🌦️" },
  53: { text: "نم‌نم باران", icon: "🌦️" },
  55: { text: "نم‌نم باران", icon: "🌦️" },
  56: { text: "نم‌نم باران", icon: "🌦️" },
  57: { text: "نم‌نم باران", icon: "🌦️" },
  61: { text: "باران", icon: "🌧️" },
  63: { text: "باران", icon: "🌧️" },
  65: { text: "باران", icon: "🌧️" },
  66: { text: "باران", icon: "🌧️" },
  67: { text: "باران", icon: "🌧️" },
  71: { text: "برف", icon: "❄️" },
  73: { text: "برف", icon: "❄️" },
  75: { text: "برف", icon: "❄️" },
  77: { text: "برف", icon: "❄️" },
  80: { text: "رگبار باران", icon: "☔" },
  81: { text: "رگبار باران", icon: "☔" },
  82: { text: "رگبار باران", icon: "☔" },
  85: { text: "رگبار برف", icon: "🌨️" },
  86: { text: "رگبار برف", icon: "🌨️" },
  95: { text: "رعد و برق", icon: "⛈️" },
  96: { text: "رعد و برق", icon: "⛈️" },
  99: { text: "رعد و برق", icon: "⛈️" }
};

const searchForm = document.getElementById("search-form");
const cityInput = document.getElementById("city-input");
const searchBtn = document.getElementById("search-btn");
const unitToggleBtn = document.getElementById("unit-toggle");
const recentCitiesBox = document.getElementById("recent-cities-box");
const recentCitiesList = document.getElementById("recent-cities-list");
const messageBox = document.getElementById("message-box");
const cityResultsSection = document.getElementById("city-results-section");
const cityResultsList = document.getElementById("city-results-list");
const weatherSection = document.getElementById("weather-section");
const cacheNotice = document.getElementById("cache-notice");
const currentCard = document.getElementById("current-card");
const currentCityName = document.getElementById("current-city-name");
const currentCountryName = document.getElementById("current-country-name");
const currentWeatherIcon = document.getElementById("current-weather-icon");
const currentWeatherDesc = document.getElementById("current-weather-desc");
const currentTemp = document.getElementById("current-temp");
const currentApparentTemp = document.getElementById("current-apparent-temp");
const currentHumidity = document.getElementById("current-humidity");
const currentWind = document.getElementById("current-wind");
const forecastGrid = document.getElementById("forecast-grid");

let currentUnit = "C";
let activeWeatherState = null;
let isRequestPending = false;

// گرفتن متن و آیکون متناظر با کد هوا
function getWeatherInfo(code) {
  return WEATHER_CODE_MAP[code] || { text: "نامشخص", icon: "❓" };
}

// ساخت کلید کش بر اساس مختصات شهر
function buildCacheKey(latitude, longitude) {
  const lat = Number(latitude).toFixed(4);
  const lon = Number(longitude).toFixed(4);
  return `weather_cache_${lat}_${lon}`;
}

// خواندن مقدار ذخیره شده از حافظه مرورگر
function readStorage(key) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : null;
  } catch (error) {
    return null;
  }
}

// ذخیره کردن مقدار در حافظه مرورگر
function writeStorage(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch (error) {
    return;
  }
}

// خواندن یکای انتخابی کاربر موقع باز شدن صفحه
function loadSavedUnit() {
  const saved = readStorage(UNIT_STORAGE_KEY);
  currentUnit = saved === "F" ? "F" : "C";
  updateUnitButton();
}

// عوض کردن متن دکمه یکا
function updateUnitButton() {
  unitToggleBtn.textContent =
    currentUnit === "C" ? "تغییر یکا به فارنهایت" : "تغییر یکا به سلسیوس";
}

// تبدیل دمای سلسیوس به فارنهایت در صورت نیاز و برگرداندن رشته آماده
function formatTemperature(tempInCelsius) {
  const numericValue = Number(tempInCelsius);
  if (currentUnit === "F") {
    const fahrenheit = (numericValue * 9) / 5 + 32;
    return `${fahrenheit.toFixed(1)} °F`;
  }
  return `${numericValue.toFixed(1)} °C`;
}

// نمایش پیام خطا یا هشدار در باکس بالای صفحه
function showMessage(text, type = "error") {
  messageBox.textContent = text;
  messageBox.classList.remove("hidden", "message-error", "message-warning");
  messageBox.classList.add(type === "warning" ? "message-warning" : "message-error");
}

// پاک کردن پیام نمایش داده شده
function clearMessage() {
  messageBox.textContent = "";
  messageBox.classList.add("hidden");
  messageBox.classList.remove("message-error", "message-warning");
}

// غیرفعال کردن دکمه جستجو تا زمانی که جواب درخواست برگردد
function setLoadingState(loading) {
  isRequestPending = loading;
  searchBtn.disabled = loading;
  searchBtn.textContent = loading ? "در حال دریافت..." : "جستجو";
}

// گرفتن نام فارسی روز هفته و نوشتن امروز برای کارت اول
function getPersianDayName(dateString, index) {
  if (index === 0) {
    return "امروز";
  }
  const dateObj = new Date(`${dateString}T12:00:00`);
  return dateObj.toLocaleDateString("fa-IR", { weekday: "long" });
}

// اضافه کردن شهر به لیست پنج شهر اخیر بدون تکرار
function saveRecentCity(city) {
  const savedList = readStorage(RECENT_CITIES_STORAGE_KEY);
  const existingCities = Array.isArray(savedList) ? savedList : [];
  const targetKey = buildCacheKey(city.latitude, city.longitude);

  const citySummary = {
    name: city.name,
    admin1: city.admin1 || "",
    country: city.country || "",
    latitude: city.latitude,
    longitude: city.longitude
  };

  const filtered = existingCities.filter(
    (item) => buildCacheKey(item.latitude, item.longitude) !== targetKey
  );
  const updated = [citySummary, ...filtered].slice(0, MAX_RECENT_CITIES);

  writeStorage(RECENT_CITIES_STORAGE_KEY, updated);
  renderRecentCities();
}

// ساخت دکمه‌های پنج شهر اخیر زیر فرم جستجو
function renderRecentCities() {
  const savedList = readStorage(RECENT_CITIES_STORAGE_KEY);
  const cities = Array.isArray(savedList) ? savedList : [];

  recentCitiesList.innerHTML = "";

  if (cities.length === 0) {
    recentCitiesBox.classList.add("hidden");
    return;
  }

  recentCitiesBox.classList.remove("hidden");

  cities.forEach((city) => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "recent-city-btn";
    button.textContent = city.country ? `${city.name} (${city.country})` : city.name;
    button.addEventListener("click", () => handleDirectCitySelect(city));
    recentCitiesList.appendChild(button);
  });
}

// بستن لیست انتخاب شهر
function hideCityResults() {
  cityResultsList.innerHTML = "";
  cityResultsSection.classList.add("hidden");
}

// نمایش لیست شهرهای پیدا شده با نام، استان و کشور
function renderCityResults(results) {
  cityResultsList.innerHTML = "";

  results.forEach((city) => {
    const listItem = document.createElement("li");
    const button = document.createElement("button");
    button.type = "button";
    button.className = "city-result-btn";

    const nameSpan = document.createElement("span");
    nameSpan.className = "city-result-name";
    nameSpan.textContent = city.name;

    const metaParts = [city.admin1, city.country].filter(Boolean);
    const metaSpan = document.createElement("span");
    metaSpan.className = "city-result-meta";
    metaSpan.textContent = metaParts.join("، ");

    button.appendChild(nameSpan);
    button.appendChild(metaSpan);
    button.addEventListener("click", () => handleDirectCitySelect(city));

    listItem.appendChild(button);
    cityResultsList.appendChild(listItem);
  });

  cityResultsSection.classList.remove("hidden");
}

// نمایش پیام استفاده از حافظه موقت یا برچسب داده قدیمی
function renderCacheNotice(cacheInfo) {
  cacheNotice.innerHTML = "";
  cacheNotice.classList.remove("is-stale");

  if (!cacheInfo || !cacheInfo.fromCache) {
    cacheNotice.classList.add("hidden");
    return;
  }

  const timeText =
    cacheInfo.minutesAgo < 1
      ? "کمتر از ۱ دقیقه پیش"
      : `${cacheInfo.minutesAgo} دقیقه پیش`;

  if (cacheInfo.isStale) {
    cacheNotice.classList.add("is-stale");

    const badge = document.createElement("span");
    badge.className = "stale-badge";
    badge.textContent = "داده قدیمی";

    const textSpan = document.createElement("span");
    textSpan.textContent = `این اطلاعات از حافظه موقت بارگذاری شده و ${timeText} دریافت شده است.`;

    cacheNotice.appendChild(badge);
    cacheNotice.appendChild(textSpan);
  } else {
    const textSpan = document.createElement("span");
    textSpan.textContent = `داده از حافظه موقت نمایش داده شده است (دریافت‌شده در ${timeText}).`;
    cacheNotice.appendChild(textSpan);
  }

  cacheNotice.classList.remove("hidden");
}

// پر کردن اطلاعات کارت هوای فعلی و تغییر کلاس روز و شب
function renderCurrentWeather(city, weatherData) {
  const current = weatherData.current;
  const units = weatherData.current_units || {};
  const weatherInfo = getWeatherInfo(current.weather_code);
  const isDay = current.is_day === 1;

  currentCard.classList.toggle("is-day", isDay);
  currentCard.classList.toggle("is-night", !isDay);

  currentCityName.textContent = city.name;
  currentCountryName.textContent = city.country || "";
  currentWeatherIcon.textContent = weatherInfo.icon;
  currentWeatherDesc.textContent = weatherInfo.text;
  currentTemp.textContent = formatTemperature(current.temperature_2m);
  currentApparentTemp.textContent = formatTemperature(current.apparent_temperature);
  currentHumidity.textContent = `${current.relative_humidity_2m}${units.relative_humidity_2m || "%"}`;
  currentWind.textContent = `${current.wind_speed_10m} ${units.wind_speed_10m || "km/h"}`;
}

// ساخت هفت کارت پیش‌بینی روزانه
function renderForecast(weatherData) {
  const daily = weatherData.daily;
  forecastGrid.innerHTML = "";

  for (let i = 0; i < daily.time.length; i += 1) {
    const weatherInfo = getWeatherInfo(daily.weather_code[i]);

    const card = document.createElement("article");
    card.className = "forecast-card";

    const dayEl = document.createElement("div");
    dayEl.className = "forecast-day";
    dayEl.textContent = getPersianDayName(daily.time[i], i);

    const iconEl = document.createElement("div");
    iconEl.className = "forecast-icon";
    iconEl.textContent = weatherInfo.icon;
    iconEl.title = weatherInfo.text;

    const descEl = document.createElement("div");
    descEl.className = "forecast-desc";
    descEl.textContent = weatherInfo.text;

    const tempsEl = document.createElement("div");
    tempsEl.className = "forecast-temps";

    const maxEl = document.createElement("span");
    maxEl.className = "forecast-temp-max ltr-value";
    maxEl.textContent = `بیشینه: ${formatTemperature(daily.temperature_2m_max[i])}`;

    const minEl = document.createElement("span");
    minEl.className = "forecast-temp-min ltr-value";
    minEl.textContent = `کمینه: ${formatTemperature(daily.temperature_2m_min[i])}`;

    tempsEl.appendChild(maxEl);
    tempsEl.appendChild(minEl);

    const precipEl = document.createElement("div");
    precipEl.className = "forecast-precip";
    precipEl.textContent = `بارش: ${daily.precipitation_probability_max[i]}%`;

    card.appendChild(dayEl);
    card.appendChild(iconEl);
    card.appendChild(descEl);
    card.appendChild(tempsEl);
    card.appendChild(precipEl);

    forecastGrid.appendChild(card);
  }
}

// بازنویسی بخش نمایش هوا از روی آخرین داده موجود در صفحه
function renderActiveWeather() {
  if (!activeWeatherState) {
    return;
  }

  renderCacheNotice(activeWeatherState.cacheInfo);
  renderCurrentWeather(activeWeatherState.city, activeWeatherState.weatherData);
  renderForecast(activeWeatherState.weatherData);
  weatherSection.classList.remove("hidden");
}

// گرفتن اطلاعات وضعیت فعلی و هفت روز آینده از سرویس هواشناسی
async function fetchForecastData(latitude, longitude) {
  const url = `${FORECAST_API_URL}?latitude=${encodeURIComponent(latitude)}&longitude=${encodeURIComponent(longitude)}&current=temperature_2m,apparent_temperature,relative_humidity_2m,wind_speed_10m,weather_code,is_day&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max&timezone=auto&forecast_days=7`;

  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`خطای سرور با کد ${response.status}`);
  }
  return response.json();
}

// بررسی کش و در صورت نیاز دریافت هوای شهر انتخاب شده
async function loadWeatherForCity(city) {
  if (isRequestPending) {
    return;
  }

  clearMessage();
  hideCityResults();

  const cacheKey = buildCacheKey(city.latitude, city.longitude);
  const cachedRecord = readStorage(cacheKey);
  const now = Date.now();

  if (cachedRecord && cachedRecord.data && now - cachedRecord.fetchedAt < CACHE_TTL_MS) {
    const minutesAgo = Math.floor((now - cachedRecord.fetchedAt) / 60000);
    activeWeatherState = {
      city,
      weatherData: cachedRecord.data,
      cacheInfo: { fromCache: true, isStale: false, minutesAgo }
    };
    saveRecentCity(city);
    renderActiveWeather();
    return;
  }

  setLoadingState(true);

  try {
    const data = await fetchForecastData(city.latitude, city.longitude);
    writeStorage(cacheKey, { fetchedAt: Date.now(), data });

    activeWeatherState = {
      city,
      weatherData: data,
      cacheInfo: { fromCache: false, isStale: false, minutesAgo: 0 }
    };
    saveRecentCity(city);
    renderActiveWeather();
  } catch (error) {
    if (cachedRecord && cachedRecord.data) {
      const minutesAgo = Math.floor((now - cachedRecord.fetchedAt) / 60000);
      showMessage(
        "خطا در برقراری ارتباط با سرویس هواشناسی؛ آخرین داده ذخیره‌شده برای این شهر نمایش داده شد.",
        "warning"
      );
      activeWeatherState = {
        city,
        weatherData: cachedRecord.data,
        cacheInfo: { fromCache: true, isStale: true, minutesAgo }
      };
      renderActiveWeather();
    } else {
      showMessage(
        "خطا در دریافت وضعیت هوا. لطفاً اتصال اینترنت خود را بررسی کنید و دوباره تلاش نمایید.",
        "error"
      );
    }
  } finally {
    setLoadingState(false);
  }
}

// بارگذاری مستقیم هوا وقتی کاربر روی یک شهر کلیک می‌کند
function handleDirectCitySelect(city) {
  loadWeatherForCity(city);
}

// جستجوی نام شهر در رابط اول و نمایش لیست یا گرفتن مستقیم هوا
async function searchCity(cityName) {
  if (isRequestPending) {
    return;
  }

  clearMessage();
  hideCityResults();
  setLoadingState(true);

  let singleMatchedCity = null;

  try {
    const url = `${GEOCODING_API_URL}?name=${encodeURIComponent(cityName)}&count=5&language=fa`;
    const response = await fetch(url);

    if (!response.ok) {
      throw new Error(`خطای سرور با کد ${response.status}`);
    }

    const data = await response.json();

    if (!data.results || data.results.length === 0) {
      showMessage("شهری با این نام پیدا نشد", "error");
      return;
    }

    if (data.results.length === 1) {
      singleMatchedCity = data.results[0];
    } else {
      renderCityResults(data.results);
    }
  } catch (error) {
    showMessage(
      "خطا در ارتباط با سرویس جستجوی شهر. لطفاً اتصال اینترنت را بررسی کنید و دوباره تلاش نمایید.",
      "error"
    );
  } finally {
    setLoadingState(false);
  }

  if (singleMatchedCity) {
    await loadWeatherForCity(singleMatchedCity);
  }
}

// هندل کردن ارسال فرم جستجو و چک کردن خالی نبودن ورودی
function handleSearchSubmit(event) {
  event.preventDefault();

  const query = cityInput.value.trim();
  if (!query) {
    hideCityResults();
    showMessage("لطفاً نام یک شهر را وارد کنید.", "error");
    return;
  }

  searchCity(query);
}

// عوض کردن یکای دما بدون ارسال درخواست جدید
function handleUnitToggle() {
  currentUnit = currentUnit === "C" ? "F" : "C";
  writeStorage(UNIT_STORAGE_KEY, currentUnit);
  updateUnitButton();
  renderActiveWeather();
}

// اجرای تنظیمات اولیه و وصل کردن رویدادهای صفحه
function initApp() {
  loadSavedUnit();
  renderRecentCities();
  searchForm.addEventListener("submit", handleSearchSubmit);
  unitToggleBtn.addEventListener("click", handleUnitToggle);
}

initApp();