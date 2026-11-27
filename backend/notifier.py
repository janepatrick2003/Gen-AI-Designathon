import os
import smtplib
from email.message import EmailMessage
from typing import Any
import httpx

from llm_client import personalize_traveler_message_with_azure_llm


def _is_valid_email(value: str) -> bool:
    return "@" in value and "." in value.split("@")[-1] and not value.startswith("roster-sim://")


def _is_valid_phone(value: str) -> bool:
    digits = "".join(ch for ch in value if ch.isdigit())
    return len(digits) >= 10 and not value.startswith("roster-sim://")


def _send_real_smtp_email(to_email: str, subject: str, body: str) -> tuple[bool, str]:
    host = os.getenv("SMTP_HOST", "").strip()
    port = int(os.getenv("SMTP_PORT", "587"))
    user = os.getenv("SMTP_USER", "").strip()
    password = os.getenv("SMTP_PASSWORD", "").strip()
    sender = os.getenv("SMTP_FROM", user or "dispatch@meridian-ops.local").strip()

    if not host or not user or not password:
        return False, "SMTP credentials not configured in backend/.env"

    msg = EmailMessage()
    msg["From"] = sender
    msg["To"] = to_email
    msg["Subject"] = subject
    msg.set_content(body)

    try:
        with smtplib.SMTP(host, port, timeout=12) as server:
            server.starttls()
            server.login(user, password)
            server.send_message(msg)
        return True, "Delivered via SMTP"
    except Exception as exc:
        return False, f"SMTP error: {exc}"


def _send_real_twilio_sms(to_phone: str, body: str) -> tuple[bool, str]:
    sid = os.getenv("TWILIO_ACCOUNT_SID", "").strip()
    token = os.getenv("TWILIO_AUTH_TOKEN", "").strip()
    from_num = os.getenv("TWILIO_FROM_NUMBER", "").strip()

    if not sid or not token or not from_num:
        return False, "Twilio SMS credentials not configured in backend/.env"

    url = f"https://api.twilio.com/2010-04-01/Accounts/{sid}/Messages.json"
    try:
        resp = httpx.post(
            url,
            data={"To": to_phone, "From": from_num, "Body": body},
            auth=(sid, token),
            timeout=12.0,
        )
        if 200 <= resp.status_code < 300:
            return True, "Delivered via Twilio SMS"
        return False, f"Twilio HTTP {resp.status_code}: {resp.text[:120]}"
    except Exception as exc:
        return False, f"Twilio error: {exc}"


def _send_real_push_webhook(passenger: dict[str, Any], message: str) -> tuple[bool, str]:
    webhook_url = os.getenv("PUSH_WEBHOOK_URL", "").strip()
    if not webhook_url:
        return False, "PUSH_WEBHOOK_URL not configured in backend/.env"
    try:
        resp = httpx.post(
            webhook_url,
            json={
                "pnr": passenger["pnr"],
                "name": passenger["name"],
                "contact": passenger["contact"],
                "serviceCode": passenger["serviceCode"],
                "message": message,
            },
            timeout=10.0,
        )
        if 200 <= resp.status_code < 300:
            return True, "Delivered via Push Webhook"
        return False, f"Webhook HTTP {resp.status_code}"
    except Exception as exc:
        return False, f"Webhook error: {exc}"


def compose_and_dispatch_once(
    event: dict[str, Any],
    option: dict[str, Any],
    passenger: dict[str, Any],
    already_sent_once: bool,
    timestamp: str,
) -> dict[str, Any]:
    """Compose notification and send externally AT MOST ONCE if real user data is present."""
    conn_risk = passenger["connectionRisk"]
    segment = (
        "Rebooked"
        if conn_risk.startswith("Missed")
        else ("Connection Held" if conn_risk.startswith("Tight") else "Delay Advisory")
    )

    llm_msg = None
    if passenger.get("isRealUser"):
        llm_msg = personalize_traveler_message_with_azure_llm(
            passenger=passenger,
            event_title=event["title"],
            option_title=option["title"],
            avg_delay_min=option["tradeOffs"]["avgDelayMin"],
        )

    if llm_msg:
        message_preview = llm_msg
    elif segment == "Rebooked":
        message_preview = f"[Meridian] {passenger['serviceCode']} ({passenger['pnr']}): {option['label']} active — {passenger['recommendedAction']}."
    elif segment == "Connection Held":
        message_preview = f"[Meridian] Priority ({passenger['pnr']}): Onward connection protected under {option['label']}. Proceed to updated gate/track."
    else:
        message_preview = f"[Meridian] Schedule update ({passenger['pnr']}): {passenger['serviceCode']} adjusted (~+{option['tradeOffs']['avgDelayMin']}m). {passenger['recommendedAction']}."

    is_real_user = bool(passenger.get("isRealUser"))
    channel = passenger["preferredChannel"]
    contact = passenger["contact"]

    if not is_real_user:
        return {
            "id": f"NTF-{event['id'].replace('EVT-', '')}-{passenger['pnr']}",
            "passengerId": passenger["id"],
            "pnr": passenger["pnr"],
            "passengerName": passenger["name"],
            "serviceCode": passenger["serviceCode"],
            "channel": channel,
            "contact": contact,
            "isRealUser": False,
            "sentOnce": False,
            "deliveryDetail": "Roster simulation only (no real contact)",
            "segment": segment,
            "messagePreview": message_preview,
            "status": "Simulated",
            "timestamp": timestamp,
        }

    # Strictly enforce send-only-once for real user data
    if already_sent_once:
        return {
            "id": f"NTF-{event['id'].replace('EVT-', '')}-{passenger['pnr']}",
            "passengerId": passenger["id"],
            "pnr": passenger["pnr"],
            "passengerName": passenger["name"],
            "serviceCode": passenger["serviceCode"],
            "channel": channel,
            "contact": contact,
            "isRealUser": True,
            "sentOnce": True,
            "deliveryDetail": "Already sent once (duplicate suppressed)",
            "segment": segment,
            "messagePreview": message_preview,
            "status": "Delivered",
            "timestamp": timestamp,
        }

    sent_ok = False
    detail = ""
    if channel == "Email" and _is_valid_email(contact):
        sent_ok, detail = _send_real_smtp_email(
            to_email=contact,
            subject=f"Meridian Dispatch Alert · {passenger['serviceCode']} ({passenger['pnr']})",
            body=message_preview,
        )
    elif channel == "SMS" and _is_valid_phone(contact):
        sent_ok, detail = _send_real_twilio_sms(to_phone=contact, body=message_preview)
    elif channel == "Push":
        sent_ok, detail = _send_real_push_webhook(passenger=passenger, message=message_preview)
    else:
        detail = f"Invalid real {channel} contact: {contact}"

    return {
        "id": f"NTF-{event['id'].replace('EVT-', '')}-{passenger['pnr']}",
        "passengerId": passenger["id"],
        "pnr": passenger["pnr"],
        "passengerName": passenger["name"],
        "serviceCode": passenger["serviceCode"],
        "channel": channel,
        "contact": contact,
        "isRealUser": True,
        "sentOnce": sent_ok,
        "deliveryDetail": detail,
        "segment": segment,
        "messagePreview": message_preview,
        "status": "Delivered" if sent_ok else "Failed / Config Required",
        "timestamp": timestamp,
    }
