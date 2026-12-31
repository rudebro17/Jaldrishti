import json
import os
from typing import Any, Optional
import firebase_admin
from firebase_admin import credentials, db as rtdb, firestore
from .config import get_settings


def ensure_firebase_initialized() -> None:
    if firebase_admin._apps:
        return
    settings = get_settings()
    options: dict[str, Any] = {}
    if settings.firebase_database_url:
        options["databaseURL"] = settings.firebase_database_url
    if settings.firebase_project_id:
        options["projectId"] = settings.firebase_project_id

    if settings.firebase_service_account_json:
        cred_dict = json.loads(settings.firebase_service_account_json)
        cred = credentials.Certificate(cred_dict)
        firebase_admin.initialize_app(cred, options)
    elif settings.google_application_credentials and os.path.exists(settings.google_application_credentials):
        cred = credentials.Certificate(settings.google_application_credentials)
        firebase_admin.initialize_app(cred, options)
    else:
        # Works with Firebase emulators or Application Default Credentials
        firebase_admin.initialize_app(options=options)


class FirebaseRepo:
    """Admin SDK repository. Never writes to relay_state."""

    def __init__(self) -> None:
        ensure_firebase_initialized()
        self._fs = firestore.client()

    def list_node_ids(self) -> list[str]:
        val = rtdb.reference("devices").get(shallow=True)
        if isinstance(val, dict):
            return sorted(val.keys())
        return []

    def get_node_rtdb(self, node_id: str) -> dict[str, Any]:
        val = rtdb.reference(f"devices/{node_id}").get()
        return val if isinstance(val, dict) else {}

    def write_ml_latest(self, node_id: str, ml_payload: dict[str, Any]) -> None:
        rtdb.reference(f"devices/{node_id}/ml_latest").set(ml_payload)

    def migrate_event_to_audit(self, node_id: str, event_id: str, audit_doc: dict[str, Any]) -> None:
        doc_ref = self._fs.document(f"devices/{node_id}/action_audit/{event_id}")
        doc_ref.set(audit_doc)
        rtdb.reference(f"devices/{node_id}/events/{event_id}").delete()

    def append_telemetry_point_tx(self, node_id: str, day_key: str, point: dict[str, Any]) -> bool:
        """
        Transactionally append a 5-minute point to telemetry_days/{day_key}.
        Returns True if appended, False if a point for the same 5-minute bucket already exists.
        """
        doc_ref = self._fs.document(f"devices/{node_id}/telemetry_days/{day_key}")
        bucket = int(point["t_ms"]) // 300_000
        tx = self._fs.transaction()

        @firestore.transactional
        def _txn(transaction: Any) -> bool:
            snap = doc_ref.get(transaction=transaction)
            points: list[dict[str, Any]] = []
            if snap.exists:
                data = snap.to_dict() or {}
                existing = data.get("points")
                if isinstance(existing, list):
                    points = list(existing)

            for p in points:
                if isinstance(p, dict) and "t_ms" in p:
                    if int(p["t_ms"]) // 300_000 == bucket:
                        return False

            points.append(point)
            transaction.set(doc_ref, {"points": points})
            return True

        return bool(_txn(tx))

    def get_recent_feed_24h(self, node_id: str, since_ms: int) -> tuple[float, float]:
        """Return (total_feed_grams_24h, latest_protein_pct)."""
        col = self._fs.collection(f"devices/{node_id}/feed_logs")
        docs = col.where("timestamp", ">=", since_ms).stream()
        total_g = 0.0
        protein_pct = 40.0
        for d in docs:
            item = d.to_dict() or {}
            total_g += float(item.get("feed_grams", 0.0))
            if "protein_pct" in item:
                protein_pct = float(item["protein_pct"])
        return total_g, protein_pct

    def get_recent_alerts(self, node_id: str, since_ms: int) -> list[dict[str, Any]]:
        col = self._fs.collection(f"devices/{node_id}/alerts")
        docs = col.where("timestamp", ">=", since_ms).stream()
        return [d.to_dict() or {} for d in docs]

    def create_alert(self, node_id: str, alert_doc: dict[str, Any]) -> None:
        self._fs.collection(f"devices/{node_id}/alerts").add(alert_doc)

    def get_recent_audit_entries(self, node_id: str, limit_n: int = 3) -> list[dict[str, Any]]:
        col = self._fs.collection(f"devices/{node_id}/action_audit")
        docs = col.order_by("timestamp", direction=firestore.Query.DESCENDING).limit(limit_n).stream()
        return [d.to_dict() or {} for d in docs]

    def get_latest_feed_timestamp_ms(self, node_id: str) -> Optional[int]:
        col = self._fs.collection(f"devices/{node_id}/feed_logs")
        docs = col.order_by("timestamp", direction=firestore.Query.DESCENDING).limit(1).stream()
        for d in docs:
            ts = (d.to_dict() or {}).get("timestamp")
            if isinstance(ts, (int, float)):
                return int(ts)
        return None

    def get_telemetry_day_points(self, node_id: str, day_key: str) -> list[dict[str, Any]]:
        snap = self._fs.document(f"devices/{node_id}/telemetry_days/{day_key}").get()
        if not snap.exists:
            return []
        data = snap.to_dict() or {}
        pts = data.get("points")
        return list(pts) if isinstance(pts, list) else []
