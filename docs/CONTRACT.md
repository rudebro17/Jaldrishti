JALDRISHTI ARCHITECTURE CONTRACT v1
Decisions D1-D17 and D20 of the discrepancy register are ADOPTED. D18 and D19 are open.
Precedence: this file overrides docs/MASTER_SPEC.md where they differ. Record any
change in docs/DECISIONS.md; never change a schema silently.

1 UNITS AND NAMES
temp_c (C), do_mg_l (mg/L), ph (0-14), tds_ppm (ppm), tan_mg_l (as N),
nh3_mg_l (= tan_mg_l * f_NH3, as N), tank_volume_l, feed_grams, protein_pct.
Times: UTC epoch milliseconds, suffix _ms (server timestamps where possible).
Durations: suffix _s. Display and schedules: Asia/Kolkata.
Relays: logical 1=ON 0=OFF. Pin inversion only in the firmware GPIO function.

2 SENSOR FRAME
{ temp_c, do_mg_l, ph, tds_ppm, turbidity_pct (optional), do_sensor_fitted (optional, default true),
  temp_smoothed, do_smoothed, ph_smoothed,
  updated_at_ms, source: "real"|"simulated" }   invalid probe = null, never 0.
Smoothing: 5-sample moving average over valid samples; buffer clears on fault.
Valid limits: temp >0 and <55 and != 85; do 0..18; ph 2..13; tds 0..5000; turbidity_pct 0..100.

3 RELAY JSON
{ "heater":0, "air_pump":1, "filter_pump":1, "grow_light":0 }

4 RTDB, under devices/{nodeId}   (nodeId: tank_1, sim_tank, river_demo)
meta          app-admin writes: name, mode "tank"|"river", location, tank_volume_l,
              active_species, tds_baseline_ppm, data_source
status        device writes: last_heartbeat_ms, firmware_mode
              "ONLINE_AUTO"|"MANUAL"|"LOCAL_FAILSAFE", fw_version, config_version
live_sensors  device writes: sensor frame
relay_state   device writes: relays, reason{relay:{code,text}},
              changed_at_ms{relay}, ack_command_id
control       operator writes: mode "AUTO"|"MANUAL";
              manual{relays,command_id,issued_at_ms,expires_at_ms (max +600s)};
              feed{command_id,issued_at_ms,pause_s,aeration_s}
active_config operator writes: version, species_id, thresholds, cooldowns, schedules
ml_latest     service writes only: computed_at_ms, valid_until_ms, tan_est_mg_l,
              f_nh3, nh3_mg_l, risk_level, do_forecast_1h, do_forecast_3h,
              temp_forecast_1h, forecast_alert, forecast_message, anomaly_flag,
              anomaly_sensor, anomaly_reason, ml_actions{heater,air_pump},
              model_version
events        device pushes relay changes and FAILSAFE_RECOVERY; service moves
              them into Firestore action_audit using the same id
sim_control/sim_tank
              operator writes only: { scenario, speed, updated_at_ms, updated_by }
              (simulator reads to switch scenario/speed from the web app)

5 FIRESTORE
species_profiles/{id}
users/{uid}: displayName, role
devices/{nodeId}/telemetry_days/{YYYY-MM-DD}: { points:[{t_ms,temp_c,do_mg_l,
  do_smoothed,ph,ph_smoothed,tds_ppm,nh3_mg_l,risk_level,source}] }, one point
  per 5 min, service writes; exempt 'points' from indexing
devices/{nodeId}/feed_logs: timestamp, feed_grams, protein_pct, tank_volume_l,
  daily_tan_kg_contrib, delta_tan_mg_l, notes, command_id, created_by
devices/{nodeId}/action_audit: timestamp, relay, prev_state, new_state, source
  "AUTO_RULE"|"AUTO_ML"|"MANUAL"|"FEED_TIMER"|"FAILSAFE", reason_code, reason,
  cooldown_overridden, sensor_snapshot
devices/{nodeId}/alerts: timestamp, severity
  "caution"|"danger"|"critical"|"probe_fault", parameter, current_value,
  ideal_range, deviation_text, message, channels_sent, acknowledged,
  acknowledged_at, dedup_key
devices/{nodeId}/pilot_validations: spec fields + kit_basis
devices/{nodeId}/calibrations: spec fields

6 SPECIES PROFILE
{ id,name,temp_min,temp_max,temp_hyst,ph_min,ph_max,do_min,do_ideal_max,do_crit,
  do_hyst,tds_max,nh3_caution:0.02,nh3_max,nh3_lethal:0.20,notes,confirmed:false }
Values from spec section 6.1, except tilapia do_min 4.5.

7 CHEMISTRY
daily_tan_kg = (feed_grams/1000) * (protein_pct/100) * 0.092
delta_tan_mg_l = daily_tan_kg * 1e6 / tank_volume_l
pKa = 0.09018 + 2729.92/(temp_c+273.15)
f_NH3 = 1/(1+10^(pKa-ph));  nh3_mg_l = tan_mg_l * f_NH3
Fallback retention of feed TAN (ASSUMPTION): DO>=5: 0.20; 3<=DO<5: 0.45;
DO<3 or do_sensor_fitted==false: 0.80 (upper-bound estimate). Missing temp or pH or feed data = "unknown", never "safe".
Risk: lethal >= nh3_lethal; danger >= nh3_max; caution >= nh3_caution; else safe.

8 RELAY PRECEDENCE (highest first)
Heater: invalid temp -> OFF; temp >= temp_max+1 -> OFF; MANUAL (link healthy,
  unexpired); temp < temp_min -> ON; temp >= min(temp_min+temp_hyst,temp_max) ->
  OFF; fresh non-anomalous ML -> may request ON only if temp < temp_max; else hold.
Air: do_sensor_fitted==false -> ON (reason NO_DO_SENSOR); invalid or suspect DO -> ON; DO <= do_crit or fresh nh3 >= lethal -> ON,
  bypass cooldown; MANUAL; ON if DO < do_min or fresh nh3 >= nh3_max or post-feed
  timer or fresh ML request; OFF only if DO >= do_min+do_hyst and (nh3 unknown or
  < nh3_caution) and no timer and no ML request; else hold.
Filter: MANUAL; OFF during feed pause (max 900 s); else ON.
Light: MANUAL; ON 06:00-18:00 unless overheating (D12); clock unknown -> OFF.
Cooldown: 300 s minimum ON and OFF for heater and air. ML request is latched for
at least 900 s to stop oscillation.
ML is fresh only if now < valid_until_ms (computed + 600 s) and device is online.
Heater guard (ASSUMPTION): ON for 1800 s with rise < 0.3 C -> OFF and alert.

9 OFFLINE
60 s without a successful server round-trip: device leaves MANUAL, enters
LOCAL_FAILSAFE using cached config. On reconnect: publish state, set control/mode
AUTO, pull config, push FAILSAFE_RECOVERY. Feed timers run on the device clock.
UI heartbeat age: <30 s Online; 30-60 s Delayed; >60 s "Offline: local failsafe
expected" (the app cannot observe an offline device).

10 AUTH
Roles by custom claim: viewer (read), operator (control, feed, validation,
acknowledge), admin (meta, species, calibration), device (only its node's status,
live_sensors, relay_state, events). Service uses the Admin SDK. Deny by default.
No anonymous writes.

11 API (JSON, /api/v1)
GET /health -> {status,version,model_loaded}
GET /model-info -> model card
POST /predict (ID token) -> request fields as spec 8.3; response = ml_latest shape
POST /chat (ID token) {node_id,message,history[<=10]} -> {reply,used_context,
  emergency}; the server reads tank data itself
POST /internal/tick (header X-Tick-Secret)
Errors: {"error":{"code":"...","message":"...","details":{}}}

12 SHARED TYPES
packages/core exports SensorFrame, RelayMap, SpeciesProfile, Thresholds,
DeviceStatus, Control, RelayState, MlLatest, FeedLog, AuditEntry, Alert, with Zod
schemas. Pydantic and C++ mirror them; shared/test-vectors proves parity.

13 UI ERRORS
Every data view has loading, empty, error and stale states. Stale values are
dimmed and timestamped. Never show success before confirmation.
```
