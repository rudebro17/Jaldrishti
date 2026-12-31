from typing import Literal, Optional
from pydantic import BaseModel, Field

RiskLevel = Literal["safe", "caution", "danger", "lethal", "unknown"]
DataSource = Literal["real", "simulated"]
SensorAnomalyKey = Literal["temp_c", "do_mg_l", "ph", "tds_ppm"]
RelayBit = Literal[0, 1]


class ErrorDetail(BaseModel):
    code: str
    message: str
    details: dict = Field(default_factory=dict)


class ErrorEnvelope(BaseModel):
    error: ErrorDetail


class HealthResponse(BaseModel):
    status: Literal["ok"]
    version: str
    model_loaded: bool


class ModelInfoResponse(BaseModel):
    model_loaded: bool
    model_version: str
    status: str
    description: str
    metrics: dict = Field(default_factory=dict)


class PredictSensors(BaseModel):
    temp_c: Optional[float] = None
    do_mg_l: Optional[float] = None
    ph: Optional[float] = None
    tds_ppm: Optional[float] = None
    turbidity_pct: Optional[float] = Field(default=None, ge=0.0, le=100.0)
    do_sensor_fitted: Optional[bool] = None


class PredictThresholds(BaseModel):
    temp_min: float = 25.0
    do_min: float = 4.5
    nh3_caution: float = 0.02
    nh3_max: float = 0.05
    nh3_lethal: float = 0.20


class PredictTrends1h(BaseModel):
    delta_do: float = 0.0
    delta_temp: float = 0.0


class PrevSensors(BaseModel):
    temp_c: Optional[float] = None
    do_mg_l: Optional[float] = None
    ph: Optional[float] = None
    tds_ppm: Optional[float] = None
    dt_sec: float = 60.0


class PredictRequest(BaseModel):
    node_id: str = Field(min_length=1)
    species: str = Field(min_length=1)
    thresholds: PredictThresholds = Field(default_factory=PredictThresholds)
    sensors: PredictSensors
    prev_sensors: Optional[PrevSensors] = None
    recent_window: list[dict] = Field(default_factory=list)
    do_history: list[tuple[int, float]] = Field(default_factory=list)
    temp_history: list[tuple[int, float]] = Field(default_factory=list)
    relay_changed_in_window: bool = False
    trends_1h: PredictTrends1h = Field(default_factory=PredictTrends1h)
    feed_24h_g: float = Field(default=0.0, ge=0.0)
    protein_pct: float = Field(default=40.0, ge=0.0, le=100.0)
    hours_since_feed: Optional[float] = Field(default=None, ge=0.0)
    tank_volume_L: float = Field(default=500.0, gt=0.0)
    local_hour: int = Field(default=12, ge=0, le=23)


class MlActions(BaseModel):
    heater: RelayBit = 0
    air_pump: RelayBit = 0


class MlLatest(BaseModel):
    computed_at_ms: int
    valid_until_ms: int
    tan_est_mg_l: Optional[float] = None
    f_nh3: Optional[float] = None
    nh3_mg_l: Optional[float] = None
    risk_level: RiskLevel
    do_forecast_1h: Optional[float] = None
    do_forecast_3h: Optional[float] = None
    temp_forecast_1h: Optional[float] = None
    forecast_alert: bool = False
    forecast_message: str = ""
    anomaly_flag: bool = False
    anomaly_sensor: Optional[SensorAnomalyKey] = None
    anomaly_reason: str = ""
    ml_actions: MlActions = Field(default_factory=MlActions)
    model_version: str


class TelemetryPoint(BaseModel):
    t_ms: int
    temp_c: Optional[float] = None
    do_mg_l: Optional[float] = None
    do_smoothed: Optional[float] = None
    ph: Optional[float] = None
    ph_smoothed: Optional[float] = None
    tds_ppm: Optional[float] = None
    nh3_mg_l: Optional[float] = None
    risk_level: RiskLevel
    source: DataSource


class TickNodeSummary(BaseModel):
    node_id: str
    events_migrated: int = 0
    telemetry_appended: bool = False
    telemetry_skipped_reason: Optional[str] = None
    ml_updated: bool = False
    alerts_created: int = 0


class TickResponse(BaseModel):
    status: Literal["ok"]
    tick_ms: int
    nodes: list[TickNodeSummary]


class ChatMessage(BaseModel):
    role: Literal["user", "assistant"]
    content: str = Field(min_length=1, max_length=2000)


class ChatRequest(BaseModel):
    node_id: str = Field(min_length=1)
    message: str = Field(min_length=1, max_length=2000)
    history: list[ChatMessage] = Field(default_factory=list, max_length=10)


class ChatResponse(BaseModel):
    reply: str
    used_context: dict
    emergency: bool
