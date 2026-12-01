import json
import smtplib
from email.message import EmailMessage
from typing import Any
from xml.sax.saxutils import escape as xml_escape
import httpx

from config import env
from llm_client import personalize_traveler_message_with_azure_llm


def _twilio_config() -> tuple[str, str, str, str] | None:
    """Return (api_base_url, account_sid, auth_token, from_number), or None when incomplete."""
    api_base = env("TWILIO_API_BASE_URL").rstrip("/")
    sid = env("TWILIO_ACCOUNT_SID")
    token = env("TWILIO_AUTH_TOKEN")
    from_num = normalize_phone_e164(env("TWILIO_FROM_NUMBER"))
    if not (api_base and sid and token and from_num):
        return None
    return api_base, sid, token, from_num


def _is_valid_email(value: str) -> bool:
    return "@" in value and "." in value.split("@")[-1] and not value.startswith("roster-sim://")


def _is_valid_phone(value: str) -> bool:
    digits = "".join(ch for ch in value if ch.isdigit())
    return 10 <= len(digits) <= 15 and not value.startswith("roster-sim://")


def normalize_phone_e164(phone: str, country_code: str | None = None) -> str:
    raw = (phone or "").strip()
    digits = "".join(ch for ch in raw if ch.isdigit())
    if not digits:
        return ""
    if raw.startswith("+"):
        return f"+{digits}"
    prefix_digits = "".join(ch for ch in (country_code or env("DEFAULT_PHONE_COUNTRY_CODE")) if ch.isdigit())
    if len(digits) == 10:
        # A bare national number needs a country code; without one it cannot be dialled reliably.
        return f"+{prefix_digits}{digits}" if prefix_digits else ""
    return f"+{digits}"


def build_recovery_alternatives(
    event: dict[str, Any],
    selected_option: dict[str, Any] | None = None,
) -> list[dict[str, str]]:
    """Build concrete spoken recovery alternatives from the event options & impacted services."""
    options = event.get("recoveryOptions", [])
    services = event.get("impactedServices", [])
    flights = [s["code"] for s in services if s.get("mode") == "Flight"]
    rails = [s["code"] for s in services if s.get("mode") == "Rail"]

    # Each spoken alternative must name a different service, otherwise "Alternative 1" and
    # "Alternative 3" sound identical and the traveler's choice cannot change the outcome.
    # Alternative 1 = first flight, 2 = first rail (intermodal), 3 = next unused service.
    preferred = [
        (flights or rails)[:1],
        (rails or flights)[:1],
        [c for c in flights[1:] + rails[1:] + flights[:1] + rails[:1]],
    ]
    used: set[str] = set()
    # Fewer services than alternatives: distinct fallback routings, never the same name twice.
    fallback_routes = ["Partner Interline via", "Reserve Charter via", "Next-Day Protected"]

    def _service_for(idx: int) -> str:
        for code in preferred[min(idx, 2)] + [s["code"] for s in services]:
            if code not in used:
                used.add(code)
                return code
        base = services[0]["code"] if services else "Protected Express"
        for route in fallback_routes:
            candidate = f"{route} {base}"
            if candidate not in used:
                used.add(candidate)
                return candidate
        return f"Alternative {idx + 1} via {base}"

    alternatives: list[dict[str, str]] = []
    if options:
        for idx, opt in enumerate(options[:3]):
            target_srv = _service_for(idx)
            alternatives.append({
                "index": str(idx + 1),
                "label": f"Alternative {idx + 1}",
                "optionLabel": opt.get("label", f"Option {chr(65 + idx)}"),
                "title": opt.get("title", "Protected Rebooking"),
                "serviceCode": f"{target_srv} (Protected Bank)",
                "delayLabel": f"+{opt.get('tradeOffs', {}).get('avgDelayMin', 20)} min est. delay",
            })
    elif selected_option:
        srv_code = services[0]["code"] if services else "Protected Express"
        alternatives.append({
            "index": "1",
            "label": "Alternative 1",
            "optionLabel": selected_option.get("label", "Option A"),
            "title": selected_option.get("title", "Priority Protected Departure"),
            "serviceCode": f"{srv_code} (Protected Bank)",
            "delayLabel": f"+{selected_option.get('tradeOffs', {}).get('avgDelayMin', 20)} min est. delay",
        })

    return alternatives


def compose_outbound_call_prompt(
    passenger_name: str,
    pnr: str,
    event_title: str,
    alternatives: list[dict[str, str]],
) -> str:
    alt_parts = []
    for alt in alternatives:
        alt_parts.append(
            f"Option {alt['index']}: {alt['title']} on {alt['serviceCode']}, {alt['delayLabel']}."
        )
    joined = " ".join(alt_parts)
    return (
        f"Hello {passenger_name}, this is BackOnTrack calling regarding your reservation {pnr} "
        f"affected by {event_title}. Your notification has been sent, and here are your available rebooking alternatives. "
        f"{joined} Please speak the option number or service you would like to confirm."
    )


def _extract_gateway_error(resp: httpx.Response) -> str:
    try:
        data = resp.json()
        code = data.get("code")
        msg = str(data.get("message", "")).strip()
        if msg:
            return f"{code}: {msg}" if code else msg
    except Exception:
        pass
    return f"HTTP {resp.status_code}"


def place_outbound_voice_call(
    to_phone: str,
    spoken_prompt: str,
    twiml_url: str | None = None,
    status_callback_url: str | None = None,
    language: str = "en-US",
) -> tuple[bool, str, str]:
    """Place a real outbound voice call via telephony REST API when configured."""
    normalized = normalize_phone_e164(to_phone)
    if not _is_valid_phone(normalized):
        return False, "", f"Invalid phone number: {to_phone}"

    twilio = _twilio_config()
    if twilio is None:
        return (
            False,
            "",
            "Live Browser Voice Call active (telephony gateway credentials not configured for PSTN dialing)",
        )
    api_base, sid, token, from_num = twilio

    url = f"{api_base}/Accounts/{sid}/Calls.json"
    form_data: dict[str, str] = {
        "To": normalized,
        "From": from_num,
    }
    if twiml_url and twiml_url.startswith(("https://", "http://")):
        # Twilio defaults both webhooks to POST, so no *Method parameters are needed.
        form_data["Url"] = twiml_url
        if status_callback_url and status_callback_url.startswith(("https://", "http://")):
            form_data["StatusCallback"] = status_callback_url
    else:
        # No public webhook URL: play a one-way spoken message from inline TwiML.
        safe_text = xml_escape(spoken_prompt)
        safe_lang = xml_escape(language or "en-US")
        form_data["Twiml"] = f'<Response><Say voice="alice" language="{safe_lang}">{safe_text}</Say></Response>'

    try:
        resp = httpx.post(
            url,
            data=form_data,
            auth=(sid, token),
            timeout=14.0,
        )
        if 200 <= resp.status_code < 300:
            body = resp.json()
            call_sid = str(body.get("sid", ""))
            return True, call_sid, f"Real outbound call placed from {from_num} to {normalized}"
        err_detail = _extract_gateway_error(resp)
        if "trial account" in err_detail.lower():
            # New Twilio trial accounts can only run Twilio's own demo call scripts, never custom
            # TwiML, so a BackOnTrack voice message needs an upgraded (pay-as-you-go) account.
            return False, "", (
                "Twilio trial accounts can only play Twilio's demo call, not a BackOnTrack message. "
                "Upgrade the Twilio account to place real recovery calls · Browser TTS/STT active"
            )
        return False, "", f"Voice gateway rejected ({err_detail}) · Browser TTS/STT active"
    except Exception:
        return False, "", "Voice telephony gateway connection error"


def _send_real_smtp_email(to_email: str, subject: str, body: str) -> tuple[bool, str]:
    host = env("SMTP_HOST")
    port_raw = env("SMTP_PORT")
    user = env("SMTP_USER")
    password = env("SMTP_PASSWORD")
    sender = env("SMTP_FROM") or user

    if not host or not port_raw.isdigit() or not user or not password:
        return False, "Email dispatch gateway not configured"
    port = int(port_raw)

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
        return True, "Delivered via Email Gateway"
    except smtplib.SMTPResponseException as exc:
        # Surface the server's code and reason (e.g. 535 bad credentials, 525 unauthorized IP).
        reason = exc.smtp_error.decode("utf-8", "replace") if isinstance(exc.smtp_error, bytes) else str(exc.smtp_error)
        return False, f"Email gateway rejected ({exc.smtp_code}: {reason.strip()[:160]})"
    except smtplib.SMTPRecipientsRefused:
        return False, "Email gateway rejected the recipient address"
    except Exception as exc:
        return False, f"Email dispatch delivery error ({type(exc).__name__})"


def _send_real_twilio_sms(to_phone: str, body: str) -> tuple[bool, str]:
    twilio = _twilio_config()
    if twilio is None:
        return False, "SMS dispatch gateway not configured"
    api_base, sid, token, from_num = twilio

    normalized = normalize_phone_e164(to_phone)
    if not _is_valid_phone(normalized):
        return False, f"Invalid phone number: {to_phone}"
    # Twilio trial accounts reject custom text (error 572006): Body must name one of Twilio's
    # predefined trial templates (e.g. sms_event_notifications), and Twilio sends its own wording.
    # Leave TWILIO_SMS_TRIAL_TEMPLATE unset on an upgraded account to send the real alert text.
    trial_template = env("TWILIO_SMS_TRIAL_TEMPLATE")
    url = f"{api_base}/Accounts/{sid}/Messages.json"
    try:
        resp = httpx.post(
            url,
            data={"To": normalized, "From": from_num, "Body": trial_template or body},
            auth=(sid, token),
            timeout=12.0,
        )
        if 200 <= resp.status_code < 300:
            if trial_template:
                return True, (
                    f"Delivered via SMS Gateway as Twilio trial template '{trial_template}' "
                    f"(alert text not sent; {from_num} -> {normalized})"
                )
            return True, f"Delivered via SMS Gateway ({from_num} -> {normalized})"
        err_detail = _extract_gateway_error(resp)
        return False, f"SMS gateway rejected ({err_detail})"
    except Exception:
        return False, "SMS dispatch delivery error"


def _send_real_twilio_whatsapp(to_phone: str, body: str) -> tuple[bool, str]:
    """Send a WhatsApp message through Twilio's Messages API.

    Uses the same account credentials as SMS, but a WhatsApp-enabled sender
    (TWILIO_WHATSAPP_FROM: the Twilio Sandbox number or a registered WhatsApp sender).
    When TWILIO_WHATSAPP_CONTENT_SID is set, the message is sent as that pre-approved
    template with the alert text as variable {{1}}; that is required for business-initiated
    messages outside WhatsApp's 24-hour customer service window. Without it, the alert is
    sent as free-form text, which WhatsApp only delivers inside that window (for the
    Sandbox, within 24 hours of the recipient's last message, e.g. their "join" message).

    Twilio trial accounts accept only Twilio's built-in WhatsApp templates, which have fixed
    wording and no variables. TWILIO_WHATSAPP_TRIAL_CONTENT_SID selects one (copied from the
    Console's Try out WhatsApp page); it is sent with no variables and takes precedence.
    """
    api_base = env("TWILIO_API_BASE_URL").rstrip("/")
    sid = env("TWILIO_ACCOUNT_SID")
    token = env("TWILIO_AUTH_TOKEN")
    from_num = normalize_phone_e164(env("TWILIO_WHATSAPP_FROM"))
    if not (api_base and sid and token and from_num):
        return False, "WhatsApp dispatch gateway not configured"

    normalized = normalize_phone_e164(to_phone)
    if not _is_valid_phone(normalized):
        return False, f"Invalid WhatsApp number: {to_phone}"

    data: dict[str, str] = {"To": f"whatsapp:{normalized}", "From": f"whatsapp:{from_num}"}
    trial_sid = env("TWILIO_WHATSAPP_TRIAL_CONTENT_SID")
    content_sid = env("TWILIO_WHATSAPP_CONTENT_SID")
    if trial_sid:
        data["ContentSid"] = trial_sid
    elif content_sid:
        data["ContentSid"] = content_sid
        data["ContentVariables"] = json.dumps({"1": body})
    else:
        data["Body"] = body

    url = f"{api_base}/Accounts/{sid}/Messages.json"
    try:
        resp = httpx.post(url, data=data, auth=(sid, token), timeout=12.0)
        if 200 <= resp.status_code < 300:
            if trial_sid:
                return True, (
                    f"Accepted by WhatsApp Gateway as Twilio trial template {trial_sid} "
                    f"(alert text not sent; {from_num} -> {normalized})"
                )
            mode = "template" if content_sid else "session message"
            return True, f"Accepted by WhatsApp Gateway ({mode}, {from_num} -> {normalized})"
        err_detail = _extract_gateway_error(resp)
        return False, f"WhatsApp gateway rejected ({err_detail})"
    except Exception:
        return False, "WhatsApp dispatch delivery error"


def _send_real_push_webhook(passenger: dict[str, Any], message: str) -> tuple[bool, str]:
    webhook_url = env("PUSH_WEBHOOK_URL")
    if not webhook_url:
        return False, "Push notification gateway not configured"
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
            return True, "Delivered via Mobile Push Gateway"
        return False, f"Push gateway status {resp.status_code}"
    except Exception:
        return False, "Push dispatch delivery error"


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
        message_preview = f"[BackOnTrack] {passenger['serviceCode']} ({passenger['pnr']}): {option['label']} active — {passenger['recommendedAction']}."
    elif segment == "Connection Held":
        message_preview = f"[BackOnTrack] Priority ({passenger['pnr']}): Onward connection protected under {option['label']}. Proceed to updated gate/track."
    else:
        message_preview = f"[BackOnTrack] Schedule update ({passenger['pnr']}): {passenger['serviceCode']} adjusted (~+{option['tradeOffs']['avgDelayMin']}m). {passenger['recommendedAction']}."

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
            subject=f"BackOnTrack Alert · {passenger['serviceCode']} ({passenger['pnr']})",
            body=message_preview,
        )
    elif channel == "SMS" and _is_valid_phone(contact):
        sent_ok, detail = _send_real_twilio_sms(to_phone=contact, body=message_preview)
    elif channel == "WhatsApp" and _is_valid_phone(contact):
        sent_ok, detail = _send_real_twilio_whatsapp(to_phone=contact, body=message_preview)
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
