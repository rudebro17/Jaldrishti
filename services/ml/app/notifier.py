import logging
from typing import Optional
import httpx
from .config import get_settings

logger = logging.getLogger("jaldrishti.notifier")


def send_telegram_message(text: str, token: Optional[str] = None, chat_id: Optional[str] = None) -> bool:
    """Send a Telegram Bot API message. Returns True ONLY on confirmed HTTP 200 ok=true."""
    settings = get_settings()
    bot_token = token if token is not None else settings.telegram_bot_token
    target_chat = chat_id if chat_id is not None else settings.telegram_chat_id
    if not bot_token or not target_chat:
        return False

    url = f"https://api.telegram.org/bot{bot_token}/sendMessage"
    try:
        resp = httpx.post(
            url,
            json={"chat_id": target_chat, "text": text},
            timeout=5.0,
        )
        if resp.status_code == 200 and resp.json().get("ok") is True:
            return True
        logger.warning("Telegram delivery failed: status=%s body=%s", resp.status_code, resp.text[:200])
        return False
    except Exception as exc:
        logger.warning("Telegram delivery error: %s", exc)
        return False


def send_whatsapp_webhook(text: str, webhook_url: Optional[str] = None) -> bool:
    """Optional WhatsApp adapter. Hidden/inactive unless WHATSAPP_WEBHOOK_URL is configured."""
    settings = get_settings()
    url = webhook_url if webhook_url is not None else settings.whatsapp_webhook_url
    if not url:
        return False

    try:
        resp = httpx.post(url, json={"message": text}, timeout=5.0)
        return 200 <= resp.status_code < 300
    except Exception as exc:
        logger.warning("WhatsApp webhook error: %s", exc)
        return False


def dispatch_alert_notifications(
    message: str,
    telegram_fn=send_telegram_message,
    whatsapp_fn=send_whatsapp_webhook,
) -> list[str]:
    """
    Dispatch alert to configured external channels and truthfully record delivery results.
    """
    settings = get_settings()
    channels_sent: list[str] = []

    if settings.telegram_bot_token and settings.telegram_chat_id:
        if telegram_fn(message):
            channels_sent.append("telegram")
        else:
            channels_sent.append("telegram_failed")

    if settings.whatsapp_webhook_url:
        if whatsapp_fn(message):
            channels_sent.append("whatsapp")
        else:
            channels_sent.append("whatsapp_failed")

    return channels_sent
