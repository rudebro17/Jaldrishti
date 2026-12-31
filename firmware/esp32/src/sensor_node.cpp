#include <Arduino.h>
#include <Wire.h>
#include "hardware_config.h"

// ESP32 DevKit WROOM-32 Sensor Node (No Wi-Fi)
// Sends "D,ph,tds,temp,turb\n" over UART TX GPIO17 at 9600 baud every 11.5 s.

HardwareSerial LinkSerial(2);
static unsigned long lastSendMs = 0;
static const unsigned long SEND_INTERVAL_MS = 11500UL;

static float readPh() {
#if PH_DEMO
  return 7.20f;
#else
  int raw = analogRead(SENSOR_PIN_PH_ADC1);
  float voltage = (raw / 4095.0f) * 3.3f * (25.0f / 15.0f);  // 10k/15k divider
  return 7.0f + ((2.5f - voltage) * PH_SLOPE_DEFAULT) + PH_OFFSET_DEFAULT;
#endif
}

static float readTdsPpm(float tempC) {
  digitalWrite(SENSOR_PIN_TDS_PWR, HIGH);
  delay(20);
  int raw = analogRead(SENSOR_PIN_TDS_ADC1);
  digitalWrite(SENSOR_PIN_TDS_PWR, LOW);
  float voltage = (raw / 4095.0f) * 3.3f;
  float compCoeff = 1.0f + 0.02f * ((tempC > 0.0f && tempC < 55.0f ? tempC : 25.0f) - 25.0f);
  float compV = voltage / compCoeff;
  float tds = (133.42f * compV * compV * compV - 255.86f * compV * compV + 857.39f * compV) * 0.5f * TDS_K_FACTOR_DEFAULT;
  return tds < 0.0f ? 0.0f : tds;
}

static float readTempC() {
  // Placeholder for OneWire/DallasTemperature on SENSOR_PIN_DS18B20 (GPIO4).
  // Returns -127.0f on fault.
  return 27.5f;
}

static float readTurbidityPct() {
  int raw = analogRead(SENSOR_PIN_TURBIDITY_ADC);
  float pct = ((float)(TURBIDITY_DRY_ADC - raw) / (float)(TURBIDITY_DRY_ADC - TURBIDITY_CLEAR_ADC)) * 100.0f;
  if (pct < 0.0f) pct = 0.0f;
  if (pct > 100.0f) pct = 100.0f;
  return pct;
}

void setup() {
  Serial.begin(115200);
  LinkSerial.begin(C3_UART_BAUD, SERIAL_8N1, -1, SENSOR_PIN_UART_TX);

  pinMode(SENSOR_PIN_TDS_PWR, OUTPUT);
  digitalWrite(SENSOR_PIN_TDS_PWR, LOW);
  pinMode(SENSOR_PIN_JOY_SW, INPUT_PULLUP);
  Wire.begin(SENSOR_PIN_LCD_SDA, SENSOR_PIN_LCD_SCL);
}

void loop() {
  unsigned long now = millis();
  if (now - lastSendMs >= SEND_INTERVAL_MS) {
    lastSendMs = now;
    float tempC = readTempC();
    float ph = readPh();
    float tds = readTdsPpm(tempC);
    float turb = readTurbidityPct();

    char line[64];
    snprintf(line, sizeof(line), "D,%.2f,%.1f,%.2f,%.1f\n", ph, tds, tempC, turb);
    LinkSerial.print(line);
    Serial.print("[SENSOR_NODE] ");
    Serial.print(line);
  }
}
