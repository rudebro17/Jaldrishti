================================================================================
JALDRISHTI — COMPLETE ENGINEERING, ARCHITECTURE, SOFTWARE & ML SPECIFICATION
(Full Handoff Document for Software, ML & Hardware Integration)
================================================================================
Project Name : JalDrishti ("See your water. Save your harvest.")
Tagline      : SENSE · PREDICT · ACT
Scope        : Aquaculture & Aquaponics Prototype Today -> River Monitoring Next
Team         : Jasraj Singh Sindhu (Leader), Abhay Pancholi, Rudreshwar Rajendra
               Gadhari — MNIT Jaipur (Student Hackathon / MIIC Pilot Track)
Document Use : Master reference for building the Web App, Firebase Backend,
               Phase 1 ML Microservice, Chatbot, and Hardware-to-Cloud Bridge.
================================================================================


================================================================================
SECTION 1: PROBLEM STATEMENT, CONTEXT & CORE DIFFERENTIATOR
================================================================================
1.1 Why We Are Building This
- India produces 197.75 lakh tonnes of fish (FY 2024–25) and supports roughly
  3 crore fishers and fish farmers (Ministry of Fisheries / PIB).
- On small and medium farms, water quality is still checked manually using
  chemical test kits only occasionally, leaving zero continuous record and zero
  early warning.
- Four core parameters—Dissolved Oxygen (DO), pH, Temperature, and Ammonia—
  decide whether a fish tank thrives or suffers a mass die-off.
- After feeding, organic waste breaks down into Total Ammonia Nitrogen (TAN).
  Depending on pH and temperature, a toxic share converts into un-ionized
  ammonia (NH3). Simultaneously, biological oxygen demand rises, and a sudden
  DO crash (especially overnight or post-feed) can kill stock within hours.
- Today, feeding, aeration, filtration, and heating are operated separately and
  manually. Farmers need both an early warning AND automated actuation.

1.2 Core USP (What Makes JalDrishti Different)
1. No Costly Ammonia Probe: Industrial ion-selective ammonia probes are
   expensive, drift rapidly, and need frequent maintenance. JalDrishti estimates
   toxic un-ionized NH3 using affordable sensors (Temp, DO, pH, TDS) combined
   with user-entered feed logs, mass-balance chemistry, and ML.
2. Predicts Before It Crashes: Instead of reacting only after fish are gasping,
   Phase 1 ML forecasts short-term DO/risk trends 1–3 hours ahead and flags
   post-feed spikes early.
3. Closed-Loop Actuation: The platform does not just send passive phone alerts;
   it automatically switches a 4-channel relay bank (heater rod, air pump,
   filter pump, grow light) with safety hysteresis, cooldowns, and offline
   failsafes.
4. Honest Scientific Framing: Ammonia output is explicitly presented as an
   estimate; the web app includes a dedicated Pilot Validation drawer to log
   manual drop-kit TAN readings against our predicted values for validation and
   future calibration.

1.3 Current Prototype State & Hardware Context
- Working bench hardware exists with 4 probes (pH, TDS, Temperature, DO),
  microcontroller + Wi-Fi stage, 4-channel relay module, and a live aquaponics
  test tank (PVC hydroponic pipes mounted over a glass fish tank).
- Early bench dashboard was a basic Blynk-style 4-gauge + 4-button screen.
- Early I/O test format was positional arrays:
      Input : [28.4, 62, 7.1, 450]
      Output: {"actions": [1, 0]}
- CRITICAL MIGRATION NOTE FOR HARDWARE + SOFTWARE SYNC:
  (a) Verify exact sensor order and units in `[28.4, 62, 7.1, 450]`:
      Specifically confirm whether `62` is `6.2 mg/L` scaled by 10, or `62%`
      oxygen saturation. Standardise all cloud/web values to exact SI/standard
      aquaculture units: Temp (°C), DO (mg/L), pH (0–14), TDS (ppm).
  (b) Upgrade output from a 2-item array `[1, 0]` to a 4-key named JSON object
      (`heater`, `air_pump`, `filter_pump`, `grow_light`) so channel indices can
      never be mixed up.
  (c) From our bench logs: DO readings show ~1-unit quantization jitter
      (bouncing between 5 and 6 mg/L), while TDS sits steadily around ~315 ppm.
      Because of that DO jitter, signal smoothing (5-sample moving average) is
      MANDATORY before evaluating any relay trigger.
- Hardware Prototype Budget & 6-Month MIIC Roadmap (Reference):
  * pH, DO probe kits, ORP: ₹22,500 | TDS & Temp: ₹4,000 | Controller, relays,
    display: ₹3,000 | PCB, enclosure, 3D printing: ₹8,000 | Tank pilot, cloud,
    contingency: ₹7,500 -> Total: ₹45,000.
  * Months 1–2: Custom PCB, waterproof enclosure, probe calibration.
  * Months 3–4: Tank pilot & continuous data collection.
  * Months 5–6: Ammonia model validation against test kits & alert refinement.
  * Post-12 Months (Future Scope): Solar-powered river bank/buoy nodes adding
    turbidity + conductivity over GSM/LoRa, upstream-downstream pollution
    tracking across CPCB's 296 polluted river stretches (no feed inputs).


================================================================================
SECTION 2: END-TO-END SYSTEM ARCHITECTURE (DUAL-BRAIN + CLOUD)
================================================================================
Because farm Wi-Fi is unreliable—and if Wi-Fi drops while the cloud controls the
relays, fish can die—we use a practical, low-complexity Dual-Brain Architecture:

[1] LOCAL BRAIN — Microcontroller Firmware (ESP32 or Arduino + ESP Bridge)
    Responsibilities:
    - Continuous sensor acquisition (every 1–2 seconds internally).
    - Local 5-sample moving average filter for DO and pH.
    - Stores the active fish species' `thresholds` JSON in local non-volatile
      memory (EEPROM / LittleFS / Preferences) so settings survive power cuts.
    - Enforces hard local safety failsafe rules on Heater and Air Pump even
      with ZERO internet connectivity.
    - Publishes latest readings + current physical relay states to Firebase
      Realtime Database (RTDB) every 2–5 seconds.
    - Subscribes to Firebase RTDB for: mode changes (AUTO/MANUAL), manual relay
      overrides, ML pre-emptive flags, feed-pause timestamps, and updated
      species thresholds.
    - Hardware Note:
      * If using a single ESP32: run sensor reading + local failsafe relay loop
        on Core 1, and Wi-Fi/Firebase sync on Core 0 (dual-core split, no extra
        wiring needed).
      * If using Arduino + ESP (as on the bench board): Arduino strictly owns
        sensors + failsafe relay pins; ESP acts purely as a serial-to-Wi-Fi JSON
        bridge to Firebase.
    - 60-SECOND HEARTBEAT FAILOVER PROTOCOL:
      * MCU updates `last_heartbeat` on RTDB every 2–5s and tracks time since
        last successful server round-trip.
      * If Wi-Fi drops OR no server sync succeeds for >= 60 seconds:
        1) MCU automatically exits `MANUAL` mode (prevents a pump or heater
           staying stuck ON/OFF forever due to a dropped manual command).
        2) MCU switches to `LOCAL_FAILSAFE_AUTO`, evaluating cached thresholds
           locally with hysteresis.
        3) On reconnect, MCU uploads its current state, re-syncs latest cloud
           config, and logs a `FAILSAFE_RECOVERY` event to `action_audit`.
    - ACTIVE-LOW RELAY WARNING:
      Most 4-channel relay modules are Active-LOW (GPIO LOW / 0 closes the relay
      and turns the appliance ON). NEVER send inverted booleans in Firebase or
      the Web App. Keep Firebase/Web strictly logical (`1 = ON, 0 = OFF`) and
      perform pin inversion (`digitalWrite(pin, state ? LOW : HIGH)`) ONLY at
      the final hardware GPIO write layer. Confirm physical `IN1`–`IN4` mapping
      with the hardware teammate before live power testing.

[2] CLOUD DATA LAYER — Firebase (Spark Free Plan — NOT Blynk)
    Why Firebase over Blynk:
    - Blynk free tier caps history at 1 week, restricts datastreams/users, and
      locks the UI into rigid widgets (cannot build custom species deviation
      engines, feed calculators, or a context-injected LLM chatbot).
    - Firebase Spark Free Plan provides:
      * Realtime Database (RTDB): 1 GB storage, 10 GB/month downloads,
        millisecond WebSocket sync for live gauges & relay controls.
      * Cloud Firestore: 1 GiB storage, 50,000 reads/day, 20,000 writes/day
        for historical graphs, feed logs, audit trails, and pilot validations.
      * Firebase Auth: 50,000 monthly active users free.
      * Firebase Hosting: Free SSL web hosting for the React/Vite app.
    - QUOTA PROTECTION RULE (DO NOT VIOLATE):
      * NEVER write a new Firestore document every second (1 write/sec = 86,400
        writes/day -> breaks the 20,000/day Spark limit in ~5.5 hours).
      * Instead, OVERWRITE a single live node in RTDB every 2–5 seconds, and
        APPEND a historical snapshot document to Firestore only once every
        2 to 5 minutes:
          - At 2-min intervals = 720 writes/day (3.6% of free quota)
          - At 5-min intervals = 288 writes/day (1.4% of free quota)
      * Even with feed logs, alerts, and audit logs added, total Firestore usage
        will stay under 1,000 writes/day per tank.

[3] WEB APPLICATION — Frontend + Lightweight Backend Routes
    - Recommended Stack: React + Vite + Tailwind CSS + Firebase JS SDK (v10+)
      + Recharts (or Chart.js with annotation plugin) + Lucide Icons.
    - Hosted on Firebase Hosting (or Vercel if using Next.js API routes for the
      chatbot API key proxy so the LLM API key is never exposed in browser JS).
    - IMPORTANT SECURITY NOTE: Do NOT call the Groq/Grok LLM API directly from
      frontend React with a hardcoded API key. Route chatbot calls through a
      tiny server endpoint (either an endpoint on our FastAPI service `POST /chat`
      or a Vercel/Next.js serverless function) where the API key lives in `.env`.

[4] PHASE 1 ML MICROSERVICE — Python FastAPI
    - Hosted on Render / Railway / Hugging Face Spaces (free tier).
    - Exposes `/predict` (and optionally `/chat` proxy + `/health`).
    - Invoked every 5 minutes (by an active dashboard timer or a free cron
      pinger like cron-job.org) AND immediately whenever the user logs a feed
      event in the web app.
    - Writes its prediction output directly into Firebase RTDB (`ml_latest`) and
      appends forecast alerts if triggered.
    - COLD-START FALLBACK: Free Render instances sleep after 15 mins of
      inactivity (~30–50s wake-up). Ping `/health` every 10 mins during demos,
      AND always run the pure-physics NH3 calculation client-side in JS as an
      instant fallback if `/predict` times out (>5s).


================================================================================
SECTION 3: COMPLETE DATA FLOW LIFECYCLE (WHAT HAPPENS WHEN)
================================================================================
Flow A — Live Telemetry Loop (Every 2–5 Seconds):
  Sensors -> MCU reads + 5-sample smooth -> MCU writes `/devices/{id}/live_sensors`
  & `meta/last_heartbeat` in RTDB -> Web App receives instant WebSocket update
  -> Gauges, Deviation Badges, Toxicity Multiplier (f_NH3), and Online Badge
  re-render live.

Flow B — Historical Logging Loop (Every 2–5 Minutes):
  A lightweight cloud/web logger (or MCU REST call / scheduled worker) reads
  current smoothed sensors + latest NH3 estimate -> writes 1 document to
  Firestore `/devices/{id}/telemetry_history` -> Feeds time-series charts and
  provides the rolling 1-hour history window for ML Job 2 forecasting.

Flow C — Phase 1 ML Prediction Loop (Every 5 Minutes OR On Feed Log):
  App/Worker fetches current smoothed sensors + 1-hour deltas (`delta_do`,
  `delta_temp`) + sum of last 24h feed logs + hours since last feed -> calls
  FastAPI `POST /predict` -> FastAPI runs Physics + Job 1 (NH3 RF) + Job 2
  (1–3h DO Forecast) + Job 3 (Sensor Anomaly Check) -> writes result to RTDB
  `ml_latest` -> If `forecast_alert == true` or `anomaly_flag == true`, creates
  an alert document in Firestore + triggers sound/WhatsApp notification.

Flow D — Relay Actuation Loop (Continuous, Safety-First OR Gate):
  For Heater & Air Pump in `AUTO` mode:
      final_state = deterministic_safety_rule(smoothed_sensors, thresholds,
                    hysteresis, cooldowns)
                    OR ml_preemptive_action (only if anomaly_flag == false)
                    OR active_post_feed_timer (for Air Pump)
  Whenever any relay transitions (0->1 or 1->0):
  -> Update RTDB `control/relays`
  -> Append a timestamped record to Firestore `action_audit` with exact reason,
     source (`AUTO_RULE`, `AUTO_ML`, `MANUAL`, `FEED_TIMER`, `FAILSAFE`), and
     sensor snapshot
  -> Drop a vertical event marker on the monitoring graphs.

Flow E — Species Switch Event:
  User selects a fish (e.g., switches from Tilapia to Rohu/Catla) in Web App ->
  Web App loads `/species_profiles/rohu_catla` -> overwrites RTDB
  `meta/active_species` and `active_config/thresholds` -> MCU listener picks up
  new thresholds within 1 second and saves them to local EEPROM -> All charts,
  ideal green bands, deviation indicators, and chatbot context update instantly.


================================================================================
SECTION 4: COMPLETE FIREBASE DATABASE SCHEMA (MULTI-NODE & RIVER-READY)
================================================================================
Design Rule: Every path is keyed by `{node_id}` and carries `mode: "tank" |
"river"` from day one so adding multiple tanks or future river stations requires
zero schema migration.

--------------------------------------------------------------------------------
4.1 Firebase Realtime Database (RTDB) — Fast, Ephemeral Live State
--------------------------------------------------------------------------------
{
  "devices": {
    "tank_1": {
      "meta": {
        "name": "MNIT Aquaponics Tank 1",
        "mode": "tank",                   // "tank" | "river"
        "location": "Jaipur Lab",
        "tank_volume_L": 500,             // Editable in tank settings
        "active_species": "tilapia",      // Matches /species_profiles doc ID
        "tds_baseline_ppm": 320,          // Clean-water baseline for % drift
        "last_heartbeat": 1766752200,     // Unix seconds from MCU
        "firmware_mode": "ONLINE_AUTO"    // "ONLINE_AUTO"|"MANUAL"|"LOCAL_FAILSAFE"
      },
      "live_sensors": {
        "temp_c": 28.4,
        "do_mg_l": 6.2,
        "ph": 7.1,
        "tds_ppm": 450,
        "do_smoothed": 6.1,               // 5-sample moving average
        "ph_smoothed": 7.1,               // 5-sample moving average
        "temp_smoothed": 28.4,
        "updated_at": 1766752200
      },
      "control": {
        "mode": "AUTO",                   // "AUTO" | "MANUAL"
        "relays": {                       // Logical: 1 = ON, 0 = OFF
          "heater": 0,
          "air_pump": 1,
          "filter_pump": 1,
          "grow_light": 1
        },
        "last_switched_at": {             // Used to enforce cooldown timers
          "heater": 1766749000,
          "air_pump": 1766751900,
          "filter_pump": 1766700000,
          "grow_light": 1766709000
        },
        "timers": {
          "feed_pause_until": 0,          // Unix sec: filter OFF during feed
          "post_feed_aeration_until": 0   // Unix sec: air pump ON 45m post-feed
        }
      },
      "active_config": {                  // Synced to MCU EEPROM on change
        "thresholds": {
          "temp_min": 25.0,
          "temp_hyst": 1.5,
          "temp_max": 30.0,
          "do_min": 4.5,
          "do_crit": 2.0,
          "do_hyst": 1.0,
          "ph_min": 6.5,
          "ph_max": 8.5,
          "tds_max": 800,
          "nh3_caution": 0.02,
          "nh3_max": 0.05,
          "nh3_lethal": 0.20
        },
        "cooldowns_sec": {
          "heater_min_on": 300,           // 5 mins
          "air_pump_min_on": 300          // 5–10 mins
        },
        "schedules": {
          "grow_light_on": "06:00",       // HH:mm IST
          "grow_light_off": "18:00",
          "feed_pause_mins": 15,
          "post_feed_aeration_mins": 45
        }
      },
      "ml_latest": {
        "computed_at": 1766752150,
        "tan_est_mg_l": 1.85,
        "f_nh3": 0.0088,                  // Emerson un-ionized fraction
        "nh3_mg_l": 0.016,
        "risk_level": "safe",             // "safe"|"caution"|"danger"|"lethal"
        "do_forecast_1h": 4.9,
        "do_forecast_3h": 4.2,
        "forecast_alert": true,
        "forecast_message": "DO trending down (-0.4 mg/L/hr); projected 4.2 mg/L in 3h",
        "anomaly_flag": false,
        "anomaly_sensor": null,           // e.g., "ph" | "temp_c" | "do_mg_l"
        "anomaly_reason": "",
        "ml_actions": {
          "heater": 0,
          "air_pump": 1
        }
      }
    }
  }
}

--------------------------------------------------------------------------------
4.2 Cloud Firestore — Historical Collections & Master Data
--------------------------------------------------------------------------------
1. Collection: /devices/{node_id}/telemetry_history/{doc_id}
   (Written every 2–5 minutes; indexed descending by `timestamp`)
   {
     "timestamp": Timestamp,
     "temp_c": 28.4,
     "do_mg_l": 6.2,
     "do_smoothed": 6.1,
     "ph": 7.1,
     "tds_ppm": 450,
     "f_nh3": 0.0088,
     "nh3_mg_l": 0.016,
     "risk_level": "safe"
   }

2. Collection: /devices/{node_id}/feed_logs/{doc_id}
   {
     "timestamp": Timestamp,
     "feed_grams": 25,
     "protein_pct": 40,
     "tank_volume_L": 500,
     "daily_tan_kg_contrib": 0.00092,
     "delta_tan_mg_l": 1.84,
     "notes": "Evening pellet feed",
     "triggered_feed_pause": true
   }

3. Collection: /devices/{node_id}/action_audit/{doc_id}
   {
     "timestamp": Timestamp,
     "relay": "air_pump",                 // "heater"|"air_pump"|"filter_pump"|"grow_light"
     "prev_state": 0,
     "new_state": 1,
     "source": "AUTO_ML",                 // "AUTO_RULE"|"AUTO_ML"|"MANUAL"|"FEED_TIMER"|"FAILSAFE"
     "cooldown_overridden": false,
     "reason": "ML 3h forecast projected DO 4.2 mg/L (< 4.5 min for Tilapia)",
     "sensor_snapshot": {
       "temp_c": 28.4, "do_smoothed": 5.1, "ph": 7.1, "tds_ppm": 450, "nh3_mg_l": 0.032
     }
   }

4. Collection: /devices/{node_id}/alerts/{doc_id}
   {
     "timestamp": Timestamp,
     "severity": "danger",                // "caution"|"danger"|"critical"|"probe_fault"
     "parameter": "do_mg_l",
     "current_value": 4.1,
     "ideal_range": "4.5 - 6.0 mg/L",
     "deviation_text": "-0.4 mg/L below min DO",
     "message": "DO dropped below Tilapia minimum; Air Pump switched ON.",
     "channels_sent": ["browser_sound", "whatsapp"],
     "acknowledged": false,
     "acknowledged_at": null
   }

5. Collection: /devices/{node_id}/pilot_validations/{doc_id}
   (Manual API/drop-kit readings to validate virtual NH3 & build training CSV)
   {
     "timestamp": Timestamp,
     "kit_brand": "API Freshwater Master Test Kit",
     "kit_tan_mg_l": 0.50,                // Measured manually by farmer/student
     "computed_kit_nh3_mg_l": 0.0044,     // kit_tan * f_NH3(temp, pH)
     "system_predicted_nh3_mg_l": 0.0061,
     "absolute_error_mg_l": 0.0017,
     "sensor_snapshot": { "temp_c": 28.4, "do_mg_l": 6.1, "ph": 7.1, "tds_ppm": 450 },
     "feed_last_24h_g": 45,
     "notes": "Tested 2 hours after morning feed"
   }

6. Collection: /devices/{node_id}/calibrations/{doc_id}
   {
     "timestamp": Timestamp,
     "probe": "pH",                       // "pH"|"DO"|"TDS"|"Temp"
     "method": "2-point buffer (pH 4.00 & pH 7.00)",
     "measured_before": 7.35,
     "measured_after": 7.01,
     "performed_by": "Abhay",
     "next_due_days": 30
   }

7. Collection: /species_profiles/{species_id}
   (Seed once with the 4 starter profiles from Section 6; user can also add
   custom profiles later.)


================================================================================
SECTION 5: EXACT AQUACULTURE CHEMISTRY & VIRTUAL AMMONIA FORMULAS
================================================================================
Implement these exact equations in BOTH Python (`physics.py` in FastAPI) and
JavaScript (`utils/ammoniaMath.js` in the Web App for instant UI previews and
offline fallback):

5.1 Daily TAN Production (Ebeling, Timmons & Bisogni, 2006)
    Formula:
        Daily_TAN_kg = Feed_kg * Protein_Fraction * 0.092

    Where:
      - Feed_kg          = feed_grams / 1000.0
      - Protein_Fraction = protein_pct / 100.0   (e.g., 40% protein -> 0.40)
      - 0.092            = stoichiometric constant (kg TAN excreted per kg
                           crude protein fed)

    Worked Examples:
      * Farm Scale (from PPT): 2 kg of 40% protein feed
        Daily_TAN_kg = 2 * 0.40 * 0.092 = 0.0736 kg = 73.6 g TAN/day.
      * Bench Tank Scale: 20 g (0.02 kg) of 40% protein feed
        Daily_TAN_kg = 0.02 * 0.40 * 0.092 = 0.000736 kg = 0.736 g TAN/day.

5.2 Raw Tank Concentration Spike (Before Biofilter Removal)
    Formula:
        Delta_TAN_mg_L = (Daily_TAN_kg * 1_000_000) / Tank_Volume_L

    Worked Examples:
      * 73.6 g TAN in a 10,000 L tank -> (0.0736 * 1e6) / 10000 = 7.36 mg/L/day
      * 0.736 g TAN in a 500 L tank   -> (0.000736 * 1e6) / 500 = 1.472 mg/L/day

    Biofilter Decay Approximation (for pure-physics fallback when ML is offline):
      Because nitrifying biofilters require oxygen (DO) to convert TAN -> NO2 ->
      NO3, model a simple DO-dependent effective TAN retention factor `alpha`:
        - If DO_smoothed >= 5.0 mg/L: biofilter healthy  -> retain ~15%–25% peak
        - If DO_smoothed 3.0–5.0    : biofilter slowed   -> retain ~45%
        - If DO_smoothed < 3.0      : nitrification stalls -> retain ~80%
      (In normal operation, Phase 1 ML Job 1 replaces this rough heuristic with
      a trained Random Forest estimate.)

5.3 Acid Dissociation Constant pKa (Emerson et al., 1975)
    Valid for freshwater temperatures 0°C to 50°C:
        pKa = 0.09018 + (2729.92 / (Temp_C + 273.15))

5.4 Toxic Un-ionized NH3 Fraction (Emerson et al., 1975)
    Formula:
        f_NH3 = 1.0 / (1.0 + 10 ** (pKa - pH))

    CRITICAL UI INSIGHT ("Toxicity Multiplier"):
    Even before a farmer enters feed logs, calculate and display `f_NH3 * 100`
    (%) live from pH + Temp!
      - At 25°C, pH 7.0 -> pKa = 9.245 -> f_NH3 = 0.566%
      - At 30°C, pH 8.0 -> pKa = 9.095 -> f_NH3 = 7.45%  (~13x more toxic!)
      - At 30°C, pH 8.5 -> pKa = 9.095 -> f_NH3 = 20.26% (~36x more toxic!)
    Highlighting this multiplier on the dashboard immediately proves to judges
    and farmers why high afternoon pH + warm water is dangerous even at moderate
    TAN levels.

5.5 Final Un-ionized NH3 Concentration & Risk Tiers
    Formula:
        Un_ionized_NH3_mg_L = TAN_mg_L * f_NH3

    Risk Tier Classification:
      - SAFE    : NH3 <  0.02 mg/L             -> Green badge
      - CAUTION : 0.02 <= NH3 < 0.05 mg/L      -> Amber badge, watch closely
      - DANGER  : 0.05 <= NH3 < 0.20 mg/L      -> Red badge, trigger Air Pump +
                                                  Water Exchange Alert
      - LETHAL  : NH3 >= 0.20 mg/L             -> Flashing Critical Alert +
                                                  Override cooldown, Force Air
                                                  Pump ON + Emergency Water
                                                  Change instruction


================================================================================
SECTION 6: FISH SPECIES PROFILES & DEVIATION ENGINE
================================================================================
Store these 4 starter profiles in Firestore `/species_profiles`. When the user
changes species, immediately sync `thresholds` to RTDB `active_config`.

6.1 Species Profiles Master Table (Seed JSON)
--------------------------------------------------------------------------------
[
  {
    "id": "tilapia",
    "name": "Tilapia (RAS / Aquaponics)",
    "temp_min": 25.0, "temp_max": 30.0, "temp_hyst": 1.5,
    "ph_min": 6.5,    "ph_max": 8.5,
    "do_min": 4.0,    "do_ideal_max": 6.0, "do_crit": 2.0, "do_hyst": 1.0,
    "tds_max": 800,
    "nh3_max": 0.05,
    "notes": "Hardy; widely farmed in Indian RAS and aquaponics."
  },
  {
    "id": "rohu_catla",
    "name": "Indian Major Carps (Rohu / Catla)",
    "temp_min": 24.0, "temp_max": 30.0, "temp_hyst": 1.5,
    "ph_min": 7.5,    "ph_max": 8.5,
    "do_min": 5.0,    "do_ideal_max": 7.5, "do_crit": 3.0, "do_hyst": 1.0,
    "tds_max": 600,
    "nh3_max": 0.02,
    "notes": "Primary Indian freshwater aquaculture species; sensitive to low DO & NH3."
  },
  {
    "id": "koi_goldfish",
    "name": "Koi / Goldfish (Bench Prototype)",
    "temp_min": 20.0, "temp_max": 26.0, "temp_hyst": 1.5,
    "ph_min": 7.0,    "ph_max": 8.5,
    "do_min": 5.0,    "do_ideal_max": 7.0, "do_crit": 3.0, "do_hyst": 1.0,
    "tds_max": 500,
    "nh3_max": 0.02,
    "notes": "Ideal for MNIT bench aquaponics tank testing."
  },
  {
    "id": "aquaponics_sweet_spot",
    "name": "Aquaponics Sweet Spot (Fish + Plants + Biofilter)",
    "temp_min": 22.0, "temp_max": 28.0, "temp_hyst": 1.5,
    "ph_min": 6.8,    "ph_max": 7.2,
    "do_min": 5.0,    "do_ideal_max": 7.5, "do_crit": 4.0, "do_hyst": 1.0,
    "tds_max": 600,
    "nh3_max": 0.02,
    "notes": "Balances fish health, plant nutrient uptake, and nitrifying bacteria."
  }
]

6.2 Deviation Calculation Engine (Per-Sensor Logic)
IMPORTANT DESIGN RULE: Do NOT use raw percentages of sensor values for relay
triggers (a 10% change in pH or Temp is biologically severe, whereas 10% of TDS
is minor). Use fixed biological margins for both status badges and relays.

Function `evaluateParameter(param, value, profile, tdsBaseline)`:
1. Temperature (`temp_c`):
   - If `temp_min <= val <= temp_max`           -> status: "OPTIMAL", delta: 0
   - Else if outside by `0.1` to `1.0°C`        -> status: "CAUTION"
     e.g., `"+0.6°C above ideal"` or `"-0.8°C below ideal"`
   - Else (outside by `> 1.0°C`)                -> status: "DANGER"
     (If below `temp_min`, Heater relay triggers; if above `temp_max + 1.0°C`,
      fire overheating alert + optional Grow Light early OFF.)

2. Dissolved Oxygen (`do_smoothed`):
   - If `val >= do_min`                         -> status: "OPTIMAL"
   - Else if `do_min - 0.5 <= val < do_min`     -> status: "CAUTION"
     e.g., `"-0.3 mg/L below min DO"` (Air pump triggers at `< do_min`)
   - Else if `do_crit < val < do_min - 0.5`     -> status: "DANGER"
   - Else (`val <= do_crit`)                    -> status: "CRITICAL" (overrides
     all relay cooldowns)

3. pH (`ph_smoothed`):
   - If `ph_min <= val <= ph_max`               -> status: "OPTIMAL"
   - Else if outside by `0.1` to `0.4` units    -> status: "CAUTION"
     e.g., `"+0.3 pH above ideal"`
   - Else (outside by `> 0.4` units)            -> status: "DANGER" (Alert for
     water change / buffering; relays cannot directly correct pH)

4. TDS (`tds_ppm`):
   - Drift % vs baseline = `((val - tdsBaseline) / tdsBaseline) * 100`
   - If `val <= tds_max` AND drift `< 15%`      -> status: "OPTIMAL"
   - Else if drift `15%–25%` OR slightly > max  -> status: "CAUTION"
     e.g., `"+18% above clean-water baseline"`
   - Else (drift `> 25%` OR `val > tds_max*1.2`)-> status: "DANGER" (Alert for
     partial water exchange; keep Filter Pump ON)

5. Un-ionized Ammonia (`nh3_mg_l`):
   - `< 0.02` -> "OPTIMAL" | `0.02–0.05` -> "CAUTION"
   - `>= profile.nh3_max` (0.02 or 0.05) -> "DANGER" | `>= 0.20` -> "CRITICAL"

6. Tank Overall Health Score (0–100, optional nice-to-have for dashboard hero):
   Start at 100; subtract 10 for each CAUTION parameter, 25 for each DANGER
   parameter, 45 for each CRITICAL parameter (clamped to 0–100).


================================================================================
SECTION 7: SIGNAL SMOOTHING, 4-RELAY LOGIC, HYSTERESIS & COOLDOWN PSEUDOCODE
================================================================================
7.1 Moving Average Smoothing (Prevents Jitter-Induced Relay Chatter)
Maintain a circular FIFO buffer of length N = 5 for DO, pH, and Temp:
    buffer.push(new_reading)
    if buffer.length > 5: buffer.shift()
    smoothed = sum(buffer) / buffer.length
Only `do_smoothed` and `ph_smoothed` are fed into relay decision rules. The UI
shows smoothed values on gauges by default, with a Raw vs. Smoothed toggle on
the charts.

7.2 Complete 4-Channel Relay Matrix
| Ch | Device      | Driver                | Turn ON                | Turn OFF (Hysteresis)             | Min Run / Cooldown | Sensor Fail-Safe |
|----|-------------|-----------------------|------------------------|-----------------------------------|--------------------|------------------|
| 1  | Heater Rod  | Temp (`temp_c`)       | `T < T_min`            | `T >= min(T_min + 1.5, T_max)`    | Min ON: 5 min      | FORCE OFF        |
| 2  | Air Pump    | DO + NH3 + ML + Feed  | `DO < DO_min` OR       | `DO >= DO_min + 1.0` AND          | Min ON: 5–10 min   | FORCE ON         |
|    |             |                       | `NH3 >= NH3_max` OR    | `NH3 < 0.02` AND no feed timer    | (Crit overrides)   |                  |
|    |             |                       | `ml_air == 1` OR Feed  | AND `ml_air == 0`                 |                    |                  |
| 3  | Filter Pump | Always ON + FeedPause | Default 24/7 ON        | Only manual Feed Pause (15m auto- | None               | FORCE ON         |
|    |             |                       |                        | resume) or Maintenance toggle     |                    |                  |
| 4  | Grow Light  | Daily Clock Schedule  | `06:00` (configurable) | `18:00` (or early OFF if          | None               | Last sched / OFF |
|    |             |                       |                        | `T > T_max + 1.0°C`)              |                    |                  |

7.3 Exact Relay Controller Pseudocode (Share With Both Software & Hardware)
```python
def evaluate_relays(sensors, ml, config, state, now_ts):
    # If mode is MANUAL and connection is healthy (heartbeat < 60s), honour manual
    if state.mode == "MANUAL" and (now_ts - state.last_heartbeat) < 60:
        return state.manual_relays

    th = config.thresholds
    cd = config.cooldowns_sec
    relays = dict(state.current_relays)

    # --- CH 1: HEATER ROD ---
    # Failsafe: probe disconnected/shorted (e.g., -127°C, <= 0°C, or >= 60°C)
    if sensors.temp_c <= 0.0 or sensors.temp_c >= 60.0 or sensors.temp_c is None:
        relays["heater"] = 0  # FORCE OFF (never boil tank)
    else:
        elapsed_h = now_ts - state.last_switched_at["heater"]
        critical_cold = sensors.temp_c < (th.temp_min - 2.0)
        off_target = min(th.temp_min + th.temp_hyst, th.temp_max)

        if sensors.temp_c < th.temp_min:
            if relays["heater"] == 0 and (elapsed_h >= cd.heater_min_on or critical_cold):
                relays["heater"] = 1
        elif sensors.temp_c >= off_target:
            if relays["heater"] == 1 and elapsed_h >= cd.heater_min_on:
                relays["heater"] = 0
        # Between temp_min and off_target -> HYSTERESIS DEADBAND: KEEP PREVIOUS STATE

    # --- CH 2: AIR PUMP ---
    # Failsafe: DO probe dead (< 0 or > 20 mg/L or None) -> FORCE ON
    if sensors.do_smoothed is None or sensors.do_smoothed < 0 or sensors.do_smoothed > 20:
        relays["air_pump"] = 1
    else:
        elapsed_a = now_ts - state.last_switched_at["air_pump"]
        critical_air = (sensors.do_smoothed <= th.do_crit) or (ml.nh3_mg_l >= th.nh3_lethal)
        post_feed_active = now_ts < state.timers.post_feed_aeration_until
        ml_preempt = (ml.ml_actions.air_pump == 1) and (not ml.anomaly_flag)

        need_air_on = (
            sensors.do_smoothed < th.do_min
            or ml.nh3_mg_l >= th.nh3_max
            or post_feed_active
            or ml_preempt
        )
        safe_to_turn_off = (
            sensors.do_smoothed >= (th.do_min + th.do_hyst)
            and ml.nh3_mg_l < th.nh3_caution
            and not post_feed_active
            and not ml_preempt
        )

        if need_air_on:
            if relays["air_pump"] == 0 and (elapsed_a >= cd.air_pump_min_on or critical_air):
                relays["air_pump"] = 1
        elif safe_to_turn_off:
            if relays["air_pump"] == 1 and elapsed_a >= cd.air_pump_min_on:
                relays["air_pump"] = 0
        # Inside hysteresis band -> KEEP PREVIOUS STATE

    # --- CH 3: FILTER PUMP ---
    if now_ts < state.timers.feed_pause_until:
        relays["filter_pump"] = 0  # Paused for feeding (auto-resumes after 15m)
    else:
        relays["filter_pump"] = 1  # Always ON 24/7 for biofilter health

    # --- CH 4: GROW LIGHT ---
    in_photoperiod = is_time_between(now_ist(), config.schedules.grow_light_on,
                                     config.schedules.grow_light_off)
    overheating = sensors.temp_c is not None and sensors.temp_c > (th.temp_max + 1.0)
    relays["grow_light"] = 1 if (in_photoperiod and not overheating) else 0

    return relays
```


================================================================================
SECTION 8: PHASE 1 ML MICROSERVICE SPECIFICATION (PYTHON FASTAPI)
================================================================================
Scope: Phase 1 ONLY (Hackathon / Demo Ready — works immediately with zero local
pilot history by combining open aquaculture datasets + physics simulations).

Design Principle:
- Hard safety NEVER depends on ML. Rules handle immediate threshold breaches.
- ML delivers the "Predict" in Sense · Predict · Act across 3 clear jobs.

8.1 Suggested Python Service Folder Structure
    ml-service/
    ├── main.py              # FastAPI app: /health, /predict, /chat (proxy)
    ├── physics.py           # Timmons-Ebeling TAN & Emerson (1975) NH3 math
    ├── anomaly.py           # Job 3: probe fault & flatline detection
    ├── forecaster.py        # Job 2: 1–3h DO & Temp trend risk forecasting
    ├── train_phase1.py      # Offline script to train Job 1 RF model -> .joblib
    ├── models/
    │   └── nh3_rf_v1.joblib # Serialized scikit-learn RandomForestRegressor
    ├── schemas.py           # Pydantic request/response models
    └── requirements.txt     # fastapi, uvicorn, scikit-learn, numpy, pandas, httpx

8.2 Detailed Specification of the 3 ML Jobs

--- JOB 1: Virtual Ammonia (NH3) Estimation (Hybrid Physics + Random Forest) ---
- Problem: Physics gives raw TAN added by feed (`Delta_TAN`), but does not know
  how efficiently the biofilter is currently clearing it at a given DO/temp/pH.
- Training Strategy (Phase 1 Bootstrap):
  1) Download open dataset from Zambrano et al. (2021):
     https://github.com/SmartSystems-UniAndes/FishFarming
  2) Supplement with ~2,000 physics-generated synthetic tank rows simulating
     realistic aquaculture regimes:
     - Normal healthy tank (high DO, steady feed -> low actual TAN)
     - Post-feed spike (1–4h after heavy high-protein feed -> rising TAN)
     - Low-DO biofilter stall (DO < 3.5 mg/L -> TAN accumulates fast)
     - Afternoon pH/Temp toxicity jump (high pH 8.3 + 30°C -> sharp NH3 spike)
  3) Train a `RandomForestRegressor(n_estimators=100, max_depth=10, random_state=42)`
     predicting `effective_tan_mg_l` from features:
     `[temp_c, do_mg_l, ph, tds_ppm, delta_tan_24h_mg_l, hours_since_feed, delta_do_1h]`
  4) At inference:
     `tan_est = max(0.0, rf_model.predict(features)[0])`
     `f_nh3   = emerson_f_nh3(temp_c, ph)`
     `nh3_est = tan_est * f_nh3`
  Why Hybrid Beats Pure Black-Box ML: Because `f_nh3` is computed with the exact
  Emerson (1975) equation, the model NEVER violates basic chemistry (e.g., it
  always increases toxic NH3 accurately when pH rises).

--- JOB 2: Short-Term Risk Forecasting (1–3 Hours Ahead) [HIGH PRIORITY] ---
- Goal: Catch overnight DO crashes, post-feed oxygen sags, and rapid winter
  cooling BEFORE the tank crosses `do_min` or `temp_min`.
- Input Signals:
  * Recent history window from Firestore (last 60–120 minutes of readings,
    or precomputed `delta_do_1h`, `delta_temp_1h`).
  * `hours_since_feed` and `feed_24h_g / tank_volume_L` (feeding increases fish
    respiration + bacterial oxygen consumption for 1–4 hours post-feed).
  * `hour_of_day` (nighttime 22:00–06:00 has zero photosynthesis and steady
    respiration drop).
- Forecasting Method (Fast, Explainable, Zero Overfitting in Phase 1):
  1) Compute damped linear / exponentially weighted trend slope `slope_do`
     (mg/L per hour) from the last 60 minutes of smoothed DO readings.
  2) Add a post-feed oxygen demand penalty term if `0 < hours_since_feed <= 3`
     proportional to `delta_tan_24h_mg_l`.
  3) Add a mild nighttime respiration factor if `hour_of_day` is between 22:00
     and 05:00.
  4) Compute clamped forecasts:
     `do_forecast_1h = clamp(do_now + 1.0 * effective_slope_do, 0.0, 14.0)`
     `do_forecast_3h = clamp(do_now + 2.5 * effective_slope_do, 0.0, 14.0)`
     (2.5 damping factor prevents runaway linear extrapolation at 3h.)
  5) Trigger Logic:
     If `do_forecast_1h < species.do_min` OR `do_forecast_3h < (species.do_min - 0.3)`:
       - Set `forecast_alert = True`
       - Set `ml_actions.air_pump = 1` (pre-emptive aeration!)
       - Generate human-readable `forecast_message`:
         e.g., `"DO dropping at -0.55 mg/L/hr; projected 4.0 mg/L in ~90 mins (below 4.5 min). Air pump pre-activated."`
     Same logic for `temp_forecast_1h < species.temp_min` -> `ml_actions.heater = 1`.

--- JOB 3: Lightweight Sensor Fault / Anomaly Flagging ---
- Goal: Stop a broken/unplugged probe from firing relays blindly.
- Checks run BEFORE Job 1 & Job 2:
  1) Physical Out-of-Bounds Check:
     - Temp `< 0°C` or `> 55°C` (DS18B20 error codes are `-127°C` or `85°C` stuck)
     - pH `< 2.0` or `> 13.0`
     - DO `< 0.0` or `> 18.0 mg/L`
     - TDS `< 0` or `> 5000 ppm`
  2) Impossible Rate-of-Change (Jump) Check (compare against previous reading):
     - `|delta_pH| > 1.5` within 1 minute
     - `|delta_Temp| > 4.0°C` within 1 minute
     - `|delta_DO| > 3.5 mg/L` within 1 minute
  3) Flatline / Stuck-Probe Check (optional over last 15 readings):
     - Exact zero variance (`std == 0`) on analog pH/DO for > 30 mins when
       temperature is changing -> flag `"Possible frozen/disconnected probe"`.
- Output: `anomaly_flag: true`, `anomaly_sensor: "ph"`, `anomaly_reason: "..."`
  -> Suppresses `ml_actions`, leaves hard hardware failsafes in charge, and fires
  a `"Check Probe"` maintenance alert on the dashboard.

8.3 FastAPI Contract (`POST /predict`)
Request JSON:
```json
{
  "node_id": "tank_1",
  "species": "tilapia",
  "thresholds": { "temp_min": 25.0, "do_min": 4.5, "nh3_max": 0.05 },
  "sensors": { "temp_c": 28.4, "do_mg_l": 5.1, "ph": 7.4, "tds_ppm": 450 },
  "prev_sensors": { "temp_c": 28.5, "do_mg_l": 5.2, "ph": 7.4, "tds_ppm": 448, "dt_sec": 60 },
  "trends_1h": { "delta_do": -0.6, "delta_temp": -0.2 },
  "feed_24h_g": 60,
  "protein_pct": 40,
  "hours_since_feed": 1.2,
  "tank_volume_L": 500,
  "local_hour": 23
}
```

Response JSON:
```json
{
  "tan_est_mg_l": 1.62,
  "f_nh3": 0.0172,
  "nh3_mg_l": 0.028,
  "risk_level": "caution",
  "do_forecast_1h": 4.4,
  "do_forecast_3h": 3.5,
  "forecast_alert": true,
  "forecast_message": "DO trending down (-0.6 mg/L/hr post-feed); projected 4.4 mg/L in 1h. Air pump pre-activated.",
  "anomaly_flag": false,
  "anomaly_sensor": null,
  "anomaly_reason": "",
  "ml_actions": {
    "heater": 0,
    "air_pump": 1
  }
}
```


================================================================================
SECTION 9: WEB APP UI / UX — PAGE-BY-PAGE & COMPONENT SPECIFICATION
================================================================================
Design Tone: Clean, dark/light-friendly modern agri-tech dashboard readable on
both laptop (for hackathon demo) and mobile (for farmers on site).

9.1 Top Navigation Bar & Device Health Strip (Always Visible)
- App Brand: JalDrishti logo + tagline.
- Node Selector Dropdown: e.g., `Aquaponics Tank 1 (Tank Mode)` | `River Demo Node (Preview)`.
- Species Selector Dropdown: Tilapia | Rohu/Catla | Koi/Goldfish | Aquaponics Sweet Spot.
  (Changing this shows a confirmation toast: "Thresholds synced to tank controller".)
- Device Health Pill:
  * GREEN `Online • 3s ago` (when `now - last_heartbeat < 30s`)
  * AMBER `Delayed • 45s ago` (30–60s)
  * RED `Offline • Local Failsafe Active` (> 60s)
- Sound Alert Mute/Unmute toggle + Unread Alerts bell badge.

9.2 Section A: Live Telemetry Cards + Deviation Chips (4-Card Grid + NH3 Hero Card)
- 4 Sensor Cards (Temp, DO, pH, TDS):
  * Big live smoothed readout + gauge/progress bar showing ideal min–max zone.
  * Live Deviation Chip directly under the number:
    - Green: `Optimal (Ideal: 25–30°C)`
    - Amber: `+0.3 pH above ideal`
    - Red: `-0.8 mg/L below min DO`
  * Mini 1-hour sparkline + trend arrow (`↑` / `↓` / `→`).
- 5th Highlight Card — Virtual Ammonia (NH3) & 1–3h Forecast Card (Core USP):
  * Displays estimated Un-ionized NH3 (`0.028 mg/L`), Risk Badge (`SAFE` /
    `CAUTION` / `DANGER` / `LETHAL`), and Live Toxicity Multiplier (`f_NH3 = 1.72%`
    calculated from live pH + Temp).
  * Displays ML Job 2 Forecast Strip: `1h DO Forecast: 4.4 mg/L | 3h: 3.5 mg/L`
    with an early-warning banner whenever `forecast_alert == true`.

9.3 Section B: 4-Channel Relay Control Center
- Master Mode Toggle: `AUTO (Rules + ML)` vs `MANUAL OVERRIDE`.
  (Show warning banner in Manual Mode: "Manual mode active — auto-reverts to
  local safety rules if Wi-Fi drops for 60s.")
- 4 Equipment Tiles: Heater Rod, Air Pump, Filter Pump, Grow Light.
  * Each tile shows: Current ON/OFF badge, active trigger reason (e.g., `ON via
    ML Forecast` or `ON via Schedule 06:00–18:00`), cooldown countdown pill if
    locked (e.g., `Cooldown: 3m 20s left`), and toggle switch (enabled in Manual).
- Quick Action Bar:
  * `"Feeding Now (Pause Filter 15m + Aerate 45m)"` one-click button.
  * Grow Light photoperiod time pickers (`ON: 06:00`, `OFF: 18:00`).

9.4 Section C: Interactive Monitoring Graphs (Chart.js or Recharts)
- Parameter Tabs / Multi-Chart View: DO, Temperature, pH, TDS, Estimated NH3.
- Time Range Selector: `1H` | `6H` | `24H` | `7D`.
- Toggle Switch: `Smoothed (5-pt Moving Avg)` vs `Raw Sensor Data`.
- MUST-HAVE VISUAL ANNOTATIONS (High Demo Impact):
  1) Shaded light-green horizontal band (`ReferenceArea` in Recharts) marking
     the selected fish species' ideal `[min, max]` range.
  2) Vertical dotted annotation lines (`ReferenceLine`) for:
     - Blue/Orange marker: `Feed Logged (25g, 40% protein)`
     - Purple/Red marker: `Air Pump ON` / `Heater ON`
     (Visually demonstrates post-feed DO dip and automatic relay recovery!)
  3) Dashed projected line extending 1–3 hours to the right on the DO chart
     showing ML Job 2's forecast (`do_forecast_1h`, `do_forecast_3h`).

9.5 Section D: Feed Logger & Ammonia Simulator
- Form Inputs: Feed Weight (g), Protein %, Tank Volume (L, pre-filled from node
  meta), Optional Notes.
- Live Preview Box (updates as you type):
  "This feed adds ~1.47 mg/L raw TAN load. At current pH 7.4 & 28.4°C, toxic
  NH3 share is 1.72%."
- Submit Button: Saves to Firestore `feed_logs`, starts optional 15m filter
  pause + 45m aeration timer, triggers FastAPI `/predict`, and drops a feed
  marker on the charts.
- Recent Feed History table (last 10 entries + 24h cumulative feed total).

9.6 Section E: Pilot Validation & Calibration Drawer/Tab
- Sub-tab 1 — Test Kit Validation:
  * Form: Enter manual drop-kit TAN reading (`mg/L`), kit brand, notes.
  * Auto-computes `kit_NH3 = kit_TAN * f_NH3(live_temp, live_ph)` and compares
    it side-by-side with `system_predicted_nh3_mg_l`.
  * Table showing Predicted vs. Actual + Mean Absolute Error (MAE) + `"Export
    Training CSV"` button (directly backs up PPT's pilot validation claim).
- Sub-tab 2 — Probe Calibration Log:
  * Form: Probe (pH / DO / TDS), buffer points (e.g., `pH 4.0 / 7.0`), date,
    operator name.
  * Shows "Days since last calibration" badge (amber warning if > 30 days).

9.7 Section F: Alert System & Action Audit Trail
- Alert Channels:
  1) In-App Toast + Browser Web Audio beep/siren on `DANGER`/`CRITICAL`.
  2) Browser Notification API push popup.
  3) External Messaging Webhook (fastest free hackathon options: Telegram Bot
     API `sendMessage` or CallMeBot WhatsApp API; Twilio WhatsApp/SMS for pilot).
     Add a 10-minute alert deduplication window per parameter so the user's
     phone is not spammed every 5 seconds.
- Action Audit Trail Table:
  * Columns: Timestamp | Relay | Change (`OFF -> ON`) | Trigger Source badge
    (`AUTO RULE`, `ML FORECAST`, `MANUAL`, `FEED TIMER`, `FAILSAFE`) | Reason |
    Expandable Sensor Snapshot.
  * Filterable by relay or trigger source.

9.8 Section G: Tank-Specific AI Chatbot ("JalDrishti Sahayak")
- CRITICAL DESIGN RULE: Strictly tank- and aquaculture-specific—NOT a generic
  chatbot. Politely decline off-topic queries.
- LLM Provider Clarification:
  * In notes you wrote "Grok"—clarify whether to use **Groq** (`api.groq.com`,
    runs Llama-3.3-70B / Llama-3.1-8B ultra-fast with a generous free tier—best
    for hackathons) OR **xAI Grok** (`api.x.ai`). Both use OpenAI-compatible
    chat completion payloads, so switching takes changing 1 URL + 1 key.
- Language Support (English + Hindi + Hinglish):
  * Instruct the model to reply in the same language/script as the farmer
    (English, Devanagari Hindi, or Romanized Hinglish).
  * Fallback: If the chosen smaller model gives awkward Hinglish, add a
    lightweight translate-to-English -> reason -> translate-back step in the
    `/chat` backend route.
- Mandatory Dynamic System Prompt Injection (Rebuilt on EVERY user message):
  ```text
  You are JalDrishti Sahayak, an expert Indian aquaculture and aquaponics
  assistant monitoring a live fish tank. Answer strictly using the live tank
  telemetry below. Be concise, practical, and safety-first. Reply in the same
  language as the user (English, Hindi, or Hinglish). Never invent sensor
  readings. If an emergency exists (DO < critical or NH3 >= 0.20 mg/L),
  prioritize immediate physical actions (aeration, stopping feed, 25-30%
  dechlorinated water change).

  LIVE TANK SNAPSHOT ({timestamp}):
  1) Current Sensors: Temp={temp_c}°C, DO={do_smoothed} mg/L, pH={ph_smoothed},
     TDS={tds_ppm} ppm | Device Status={firmware_mode}
  2) Active Fish Species: {species_name} (Ideal: Temp {temp_min}-{temp_max}°C,
     pH {ph_min}-{ph_max}, DO >= {do_min} mg/L, Max NH3 < {nh3_max} mg/L)
  3) Exact Current Deviations: {formatted_deviations_list}
  4) Last 24h Summary & ML Forecast:
     - 24h Min/Max: Temp {t24_min}-{t24_max}°C, DO {do24_min}-{do24_max} mg/L,
       pH {ph24_min}-{ph24_max}
     - ML Forecast: 1h DO={do_forecast_1h} mg/L, 3h DO={do_forecast_3h} mg/L
       (Alert={forecast_alert})
  5) Recent Feed Logs & Ammonia Risk:
     - Last 24h Feed: {feed_24h_g}g ({protein_pct}% protein) in {tank_volume_L}L
     - Last Feed: {hours_since_feed} hours ago
     - Estimated Un-ionized NH3: {nh3_mg_l} mg/L ({risk_level}), f_NH3={f_nh3}%
  6) Active Relays & Last 3 Actions:
     - Heater={heater}, Air Pump={air_pump}, Filter={filter_pump}, Light={grow_light}
     - Recent Audit: {last_3_audit_entries}
  ```
- Quick-Prompt Chips in Chat UI (Great for live judge demos):
  * "Is it safe to feed right now?"
  * "Why did the air pump turn on recently?"
  * "Explain my current ammonia risk in simple Hindi/Hinglish"
  * "What should I do if DO keeps dropping tonight?"

9.9 Section H: River Mode Preview Tab (Future Scope Demo)
- Switching the node selector to `River Demo Node (mode: "river")` hides the
  Feed Logger and Relays, and shows a clean preview layout with:
  * Upstream vs. Downstream mock station cards (pH, DO, Temp, plus placeholder
    badges for Turbidity & Conductivity).
  * Simple map embed / station status pins illustrating sewage/industrial
    discharge alert capability for CPCB's 296 polluted river stretches.


================================================================================
SECTION 10: RECOMMENDED BUILD ORDER & TEAM TASK SPLIT
================================================================================
To hit a hackathon/pilot demo deadline without bottlenecks, build in this order:

Phase A — Foundation (Day 1)
- [Software Friend] Set up Firebase project (RTDB + Firestore + Hosting), seed
  `/species_profiles`, scaffold React + Vite + Tailwind app.
- [You + Hardware Guy] Finalise named JSON contract on RTDB, confirm `IN1–IN4`
  pin mapping, verify Active-LOW relay polarity, confirm `62` DO unit scaling.
- [Demo Helper] Build a tiny Python/JS "Virtual Tank Simulator" script that
  pushes realistic live data + simulated DO crash / feed spike scenarios to RTDB
  so the web app & ML can be tested even while hardware is unplugged!

Phase B — Core Dashboard, Controls & Graphs (Days 2–3)
- Live gauges + Online heartbeat badge + Species dropdown + Deviation chips.
- 4-Relay Control Center (AUTO/MANUAL, Hysteresis, Cooldowns, Feed Pause).
- Monitoring Graphs with shaded ideal bands, Raw vs. Moving Avg toggle, and
  Feed/Relay vertical event markers.
- Feed Logger (client-side physics preview + Firestore write).

Phase C — Phase 1 ML Service & Smart Features (Days 4–5)
- Train `nh3_rf_v1.joblib` on Zambrano et al. (2021) + synthetic physics data.
- Deploy FastAPI (`POST /predict` + `POST /chat` proxy) to Render/HF Spaces.
- Wire ML Job 1 (NH3), Job 2 (1–3h Forecast dashed graph line + pre-emptive Air
  Pump), and Job 3 (Probe Fault badge).
- Wire Tank-Specific Chatbot with live snapshot injection + Hinglish support.

Phase D — Polish, Alerts & Validation Tools (Day 6)
- Pilot Validation (test kit vs predicted + CSV export) & Calibration log.
- Alerts (browser sound + Telegram/WhatsApp webhook) & Action Audit Trail table.
- River Mode preview tab.

Pre-Demo QA & Edge-Case Checklist:
[ ] Active-LOW Test: Toggle each relay from Web App and verify physical click
    matches logical ON/OFF for all 4 channels.
[ ] Wi-Fi Kill Test: Unplug router/hotspot -> verify dashboard flips to
    `Offline • Local Failsafe Active` at 60s and MCU still turns Air Pump ON if
    DO sensor is forced below `do_min`.
[ ] Jitter Test: Feed oscillating DO values `4.4, 4.6, 4.4, 4.6` -> verify
    moving average + hysteresis prevent relay chatter.
[ ] Critical Override Test: Trigger cooldown on Air Pump, then inject critical
    DO (`1.8 mg/L`) -> verify Air Pump turns ON immediately ignoring cooldown.
[ ] Probe Fault Test: Inject `Temp = -127°C` -> verify Heater FORCES OFF and
    `anomaly_flag` raises a "Check Probe" alert.
[ ] Cold-Start Test: Hit FastAPI `/health` 5 mins before demo; test fallback if
    FastAPI is unreachable.
[ ] Chatbot Hinglish Test: Ask "abhi feed dalna safe hai kya?" and verify it
    cites exact live Temp, pH, DO, and NH3 numbers from the tank.


================================================================================
SECTION 11: VERIFIED RESEARCH & POLICY REFERENCES
================================================================================
1. Ebeling, J. M., Timmons, M. B., & Bisogni, J. J. (2006).
   "Engineering analysis of the stoichiometry of photoautotrophic, autotrophic,
   and heterotrophic removal of ammonia–nitrogen in aquaculture systems."
   Aquaculture, 257(1–4), 346–358. DOI: 10.1016/j.aquaculture.2006.03.019
   -> Basis for Daily TAN mass balance (`Feed * Protein * 0.092`).

2. Emerson, K., Russo, R. C., Lund, R. E., & Thurston, R. V. (1975).
   "Aqueous ammonia equilibrium calculations: Effect of pH and temperature."
   Journal of the Fisheries Research Board of Canada, 32(12), 2379–2383.
   -> Basis for exact `pKa` and toxic un-ionized `f_NH3` fraction equations.

3. Zambrano, A. F., Giraldo, L. F., Quimbayo, J., Medina, B., & Castillo, E. (2021).
   "Machine learning for manually-measured water quality prediction in fish
   farming." PLOS ONE, 16(8): e0256380.
   Open Paper : https://journals.plos.org/plosone/article?id=10.1371/journal.pone.0256380
   Open Data  : https://github.com/SmartSystems-UniAndes/FishFarming
   -> Basis for Random Forest water quality estimation & Phase 1 training data.

4. Indian Policy & Market Context (Ministry of Fisheries, AH & Dairying / CPCB / PIB):
   - India fish production (FY 2024–25): 197.75 lakh tonnes
   - Dependent livelihoods: ~3 crore fishers and fish farmers
   - CPCB 2025 Report: 296 Polluted River Stretches across India
================================================================================