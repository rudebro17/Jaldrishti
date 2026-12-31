#include <Arduino.h>
#include <WiFi.h>
#include <Preferences.h>
#include <esp_task_wdt.h>
#include "hardware_config.h"
#include "filter.hpp"
#include "rules.hpp"

#if __has_include("secrets.h")
#include "secrets.h"
#else
#include "secrets.example.h"
#endif

// ESP32-C3 Super Mini Controller (Single-core, non-blocking)
// Receives "D,ph,tds,temp,turb\n" on UART RX GPIO20 (9600 baud).
// 40 s without valid UART line = all sensors invalid (heater OFF, air ON).
// Active-LOW relays: driven OFF before pinMode OUTPUT; inversion ONLY in writeRelayGpio().

HardwareSerial UartIn(1);
Preferences nvs;

static jaldrishti::RelayControllerState ctrlState;
static jaldrishti::SensorFrame latestSensors{};
static jaldrishti::ActiveConfig activeCfg{};
static jaldrishti::Control activeCtrl{};
static jaldrishti::MlLatest latestMl{};

static unsigned long lastValidUartMs = 0;
static unsigned long lastServerContactMs = 0;
static unsigned long lastRuleTickMs = 0;
static unsigned long lastWifiRetryMs = 0;
static char uartBuf[96];
static size_t uartIdx = 0;

static void writeRelayGpio(uint8_t pin, uint8_t logicalState) {
#if DRY_RUN
  (void)pin;
  (void)logicalState;
#else
  uint8_t level = RELAY_ACTIVE_LOW ? (logicalState ? LOW : HIGH) : (logicalState ? HIGH : LOW);
  digitalWrite(pin, level);
#endif
}

static void initRelaysSafe() {
  const uint8_t pins[4] = {
      RELAY_PIN_GROW_LIGHT,
      RELAY_PIN_FILTER_PUMP,
      RELAY_PIN_HEATER,
      RELAY_PIN_AIR_PUMP,
  };
  for (uint8_t p : pins) {
    // Drive OFF level before pinMode OUTPUT to prevent boot clicks
    digitalWrite(p, RELAY_ACTIVE_LOW ? HIGH : LOW);
    pinMode(p, OUTPUT);
  }
}

static bool parseUartLine(const char* line) {
  if (line[0] != 'D' || line[1] != ',') return false;
  float ph = 0, tds = 0, temp = -127.0f, turb = 0;
  if (sscanf(line + 2, "%f,%f,%f,%f", &ph, &tds, &temp, &turb) != 4) return false;

  latestSensors.temp_c = {jaldrishti::is_valid_temp_c(temp), temp};
  latestSensors.ph = {jaldrishti::is_valid_ph(ph), ph};
  latestSensors.tds_ppm = {jaldrishti::is_valid_tds_ppm(tds), tds};
  latestSensors.turbidity_pct = {turb >= 0.0f && turb <= 100.0f, turb};
  latestSensors.do_mg_l = {false, 0.0};
  latestSensors.do_sensor_fitted = false;
  latestSensors.temp_smoothed = latestSensors.temp_c;
  latestSensors.ph_smoothed = latestSensors.ph;
  latestSensors.do_smoothed = {false, 0.0};
  return true;
}

static void invalidateAllSensors() {
  latestSensors.temp_c = {false, 0.0};
  latestSensors.ph = {false, 0.0};
  latestSensors.tds_ppm = {false, 0.0};
  latestSensors.turbidity_pct = {false, 0.0};
  latestSensors.do_mg_l = {false, 0.0};
  latestSensors.do_sensor_fitted = false;
}

void setup() {
  Serial.begin(115200);
  initRelaysSafe();
  UartIn.begin(C3_UART_BAUD, SERIAL_8N1, C3_PIN_UART_RX, -1);

  esp_task_wdt_config_t wdt_cfg = {15000, 0, true};
  esp_task_wdt_reconfigure(&wdt_cfg);
  esp_task_wdt_add(NULL);

  nvs.begin("jaldrishti", false);
  ctrlState = jaldrishti::create_initial_controller_state(0);
  latestSensors.do_sensor_fitted = false;

  WiFi.mode(WIFI_STA);
  WiFi.begin(WIFI_SSID, WIFI_PASSWORD);
  configTime(19800, 0, "pool.ntp.org");  // IST +05:30
}

void loop() {
  esp_task_wdt_reset();
  unsigned long now = millis();

  // Non-blocking UART line reader
  while (UartIn.available()) {
    char c = (char)UartIn.read();
    if (c == '\n' || c == '\r') {
      if (uartIdx > 0) {
        uartBuf[uartIdx] = '\0';
        if (parseUartLine(uartBuf)) {
          lastValidUartMs = now;
        }
        uartIdx = 0;
      }
    } else if (uartIdx < sizeof(uartBuf) - 1) {
      uartBuf[uartIdx++] = c;
    }
  }

  // 40 s UART timeout -> all sensors invalid (heater OFF, air ON)
  if (lastValidUartMs == 0 || (now - lastValidUartMs) > C3_UART_TIMEOUT_MS) {
    invalidateAllSensors();
  }

  // Non-blocking Wi-Fi reconnect with backoff
  if (WiFi.status() != WL_CONNECTED && (now - lastWifiRetryMs) > 15000UL) {
    lastWifiRetryMs = now;
    WiFi.reconnect();
  }

  // Evaluate rules every 2 s
  if (now - lastRuleTickMs >= 2000UL) {
    lastRuleTickMs = now;
    struct tm timeinfo{};
    bool timeValid = getLocalTime(&timeinfo, 0);
    jaldrishti::IstClockInput clock{timeValid, timeValid ? timeinfo.tm_hour : 0, timeValid ? timeinfo.tm_min : 0};

    auto res = jaldrishti::evaluate_relays(latestSensors, latestMl, activeCfg, activeCtrl, ctrlState, (int64_t)now, clock);
    ctrlState = res.next_state;

    writeRelayGpio(RELAY_PIN_HEATER, res.relays.heater);
    writeRelayGpio(RELAY_PIN_AIR_PUMP, res.relays.air_pump);
    writeRelayGpio(RELAY_PIN_FILTER_PUMP, res.relays.filter_pump);
    writeRelayGpio(RELAY_PIN_GROW_LIGHT, res.relays.grow_light);
  }
}
