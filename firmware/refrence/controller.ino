#define BLYNK_TEMPLATE_ID   "TMPL3zGH6xTCJ"
#define BLYNK_TEMPLATE_NAME "JalDhristi Mini Prototype 1.0"
#define BLYNK_AUTH_TOKEN    "REMOVED"
#define BLYNK_PRINT Serial

#include <WiFi.h>
#include <BlynkSimpleEsp32.h>

const char *WIFI_NAME = "JalDhristi Mini Prototype 1";
const char *WIFI_PASS = "REMOVED";


const unsigned long UPLOAD_MS = 10000;

const int RELAY_PIN[4] = {3, 4, 5, 10};
const int RELAY_ON = LOW;             
const int RELAY_OFF = HIGH;

float ph = 0, tds = 0, temp = -127, turb = 0;
bool fresh = false;
unsigned long lastUpload = 0;
String line;

void setRelay(int i, int on) {
  digitalWrite(RELAY_PIN[i], on ? RELAY_ON : RELAY_OFF);
  Serial.printf("Relay %d %s\n", i + 1, on ? "ON" : "OFF");
}

BLYNK_WRITE(V4) { setRelay(0, param.asInt()); }
BLYNK_WRITE(V5) { setRelay(1, param.asInt()); }
BLYNK_WRITE(V6) { setRelay(2, param.asInt()); }
BLYNK_WRITE(V7) { setRelay(3, param.asInt()); }

BLYNK_CONNECTED() {
  Blynk.syncVirtual(V4, V5, V6, V7);
}


void handleLine(const String &s) {
  float a, b, c, d;
  if (sscanf(s.c_str(), "D,%f,%f,%f,%f", &a, &b, &c, &d) != 4) return;
  ph = a; tds = b; temp = c; turb = d;
  fresh = true;
  Serial.printf("pH %.2f | TDS %.0f | Temp %.1f | Cloud %.0f%%\n", ph, tds, temp, turb);
}

void readEsp32() {
  while (Serial1.available()) {
    char c = Serial1.read();
    if (c == '\n') {
      line.trim();
      handleLine(line);
      line = "";
    } else if (line.length() < 60) {
      line += c;
    }
  }
}

String turbidityText() {
  const char *word = turb < 20 ? "Clear" : turb < 50 ? "Slightly cloudy"
                   : turb < 75 ? "Cloudy" : "Very cloudy";
  return String(word) + " (" + String(turb, 0) + "%)";
}

void upload() {
  if (!fresh || !Blynk.connected()) return;
  if (lastUpload != 0 && millis() - lastUpload < UPLOAD_MS) return;
  lastUpload = millis();
  fresh = false;

  Blynk.virtualWrite(V0, ph);
  Blynk.virtualWrite(V1, (int)tds);
  if (temp > -100) Blynk.virtualWrite(V2, temp);
  Blynk.virtualWrite(V3, turbidityText());
  Serial.println("Uploaded");
}

void setup() {
  for (int i = 0; i < 4; i++) {
    digitalWrite(RELAY_PIN[i], RELAY_OFF);
    pinMode(RELAY_PIN[i], OUTPUT);
    digitalWrite(RELAY_PIN[i], RELAY_OFF);
  }
  Serial.begin(115200);
  Serial1.begin(9600, SERIAL_8N1, 20, -1);

  WiFi.begin(WIFI_NAME, WIFI_PASS);
  Blynk.config(BLYNK_AUTH_TOKEN);
}

void loop() {
  if (WiFi.status() == WL_CONNECTED) Blynk.run();
  readEsp32();
  upload();
}
