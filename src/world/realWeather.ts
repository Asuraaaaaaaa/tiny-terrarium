import type { WeatherType } from './types';

export interface LiveWeatherResult {
  weather: WeatherType;
  city: string;
  tempC: string;
  desc: string;
}

// Lightweight zero-API-key local weather sync via wttr.in JSON endpoint (gracefully silent on failure)
export async function fetchLocalLiveWeather(): Promise<LiveWeatherResult | null> {
  try {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 5000);
    const res = await fetch('https://wttr.in/?format=j1', { signal: controller.signal });
    window.clearTimeout(timer);
    if (!res.ok) return null;

    const data = (await res.json()) as {
      current_condition?: Array<{
        temp_C?: string;
        weatherCode?: string;
        weatherDesc?: Array<{ value?: string }>;
        windspeedKmph?: string;
      }>;
      nearest_area?: Array<{ areaName?: Array<{ value?: string }> }>;
    };

    const cur = data.current_condition?.[0];
    if (!cur) return null;
    const code = Number(cur.weatherCode || 113);
    const wind = Number(cur.windspeedKmph || 0);
    const city = data.nearest_area?.[0]?.areaName?.[0]?.value || '当地';
    const desc = cur.weatherDesc?.[0]?.value || '';

    let weather: WeatherType = 'clear';
    if (code >= 320 && code <= 395) {
      weather = 'blizzard';
    } else if (code >= 200 && code < 230) {
      weather = 'storm';
    } else if (code >= 176 && code < 320) {
      weather = 'rain';
    } else if (wind >= 22) {
      weather = 'breeze';
    }

    return {
      weather,
      city,
      tempC: cur.temp_C ? `${cur.temp_C}°C` : '',
      desc,
    };
  } catch {
    return null;
  }
}
