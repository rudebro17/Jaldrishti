#include <Wire.h>
#include <LiquidCrystal_I2C.h>
#include <OneWire.h>
#include <DallasTemperature.h>


const float V_PH7 = 2.50;
const float V_PH4 = 3.03;
const bool  PH_DEMO = true;        
const float PH_DEMO_OFFSET = 7.2;  
const float TDS_K = 1.03;
const float V_CLEAR = 1.60;
const float V_DIRTY = 0.12;


const int PIN_X = 34, PIN_TEMP = 4, PIN_TDS_PWR = 26, PIN_TDS = 39;
const int PIN_PH = 36, PIN_TURB = 15, PIN_TX = 17;
const float PH_DIVIDER = 1.667;
const bool INVERT_X = false;

LiquidCrystal_I2C *lcd;
OneWire oneWire(PIN_TEMP);
DallasTemperature ds(&oneWire);

float tempC = 25.0, tds = 0, ph = 7.0, turb = 0;
bool tempOk = false, haveData = false;

const int PAGES = 4;               
int page = 0, centreX;
bool armed = true;
unsigned long lastMove = 0;

byte drop[8]  = {0x04, 0x04, 0x0A, 0x0A, 0x11, 0x11, 0x11, 0x0E};
byte waveA[8] = {0x00, 0x00, 0x00, 0x08, 0x15, 0x02, 0x00, 0x00};
byte waveB[8] = {0x00, 0x00, 0x00, 0x02, 0x15, 0x08, 0x00, 0x00};


void printRow(int row, String text, bool arrows = false) {
  int first = (row == 1) ? 2 : 0, width = 16 - first;
  char line[17];
  memset(line, ' ', width);
  line[width] = '\0';
  int len = min((int)text.length(), width);
  int start = (width - len) / 2;
  for (int i = 0; i < len; i++) line[start + i] = text[i];
  if (arrows) {
    line[0] = 127;
    line[width - 1] = 126;
  }
  lcd->setCursor(first, row);
  lcd->print(line);
}

void showPage() {
  String top, value = "--";
  if (page == 0) {
    top = "TDS";
    if (haveData) value = tds > 1000 ? String(">1000 ppm") : String(tds, 0) + " ppm";
  } else if (page == 1) {
    top = PH_DEMO ? "pH (demo)" : "pH";
    if (haveData) value = String(ph, 2);
  } else if (page == 2) {
    top = "Temperature";
    if (tempOk) value = String(tempC, 1) + (char)223 + "C";
  } else {
    top = "Cloudiness";
    if (haveData) value = String(turb, 0) + " %";
  }
  printRow(0, top);
  printRow(1, value, true);
}

void splash() {
  lcd->clear();
  lcd->setCursor(0, 0);
  lcd->write((uint8_t)0);
  lcd->setCursor(2, 0);
  lcd->print("JALDHRISHTI");
  lcd->setCursor(14, 0);
  lcd->write((uint8_t)0);
  for (int frame = 0; frame < 10; frame++) {
    lcd->setCursor(2, 1);
    for (int col = 2; col < 16; col++) lcd->write((uint8_t)(((col + frame) % 2) ? 1 : 2));
    delay(200);
  }
  lcd->clear();
}

void readJoystick() {
  int offset = analogRead(PIN_X) - centreX;
  if (abs(offset) < 500) { armed = true; return; }
  if (!armed || abs(offset) < 1200 || millis() - lastMove < 500) return;
  armed = false;
  lastMove = millis();
  int dir = offset > 0 ? 1 : -1;
  if (INVERT_X) dir = -dir;
  page = (page + dir + PAGES) % PAGES;
  showPage();
}


int samples[100], count = 0;
unsigned long phaseAt = 0, sampleAt = 0;
int phase = 0;

void nextPhase(int p) {
  phase = p;
  phaseAt = millis();
  count = 0;
}

bool sample(int pin, int n, unsigned long gap, float &volts) {
  if (millis() - sampleAt < gap) return false;
  sampleAt = millis();
  samples[count++] = analogReadMilliVolts(pin);
  if (count < n) return false;

  for (int i = 1; i < n; i++) {
    int key = samples[i], j = i - 1;
    while (j >= 0 && samples[j] > key) { samples[j + 1] = samples[j]; j--; }
    samples[j + 1] = key;
  }
  long sum = 0;
  for (int i = n / 4; i < n - n / 4; i++) sum += samples[i];
  volts = sum / float(n - 2 * (n / 4)) / 1000.0;
  count = 0;
  return true;
}

void sendData() {
  char msg[48];
  snprintf(msg, sizeof(msg), "D,%.2f,%.0f,%.1f,%.0f",
           ph, tds, tempOk ? tempC : -127.0, turb);
  Serial2.println(msg);
  Serial.println(msg);
}

void updateSensors() {
  float v;
  switch (phase) {
    case 0:                                
      ds.requestTemperatures();
      nextPhase(1);
      break;
    case 1:
      if (millis() - phaseAt < 800) break;
      {
        float t = ds.getTempCByIndex(0);
        tempOk = t != DEVICE_DISCONNECTED_C;
        if (tempOk) tempC = t;
      }
      digitalWrite(PIN_TDS_PWR, HIGH);
      nextPhase(2);
      break;
    case 2:                                   
      if (millis() - phaseAt >= 2000) nextPhase(3);
      break;
    case 3:
      if (!sample(PIN_TDS, 30, 10, v)) break;
      digitalWrite(PIN_TDS_PWR, LOW);
      if (v < 0.15) tds = 0;
      else {
        v /= 1.0 + 0.02 * ((tempOk ? tempC : 25.0) - 25.0);
        tds = (133.42 * v * v * v - 255.86 * v * v + 857.39 * v) * 0.5 * TDS_K;
      }
      nextPhase(4);
      break;
    case 4:                                   
      if (millis() - phaseAt >= 3000) nextPhase(5);
      break;
    case 5:
      if (!sample(PIN_PH, 100, 50, v)) break;
      ph = 7.0 + (V_PH7 - v * PH_DIVIDER) * 3.0 / (V_PH4 - V_PH7);
      if (PH_DEMO) ph += PH_DEMO_OFFSET;
      ph = constrain(ph, 0.0, 14.0);
      nextPhase(6);
      break;
    case 6:
      if (!sample(PIN_TURB, 30, 10, v)) break;
      turb = constrain((V_CLEAR - v) * 100.0 / (V_CLEAR - V_DIRTY), 0.0, 100.0);
      haveData = true;
      sendData();
      showPage();
      nextPhase(0);
      break;
  }
}

void setup() {
  Serial.begin(115200);
  Serial2.begin(9600, SERIAL_8N1, -1, PIN_TX);
  pinMode(PIN_TDS_PWR, OUTPUT);
  digitalWrite(PIN_TDS_PWR, LOW);
  ds.begin();
  ds.setWaitForConversion(false);

  Wire.begin(21, 22);
  Wire.beginTransmission(0x27);
  uint8_t address = (Wire.endTransmission() == 0) ? 0x27 : 0x3F;
  lcd = new LiquidCrystal_I2C(address, 16, 2);
  lcd->init();
  lcd->backlight();
  lcd->createChar(0, drop);
  lcd->createChar(1, waveA);
  lcd->createChar(2, waveB);
  splash();

  centreX = analogRead(PIN_X);   
  showPage();
}

void loop() {
  readJoystick();
  updateSensors();
  delay(2);
}
